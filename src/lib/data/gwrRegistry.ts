import { base } from '$app/paths';
import type { LatLngBoundsExpression } from 'leaflet';

/**
 * Exact bounds extracted from QGIS export for Vietnam GWR rasters
 * [[South, West], [North, East]]
 */
export const GWR_RASTER_BOUNDS: LatLngBoundsExpression = [
  [8.569927810396463, 102.19234671221461],
  [23.36518053984499, 109.38785213801198]
];

/**
 * Returns the path to the static raster PNG for a given year and month.
 * 2026 SPEI (0.25° grid) is rendered into the same EPSG:3857 frame and colour
 * ramp by scripts/render_spei_rasters.py, so it shares GWR_RASTER_BOUNDS.
 */
export function getGwrRasterUrl(year: number, month: number): string {
  const mm = String(month).padStart(2, '0');
  if (year === 2026) return `${base}/rasters/spi2026/spei_${year}_${mm}.png`;
  return `${base}/rasters/gwr/gwr_spei_${year}_${mm}.png`;
}