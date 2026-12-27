#!/usr/bin/env python3
"""Crop a NASA CGI Moon Kit / LROC global color map into a regional WebP.

Example:
  python tools/lunar-data/build_albedo.py --site apollo15 --source public/albedo/albedo.tif

Expected source layout:
- Global equirectangular color map
- 0° longitude centered horizontally, so image X spans -180°..+180°
- Y spans 90°N..90°S

For NASA 16-bit sRGB TIFF inputs, this tool preserves the source color relationship by
mapping uint16 0..65535 directly to uint8 0..255. It intentionally does NOT perform
per-region percentile stretching, which would alter color balance/exposure between sites.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image

MOON_RADIUS_M = 1_737_400.0

SITES = {
    "apollo15": (26.08, 3.66),
    "tycho": (-43.37, 348.68),
    "aristarchus": (23.70, 312.60),
    "copernicus": (9.62, 339.92),
}


def destination_arrays(lat0_deg, lon0_deg, east, north):
    """Convert local EN offsets (meters) around a site into lat/lon arrays."""
    dist = np.hypot(east, north)
    bearing = np.arctan2(east, north)
    delta = dist / MOON_RADIUS_M

    lat1 = math.radians(lat0_deg)
    lon1 = math.radians(lon0_deg % 360.0)

    lat2 = np.arcsin(
        math.sin(lat1) * np.cos(delta)
        + math.cos(lat1) * np.sin(delta) * np.cos(bearing)
    )

    lon2 = lon1 + np.arctan2(
        np.sin(bearing) * np.sin(delta) * math.cos(lat1),
        np.cos(delta) - math.sin(lat1) * np.sin(lat2),
    )

    return np.degrees(lat2), np.mod(np.degrees(lon2), 360.0)


def bilinear(img, row, col):
    """Vectorized bilinear sampling of HxWxC image data."""
    h, w, _c = img.shape

    row = np.clip(row, 0, h - 1.000001)
    col = np.clip(col, 0, w - 1.000001)

    r0 = np.floor(row).astype(np.int64)
    c0 = np.floor(col).astype(np.int64)
    r1 = np.minimum(r0 + 1, h - 1)
    c1 = np.minimum(c0 + 1, w - 1)

    tr = (row - r0)[..., None]
    tc = (col - c0)[..., None]

    a = img[r0, c0] * (1.0 - tc) + img[r0, c1] * tc
    b = img[r1, c0] * (1.0 - tc) + img[r1, c1] * tc
    return a * (1.0 - tr) + b * tr


def to_uint8_srgb(data: np.ndarray, dtype_name: str) -> np.ndarray:
    """Convert source raster RGB to uint8 while preserving global color relationships."""
    data = data.astype(np.float32, copy=False)

    if dtype_name == "uint8":
        return np.clip(data, 0.0, 255.0)

    if dtype_name == "uint16":
        # Preserve NASA 16-bit sRGB relationship exactly: 0..65535 -> 0..255.
        return np.clip(data * (255.0 / 65535.0), 0.0, 255.0)

    # Generic fallback for float / other integer formats.
    # Avoid percentile stretching so separate lunar regions remain color-consistent.
    finite = data[np.isfinite(data)]
    if finite.size == 0:
        return np.zeros_like(data, dtype=np.float32)

    minv = float(np.min(finite))
    maxv = float(np.max(finite))

    # Common float imagery convention: already normalized 0..1.
    if minv >= 0.0 and maxv <= 1.000001:
        return np.clip(data * 255.0, 0.0, 255.0)

    # If values already fit 8-bit range, keep them as-is.
    if minv >= 0.0 and maxv <= 255.000001:
        return np.clip(data, 0.0, 255.0)

    # Last-resort full-source linear normalization, still not per-region percentile stretching.
    if maxv <= minv:
        return np.zeros_like(data, dtype=np.float32)

    return np.clip((data - minv) / (maxv - minv) * 255.0, 0.0, 255.0)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", choices=SITES, required=True)
    ap.add_argument("--source", required=True)
    ap.add_argument("--size", type=int, default=2048)
    ap.add_argument(
        "--output-root",
        default=str(Path(__file__).resolve().parents[2] / "public" / "moon" / "regions"),
    )
    ap.add_argument("--quality", type=int, default=90)
    args = ap.parse_args()

    region = Path(args.output_root) / args.site
    manifest_path = region / "manifest.json"

    if not manifest_path.exists():
        raise SystemExit("Build DEM region first with build_site.py")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    extent = float(manifest["extentMeters"])
    lat0, lon0 = SITES[args.site]

    with rasterio.open(args.source) as src:
        bands = min(3, src.count)
        orig_dtype = src.dtypes[0]

        data = src.read(list(range(1, bands + 1))).transpose(1, 2, 0)
        if bands == 1:
            data = np.repeat(data, 3, axis=2)

        data = to_uint8_srgb(data, orig_dtype)

        n = args.size
        coords = np.linspace(-extent / 2.0, extent / 2.0, n, dtype=np.float64)
        east, north = np.meshgrid(coords, coords)

        lat, lon = destination_arrays(lat0, lon0, east, north)

        # NASA CGI Moon Kit map convention:
        # image center = 0° longitude, image X spans -180°..+180°.
        lon_signed = ((lon + 180.0) % 360.0) - 180.0

        col = ((lon_signed + 180.0) / 360.0) * src.width - 0.5
        row = ((90.0 - lat) / 180.0) * src.height - 0.5

        rgb = bilinear(data, row, col).astype(np.uint8)

        out = region / "albedo.webp"
        Image.fromarray(rgb, "RGB").save(
            out,
            "WEBP",
            quality=max(1, min(100, args.quality)),
            method=6,
        )

        manifest["albedo"] = {
            "path": "albedo.webp",
            "size": n,
            "source": Path(args.source).name,
            "sourceDtype": orig_dtype,
            "longitudeLayout": "-180..+180, 0deg centered",
            "colorHandling": "preserve source sRGB; no percentile stretch",
        }
        manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

        print(f"[done] {out}")
        print(f"[info] site={args.site} size={n} source={Path(args.source).name} dtype={orig_dtype}")


if __name__ == "__main__":
    main()
