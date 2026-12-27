#!/usr/bin/env python3
"""
Build web-streamable SLDEM2015 terrain tiles for the Three.js lunar rover.

The NASA/MIT 512 ppd source tiles are 30° latitude x 45° longitude. This tool
crops only the requested ~131 km region, converts the DEM to meters relative to
the 1737.4 km reference sphere, and writes a small multi-LOD tile pyramid.

Usage:
  python -m pip install -r tools/lunar-data/requirements.txt
  python tools/lunar-data/build_site.py --site apollo15
  python tools/lunar-data/build_site.py --site all

Source cache defaults to tools/lunar-data/cache. The original 160-180 MB JP2 is
kept there so repeated builds do not redownload it.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys
import urllib.request
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import Window

MOON_RADIUS_M = 1_737_400.0
PPD = 512
BASE_URL = "https://imbrium.mit.edu/EXTRAS/SLDEM2015/TILES/JP2"
EXTENT_M = 131_072.0  # power-of-two square, large enough for Tycho/Copernicus rim views
LEVEL_TILE_SIZES = [65_536.0, 32_768.0, 16_384.0, 8_192.0, 4_096.0]
SAMPLES = 65

SITES = {
    "default": {
        "name": "Free Drive Test Area",
        "lat": -20.0,
        "lon": 10.0,
        "source": "SLDEM2015_512_30S_00S_000_045",
        "north": 0.0, "south": -30.0, "west": 0.0, "east": 45.0,
    },
    "apollo15": {
        "name": "Apollo 15 / Hadley-Apennine",
        "lat": 26.08,
        "lon": 3.66,
        "source": "SLDEM2015_512_00N_30N_000_045",
        "north": 30.0, "south": 0.0, "west": 0.0, "east": 45.0,
    },
    "tycho": {
        "name": "Tycho Crater",
        "lat": -43.37,
        "lon": 348.68,
        "source": "SLDEM2015_512_60S_30S_315_360",
        "north": -30.0, "south": -60.0, "west": 315.0, "east": 360.0,
    },
    "aristarchus": {
        "name": "Aristarchus Crater",
        "lat": 23.70,
        "lon": 312.60,
        "source": "SLDEM2015_512_00N_30N_270_315",
        "north": 30.0, "south": 0.0, "west": 270.0, "east": 315.0,
    },
    "copernicus": {
        "name": "Copernicus Crater",
        "lat": 9.62,
        "lon": 339.92,
        "source": "SLDEM2015_512_00N_30N_315_360",
        "north": 30.0, "south": 0.0, "west": 315.0, "east": 360.0,
    },
}


def download(url: str, path: Path) -> None:
    if path.exists() and path.stat().st_size > 1024:
        print(f"[cache] {path.name}")
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".part")
    print(f"[download] {url}")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 lunar-rover-terrain-builder"})
    with urllib.request.urlopen(req, timeout=120) as src, open(tmp, "wb") as dst:
        total = int(src.headers.get("Content-Length") or 0)
        done = 0
        while True:
            chunk = src.read(1024 * 1024)
            if not chunk:
                break
            dst.write(chunk)
            done += len(chunk)
            if total:
                print(f"\r  {done / 1e6:7.1f}/{total / 1e6:7.1f} MB", end="", flush=True)
    if total:
        print()
    tmp.replace(path)


def label_value(text: str, key: str):
    m = re.search(rf"(?mi)^\s*{re.escape(key)}\s*=\s*([^\r\n/]+)", text)
    if not m:
        return None
    return m.group(1).strip().strip('"')


def numeric(value, default=None):
    if value is None:
        return default
    m = re.search(r"[-+]?\d+(?:\.\d+)?(?:[Ee][-+]?\d+)?", str(value))
    return float(m.group(0)) if m else default


def destination_arrays(lat0_deg, lon0_deg, east, north):
    dist = np.hypot(east, north)
    bearing = np.arctan2(east, north)
    delta = dist / MOON_RADIUS_M
    lat1 = math.radians(lat0_deg)
    lon1 = math.radians(lon0_deg % 360.0)
    sin_lat1, cos_lat1 = math.sin(lat1), math.cos(lat1)
    sin_d, cos_d = np.sin(delta), np.cos(delta)
    lat2 = np.arcsin(sin_lat1 * cos_d + cos_lat1 * sin_d * np.cos(bearing))
    lon2 = lon1 + np.arctan2(np.sin(bearing) * sin_d * cos_lat1,
                             cos_d - sin_lat1 * np.sin(lat2))
    return np.degrees(lat2), np.mod(np.degrees(lon2), 360.0)


def source_pixel(site, lat, lon, ppd_x=PPD, ppd_y=PPD):
    # Official 512-ppd products are pixel-registered. Infer actual raster density
    # from dimensions so the converter also validates/respects GDAL-decoded data.
    col = (lon - site["west"]) * ppd_x - 0.5
    row = (site["north"] - lat) * ppd_y - 0.5
    return row, col


def sample_bilinear(arr, row, col):
    h, w = arr.shape
    row = np.clip(row, 0, h - 1.000001)
    col = np.clip(col, 0, w - 1.000001)
    r0 = np.floor(row).astype(np.int64)
    c0 = np.floor(col).astype(np.int64)
    r1 = np.minimum(r0 + 1, h - 1)
    c1 = np.minimum(c0 + 1, w - 1)
    tr = row - r0
    tc = col - c0
    a = arr[r0, c0] * (1 - tc) + arr[r0, c1] * tc
    b = arr[r1, c0] * (1 - tc) + arr[r1, c1] * tc
    return a * (1 - tr) + b * tr


def physical_elevation_m(raw, label_text: str, dataset) -> np.ndarray:
    scale = numeric(label_value(label_text, "SCALING_FACTOR"), None)
    offset = numeric(label_value(label_text, "OFFSET"), None)
    unit = (label_value(label_text, "UNIT") or "").upper()

    # Rasterio may expose GDAL scale/offset from the JP2 aux metadata. Prefer those
    # only when the detached label does not specify values.
    if scale is None:
        try:
            scale = float(dataset.scales[0])
        except Exception:
            scale = 1.0
    if offset is None:
        try:
            offset = float(dataset.offsets[0])
        except Exception:
            offset = 0.0

    value = raw.astype(np.float64) * scale + offset
    if "KM" in unit or "KILOMETER" in unit:
        value *= 1000.0

    finite = value[np.isfinite(value)]
    if finite.size == 0:
        raise RuntimeError("No finite elevations in source crop")
    median = float(np.median(finite))

    # Some PDS DEM products encode planetary radius; SLDEM float products encode
    # topography relative to the 1737.4-km reference sphere. Auto-detect both.
    if median > 500_000:
        value -= MOON_RADIUS_M
    elif 1_500 < median < 2_000 and not ("M" in unit and "KM" not in unit):
        # km planetary radius that was not identified by UNIT text.
        value = value * 1000.0 - MOON_RADIUS_M
    elif np.nanmax(np.abs(value)) < 20.0 and not ("METER" in unit and "KILO" not in unit):
        # Typical SLDEM floating height range is roughly -9..+11 km.
        value *= 1000.0

    print(f"[scale] SCALING_FACTOR={scale} OFFSET={offset} UNIT={unit or '?'} -> range {np.nanmin(value):.1f} .. {np.nanmax(value):.1f} m")
    return value.astype(np.float32)


def crop_source(site, src, label_text, ppd_x, ppd_y):
    half = EXTENT_M / 2
    # Corners + midpoints give a conservative geographic envelope for the local square.
    e = np.array([-half, half, -half, half, 0, 0, -half, half], dtype=np.float64)
    n = np.array([-half, -half, half, half, -half, half, 0, 0], dtype=np.float64)
    lat, lon = destination_arrays(site["lat"], site["lon"], e, n)
    rows, cols = source_pixel(site, lat, lon, ppd_x, ppd_y)
    margin = 8
    row0 = max(0, int(math.floor(rows.min())) - margin)
    row1 = min(src.height, int(math.ceil(rows.max())) + margin + 1)
    col0 = max(0, int(math.floor(cols.min())) - margin)
    col1 = min(src.width, int(math.ceil(cols.max())) + margin + 1)
    if row1 <= row0 or col1 <= col0:
        raise RuntimeError("Requested region does not overlap the selected SLDEM source tile")
    print(f"[crop] source window col={col0}:{col1}, row={row0}:{row1} ({col1-col0}x{row1-row0})")
    raw = src.read(1, window=Window(col0, row0, col1-col0, row1-row0))
    elev = physical_elevation_m(raw, label_text, src)
    return elev, row0, col0


def build_one(site_id: str, output_root: Path, cache_dir: Path, no_download: bool = False):
    site = SITES[site_id]
    base = site["source"]
    jp2 = cache_dir / f"{base}.JP2"
    lbl = cache_dir / f"{base}_JP2.LBL"
    if not no_download:
        download(f"{BASE_URL}/{base}.JP2", jp2)
        download(f"{BASE_URL}/{base}_JP2.LBL", lbl)
    if not jp2.exists() or not lbl.exists():
        raise FileNotFoundError(f"Missing {jp2} or {lbl}; omit --no-download or place the source files in cache")

    label_text = lbl.read_text(errors="ignore")
    out = output_root / site_id
    out.mkdir(parents=True, exist_ok=True)

    with rasterio.open(jp2) as src:
        print(f"[source] {jp2.name} {src.width}x{src.height} dtype={src.dtypes[0]} driver={src.driver}")
        ppd_x = src.width / (site["east"] - site["west"])
        ppd_y = src.height / (site["north"] - site["south"])
        if abs(ppd_x - PPD) > 0.1 or abs(ppd_y - PPD) > 0.1:
            print(f"[warn] source density is {ppd_x:.3f} x {ppd_y:.3f} ppd; official product is expected near {PPD}")
        crop, crop_row0, crop_col0 = crop_source(site, src, label_text, ppd_x, ppd_y)

        def sample_elevation(east, north):
            lat, lon = destination_arrays(site["lat"], site["lon"], east, north)
            row, col = source_pixel(site, lat, lon, ppd_x, ppd_y)
            return sample_bilinear(crop, row - crop_row0, col - crop_col0)

        datum = float(sample_elevation(np.array([0.0]), np.array([0.0]))[0])
        levels = []
        tiles = {}
        half = EXTENT_M / 2

        for lod, tile_size in enumerate(LEVEL_TILE_SIZES):
            count = int(round(EXTENT_M / tile_size))
            level_dir = out / f"lod{lod}"
            level_dir.mkdir(exist_ok=True)
            levels.append({
                "lod": lod,
                "tileSizeMeters": tile_size,
                "samples": SAMPLES,
                "count": count
            })
            print(f"[lod {lod}] {count}x{count} tiles, {tile_size:.0f} m each")
            for ty in range(count):
                min_n = -half + ty * tile_size
                north = np.linspace(min_n, min_n + tile_size, SAMPLES, dtype=np.float64)
                for tx in range(count):
                    min_e = -half + tx * tile_size
                    east = np.linspace(min_e, min_e + tile_size, SAMPLES, dtype=np.float64)
                    ee, nn = np.meshgrid(east, north)
                    h = sample_elevation(ee, nn).astype(np.float32)
                    finite = h[np.isfinite(h)]
                    if finite.size == 0:
                        continue
                    hmin = float(finite.min())
                    hmax = float(finite.max())
                    if hmax - hmin < 1e-5:
                        q = np.zeros(h.shape, dtype="<u2")
                    else:
                        q = np.clip(np.rint((h - hmin) / (hmax - hmin) * 65535.0), 0, 65535).astype("<u2")
                    relpath = f"lod{lod}/{tx}_{ty}.bin"
                    q.tofile(out / relpath)
                    tiles[f"{lod}/{tx}/{ty}"] = {
                        "path": relpath,
                        "minHeight": hmin,
                        "maxHeight": hmax
                    }

        native_resolution = (2 * math.pi * MOON_RADIUS_M / 360.0) / PPD
        manifest = {
            "version": 1,
            "id": site_id,
            "name": site["name"],
            "dataset": "SLDEM2015 512 ppd (LOLA + SELENE/Kaguya TC)",
            "sourceProduct": base,
            "referenceRadiusMeters": MOON_RADIUS_M,
            "nativeResolutionMeters": native_resolution,
            "center": {"lat": site["lat"], "lon": site["lon"]},
            "datumHeight": datum,
            "extentMeters": EXTENT_M,
            "levels": levels,
            "tiles": tiles,
            "attribution": "SLDEM2015: Barker et al. (2016), LOLA/LRO + SELENE Terrain Camera"
        }
        (out / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        print(f"[done] {site_id}: datum={datum:.2f} m, tiles={len(tiles)}, output={out}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--site", choices=[*SITES.keys(), "all"], required=True)
    parser.add_argument("--output", default=str(Path(__file__).resolve().parents[2] / "public" / "moon" / "regions"))
    parser.add_argument("--cache", default=str(Path(__file__).resolve().parent / "cache"))
    parser.add_argument("--no-download", action="store_true")
    args = parser.parse_args()

    out = Path(args.output).resolve()
    cache = Path(args.cache).resolve()
    out.mkdir(parents=True, exist_ok=True)
    cache.mkdir(parents=True, exist_ok=True)
    targets = list(SITES) if args.site == "all" else [args.site]
    for site_id in targets:
        build_one(site_id, out, cache, args.no_download)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise
