"""Render SPEI GeoTIFFs (EPSG:4326) to coloured PNG overlays for the web map.

Output PNGs use the same EPSG:3857 frame as the existing GWR SPEI overlays
(static/rasters/gwr/*.png, bounds = GWR_RASTER_BOUNDS in src/lib/data/gwrRegistry.ts),
upsampled 4x so cell edges stay crisp, with nearest-neighbour sampling.

Colour ramp: 5-stop linear ramp clamped to [-2, +2], recovered from the existing
GWR SPEI PNGs (sampled against LISA point predictions):
    -2 (199,6,5) red  ->  -1 (248,129,33) orange  ->  0 (164,252,61) lime
    -> +1 (41,185,233) cyan  ->  +2 (10,1,238) blue
NoData is transparent.

Usage: python scripts/render_spei_rasters.py static/rasters/spi2026
"""
import glob
import math
import os
import re
import sys

import numpy as np
import rasterio
from PIL import Image

# EPSG:3857 frame of the existing GWR overlays (origin x, pixel w, origin y, pixel h)
X0, PX, Y0, PY = 1.1375999998973401e07, 9.1022727272727279e03, 2.6762411936979173e06, -9.0455999219733221e03
W, H = 88, 190
UPSAMPLE = 4

STOPS = np.array([-2.0, -1.0, 0.0, 1.0, 2.0])
COLOURS = np.array([[199, 6, 5], [248, 129, 33], [164, 252, 61], [41, 185, 233], [10, 1, 238]], float)
R = 6378137.0


def colourise(v):
    v = np.clip(v, STOPS[0], STOPS[-1])
    return np.stack([np.interp(v, STOPS, COLOURS[:, i]) for i in range(3)], -1).round().astype(np.uint8)


def render(tif, png):
    with rasterio.open(tif) as src:
        a = src.read(1).astype(float)
        nodata = src.nodata
        t = src.transform  # affine: lon = c*x + a, lat = f + e*y
    w, h = W * UPSAMPLE, H * UPSAMPLE
    xs = X0 + (np.arange(w) + 0.5) * PX / UPSAMPLE
    ys = Y0 + (np.arange(h) + 0.5) * PY / UPSAMPLE
    lon = np.degrees(xs / R)
    lat = np.degrees(2 * np.arctan(np.exp(ys / R)) - math.pi / 2)
    col = np.floor((lon - t.c) / t.a).astype(int)
    row = np.floor((lat - t.f) / t.e).astype(int)
    cc, rr = np.meshgrid(col, row)
    inside = (rr >= 0) & (rr < a.shape[0]) & (cc >= 0) & (cc < a.shape[1])
    vals = np.full((h, w), np.nan)
    vals[inside] = a[rr[inside], cc[inside]]
    valid = np.isfinite(vals)
    if nodata is not None:
        valid &= vals != nodata
    rgba = np.zeros((h, w, 4), np.uint8)
    rgba[valid, :3] = colourise(vals[valid])
    rgba[valid, 3] = 255
    Image.fromarray(rgba).save(png, optimize=True)


if __name__ == '__main__':
    folder = sys.argv[1] if len(sys.argv) > 1 else 'static/rasters/spi2026'
    for tif in sorted(glob.glob(os.path.join(folder, 'SPEI_*.tif'))):
        y, m = re.search(r'(\d{4})_(\d{2})', os.path.basename(tif)).groups()
        out = os.path.join(folder, f'spei_{y}_{m}.png')
        render(tif, out)
        print('wrote', out)
