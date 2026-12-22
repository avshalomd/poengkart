/* The picture the home page and every school's page carry: the panel and the
   legend with their words in, the coastline, and where the schools stand at
   each zoom a screen can open at. Nothing here draws anything of its own: the
   build runs the app's own functions against an emulated document (happy-dom)
   and keeps what they wrote, so the page cannot say anything the app would
   not. first.ts places it; test/node/prestill.test.ts and e2e/first.spec.ts
   hold the two together. Build only: no script the browser gets imports it. */
import { Window } from 'happy-dom';
import { renderChoices, renderPointsField } from './chance';
import { renderCatNote, renderLegend, renderPanel } from './chrome';
import { d } from './coast.json';
import { initHelpers, nameColours } from './helpers';
import { t } from './i18n';
import { addLocateControl, updateZoomAria } from './locate';
import { byEl, createMap, drawMarkers, homeBounds, placedNow } from './map';
import { renderSide } from './sidebar';
import { S } from './state';
import type { Dataset, Model, School } from './types';

/** lng, lat, sideways offset in px, its look, its text */
export type StillDot = [number, number, number, number, string];
export interface StillData {
  home: [number, number, number, number];
  /** the distinct class and style pairs */
  looks: [string, string][];
  at: Record<number, StillDot[]>;
}
export interface Still { panel: string; legend: string; map: string; controls: string; data: StillData }

/** The coastline as it stands in the page: the shell carries it. */
const COAST_SVG = `<svg class="coast" style="visibility:hidden" aria-hidden="true" preserveAspectRatio="none"><path d="${d}"/></svg>`;

// a 320px phone opens at zoom 2.9 and a 4K screen at 6.3
const ZOOMS = [2, 3, 4, 5, 6];

// The app on an emulated page, as a reader with nothing saved finds it. The
// window is made once; the globals the app reads are its own only while `fn`
// runs, which is synchronous, so no other page is built in between.
let win: any = null;
function onPage<T>(shell: string, data: Dataset, model: Model, priv: School[], fn: (page: Document) => T): T {
  const g = globalThis as any;
  if (!win) {
    win = new Window({ url: 'https://poengkart.no/', width: 1400, height: 900 });
    Object.defineProperty(win.navigator, 'geolocation', { value: {}, configurable: true });
    win.document.body.innerHTML = shell;
    // no layout here: a map wide enough to hold the country at every zoom
    for (const k of ['clientWidth', 'clientHeight']) Object.defineProperty(win.document.getElementById('map'), k, { value: 9000 });
  }
  const names = ['window', 'document', 'localStorage', 'matchMedia', 'getComputedStyle', 'innerWidth', 'innerHeight', 'navigator', 'location'];
  const before = names.map(n => Object.getOwnPropertyDescriptor(g, n)), was = { ...S };
  try {
    for (const n of names) Object.defineProperty(g, n, { value: n === 'window' ? win : typeof win[n] === 'function' ? win[n].bind(win) : win[n], configurable: true, writable: true });
    Object.assign(S, { DATA: data, MODEL: model, PRIV: priv, lang: 'no', mapCat: 'all', mapFylke: 'all', allLevels: false,
      showOld: false, showStale: false, showPrivate: true, myPoints: null, choices: [], current: null, view: 'map', map: null, loc: null, webgl: false, _newestByFylke: null });
    initHelpers();
    nameColours(true);
    return fn(win.document);
  } finally {
    nameColours(false);
    Object.assign(S, was);
    names.forEach((n, i) => { if (before[i]) Object.defineProperty(g, n, before[i]!); else delete g[n]; });
  }
}

let still: Still | null = null;
export function prestill(shell: string, data: Dataset, model: Model, priv: School[]): Still {
  return still ??= onPage(shell, data, model, priv, page => {
    S.HOME = homeBounds();
    createMap(); addLocateControl(); updateZoomAria();
    renderPanel(); renderLegend(); renderCatNote(); renderChoices();
    drawMarkers();
    const looks: [string, string][] = [], lookAt = new Map<string, number>(), at: StillData['at'] = {};
    for (const z of ZOOMS) {
      S.map!.jumpTo({ center: [15, 65], zoom: z });
      at[z] = placedNow().map(({ el, lngLat, dx }) => {
        // a dot's own words: an emulated style drops the colours it cannot compute
        const css = byEl.get(el)?.css() ?? `width:${el.style.width};height:${el.style.height}`, key = `${el.className}|${css}`;
        if (!lookAt.has(key)) lookAt.set(key, looks.push([el.className, css]) - 1);
        return [+lngLat[0].toFixed(5), +lngLat[1].toFixed(5), dx, lookAt.get(key)!, el.textContent!];
      });
    }
    const controls = page.querySelector('.maplibregl-control-container')!.outerHTML, { w, s, e, n } = S.HOME;
    return {
      panel: page.getElementById('panel')!.innerHTML, legend: page.getElementById('legend')!.innerHTML,
      map: `<div class="stillmap">${COAST_SVG}<div class="pk-pane" aria-hidden="true"></div></div>${controls}`, controls,
      data: { home: [w, s, e, n], looks, at },
    };
  });
}

/** The parts of a school's sheet the app draws straight into the page: the
    chart, the line on the chances and the points field. templates.ts writes the
    rest as text (prerender.ts fillShell). Without these the sheet's rows stood
    under the hero and dropped by a third of a screen as the app came. */
export const SHEET_PARTS = ['.chart-card', '#s-chance', '#s-pts'] as const;
export function stillSheet(shell: string, s: School, data: Dataset, model: Model, priv: School[]): Record<string, string> {
  return onPage(shell, data, model, priv, page => {
    S.current = s;
    page.getElementById('side')!.classList.add('open');
    renderSide(); renderPointsField();
    // «in the field above the map» is «in the field above» where the sheet
    // covers the map; only the screen knows which (first.ts)
    const here = page.querySelector('#s-chance.prompt > div'), year = model.schools[`${s.fylke}|${s.name}`]?.year;
    if (here) here.setAttribute('data-here', t('chancePromptHere', year));
    return Object.fromEntries(SHEET_PARTS.map(q => [q, page.querySelector(q)!.outerHTML]));
  });
}
