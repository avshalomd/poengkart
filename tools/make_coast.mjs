// Draws the coastline the map opens on before its tiles are in
// (web/src/coast.json; web/src/stillmap.ts). Run by hand, once: the coast does
// not change. The land is Natural Earth's 1:50m (public domain), as packed by
// the npm package world-atlas; topojson-client unpacks it. Neither is a
// dependency of the site:
//
//   npm pack world-atlas@2 topojson-client@3 && tar xzf …   (one folder each)
//   node tools/make_coast.mjs <world-atlas>/land-50m.json <topojson-client>/dist/topojson-client.js
//
// The path is in Mercator units of 1/16384 of the world (a pixel at zoom 5),
// from the corner `x`,`y`, so one transform places it at any zoom.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [atlas, client] = process.argv.slice(2);
const topo = JSON.parse(readFileSync(atlas, 'utf8'));
const { feature } = createRequire(import.meta.url)(path.resolve(client));

const WORLD = 16384, BOX = [-14, 47, 46, 74];      // lon, lat: what an opening view can show
// pixels at zoom 5: what a point may be off by, in and around Norway and
// elsewhere, and the smallest island kept
const NEAR = 2, FAR = 7, MIN_AREA = 25;
const X = lon => (lon + 180) / 360 * WORLD;
const Y = lat => (0.5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI)) * WORLD;
const [x0, x1, y0, y1] = [X(BOX[0]), X(BOX[2]), Y(BOX[3]), Y(BOX[1])];

const NORWAY = [X(3), X(32), Y(71.5), Y(57.5)];
const tolerance = ([x, y]) => x > NORWAY[0] && x < NORWAY[1] && y > NORWAY[2] && y < NORWAY[3] ? NEAR : FAR;
// Russia crosses the date line; carried on past 180° it stays one shape
const unwrap = ring => {
  let by = 0;
  const out = ring.map(([lon, lat], i) => {
    if (i) { const step = lon - ring[i - 1][0]; if (step > 180) by -= 360; else if (step < -180) by += 360; }
    return [lon + by, lat];
  });
  const off = 360 * Math.round(out.reduce((a, p) => a + p[0], 0) / out.length / 360);
  return out.map(([lon, lat]) => [lon - off, lat]);
};

// Sutherland-Hodgman against the box
const clip = ring => [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]].reduce((pts, [i, at, s]) => {
  const out = [], inside = p => (p[i] - at) * s >= 0;
  pts.forEach((p, k) => {
    const q = pts[(k + pts.length - 1) % pts.length];
    if (inside(p) !== inside(q)) {
      const f = (at - q[i]) / (p[i] - q[i]);
      out.push([q[0] + f * (p[0] - q[0]), q[1] + f * (p[1] - q[1])]);
    }
    if (inside(p)) out.push(p);
  });
  return out;
}, ring);
const area = r => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
// Douglas-Peucker
const simplify = pts => {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const d = len ? Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len : Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (d / tolerance(p) > far) { far = d / tolerance(p); at = i; }
  }
  return far <= 1 ? [a, b] : [...simplify(pts.slice(0, at + 1)).slice(0, -1), ...simplify(pts.slice(at))];
};

const land = feature(topo, topo.objects.land);
const polys = (land.features || [land]).flatMap(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);
let d = '';
for (const [outer] of polys) {
  const ring = clip(unwrap(outer).map(([lon, lat]) => [X(lon), Y(Math.max(-85, Math.min(85, lat)))]));
  if (ring.length < 4 || area(ring) < MIN_AREA) continue;
  const mid = ring.length >> 1;             // a closed ring in two halves: its ends must not coincide
  const pts = [...simplify(ring.slice(0, mid + 1)).slice(0, -1), ...simplify([...ring.slice(mid), ring[0]]).slice(0, -1)]
    .map(p => [Math.round(p[0] - x0), Math.round(p[1] - y0)]);
  let [px, py] = pts[0];
  d += `M${px} ${py}l`;
  d += pts.slice(1).map(([x, y]) => { const s = `${x - px} ${y - py}`; px = x; py = y; return s; }).join(' ').replace(/ -/g, '-') + 'z';
}
const out = { x: +x0.toFixed(2), y: +y0.toFixed(2), w: Math.ceil(x1 - x0), h: Math.ceil(y1 - y0), world: WORLD, d };
writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../web/src/coast.json'), JSON.stringify(out) + '\n');
console.log(`coast.json: ${d.length} characters`);
