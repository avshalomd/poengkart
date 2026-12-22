/* The coastline of the still map: one SVG path in Mercator units, made by
   tools/make_coast.mjs from Natural Earth (public domain). The page carries the
   path; the scripts need only where it lies, so they import that much. */
import { world, x, y } from './coast.json';
import { mercX, mercY, TILE } from './geo';

/** Show the part of the coastline a map is showing. Past the zoom it was
    simplified for, an islet would be a triangle: nothing is drawn there. */
export function drawCoast(svg: Element | null, m: { getCenter(): { lng: number; lat: number }; getZoom(): number }, W: number, H: number) {
  if (!svg) return;
  const c = m.getCenter(), z = m.getZoom(), k = world / (TILE * 2 ** z);
  svg.setAttribute('viewBox', [mercX(c.lng) * world - x - W * k / 2, mercY(c.lat) * world - y - H * k / 2, W * k, H * k]
    .map(v => +v.toFixed(2)).join(' '));
  (svg as SVGElement).style.visibility = z > 9 ? 'hidden' : '';
}
