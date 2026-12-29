/* The map at the top of a county's page and of a programme's: the county's land
   and its schools as dots, coloured as the app's own map colours them. One SVG in
   the page, drawn by the build: no script, no tiles, nothing to wait for. Build
   only: no script the browser gets imports it. */
import LAND from './county-land.json';
import { mercX, mercY } from './geo';
import { BINS, esc, fmt, inMean, meanOf } from './helpers';
import type { CountyRow } from './prerender';
import type { School } from './types';

export const W = 400, H = 300;
export interface MapDot { x: number; y: number; r: number; kind: 'points' | 'zero' | 'open' | 'none'; v: number | null; name: string; text: string }
export const landOf = (fylke: string) => (LAND as Record<string, { x: number; y: number; k: number; land: string; lakes: string }>)[fylke];

/** Where the schools stand in the county's drawing, and what colour each has: the
    mean of its thresholds in the page's newest year, as schoolPressure() reckons it. */
export function mapDots(fylke: string, rows: (Pick<CountyRow, 'raw' | 'cur'> & { school: School })[]): MapDot[] {
  const f = landOf(fylke), by = new Map<School, typeof rows>();
  for (const r of rows) if (r.school.lat) by.set(r.school, [...by.get(r.school) || [], r]);
  return [...by].map(([s, rs]) => {
    const nums = rs.map(r => r.raw).filter(inMean) as number[], v = meanOf(nums);
    const open = rs.some(r => r.raw === 'open' || (typeof r.raw === 'number' && r.raw > 0));
    const kind = v !== null ? 'points' : rs.some(r => r.raw === 0) ? 'zero' : open ? 'open' : 'none';
    return { x: (mercX(s.lon!) - f.x) * f.k, y: (mercY(s.lat!) - f.y) * f.k, r: 6, kind, v, name: s.name,
             text: v !== null ? fmt(v) : rs[0].cur } as MapDot;
  }).sort((a, b) => (a.v ?? 0) - (b.v ?? 0));     // the highest drawn last, over the rest
}
const short = (n: string) => n.replace(/ (videregående|vidaregåande) (skole|skule)$/, '');
/** The names there is room for, the highest threshold first: clear of every dot, of one another and of the edge a phone cuts. */
export function mapLabels(dots: MapDot[]): { x: number; y: number; end: boolean; text: string; v: string }[] {
  type R = [number, number, number, number];
  const hit = (a: R, b: R) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const taken: R[] = dots.map(d => [d.x - d.r - 1, d.y - d.r - 1, d.x + d.r + 1, d.y + d.r + 1]);
  const out: ReturnType<typeof mapLabels> = [];
  for (const d of [...dots].reverse()) {
    if (d.v === null || out.length >= 9) break;
    const text = short(d.name), w = (text.length * 6.5 + d.text.length * 7 + 6);
    if (text.length > 20) continue;
    for (const end of [false, true]) {
      const x0 = end ? d.x - d.r - 4 - w : d.x + d.r + 4, box: R = [x0 - 2, d.y - 9, x0 + w + 2, d.y + 9];
      if (box[0] < 8 || box[2] > W - 8 || box[1] < 28 || box[3] > H - 28 || taken.some(t => hit(t, box))) continue;
      taken.push(box); out.push({ x: end ? d.x - d.r - 4 : d.x + d.r + 4, y: d.y, end, text, v: d.text });
      break;
    }
  }
  return out;
}
const n1 = (v: number) => +v.toFixed(1);
export function countyMapSvg(fylke: string, dots: MapDot[]): string {
  const f = landOf(fylke);
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">`
    + `<g transform="scale(.1)"><path class="land" d="${f.land}"/>${f.lakes ? `<path class="lake" d="${f.lakes}"/>` : ''}</g>`
    + dots.map(d => `<circle class="${d.kind === 'points' ? 'b' + BINS.findIndex(b => d.v! < b.max) : d.kind}" cx="${n1(d.x)}" cy="${n1(d.y)}" r="${d.r}"><title>${esc(d.name)}: ${esc(d.text)}</title></circle>`).join('')
    + mapLabels(dots).map(l => `<text x="${n1(l.x)}" y="${n1(l.y + 4)}"${l.end ? ' text-anchor="end"' : ''}>${esc(l.text)} <tspan>${esc(l.v)}</tspan></text>`).join('')
    + '</svg>';
}
