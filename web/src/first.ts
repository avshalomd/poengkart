/* The page's first script. It is bundled on its own and written into the HTML
   (astro.config.mjs), so it runs in the first response, before any other file
   has been asked for: it lays the chrome out for this screen, slides the
   coastline under it and puts the schools on it, all from what the page
   already carries (prestill.ts). The app then draws the same thing over it.

   What a reader has saved or the address asks for can make that picture wrong
   — another language, their points, a county. Then it shows what is still
   true and leaves the rest to the app: html[data-still] says which. */
import './zoomrect';
import { drawCoast } from './coast';
import { Box, fitCamera, latOf, lngOf, mercX, mercY, TILE } from './geo';
import { cardCrowded, clusterLevel, framePad, layControls, phoneSheet } from './layout';
import type { StillData } from './prestill';

const html = document.documentElement, map = document.getElementById('map')!;
const store = (k: string) => { try { return localStorage.getItem(k); } catch (e) { return null; } };

const off = store('pk-lang') === 'en' || /^#(kart-)?en$/.test(location.hash) || /^\/en(\/|$)/.test(location.pathname) || /[?&#][fcls]=/.test(location.search + location.hash);
// the rådgiver view is laid out as the list is, for whoever has signed in here
const here = location.pathname === '/radgiver', known = !!store('pk-adv');
const adv = here || (known && store('pk-view') === 'adv'), list = adv || store('pk-view') === 'list';
document.body.classList.toggle('has-adv', here || known);
document.body.classList.toggle('view-adv', adv);
const part = store('pk-points') || store('pk-alllevels') === '1' || store('pk-showstale') === '1'
  || store('pk-showold') === '1' || store('pk-private') === '0';
if (off || part) html.dataset.still = off ? 'off' : 'part';
if (list) document.body.classList.add('view-list');
// a school's own page, where the sheet covers the panel: it shows its own points field
else if (document.body.classList.contains('side-open') && phoneSheet()) {
  document.body.classList.add('sheet-full');
}

const pane = map.querySelector('.pk-pane')!;
const still = document.getElementById('still-data');
const d: StillData | null = still && !list ? JSON.parse(still.textContent!) : null;
/** Lays the chrome out and frames the picture in the room it leaves. */
function place() {
  document.body.classList.remove('panel-folded');
  layControls();
  if (!list && cardCrowded()) document.body.classList.add('panel-folded');
  const W = map.clientWidth, H = map.clientHeight;
  const cam = d && W && H ? fitCamera(new Box(...d.home), W, H, framePad(), 18) : null;
  if (!d || !cam) return;
  const s = TILE * 2 ** cam.zoom;
  drawCoast(map.querySelector('.coast'), { getZoom: () => cam.zoom, getCenter: () => ({ lng: lngOf(cam.x), lat: latOf(cam.y) }) }, W, H);
  if (!off && !part) pane.innerHTML = (d.at[clusterLevel(cam.zoom)] || []).map(([lng, lat, dx, look, text]) => {
    const x = (mercX(lng) - cam.x) * s + W / 2 + dx, y = (mercY(lat) - cam.y) * s + H / 2;
    const [cls, css] = d.looks[look];
    return x < -40 || y < -40 || x > W + 40 || y > H + 40 ? ''
      : `<div class="${cls}" style="${css};transform:translate(-50%,-50%) translate(${x}px,${y}px)">${text}</div>`;
  }).join('');
}
// The cards are measured in the fallback font when the page's own has not come
// yet, and it makes the legend 2–6px taller. The picture is framed again then,
// unless the app has taken over, so that the app finds it where it puts it.
// Their size is what is watched, not document.fonts.ready: Safari says too late
// that a font is loading, and can bring it in between two readings here. But
// while the app's script is on its way Safari tells no observer of a new size,
// so the font itself is asked as well.
const cards = ['panel', 'legend'].map(id => document.getElementById(id)!);
const size = () => cards.map(c => c.getBoundingClientRect().height).join();
let was = '';
function frame() {
  for (let i = 0; i < 3 && size() !== was; i++) { was = size(); place(); }
}
frame();
if (window.ResizeObserver) {
  const ro = new ResizeObserver(() => { if (window.pkEarly) frame(); else ro.disconnect(); });
  for (const c of cards) ro.observe(c);
}
document.fonts?.load('1em "Instrument Sans"').then(() => { if (window.pkEarly) frame(); }, () => {});

// A press, a choice or a figure typed before the app is there is kept, and the
// app carries it out when it takes over (boot.ts replayEarly).
const early: NonNullable<Window['pkEarly']> = window.pkEarly = {
  fields: {}, click: null,
  off() { for (const t of types) removeEventListener(t, keep, true); delete window.pkEarly; },
};
const types = ['click', 'change', 'input'];
function keep(e: Event) {
  const el = e.target as HTMLInputElement;
  if (e.type !== 'click') early.fields[el.id] = { type: e.type, value: el.value };
  else {
    const b = el.closest('button, .pk-pane > *');
    if (!b) return;
    early.click = { el: b, x: (e as MouseEvent).clientX, y: (e as MouseEvent).clientY };
  }
  e.stopImmediatePropagation();
}
for (const t of types) addEventListener(t, keep, true);
