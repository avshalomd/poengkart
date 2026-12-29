// Draws the land under the county pages' maps (web/src/county-land.json;
// web/src/countymap.ts). Run by hand, when a county gets a school outside the
// ground drawn for it (test/node/countymap.test.ts says so). The land and the
// lakes are Natural Earth's 1:10m (public domain), as GeoJSON:
//
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/
//     ne_10m_land, ne_10m_minor_islands, ne_10m_lakes, ne_10m_lakes_europe (.geojson)
//   node tools/make_county_land.mjs <the folder they are in>
//
// Every county has a frame of its own: `x`,`y` is its corner and `k` its scale,
// from the Mercator square to a drawing of 400 by 300; the paths are in
// tenths of its units.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// the county's schools inside the padding: more of it above and below, where a phone's map is cut (page.css)
const W = 400, H = 300, PAD = { x: 34, y: 46 }, dir = process.argv[2];
const frameOf = pts => {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min((W - 2 * PAD.x) / (x1 - x0 || 1e-9), (H - 2 * PAD.y) / (y1 - y0 || 1e-9));
  return { k, x: (x0 + x1) / 2 - W / 2 / k, y: (y0 + y1) / 2 - H / 2 / k };
};
const mercX = lon => (lon + 180) / 360;
const mercY = lat => 0.5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI);
const read = f => JSON.parse(readFileSync(path.join(dir, f + '.geojson'), 'utf8')).features
  .flatMap(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);
const land = [...read('ne_10m_land'), ...read('ne_10m_minor_islands')], lakes = [...read('ne_10m_lakes'), ...read('ne_10m_lakes_europe')];
const { schools } = JSON.parse(readFileSync(new URL('../web/public/data/schools.json', import.meta.url), 'utf8'));

// Sutherland-Hodgman against the frame, a little outside it
const M = 6, clip = ring => [[0, -M, 1], [0, W + M, -1], [1, -M, 1], [1, H + M, -1]].reduce((pts, [i, at, s]) => {
  const out = [], inside = p => (p[i] - at) * s >= 0;
  pts.forEach((p, n) => {
    const q = pts[(n + pts.length - 1) % pts.length];
    if (inside(p) !== inside(q)) { const f = (at - q[i]) / (p[i] - q[i]); out.push([q[0] + f * (p[0] - q[0]), q[1] + f * (p[1] - q[1])]); }
    if (inside(p)) out.push(p);
  });
  return out;
}, ring);
const area = r => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
const simplify = (pts, tol) => {           // Douglas-Peucker
  if (pts.length < 3) return pts;
  const a = pts[0], b = pts[pts.length - 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], d = len ? Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len : Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (d > far) { far = d; at = i; }
  }
  return far <= tol ? [a, b] : [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)];
};
// a town's frame (Oslo) shows more than 1:10m holds: its corners are cut twice, or the fjord is a cog
const round = pts => pts.flatMap((p, i) => { const q = pts[(i + 1) % pts.length]; return [[.75, .25], [.25, .75]].map(([a, b]) => [a * p[0] + b * q[0], a * p[1] + b * q[1]]); });
const draw = (polys, f, least) => {
  let d = '';
  for (const [outer] of polys) {
    const ring = clip(outer.map(([lon, lat]) => [(mercX(lon) - f.x) * f.k, (mercY(Math.max(-85, Math.min(85, lat))) - f.y) * f.k]));
    if (ring.length < 4 || area(ring) < least) continue;
    const mid = ring.length >> 1;
    let pts = [...simplify(ring.slice(0, mid + 1), .6).slice(0, -1), ...simplify([...ring.slice(mid), ring[0]], .6).slice(0, -1)];
    if (f.k > 2e5) pts = round(round(pts));
    pts = pts.map(p => p.map(v => Math.round(v * 10)));
    if (pts.length < 3) continue;
    let [px, py] = pts[0];
    d += `M${px} ${py}l` + pts.slice(1).map(([x, y]) => { const s = `${x - px} ${y - py}`; px = x; py = y; return s; }).join(' ').replace(/ -/g, '-') + 'z';
  }
  return d;
};
const out = {};
for (const fylke of [...new Set(schools.map(s => s.fylke))].sort((a, b) => a.localeCompare(b, 'nb'))) {
  const f = frameOf(schools.filter(s => s.fylke === fylke && s.lat).map(s => [mercX(s.lon), mercY(s.lat)]));
  out[fylke] = { x: +f.x.toFixed(7), y: +f.y.toFixed(7), k: +f.k.toFixed(1), land: draw(land, f, 1.5), lakes: draw(lakes, f, 5) };
}
writeFileSync(new URL('../web/src/county-land.json', import.meta.url), JSON.stringify(out, null, 0).replace(/},"/g, '},\n"') + '\n');
console.log(Object.entries(out).map(([k, v]) => `${k} ${v.land.length + v.lakes.length}`).join('\n'));
