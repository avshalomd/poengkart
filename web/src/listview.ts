import { bucketOf, chanceMode, chanceOf, isChosen, openChance, pct, pctS, predFor, schoolChance, toggleChoice } from "./chance";
import { startEngine } from "./boot";
import { forecastYears, levelChip, liftMapControls, switchLevels } from "./chrome";
import { byNorwegian, esc, fmt, fmtAvg, guideMark, HELD_OUT, isVg1, levelScope, meanStep, newestYear, partitionPrograms, progName, round1, schoolPressure, shownPrograms, soft, X_ICON, zeroIsFill, zeroLabel } from "./helpers";
import { CATS, t } from "./i18n";
import { locHelpKind, toast } from "./locate";
import { drawMarkers, fitVisible, foldIfCrowded, goTo, mapZoom, reframe, resizeMap, visibleSchools } from "./map";
import { distOf, fmtKm, placeLabel, saveNear } from "./places";
import { schoolUrl, syncUrl } from './router';
import { EASE, play, still } from "./motion";
import { listLayout, openSide, renderSide, sideTrap } from "./sidebar";
import { S } from './state';
import { PICK_FACE } from "./templates";
import { bindTitleTips, hideTip, say, showTip } from "./tips";
import type { CellValue, Place, Program, School } from './types';

const PIN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"' +
  ' stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/>' +
  '<circle cx="12" cy="10" r="2.3"/></svg>';

// the row opens the school: said before the pointer is on it
const GO_ICON = '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>';

/* ================= the rådgiver view's door ================= */
/** Is this address or this browser's last visit the rådgiver view? Its address
    becomes the map's own: like the list, the view is a preference. The third
    tab is there for those who came by that address or have signed in here. */
export function advisorAddress(): boolean {
  let known = false, last = false;
  try { known = !!localStorage.getItem('pk-adv'); last = localStorage.getItem('pk-view') === 'adv'; } catch (e) {}
  const here = /^\/radgiver\/?$/.test(location.pathname);
  document.body.classList.toggle('has-adv', here || known);
  if (here) {
    // the invitation carries the address it went to, after the #
    try {
      const e = /^#e=(.+)$/.exec(location.hash);
      if (e) sessionStorage.setItem('pk-adv-e', decodeURIComponent(e[1]));
      history.replaceState(history.state, '', '/' + location.search);
    } catch (e) {}
  }
  return here || (known && last);
}

/** The way in from the settings, for an invited reader who did not come by the
    mail: the third tab comes with the view, and stays if they sign in. */
export function openAdvisor() {
  document.body.classList.add('has-adv');
  setView('adv');
}

/* ================= list view ================= */
let listAt = 0;
export function setView(v) {
  if (v !== 'map' && v !== 'list' && v !== 'adv') return;
  if (v === 'map' && !S.map && S.DATA) return;  // the map view cannot be entered without a map
  if (v !== 'map' && !S.DATA) return;      // the toggle is live before the fetch lands
  const moved = viewShown && S.view !== v, from = S.view;
  // Rådgiver is a page one window high, and the browser takes the list's scroll place for it
  if (from === 'list' && v === 'adv') listAt = document.getElementById('app')!.scrollTop;
  S.view = v;
  // the view the app opens in is not a switch: the pill starts where it is
  const over = document.querySelector('#view-toggle .over') as HTMLElement;
  if (!viewShown && over) over.style.transition = 'none';
  // the rådgiver view is laid out as the list is: the controls beside a page or above it
  document.body.classList.toggle('view-list', v !== 'map');
  document.body.classList.toggle('view-adv', v === 'adv');
  document.getElementById('advisor')!.hidden = v !== 'adv';
  document.getElementById('listview')!.hidden = v !== 'list';
  if (!viewShown && over) { void over.offsetWidth; over.style.transition = ''; }
  viewShown = true;
  for (const [id, name] of [['view-map', 'map'], ['view-list', 'list'], ['view-adv', 'adv']]) {
    const b = document.getElementById(id);
    b!.classList.toggle('on', S.view === name);
    b!.setAttribute('aria-pressed', String(S.view === name));
  }
  try { localStorage.setItem('pk-view', v); } catch (e) {}
  listLayout();
  sideTrap(document.body.classList.contains('side-open'));   // the two views cover differently
  if (v === 'list') { renderListView(); if (from === 'adv') document.getElementById('app')!.scrollTop = listAt; }
  else if (v === 'adv') void import('./radgiver').then(m => m.showAdvisor());
  else if (S.map) {
    drawMarkers();                       // list mode skipped every marker rebuild
    resizeMap();
    liftMapControls();
    foldIfCrowded();
    if (S.refitPending) { S.refitPending = false; fitVisible(false); } else reframe(false);
    if (moved) void startEngine();            // the app opened in the list: the map's engine is wanted now
  }
  if (moved) { hideTip(); pushView(v); syncUrl(); }
}
// The view comes in from the side the pill went to — the list from the right,
// the map from the left — 10% of the way, as it fades in. With less motion
// asked for it only fades.
let viewShown = false, viewAnim: Animation[] = [];
function pushView(v) {
  viewAnim.forEach(a => a.cancel());
  const el = document.getElementById({ map: 'map', list: 'listview', adv: 'advisor' }[v as string]!), from = v === 'map' ? -10 : 10;
  const x = still() ? [] : [
    play(el, [{ transform: `translateX(${from}%)` }, { transform: 'none' }], { duration: 260, easing: EASE.out })];
  viewAnim = [...x, play(el, [{ opacity: 0 }, { opacity: 1 }], { duration: still() ? 200 : 220, easing: still() ? 'ease' : EASE.out })]
    .filter(Boolean) as Animation[];
}
const stepFor = (s, cat) => {
  const base = shownPrograms(s);
  return meanStep(cat === 'all' ? base : base.filter(p => p.category === cat));
};
export function deltaFor(s, cat, yr, st = stepFor(s, cat)) {
  return st.latest === yr ? st.d : null;
}
// the years the change is withheld for, because their means are not over the
// same programme areas; null when a change is shown or there is no step at all
export function deltaMixed(s, cat, yr, st = stepFor(s, cat)) {
  return st.latest === yr && st.step !== null && !st.same ? [st.prev, st.latest] : null;
}
const BAND_RANK = { likely: 2, possible: 1, unlikely: 0 };
// the direction a column opens in: names and distance up, figures down
const ASC = new Set(['name', 'dist']);
export function sortList(key) {
  const fromHeader = !!document.activeElement?.closest?.('#listview th');
  S.listSort = S.listSort.key === key
    ? { key, dir: -S.listSort.dir }
    : { key, dir: ASC.has(key) ? 1 : -1 };
  renderListView();
  syncUrl();
  // the heads stay in sight over a long list: sorted from there, it starts again from its top
  const host = document.querySelector('#listview .tblwrap'), app = document.getElementById('app');
  if (host && app && app.scrollTop) app.scrollTop += Math.min(0, host.getBoundingClientRect().top);
  // the table was rebuilt under the pressed header; keep the reader on it
  if (fromHeader) (document.querySelector(`#listview th.col-${key} button`) as any)?.focus({ preventScroll: true });
}
/* A place to measure from: a kommune or post town picked in the search, or
   the reader's own position. The list gains a distance column and sorts by it;
   the map flies there. Kept in this browser (places.ts saveNear), never sent. */
export function setNear(p: Place | null) {
  // «Der jeg er nå» arrives with no name and no position, and asks for one. The answer
  // is of the same kind, so it must not be asked again: that never set the
  // place, and put a new location request in the queue for as long as the page
  // was open.
  if (p && p.kind === 'me' && !p.name) {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(pos => {
      setNear({ name: t('nearMeName'), kind: 'me', lat: pos.coords.latitude, lon: pos.coords.longitude });
    }, err => {
      if (err && err.code === 1) toast(t('locDenied') + ' ' + t('locHow', ...locHelpKind()), 12000);
      else toast(t('locFail'));
    }, { timeout: 10000, maximumAge: 60000 });
    return;
  }
  S.near = p ? { name: p.name, kind: p.kind, lat: p.lat, lon: p.lon } : null;
  saveNear();
  if (S.near) S.listSort = { key: 'dist', dir: 1 };
  else if (S.listSort.key === 'dist') S.listSort = { key: 'value', dir: -1 };
  if (S.view === 'list') renderListView();
  else if (S.near && S.map) {
    goTo(S.near.lon, S.near.lat, Math.max(mapZoom(), 9.5));
  }
  syncUrl();
  say(S.near ? t('nearSet', S.near.name) : t('nearCleared'));
}
export function setListMode(m) {
  if (m !== 'schools' && m !== 'areas') return;
  const held = !!document.activeElement?.closest('.lmode');
  S.listMode = m;
  try { localStorage.setItem('pk-listmode', m); } catch (e) {}
  // programme areas are there to be ranked by chance; a place picked first
  // keeps its distance order
  if (m === 'areas' && chanceMode() && !S.near) S.listSort = { key: 'chance', dir: -1 };
  renderListView();
  syncUrl();
  if (held) (document.querySelector(`#listview .lmode button[data-m="${m}"]`) as any)?.focus({ preventScroll: true });
}
// One row per programme area, across the schools the filters leave: what is
// open to 33 points near Voss, on one screen. The areas are the ones the
// school's own sheet lists under the lens, less fortrinnsrett-only rows and
// discontinued ones, which no application can name.
const docOnly = (s: School): boolean => {
  const scope = levelScope(s.programs).filter(p => S.mapCat === 'all' || p.category === S.mapCat);
  const y = newestYear(scope), cells = scope.map(p => p.values[y as string]).filter(v => v !== undefined);
  return cells.includes('D') && cells.every(v => v === 'D' || v === 'F' || v === 'U');
};
type AreaRow = { s: School; p: Program; si: number; lv: CellValue | null; yr: string | null;
                 m: number | null; c: number | null; open: boolean; dist: number | null };
export function areaRows(): AreaRow[] {
  const out: AreaRow[] = [];
  const at = new Map(S.DATA!.schools.map((s, i) => [s, i]));
  for (const s of visibleSchools()) {
    const base = shownPrograms(s);
    const { regular } = partitionPrograms(S.mapCat === 'all' ? base : base.filter(p => p.category === S.mapCat));
    const si = at.get(s)!, dist = distOf(s);
    for (const p of regular) {
      const ys = Object.keys(p.values).sort();
      const newest = p.values[ys[ys.length - 1]];
      if (newest === 'U' || newest === 'F') continue;
      let yr: string | null = null, lv: CellValue | null = null;
      for (let i = ys.length - 1; i >= 0; i--) if (p.values[ys[i]] !== 'F') { yr = ys[i]; lv = p.values[ys[i]]; break; }
      const pr = predFor(s, p);
      const oc = pr || !chanceMode() ? null : openChance(s, p, S.myPoints!);
      out.push({ s, p, si, lv, yr, m: pr ? pr.m : null, dist, open: oc !== null,
                 c: chanceMode() ? (pr ? chanceOf(pr, S.myPoints) : oc) : null });
    }
  }
  return out;
}
export const listed = (names: string[]) => names.length < 2 ? names.join() : names.slice(0, -1).join(', ') + t('listAnd') + names[names.length - 1];
export function renderListView() {
  const host = document.getElementById('listview');
  const chance = chanceMode();
  const allF = S.mapFylke === 'all';
  const areas = S.listMode === 'areas';
  // a sort key can outlive its column (points cleared, county picked, the
  // place let go, the other row kind)
  const k0 = S.listSort.key;
  if ((k0 === 'chance' && !chance) || (k0 === 'dist' && !S.near)
      || (k0 === 'delta' && areas) || (k0 === 'fc' && !areas)) {
    S.listSort = { key: 'value', dir: -1 };
  }
  const nil = x => x === null || x === undefined;
  const byName = (a, b) => byNorwegian(a.s.name, b.s.name);
  const k = S.listSort.key, dir = S.listSort.dir;
  // `tie` is a function: most pairs differ in the figure and never need it
  const cmpNum = (va, vb, tie: () => number) => nil(va) && nil(vb) ? tie() : nil(va) ? 1 : nil(vb) ? -1 : (va - vb) * dir || tie();
  let rows: any[];
  if (areas) {
    rows = areaRows();
    const pname = (a, b) => byNorwegian(progName(a.p), progName(b.p)) || byNorwegian(a.p.level, b.p.level);
    const num = r => typeof r.lv === 'number' ? r.lv : null;
    rows.sort((a, b) => {
      const tie = () => (a.s === b.s ? 0 : byName(a, b)) || pname(a, b);
      if (k === 'name') return tie() * dir;
      if (k === 'dist') return cmpNum(a.dist, b.dist, tie);
      if (k === 'fc') return cmpNum(a.m, b.m, tie);
      if (k === 'chance') return cmpNum(a.c, b.c, tie);
      return cmpNum(num(a), num(b), tie);
    });
  } else {
    rows = visibleSchools().map(s => {
      const pr = schoolPressure(s, S.mapCat);
      const v = pr.kind === 'points' ? pr.v : null;
      const sc = chance ? schoolChance(s, S.mapCat, S.myPoints) : null;
      const st = pr.kind === 'points' ? stepFor(s, S.mapCat) : undefined;
      return { s, pr, v, delta: st ? deltaFor(s, S.mapCat, pr.year, st) : null,
               mixed: st ? deltaMixed(s, S.mapCat, pr.year, st) : null,
               sc, best: sc ? sc.best : null, dist: distOf(s) };
    });
    rows.sort((a, b) => {
      if (k === 'name') return byName(a, b) * dir;
      if (k === 'dist') return cmpNum(a.dist, b.dist, () => byName(a, b));
      const va = k === 'value' ? a.v : k === 'delta' ? a.delta : a.best;
      const vb = k === 'value' ? b.v : k === 'delta' ? b.delta : b.best;
      if (nil(va) && nil(vb)) return byName(a, b);
      if (nil(va)) return 1;
      if (nil(vb)) return -1;
      // Sjanse sorts by what its cell shows — the band, then the best area's
      // percentage as printed, then how many areas — so the order can be checked
      // from the rows. The cell used to print «L av n sannsynlig», which read a
      // 62 % school as hopeless beside a 25 % one (both «0 av 1»).
      if (k === 'chance') {
        const key = r => [BAND_RANK[bucketOf(r.sc.best)], pct(r.sc.best), r.sc.n];
        const ka = key(a), kb = key(b), i = ka.findIndex((x, j) => x !== kb[j]);
        return i < 0 ? byName(a, b) : (ka[i] - kb[i]) * dir;
      }
      return (va! - vb!) * dir || byName(a, b);
    });
  }
  // The glyph is always in the markup, invisible on the columns that are not
  // sorted. Rendering it only on the active one added ~10px to that header's
  // min-content width and removed it from the previous one, and with an auto
  // table layout that re-flowed EVERY column: sorting by Endring visibly jumped
  // the school, county and value columns sideways. Same trick as the
  // calculator's ✕ — invisible, not absent — and it doubles as the hint that an
  // unsorted header is clickable at all.
  const arrow = k => `<span aria-hidden="true" class="ar${S.listSort.key === k ? ' on' : ''}">` +
    `${S.listSort.key === k && S.listSort.dir > 0 ? '↑' : '↓'}</span>`;
  const ariaSort = k => S.listSort.key === k
    ? ` aria-sort="${S.listSort.dir < 0 ? 'descending' : 'ascending'}"` : '';
  // the column key rides on the cell so the stylesheet can drop a whole column
  // at a breakpoint without this function having to know about viewports
  // a phone has no column for the distance, and once sorted by another the list had no way back to it
  const byDist = S.near ? `<button type="button" class="by-dist${S.listSort.key === 'dist' ? ' on' : ''}" onclick="sortList('dist')">${esc(t('listColDist'))}${arrow('dist')}</button>` : '';
  const th = (k, label, num?, tip?) =>
    `<th class="col-${k} ${num ? 'num ' : ''}${S.listSort.key === k ? 'on' : ''}"${ariaSort(k)} scope="col"` +
    `${tip ? ` title="${esc(tip)}"` : ''}>` +
    `<button type="button" onclick="sortList('${k}')"${tip ? ` aria-describedby="thd-${k}"` : ''}>${esc(label)}${arrow(k)}</button>${k === 'name' ? byDist : ''}` +
    `${tip ? `<span id="thd-${k}" hidden>${esc(tip)}</span>` : ''}</th>`;
  const catLabel = S.mapCat === 'all' ? t('allCats') : (CATS[S.mapCat] || {})[S.lang] || S.mapCat;
  // admission by documentation is a published fact, not a hole in the data
  const docCell = `<span class="none-v" title="${esc(t('docAdm'))} – ${esc(t('docTitle'))}">${esc(t('docAdmShort'))}</span>`;
  const chip = r => {
    if (r.pr.kind === 'open') return `<span class="word" title="${esc(t('listOpenTitle'))}">${esc(t('listOpen'))}</span>`;
    if (r.pr.kind === 'zero') return `<span class="word" title="${esc(r.pr.openN ? zeroLabel(r.pr.zeroN, r.pr.openN) : `${t('noPoints')} – ${t('noPointsTitle')}`)}">${esc(t('noPointsShort'))}</span>`;
    // a school whose figures stop years back says when, in the cell: a bare
    // «Ingen data» beside a sheet full of 2013–2021 figures reads as wrong,
    // and a phone never shows a title
    if (r.v === null) return r.pr.kind !== 'stale' && docOnly(r.s) ? docCell
      : `<span class="none-v">${esc(r.pr.kind === 'stale' ? t('tipStale', r.pr.year) : t('listNoData'))}</span>`;
    return `<span class="fig" title="${esc(r.pr.year)}">${esc(fmt(r.v))}</span>`;
  };
  // one programme area's newest published cell, as the sheet prints it
  const areaChip = r => {
    if (r.lv === 'open') return `<span class="word">${esc(t('listOpen'))}</span>`;
    if (r.lv === 0 && zeroIsFill(r.s.fylke, r.yr)) return `<span class="word" title="${esc(t('noPoints'))} – ${esc(t('noPointsTitle'))}">${esc(t('noPointsShort'))}</span>`;
    if (r.lv === 'D') return docCell;
    if (typeof r.lv !== 'number') return `<span class="none-v">${esc(t('listNoData'))}</span>`;
    return `<span class="fig" title="${esc(r.yr)}">${esc(fmt(r.lv))}${guideMark(r.p) ? '*' : ''}</span>`;
  };
  // the same figure in words, under the name where a phone has no room for its column
  const newest = String(S.DATA!.years[S.DATA!.years.length - 1]);   // the count over the table says «siste publiserte år»
  const cutInline = r => r.lv === 'open' ? t('listOpen').toLowerCase().replace(/ /g, '\u00a0')
    : r.lv === 0 && zeroIsFill(r.s.fylke, r.yr) ? t('noPointsShort')
    : typeof r.lv === 'number' ? t('listCutInline', fmt(r.lv) + (guideMark(r.p) ? '*' : ''), r.yr === newest ? '' : r.yr) : t(r.lv === 'D' ? 'docAdmShort' : 'listNoData').toLowerCase();
  const deltaCell = r => {
    if (r.delta === null) return `<span class="none-v"${r.mixed ? ` title="${esc(t('deltaMixedTip', r.mixed[0], r.mixed[1]))}"` : ''}>—</span>`;
    const d = round1(r.delta);           // sign, colour and text agree
    return `<span class="${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : ''}${esc(fmt(d))}</span>`;
  };
  // the figures end under one another; the bar and what it means stand beside them
  const chanceCell = r => {
    if (!r.sc) return `<span class="none-v">—</span>`;
    const b = bucketOf(r.sc.best), pc = pctS(r.sc.best);
    return `<span class="cl b-${b}"><b>${esc(pc)}</b><span class="meter"><i style="width:${pct(r.sc.best)}%"></i></span>` +
      `<span class="of">${esc(t('bandWord', b))}${r.sc.n > 1 ? `<span class="n">, ${esc(t('listBestOf', r.sc.n))}</span>` : ''}</span></span>`;
  };
  const areaChance = r => r.c === null ? `<span class="none-v">—</span>`
    // the Grense cell beside it already says «Ingen venteliste»
    : r.open ? `<span class="ch b-likely tipped" title="${esc(t('openNearTitle'))}">${esc(pctS(r.c))}</span>`
    : `<span class="ch b-${bucketOf(r.c)}">${esc(pctS(r.c))}</span>`;
  const distTxt = r => r.dist === null ? '' : fmtKm(r.dist);
  // one county whose every school stands in the place the county is named for
  // (Oslo): the column repeated the county select on all 31 rows
  const onePlace = !allF && rows.length > 1 && rows.every(r => placeLabel(r.s) === S.mapFylke);
  // names are Norwegian on the English page too: hyphenated and read as such
  const no = S.lang === 'en' ? ' lang="no"' : '';
  // under the name: where the school is, and how far
  const sub = r => {
    const bits = [onePlace ? '' : placeLabel(r.s), allF && placeLabel(r.s) !== r.s.fylke ? r.s.fylke : ''].filter(Boolean).join(', ');
    // the distance first: near a place it is what the rows are ranked by
    const far = S.near ? `<span class="far">${esc(distTxt(r))}${bits ? ', ' : ''}</span>` : '';
    return bits || far ? `<span class="pl"${no}>${far}${esc(bits)}</span>` : '';
  };
  const nameCell = r => `<td class="sc"><a href="${schoolUrl(r.s)}" aria-label="${esc(t('listRowAria', r.s.name))}"${no}>${esc(r.s.name)}</a>` +
    (areas ? `<span class="pa">${esc(soft(progName(r.p)))}${S.allLevels || !isVg1(r.p) ? `, ${esc(r.p.level)}` : ''}<span class="gr">, ${esc(cutInline(r))}</span></span>` : '') + sub(r) + `</td>`;
  const distCell = r =>
    (S.near ? `<td class="num dist">${esc(distTxt(r))}</td>` : '');
  const pick = r => {
    const on = isChosen(r.s, r.p), lab = t(on ? 'pickRemove' : 'pickAdd');
    return `<button type="button" class="pick${on ? ' on' : ''}" data-si="${r.si}" data-idx="${r.s.programs.indexOf(r.p)}"` +
      ` aria-pressed="${on}" aria-label="${esc(lab)} – ${esc(`${progName(r.p)}, ${r.s.name}`)}" title="${esc(lab)}">${PICK_FACE}</button>`;
  };
  const yrs = forecastYears(rows.map(r => r.s));
  const nearBtn = `<button type="button" id="list-near" class="near${S.near ? ' on' : ''}" onclick="openSearchOv('places')"${S.near ? ` aria-label="${esc(t('nearChip', S.near.name))}"` : ''}>` +
    // the pin says «Nær» where a phone has no room for the word and the name (.pre)
    `${PIN_ICON}<span>${S.near ? `<span class="pre">${esc(t('nearChip', ''))}</span>${esc(S.near.name)}` : esc(t('nearBtn'))}</span></button>` +
    (S.near ? `<button type="button" id="list-near-x" class="near-x" onclick="setNear(null)" aria-label="${esc(t('nearClear'))}" title="${esc(t('nearClear'))}">${X_ICON}</button>` : '');
  const modeSeg = `<div class="seg lmode" role="group" aria-label="${esc(t('listModeLabel'))}">` +
    [['schools', t('listModeSchools')], ['areas', t('listModeAreas')]].map(([m, l]) =>
      `<button type="button" data-m="${m}" class="${S.listMode === m ? 'on' : ''}" aria-pressed="${S.listMode === m}" onclick="setListMode('${m}')">${esc(l)}</button>`).join('') +
    `</div>`;
  const head = `<tr>` +
    th('name', t('listColSchool')) +
    (S.near ? th('dist', t('listColDist'), true, t('listColDistTip', S.near.name)) : '') +
    (areas
      ? th('value', t('listColCut'), true, t('listColCutTip')) +
        th('fc', t('listColFc'), true, t('listColFcTip', yrs)) +
        (chance ? th('chance', t('listColChance'), true, t('listColChanceTip', fmtAvg(S.myPoints), yrs)) : '') +
        `<th class="col-pick"><span class="vh">${esc(t('listColPick'))}</span></th>`
      : th('value', t('listColVal'), true, t('listColValTip')) +
        th('delta', t('listColDelta'), true, t('listColDeltaTip')) +
        (chance ? th('chance', t('listColChance'), false, t('listColChanceTip', fmtAvg(S.myPoints), yrs)) : '')) +
    `<td class="go"></td></tr>`;
  const rowHtml = (r, i) => `<tr data-i="${i}" aria-rowindex="${i + 2}">` + nameCell(r) + distCell(r) +
    (areas
      ? `<td class="num cut">${areaChip(r)}</td>` +
        `<td class="num fc">${r.m === null ? `<span class="none-v">—</span>` : esc(fmt(r.m))}</td>` +
        (chance ? `<td class="num ch-cell">${areaChance(r)}</td>` : '') +
        `<td class="pk">${pick(r)}</td>`
      : `<td class="num cut">${chip(r)}</td>` +
        `<td class="num dl">${deltaCell(r)}</td>` +
        (chance ? `<td class="ch-cell">${chanceCell(r)}</td>` : '')) +
    `<td class="go" aria-hidden="true">${GO_ICON}</td></tr>`;
  // The columns are as wide as their widest cells, which may be in rows not
  // drawn yet: those rows stand in a collapsed footer, so that no column moves
  // as the reader scrolls. Longest by letters is widest by pixels, near enough.
  const longest = (of: (r) => string) => rows.reduce((b, r, i) => of(r).length > of(rows[b]).length ? i : b, 0);
  const sizers = rows.length <= FIRST_ROWS ? '' : [...new Set([
    longest(r => r.s.name), longest(r => placeLabel(r.s) + r.s.fylke), longest(distTxt),
    ...(areas ? [longest(r => progName(r.p)), longest(r => areaChip(r).replace(/<[^>]*>/g, ''))] : [longest(r => chip(r).replace(/<[^>]*>/g, '')), longest(r => chance ? chanceCell(r) : '')]),
  ])].map(i => rowHtml(rows[i], i).replace('<tr ', '<tr class="sizer" ')).join('');
  host!.innerHTML =
    `<div class="card"><div class="lhead">` +
    `<span class="t" id="list-title">${esc(t('listTitle', catLabel, allF ? '' : S.mapFylke))}</span>` +
    `<span class="n">${esc(areas ? t('listCountAreas', rows.length) : t('listCount', rows.length))}${levelChip()}</span></div>` +
    `<div class="lctl"${rows.length ? '' : ' hidden'}>${modeSeg}<span class="nearwrap">${nearBtn}</span></div>` +
    (areas && !chance && rows.length ? `<div class="foot top">${esc(t('listAreasNoPts'))}</div>` : '') +
    (rows.length === 0 ? `<div class="foot">${esc(t('listEmpty'))}</div>` : '') +
    `<div class="tblwrap"${rows.length ? '' : ' hidden'}>` +
    `<table aria-labelledby="list-title" aria-rowcount="${rows.length + 1}" class="${chance ? 'has-chance' : ''}${S.listSort.key === 'delta' ? ' by-delta' : ''}${areas ? ' areas' : ''}${S.near ? ' has-near' : ''}"><thead>` +
    head + `</thead><tbody>${rows.slice(0, FIRST_ROWS).map(rowHtml).join('')}</tbody>${sizers && `<tfoot aria-hidden="true">${sizers}</tfoot>`}</table></div><div class="rows-rest"></div>` +
    (allF && rows.length ? `<div class="foot">${esc(t('listRounds'))}</div>` : '') +
    (areas && rows.some(r => guideMark(r.p) && typeof r.lv === 'number') ? `<div class="foot">${esc(t('listGuide'))}</div>` : '') +
    // Vg2 and Vg3 are asked for, and a county that publishes neither would read
    // as one whose schools do not offer them
    (S.allLevels && rows.length ? (fs => fs.length ? `<div class="foot">${esc(t('listVg1Only', listed(fs)))}</div>` : '')(
      [...new Set<string>(rows.map(r => r.s.fylke))].filter(f => !S.DATA!.schools.some(s => s.fylke === f && s.programs.some(p => !isVg1(p))))
        .sort(byNorwegian)) : '') +
    (S.near && rows.length ? `<div class="foot">${esc(t('nearFoot'))}</div>` : '') +
    // the rows of a held-out county sort against the rest here, and its note
    // lives on the school sheet: say it where the comparison happens
    ((heldShown => heldShown.length
      ? `<div class="foot">${esc(t('listHeldOut', listed(heldShown), heldShown.length))}</div>` : '')(
        [...new Set(rows.filter(r => HELD_OUT.has(r.s.fylke)).map(r => r.s.fylke))])) +
    `</div>`;
  const bindRow = (tr: any) => {
    tr.onclick = ev => {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button === 1) return;  // new tab stays a new tab
      if (ev.target.closest('.pick')) return;
      ev.preventDefault();
      const r = rows[+tr.dataset.i];
      openSide(r.s);    // the whole row is a target; the link carries the semantics
      // an area row opens its school on that area's own line
      if (r.p) { S.chart.prog = r.p; renderSide(); document.querySelector('#s-list .prow.sel')?.scrollIntoView?.({ block: 'center' }); }
    };
    tr.querySelectorAll('.pick').forEach((b: any) => b.onclick = ev => {
      ev.stopPropagation();
      // the wishes stand above the list, and the first of them opens a line there:
      // the row just pressed went down by it, out from under the finger
      const app = document.getElementById('app')!, at = tr.getBoundingClientRect().top;
      toggleChoice(S.DATA!.schools[+b.dataset.si], S.DATA!.schools[+b.dataset.si].programs[+b.dataset.idx]);
      document.querySelectorAll('#choices .row').forEach(r => r.getAnimations?.().forEach(a => a.finish()));   // it opens from no height at all
      if (app.scrollTop) app.scrollTop += tr.getBoundingClientRect().top - at;
    });
    bindTitleTips(tr);
  };
  bindTitleTips(host!.querySelector('.lhead'));
  bindTitleTips(host!.querySelector('thead'));
  drawn = { rows, html: rowHtml, bind: bindRow, n: Math.min(rows.length, FIRST_ROWS) };
  for (const tr of tbody()!.children) bindRow(tr);
  reserve();
  coverRows();
  drawRest();
  // a title reaches a pointer only; the keyboard gets the same help on focus
  host!.querySelectorAll('th button[aria-describedby]').forEach(b => {
    const d = document.getElementById(b.getAttribute('aria-describedby')!);
    b.addEventListener('focus', () => { if (d && b.matches(':focus-visible')) showTip(b, esc(d.textContent)); });
    b.addEventListener('blur', hideTip);
  });
}

/* The list draws the rows near the screen first, and the rest as the reader
   scrolls towards them or pauses. «Programområder» for the whole country is 1,200 rows,
   and on a phone the browser spent over two seconds laying them out each time
   a column was sorted. Below the drawn rows a spacer keeps the height the rest
   will take, so the scrollbar tells the list's true length. */
const FIRST_ROWS = 40;
let drawn: { rows: any[]; html: (r: any, i: number) => string; bind: (tr: Element) => void; n: number } | null = null;
let rowH = 0;                              // a row's measured height, kept across redraws
const tbody = () => document.querySelector('#listview tbody') as HTMLElement | null;
function growRows(by: number) {
  const tb = tbody();
  if (!drawn || !tb || drawn.n >= drawn.rows.length) return;
  const from = drawn.n, to = Math.min(drawn.rows.length, from + by);
  const more = document.createElement('template');
  more.innerHTML = drawn.rows.slice(from, to).map((r, i) => drawn!.html(r, from + i)).join('');
  for (const tr of more.content.children) drawn.bind(tr);
  tb.append(more.content);
  drawn.n = to;
  reserve();
}
function reserve() {
  const rest = document.querySelector('#listview .rows-rest') as HTMLElement | null;
  if (rest && drawn) rest.style.height = (drawn.rows.length - drawn.n) * rowH + 'px';
}
// Draw until the rows reach `ahead` pixels below the screen.
function coverRows(ahead = 400) {
  for (let by = FIRST_ROWS; drawn && drawn.n < drawn.rows.length; by *= 2) {
    const tb = tbody();
    if (!tb || tb.getBoundingClientRect().bottom > innerHeight + ahead) break;
    growRows(by);
  }
  const tb = tbody(), h = tb && drawn && drawn.n ? tb.offsetHeight / drawn.n : 0;
  if (h && Math.abs(h - rowH) > .5) { rowH = h; reserve(); }
}
/* The rest comes a few rows at a time once the reader has stopped, until every
   row is there: a phone's «Find on page» opens from the browser's own menu,
   which no key or event tells the page about, and it finds only what is drawn.
   A sort, a filter or a scroll puts it off again. */
const REST_AFTER = 700, REST_ROWS = 80;
let restTimer = 0;
const idle: (go: () => void) => void = typeof requestIdleCallback === 'function'
  ? go => requestIdleCallback(go, { timeout: 1000 }) : go => setTimeout(go, 30);     // Safari has no idle callback
function drawRest() {
  clearTimeout(restTimer);
  const mine = drawn;
  if (!mine || mine.n >= mine.rows.length) return;
  const step = (timer: number) => idle(() => {
    if (timer !== restTimer || drawn !== mine || S.view !== 'list') return;
    growRows(REST_ROWS);
    if (mine.n < mine.rows.length) step(timer);
  });
  restTimer = window.setTimeout(() => step(restTimer), REST_AFTER);
}
/** Every row at once: for the browser's own find by key and for printing. */
export function drawAllRows() { if (S.view === 'list') growRows(Infinity); }
/** The list's row for a school, drawing down to it if it is not there yet. */
export function listRow(s: School): HTMLElement | null {
  const i = drawn ? drawn.rows.findIndex(r => r.s === s) : -1;
  if (i < 0) return null;
  if (i >= drawn!.n) growRows(i + 1 - drawn!.n);
  return tbody()?.children[i]?.querySelector('td.sc a') as HTMLElement | null;
}

export function initListview() {
  // the Vg1 in the count over the rows is the switch, as in the map's legend
  document.getElementById('listview')!.addEventListener('click', ev => {
    if ((ev.target as Element).closest('.lhead button.lv')) switchLevels('#listview .lhead button.lv');
  });
  addEventListener('scroll', () => { if (S.view === 'list') { coverRows(1200); drawRest(); } }, { capture: true, passive: true });
  addEventListener('resize', () => { if (S.view === 'list') coverRows(); });
  addEventListener('beforeprint', drawAllRows);
  addEventListener('keydown', ev => { if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'f') drawAllRows(); });
  S.listSort = { key: 'value', dir: -1 };
  try { if (localStorage.getItem('pk-listmode') === 'areas') S.listMode = 'areas'; } catch (e) {}
}
