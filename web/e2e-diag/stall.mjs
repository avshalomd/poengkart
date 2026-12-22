// a fresh WebKit each time: how long is the page's thread held, with the map engine and without it
import { webkit } from 'playwright';
const one = async (i, engine) => {
  const b = await webkit.launch(), p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  if (!engine) await p.route(/\/maplibre\/.*\.mjs$/, r => r.abort());
  await p.addInitScript(() => { const g = window.__g = []; let t = performance.now(); setInterval(() => { const n = performance.now(); if (n - t > 400) g.push([Math.round(t), Math.round(n - t)]); t = n; }, 20); });
  await p.goto('http://localhost:4173/akershus/asker'); 
  await p.waitForFunction(() => performance.getEntriesByName('pk:boot-done').length > 0);
  await p.waitForTimeout(12000);
  const r = await p.evaluate(() => { const c = document.createElement('canvas').getContext('webgl2'); const d = c?.getExtension('WEBGL_debug_renderer_info'); return { gaps: window.__g, marks: performance.getEntriesByType('mark').filter(m => m.name.startsWith('pk:')).map(m => m.name.slice(3) + '@' + Math.round(m.startTime)).join(' '), gl: c && (d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER)) }; });
  console.log(`STALL engine=${engine} ${i} gaps(start,ms)=${JSON.stringify(r.gaps)} ${r.marks} gl=${r.gl}`); await b.close();
};
for (let i = 0; i < 6; i++) { await Promise.all([one(i + 'a', true), one(i + 'b', true)]); await Promise.all([one(i + 'a', false), one(i + 'b', false)]); }
