// The built site plus a stand-in for /api/radgiver. Nothing leaves the machine.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const base = path.dirname(fileURLToPath(import.meta.url)); let root = path.join(base, '../web/dist'), port = +(process.argv[2] || 4300);
const T = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json', xml: 'application/xml', txt: 'text/plain; charset=utf-8', ico: 'image/x-icon', jpg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', pbf: 'application/x-protobuf' };
const TALKS = [['Omvalg i Rogaland', 0], ['Fortrinnsrett, frist og dokumentasjon for elever med vedtak', 1], ['Klasse 10B, trygge ønsker', 4]].map(([title, d], i) => ({ id: `bbbbbbbb-${i}`, title, q: '', at: new Date(Date.now() - d * 864e5).toISOString() }));
const line = { kind: 'line', title: 'Studiespesialisering i Oslo', y: 'Poenggrense', mark: { at: 47, name: 'Elev A' }, series: ['Foss', 'Ullern'].map((name, i) => ({ name, points: [2023, 2024, 2025, 2026].map((x, j) => [x, i && j === 1 ? null : 48 + i * 3 - j]) })) };
const bar = { kind: 'bar', title: 'Sjanse for plass', y: 'Sjanse i prosent', series: [{ name: '', points: [['Sam Eyde videregående skole', 93], ['Foss', 12], ['Ullern', 45]] }] };
const TXT = 'Med 42 poeng er det **trygt** på to av skolene:\n\n| Skole | Program | Grense 2026 | Sjanse |\n|---|---|---|---|\n| [Asker](/akershus/asker) | Studiespesialisering | 41,2 | 45 % |\n| [Nadderud](/akershus/nadderud) | Studiespesialisering | 47,9 | 8 % |\n\n- Fristen er 1. mars\n- Omvalg er mulig fram til juli\n\nSe [forskriften](https://lovdata.no/forskrift).';
const ans = ch => [{ t: 'talk', id: 'aaaaaaaa-1', title: 'En elev' }, { t: 'step', name: 'find_programmes' }, { t: 'what', d: 'studiespesialisering, Asker' }, { t: 'ran' }, { t: 'title', d: 'Studiespesialisering i Asker' }, ...(ch ? [line, bar].map(chart => ({ t: 'action', action: { type: 'chart', chart } })) : []), { t: 'text', d: TXT }, { t: 'done', full: false }, { t: 'used', d: .01 }].map(e => JSON.stringify(e)).join('\n') + '\n';
const person = (email, x) => ({ email, invited: '2026-12-27', credit: 5, mon: .25, admin: false, can: true, ...x });
let mode = 'in';
// SELF=1: every page asks for its next step, so a phone's own browser can be led without a driver
const AGENT = `<script>(async () => { const F = Object.getPrototypeOf(async function () {}).constructor; const me = Math.random(); for (let k = 0; ; k = 1) { let j; try { j = await (await fetch('/__next?' + (k ? '' : 'new'))).json(); } catch { await new Promise(r => setTimeout(r, 300)); continue; } if (!j.id) continue; let v, e; try { v = await new F(j.code)(); } catch (x) { e = String(x); } await fetch('/__did', { method: 'POST', body: JSON.stringify({ id: j.id, v, e }) }).catch(() => {}); } })()</script>`;
let seq = 0, todo = [], hang = null, fresh = []; const open = new Map();
const feed = () => { if (hang && todo.length) { const h = hang; hang = null; h.end(JSON.stringify(todo.shift())); } };
let gl = 'plain'; export const variant = (dist, v) => { root = path.join(base, dist); gl = v; };
const HEAD = () => gl === 'nogl' ? `<script>{ const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a); }; }</script>` : '';
export const ask = (code, ms = 45000) => new Promise((ok, no) => { const id = ++seq, t = setTimeout(() => { open.delete(id); no(Error('no answer')); }, ms); open.set(id, r => { clearTimeout(t); r.e ? no(Error(r.e)) : ok(r.v); }); todo.push({ id, code }); feed(); });
export const waitNew = () => new Promise(r => fresh.push(r));
http.createServer((q, s) => {
  const u = new URL(q.url, 'http://x'); let p = decodeURIComponent(u.pathname);
  if (p.startsWith('/__mode/')) { mode = p.slice(8); return s.end(mode); }
  if (p === '/__blank') { s.setHeader('content-type', 'text/html'); return s.end('<!doctype html><meta name=viewport content="width=device-width"><p>ready' + AGENT); }
  if (p === '/__next') { if (u.search === '?new') { todo = []; fresh.splice(0).forEach(f => f()); } if (hang) hang.end('{}'); hang = s; setTimeout(() => { if (hang === s) { hang = null; s.end('{}'); } }, 20000); return feed(); }
  if (p === '/__did') { let t = ''; q.on('data', d => t += d); return q.on('end', () => { const r = JSON.parse(t); open.get(r.id)?.(r); open.delete(r.id); s.end(); }); }
  if (q.method === 'POST') { let t = ''; q.on('data', d => t += d); return q.on('end', () => {
    if (p !== '/api/radgiver') return s.end('{}');
    let b = {}; try { b = JSON.parse(t); } catch {}
    const me = mode === 'in' ? { in: true, email: 'kari@skole.no', name: 'Kari', role: 'radgiver', work: 'Skolen', joined: true, admin: true, owner: true } : { in: false };
    if (b.do === 'chat') { s.setHeader('content-type', 'application/x-ndjson'); return s.end(ans(/graf|chart/i.test(t))); }
    if (b.do === 'verify') mode = 'in';
    s.setHeader('content-type', 'application/json');
    s.end(JSON.stringify(b.do === 'me' ? me : b.do === 'verify' ? { in: true, email: 'kari@skole.no', name: 'Kari', role: 'radgiver', work: 'Skolen', joined: true, admin: true, owner: true } : b.do === 'talks' ? { talks: TALKS } : b.do === 'open' ? { ...TALKS[0], full: false, turns: [{ ask: 'Hvem kan velge om i Rogaland etter første inntak?', text: TXT, steps: [], done: true }] } : b.do === 'members' || b.do === 'invite' ? { sent: true, members: [person('ola.nordmann@stavanger.kommune.no', { admin: true }), person('kari@skole.no')], month: 1, cap: 50, usual: 5 } : { ok: true })); }); }
  let f = path.join(root, p === '/' ? 'index.html' : p); if (!f.startsWith(root)) f = root;
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = f.replace(/\/$/, '') + '.html';
  let code = 200; if (!fs.existsSync(f)) { f = path.join(root, '404.html'); code = 404; }
  if (process.env.SELF && f.endsWith('.html')) { s.writeHead(code, { 'content-type': T.html }); return s.end(fs.readFileSync(f, 'utf8').replace('<head>', '<head>' + HEAD()) + AGENT); }
  if (gl === 'hang' && p.startsWith('/maplibre/')) return;   // the map engine never comes: the still map stays
  s.writeHead(code, { 'content-type': T[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
}).listen(port, '0.0.0.0', () => console.log('up', port));
