#!/usr/bin/env python3
import argparse, json
from pathlib import Path
import numpy as np

ap=argparse.ArgumentParser()
ap.add_argument('--site',required=True)
ap.add_argument('--root',default=str(Path(__file__).resolve().parents[2]/'public'/'moon'/'regions'))
a=ap.parse_args()
region=Path(a.root)/a.site
m=json.loads((region/'manifest.json').read_text())
print(f"site: {m['name']}")
print(f"center: {m['center']}")
print(f"datum: {m['datumHeight']:.3f} m")
print(f"dataset: {m['dataset']}")
print(f"extent: {m['extentMeters']/1000:.1f} km")
print(f"tiles: {len(m['tiles'])}")
for level in m['levels']:
    metas=[v for k,v in m['tiles'].items() if k.startswith(f"{level['lod']}/")]
    lo=min(x['minHeight'] for x in metas); hi=max(x['maxHeight'] for x in metas)
    total=sum((region/x['path']).stat().st_size for x in metas)
    print(f"LOD{level['lod']}: {level['count']}x{level['count']} tiles, {level['tileSizeMeters']:.0f}m, range {lo:.1f}..{hi:.1f} m, {total/1e6:.1f} MB")
    expected=level['samples']*level['samples']*2
    bad=[x['path'] for x in metas if (region/x['path']).stat().st_size!=expected]
    if bad: raise SystemExit(f"bad tile sizes: {bad[:5]}")
print('OK')
