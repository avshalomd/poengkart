import { bucketOf, chanceFinal, chanceMode, finalRoundBridge, predFor, renderChoices, schoolChance, targetYear } from "./chance";
import { renderChartCard } from "./chart";
import { liftMapControls, renderCatNote, renderLegend, renderPanel } from "./chrome";
import { capFirst, esc, fmt, fmtAvg, HELD_OUT, isVg1, round1, sheetLens, shownPrograms, shownSchools } from "./helpers";
import { CATS, t } from "./i18n";
import { buildMiniMap, dropMiniMap, drawMarkers, fitVisible, foldIfCrowded, hideMapTip, onceSettled, panSchoolInside, prefersStill, reframe,
         resizeMap } from "./map";
import { renderList } from "./programs";
import { listRow } from "./listview";
import { homeLines, homeSelect } from './homeui';
import { standing } from './home';
import { queryParts, schoolFromUrl, schoolUrl, setDocHead, setUrlSchool, syncUrl } from './router';
import { privateHtml, privMetaHtml, privProgrammes } from "./private";
import { layControls, phoneSheet } from './layout';
import { S } from './state';
import { EASE, play, still } from "./motion";
import { heroHtml, metaHtml, notesHtml, photoHtml, recordHtml, srcNoteHtml } from "./templates";
import { bindTitleTips, byPointer, hideTip } from "./tips";

/* ================= sidebar ================= */
// Put the filters named in the address back on the controls. Used at boot and
// on every history traversal, so Back steps through filter changes too.
export function applyUrlFilters(boot?) {
  const p = queryParts();
  let fy = 'all', cat = 'all';
  // the level scope rides as `l=all` when it is not the Vg1 default. A link
  // without it leaves a reader's own saved choice alone on a fresh load, while
  // Back over a toggle steps the scope back to Vg1 like any other filter.
  let lv = 'l' in p ? p.l === 'all' : boot ? S.allLevels : false;
  // queryParts() reads the address through URLSearchParams, so these are
  // already decoded; decoding a second time threw a URIError on any value
  // carrying a literal «%» and dropped every filter in the address with it.
  if (p.f) fy = p.f;
  if (p.c) cat = p.c;
  if (!shownSchools().some(s => s.fylke === fy)) fy = 'all';        // a county we do not carry, or hide
  if (cat !== 'all' && !CATS[cat]) cat = 'all';
  // a lens with nothing at Vg1 (påbygging) is a link to the later years
  if (cat !== 'all' && !lv && !shownSchools().some(s => (fy === 'all' || s.fylke === fy)
        && s.programs.some(q => isVg1(q) && q.category === cat))) lv = true;
  if (fy === S.mapFylke && cat === S.mapCat && lv === S.allLevels) return false;
  const fyMoved = fy !== S.mapFylke;
  S.mapFylke = fy; S.mapCat = cat; S.allLevels = lv;
  const fs: any = document.getElementById('map-fylke'), cs: any = document.getElementById('map-cat');
  if (fs) fs.value = fy;
  renderPanel();
  if (cs) cs.value = cat;
  drawMarkers(); renderLegend(); renderCatNote();
  // an open sheet lists what the scope lists: stepping Back over a toggle
  // left it showing the rows the address no longer names
  if (S.current) renderSide();
  // Back over a county change moved the select and the dots but not the frame:
  // the map stood on Rogaland with «Oslo (25)» selected and nothing in view.
  // Boot frames on its own, once the view is known.
  if (!boot && fyMoved) {
    if (S.view === 'list' || !S.map || !S.map.getContainer().clientWidth) S.refitPending = true;
    else fitVisible(!prefersStill());
  }
  return true;
}
// On a phone the school sheet covers the screen, and the CSS that hides the
// panel, legend and controls behind it does not touch #map — whose markers each
// carry tabindex="0" and role="button", and whose canvas MapLibre keys as
// focusable too. So Tab and a VoiceOver swipe walked straight through the sheet
// into a hundred invisible markers underneath. The four modal sheets already
// avoid this via setModalTrap(); the most-used surface in the app did not.
// The List view's three layouts; the CSS beside «the List view's three layouts»
// explains the numbers: [two columns from, three columns from] per text size.
// [split, wide] per text size: the CSS's 668px column (×1.15, ×1.3) plus the
// 400px sheet, and the docked panel's 346px on top of a 760px column
export const LIST_LAYOUT = { n: [1068, 1582], lg: [1168, 1734], xl: [1268, 1905] };
// The rådgiver view has its conversations under the docked panel, and gives
// them that column as soon as a chat of 480px and a school's sheet fit beside it
const ADV_WIDE = { n: 1226, lg: 1400, xl: 1580 };
export function listLayout() {
  const font = document.documentElement.dataset.font as string;
  const [split, list] = LIST_LAYOUT[font] || LIST_LAYOUT.n, wide = S.view === 'adv' ? ADV_WIDE[font] || ADV_WIDE.n : list;
  const lv = S.view === 'map' ? '' : innerWidth >= wide ? 'wide' : innerWidth >= split ? 'split' : 'thin';
  const c = document.body.classList;
  // Wide scrolls #listview and the stacked layouts scroll #app, so crossing
  // between them (a resize, a text size) handed the list to a scroller at 0: a
  // reader 120 rows down was thrown back to the top, and closing a school then
  // focused a row 4,600px away. The first row on screen stays where it was.
  const was = c.contains('lv-wide') ? 'wide' : c.contains('lv-stack') ? 'stack' : '';
  const now = lv === 'wide' ? 'wide' : lv ? 'stack' : '';
  let anchor: Element | null | undefined = null, anchorTop = 0;
  if (was && now && was !== now) {
    anchor = [...document.querySelectorAll('#listview tbody tr')].find(r => r.getBoundingClientRect().bottom > 0);
    if (anchor) anchorTop = anchor.getBoundingClientRect().top;
  }
  // A change of layout moves the sheet between docked and covering in one
  // step: its width and slide would otherwise animate from one layout's
  // values to the other's, and a closed sheet squeezed the map as it left.
  const snap = !c.contains('lv-' + (lv || 'none')) && (lv || was);
  if (snap) c.add('snap');
  for (const k of ['wide', 'split', 'thin']) c.toggle('lv-' + k, lv === k);
  c.toggle('lv-stack', lv === 'split' || lv === 'thin');
  if (snap) { void document.body.offsetWidth; c.remove('snap'); }
  if (lv && S.DATA) layControls();   // the notes under the points field take the card's new width
  if (anchor) {
    const sc = document.getElementById(now === 'wide' ? 'listview' : 'app')!;
    sc.scrollTop += (anchor.getBoundingClientRect().top - anchorTop) / (parseFloat(getComputedStyle(sc).zoom) || 1);
  }
  return lv;
}
export { phoneSheet };
export const sheetFull = () => phoneSheet() || (S.view !== 'map' && listLayout() === 'thin');
export function sideTrap(on) {
  const m = document.getElementById('map');
  if (!m) return;
  m.toggleAttribute('inert', on && phoneSheet());            // where the sheet covers the map
  // where it covers the panel too, the sheet shows its own points field (#s-pts)
  document.body.classList.toggle('sheet-full', on && sheetFull());
  // Where it covers the list, the list and its controls stay laid out, so
  // closing finds the list scrolled where it was; they only leave the Tab order.
  const covered = on && S.view !== 'map' && sheetFull();
  for (const id of ['listview', 'advisor', 'panel']) document.getElementById(id)!.toggleAttribute('inert', covered);
}
// Opening a school the current filter excludes used to leave the panel and the
// map disagreeing: full detail on the right, no marker anywhere — and for a
// search hit, the map flew to an empty patch of coastline. It reaches us that
// way from a search, a pasted link and the choices list, none of which consult
// the filter. Relax whichever filter is in the way, so that what the panel
// describes is always something you can see. Returns true if it changed
// anything, so the caller can redraw.
export function widenFor(s) {
  if (!s || !S.DATA) return false;
  let moved = false;
  if (S.mapFylke !== 'all' && s.fylke !== S.mapFylke) { S.mapFylke = 'all'; moved = true; }
  const cats = s.priv ? privProgrammes(s) : shownPrograms(s);
  if (S.mapCat !== 'all' && !cats.some(p => p.category === S.mapCat)) { S.mapCat = 'all'; moved = true; }
  if (!moved) return false;
  const fy: any = document.getElementById('map-fylke'), ct: any = document.getElementById('map-cat');
  if (fy) fy.value = S.mapFylke;
  renderPanel();                       // the category list depends on the county
  if (ct) ct.value = S.mapCat;
  drawMarkers(); renderLegend(); renderCatNote(); syncUrl();
  return true;
}
// every marker and cluster the keyboard can reach, in DOM order. A fanned-out
// cluster is hidden, and `[hidden]` is display:none here: it cannot hold focus
// or a tab stop, so it is not one of them until it comes back.
export const mapKeyed = () => [...document.querySelectorAll('#map [role="button"][data-pk-keyed]')]
  .filter(e => !(e as HTMLElement).hidden) as any[];
// `landing`: the school the address named at boot — the page the reader
// arrived on, not one they opened.
export function openSide(s, landing?: boolean) {
  const ae = document.activeElement;
  S.sideOpener = ae && document.getElementById('map')?.contains(ae) ? ae : null;
  // opened from a wish or from search: closing goes back there, not to the
  // county select above them (a marker and a list row have their own way back)
  if (!document.getElementById('side')!.classList.contains('open')) {
    S.sideReturn = ae?.closest?.('#choices .who') ? { who: ae.getAttribute('aria-label') }
      : ae?.closest?.('#searchov') ? { id: 'searchov-btn' } : null;
  }
  hideTip();
  widenFor(s);
  const side = document.getElementById('side');
  side!.classList.remove('leaving');
  const fresh = !side!.classList.contains('open'), same = !fresh && S.current === s;
  S.current = s;
  S.chart.prog = null;
  S.chart.cat = null;                      // a school opens on the map's filter
  side!.removeAttribute('inert');
  side!.classList.add('open');
  renderSide();
  // a school opens at its name: the sheet kept the place the last one was read to
  if (!landing && !same) document.querySelector('#side > .scroll')!.scrollTop = 0;
  if (!landing && !same) settleSheet(fresh);
  document.body.classList.add('side-open');
  sideTrap(true);
  // On a phone the details fill the screen, and the system back gesture is how
  // people expect to leave a screen. Give it something to pop — ONE entry for
  // the whole open-sheet episode; switching schools rewrites that entry rather
  // than stacking new ones. The order matters: the first open must push the
  // school's own hash directly. Writing it with replaceState first and pushing
  // after baked the first school into the PRE-open entry, so every ✕ — which
  // is a history.back() — landed on "#s=first school" and reopened it instead
  // of closing: school D's close resurrected school A, closing took two
  // presses, and the address kept naming a school nothing was showing.
  // A school the address named at boot is the page itself: nothing is pushed
  // over the landing entry, so one Back leaves the site as it does from any
  // page (it used to take two — the first only closed the sheet), and the
  // entry is flagged so the ✕ closes in place instead of backing out of it.
  if (landing) {
    setDocHead(s);
    try { history.replaceState({ pkSide: 1, pkLanding: 1 }, '', schoolUrl(s)); } catch (e) {}
  } else if (!(history.state || {}).pkSide || ((history.state || {}).pkLanding && s !== schoolFromUrl())) {
    // …and a second school opened from a landing page gets the entry the
    // landing had no need of: written over it, one Back left the site
    setDocHead(s);                       // the branch that does not go through setUrlSchool
    try { history.pushState({ pkSide: 1 }, '', schoolUrl(s)); } catch (e) {}
  } else {
    setUrlSchool(s);
  }
  // Focus follows a sheet the reader opened. A page that arrives with its
  // sheet open keeps focus where every page load leaves it — at the top, so
  // the first Tab and a screen reader start from the document's beginning.
  if (!landing) focusSheet(ae);
  // Beside the map the sheet takes 480px of it, and a school clicked in that
  // part vanished under its own sheet. Bring it into the strip left between the
  // panel and the sheet once the sheet is in (and after any flight has landed).
  if (S.view === 'map' && s.lat && S.map && !phoneSheet()) {
    clearTimeout((openSide as any).pan);
    const reveal = () => {
      const mc = S.map!.getContainer();
      if (S.current !== s || !mc.clientWidth) return;
      resizeMap();
      const mr = mc.getBoundingClientRect(), pr = document.getElementById('panel')!.getBoundingClientRect();
      let left = pr.width && pr.right > mr.left ? Math.round(pr.right - mr.left) + 24 : 24;
      if (left + 64 > mc.clientWidth) left = 24;     // no strip beside the panel to aim for
      panSchoolInside(s, left);
    };
    (openSide as any).pan = setTimeout(() => onceSettled(reveal), prefersStill() ? 0 : 290);   // the sheet's 280ms
  }
}
// The ✕ (or the name) takes the focus once the sheet can hold it. The sheet comes out of
// visibility:hidden, and a try before that has reached the button is refused in
// silence: a keyboard or screen-reader user was left on the list row or on
// <body> with the school open somewhere behind them. Try until it holds, and
// stop as soon as the reader has gone somewhere else themselves.
function focusSheet(from: Element | null, tries = 12) {
  clearTimeout((focusSheet as any).timer);
  (focusSheet as any).timer = setTimeout(() => {
    // under a finger the school's name takes it: Safari rings a button focused after
    // typing, and the ✕ stood there marked as if it were the thing to press
    const x = document.querySelector<HTMLElement>(document.documentElement.dataset.by === 'touch' ? '#s-photo .name h2' : '#s-photo .close:not(.bug)'), a = document.activeElement;
    if (!x || !document.getElementById('side')!.classList.contains('open')) return;
    if (a && a !== document.body && a !== from && a.isConnected && !a.closest('.closing')) return;
    x.focus({ preventScroll: true });
    if (document.activeElement !== x && tries > 1) focusSheet(from, tries - 1);
  }, 60);
}
// What the sheet shows arrives just behind the sheet: the photo settles from a
// slight zoom as the sheet lands, and the figures and the first rows rise into
// place one after another. A school opened in a sheet already open only rises;
// the page a link landed on does neither.
let settling: Animation[] = [];
function settleSheet(fresh: boolean) {
  settling.forEach(a => a.cancel());
  settling = [];
  if (still()) return;
  const ph = document.getElementById('s-photo')!, media = ph.querySelector('img, #s-minimap');
  if (fresh && media) {
    ph.style.overflow = 'hidden';          // the zoomed photo must not spill onto the name's lines below
    const a = play(media, [{ transform: 'scale(1.08)' }, { transform: 'none' }], { duration: 560, easing: EASE.out });
    if (a) { settling.push(a); void a.finished.catch(() => {}).then(() => { ph.style.overflow = ''; }); }
    else ph.style.overflow = '';
  }
  const bottom = document.querySelector('#side > .scroll')!.getBoundingClientRect().bottom;
  [...document.querySelectorAll('#s-meta, #s-notes, #s-hero, #s-chance, #s-mix, #side .chart-card, #s-list .cat-head, #s-list .prow')]
    .filter(e => !(e as HTMLElement).hidden && e.getClientRects().length && e.getBoundingClientRect().top < bottom)
    .slice(0, 10)
    .forEach((e, i) => {
      const a = play(e, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
        { duration: 240, delay: fresh ? 110 + i * 45 : i * 30, easing: EASE.out, fill: 'backwards' });
      if (a) settling.push(a);
    });
}
export function clearScope() {
  S.chart.prog = null;
  setSheetLens('all');
}
// the sheet's tabs, its category select and its headings: the sheet changes,
// the map's filter, the markers and the address stay as the reader set them
export function setSheetLens(v) {
  S.chart.cat = v === S.mapCat ? null : v;     // back on the map's filter: follow it again
  if (S.chart.prog && v !== 'all' && S.chart.prog.category !== v) S.chart.prog = null;
  renderSide();
}

export function closeSide(fromHistory?) {
  // why a wish was refused belongs to the sheet it was refused on: left in the
  // list after the sheet closed, it read as a fault in a list within the rules
  if (S.choicesNote) { S.choicesNote = null; renderChoices(); }
  // opened from the map: closing goes back to that school's marker, found by
  // name because drawMarkers() has rebuilt the marker DOM since
  const openedName = S.sideOpener && S.current ? S.current.name : null;
  const closed = S.current;
  const side = document.getElementById('side');
  const st = history.state || {};
  // the landing entry's own sheet (pkLanding) has no entry under it to back
  // onto: it closes in place, below
  if (!fromHistory && st.pkSide && !st.pkLanding) {
    // The entry below is usually school-less, but a tab BOOTED from a deep
    // link sits on the pasted "#s=..." itself — and landing there used to
    // reopen that school, so the ✕ resurrected the first school instead of
    // closing. The flag makes the intent unambiguous; a genuine back/forward
    // gesture onto a school entry still reopens it, as a URL should.
    S.sideClosing = true;
    history.back();                        // popstate closes it, once
    return;
  }
  hideTip();
  document.getElementById('pick-note')?.classList.remove('show');
  // the average's field stands in the sheet until the sheet is out of sight: gone
  // at once, the page jumped up by it just as it began to slide
  if (document.body.classList.contains('sheet-full')) {
    side!.classList.add('leaving');
    setTimeout(() => side!.classList.remove('leaving'), 320);
  }
  side!.classList.remove('open');
  document.body.classList.remove('side-open');
  sideTrap(false);
  S.current = null;      // or the next county switch writes the closed school back into the URL
  // the landing entry's flags come off with its sheet: the next open pushes
  // its own entry again, and its ✕ backs onto this one
  if (st.pkLanding) { try { history.replaceState(null, '', location.href); } catch (e) {} }
  setUrlSchool(null);
  liftMapControls();                       // the legend is visible again
  if (phoneSheet()) { foldIfCrowded(); reframe(false); }   // …and an average or a wish from the sheet has made the card taller
  side!.setAttribute('inert', '');          // keep 17 hidden controls out of Tab
  const opener: any = openedName
    ? mapKeyed().find(e => (e.getAttribute('aria-label') || '').startsWith(openedName + '.')) || null
    : null;
  if (opener) { mapKeyed().forEach(e => { e.setAttribute('tabindex', '-1'); e.dataset.pkRove = '1'; }); opener.setAttribute('tabindex', '0'); opener.dataset.pkRove = '0'; }
  S.sideOpener = null;
  const ret = S.sideReturn && (S.sideReturn.id ? document.getElementById(S.sideReturn.id)
    : [...document.querySelectorAll('#choices .who')].find(b => b.getAttribute('aria-label') === S.sideReturn!.who));
  S.sideReturn = null;
  // From the list, focus goes back to the school's own row. The county select
  // at the top of the card scrolled a list read halfway down back up to it.
  const row = S.view === 'list' && closed
    ? listRow(closed)
    : null;
  // Otherwise the first of these on screen: with a phone's panel folded both
  // selects are hidden, and focus() on a hidden one left focus on <body>.
  // Not after a tap or a click: it stood ringed as if chosen, and an iPhone opens a focused select.
  const fallback = byPointer() ? ret || document.getElementById('panel') : [ret, 'map-fylke', 'map-cat', 'panel-sum', 'searchov-btn']
    .map(e => typeof e === 'string' ? document.getElementById(e) : e).find((e: any) => e && e.offsetParent)
    || document.getElementById('panel');
  // A row that a rotation or a text size moved off screen is scrolled to; one
  // still in view keeps the list exactly where it was.
  const rr = row && row.getBoundingClientRect();
  (row || opener || fallback)?.focus({ preventScroll: S.view !== 'map' && (!row || (rr!.top >= 0 && rr!.bottom <= innerHeight)) });
  // A click or a tap focuses the marker too, so a sheet opened that way hands
  // focus back like any other, and a focused dot opens its tooltip: the
  // school's tooltip was left floating over the map after the ✕. Only a return
  // the keyboard can see keeps it.
  if (opener && !opener.matches(':focus-visible')) hideMapTip(opener);
}

/** The open sheet again, now that the rest of its school has arrived: the photo,
    the address, the notes. The reader's focus and place stay where they were. */
export function completeSide() {
  const at = document.activeElement?.closest?.('#s-photo') ? '#s-photo .close:not(.bug)' : null;
  const sc = document.querySelector('#side > .scroll'), top = sc?.scrollTop || 0;
  renderSide();
  if (sc) sc.scrollTop = top;
  if (at) document.querySelector<HTMLElement>(at)?.focus({ preventScroll: true });
}
export function renderSide() {
  // current outlives closeSide, so a language or theme change would otherwise
  // rebuild the whole panel — minimap included — inside a zero-width box
  if (!S.current || !document.getElementById('side')!.classList.contains('open')) return;
  const s = S.current;
  // photo header
  const ph = document.getElementById('s-photo');
  // the photo already on screen stays on screen: the page may have carried it
  // (prerender.ts), and a new <img> would ask for it and paint it again
  const shown = ph!.querySelector<HTMLImageElement>('img[data-full]');
  // …and so does the map that stands in for one: built anew it was a black box for
  // a moment on every average sent
  const spot = ph!.querySelector<HTMLElement>('#s-minimap');
  const map = S.miniMap && !s.photo && spot?.dataset.of === s.fylke + s.name ? spot : null;
  ph!.innerHTML = photoHtml(s);
  if (map) ph!.querySelector('#s-minimap')?.replaceWith(map);
  const img = ph!.querySelector<HTMLImageElement>('img[data-full]');
  if (shown && img && shown.dataset.full === img.dataset.full) img.replaceWith(shown);
  // an optimiser that is not there, or a county URL that has expired since the
  // last build, should not leave a broken image in the header
  const pimg = ph!.querySelector('img');
  if (pimg) {
    const failed = pimg.onerror = () => {
      if (!pimg.isConnected) return;                       // the panel has moved on
      if (pimg.dataset.full && pimg.src !== pimg.dataset.full) { pimg.src = pimg.dataset.full; return; }
      // both the proxy and the county URL are gone (St. Hallvard, Os): the header
      // used to keep a broken-image glyph and a credit for a photo that is not there
      pimg.onerror = null; pimg.remove(); ph!.querySelector('.credit')?.remove();
      if (s.lat && !ph!.querySelector('#s-minimap')) { ph!.insertAdjacentHTML('afterbegin', '<div id="s-minimap"></div>'); void buildMiniMap(s); }
    };
    // The page carried the photo and it failed before this handler was there:
    // the event does not come again. Ask once more, out of sight. (A photo not
    // yet asked for is not `complete`; the build draws this sheet too, and has
    // no Image.)
    if (typeof Image !== 'undefined' && pimg.complete && !pimg.naturalWidth && pimg.currentSrc) {
      const again = new Image();
      again.onerror = failed; again.src = pimg.src;
    }
  }
  // no freely licensed photo exists for this school: show where it actually is
  if (!map) dropMiniMap();
  // (asked only once the photos are known: the first data file has none)
  if (!map && !s.photo && s.lat && (S.full || s._full)) void buildMiniMap(s);
  // a private school's sheet is an info page: none of the blocks below, which
  // all read thresholds, are drawn for it (#side.priv hides them)
  const pv = document.getElementById('s-priv')!;
  document.getElementById('side')!.classList.toggle('priv', !!s.priv);
  pv.hidden = !s.priv;
  if (s.priv) {
    document.getElementById('s-meta')!.innerHTML = privMetaHtml(s);
    pv.innerHTML = S.full || s._full ? privateHtml(s) : '';
    stickHead();
    return;
  }
  pv.innerHTML = '';
  document.getElementById('s-meta')!.innerHTML = metaHtml(s);
  const notes = notesHtml(s);
  const noteBox = document.getElementById('s-notes');
  noteBox!.innerHTML = notes;
  noteBox!.hidden = !notes;
  const lensCat = sheetLens() !== 'all' ? sheetLens() : null;
  const { hero, mix } = heroHtml(s, lensCat);
  const mixBox = document.getElementById('s-mix');
  mixBox!.innerHTML = mix;
  mixBox!.hidden = !mix;
  document.getElementById('s-hero')!.innerHTML = hero;
  renderChance(s, lensCat);
  document.getElementById('s-record')!.innerHTML = recordHtml(s);
  document.getElementById('src-note')!.innerHTML = srcNoteHtml();
  renderChartCard();
  renderList();
  ['s-meta', 's-hero', 's-chance', 's-notes'].forEach(id =>
    bindTitleTips(document.getElementById(id)));
  stickHead();
}

// The forecast block: with points set, how many of the school's programmes
// are within reach and on what basis; without, the mix-adjusted level and a
// pointer to the input. Follows the category lens the same way the hero does.
export const chanceMore = inner =>
  `<details class="more"${S.chanceMoreOpen ? ' open' : ''} ontoggle="chanceMoreOpen = this.open">` +
  `<summary><span class="mt">${esc(t('moreLabel'))}</span><span class="lt">${esc(t('lessLabel'))}</span></summary>${inner}</details>`;
const cut = (text: string, at: string) => { const i = text.indexOf(at); return i < 0 ? [text, ''] : [text.slice(0, i + at.length), text.slice(i + at.length)]; };
export function renderChance(s, lensCat) {
  const box = document.getElementById('s-chance');
  const entry = S.MODEL && S.MODEL.schools && S.MODEL.schools[`${s.fylke}|${s.name}`];
  // a school whose every area is without a waiting list has no entry of its
  // own in the model, and still a chance (openChance)
  const e: any = entry && entry.programs ? entry
    : S.MODEL && schoolChance(s, 'all', S.myPoints ?? 0) ? { year: targetYear(s.fylke), round: s.round } : null;
  if (!e) {
    // The map tooltip says "ingen prognose for denne skolen" for exactly this
    // case, and the branch below says it when a *category* has no forecast —
    // but hiding the box outright meant the whole-school case was the one
    // absence the panel never explained. A reader who never hovered the dot
    // would not learn the feature existed here at all.
    box!.hidden = false;
    box!.className = 'chance';
    box!.innerHTML = `<div>${esc(HELD_OUT.has(s.fylke) ? t('heldOutForecast', s.fylke) + '.' : t('tipNoForecast'))}</div>`;
    return;
  }
  box!.hidden = false;
  const adj = e.alpha === undefined ? ''
    : `<div class="adj tipped" title="${esc(t('adjTitle'))}">`
      + `${esc(t('adjLine', (round1(e.alpha) > 0 ? '+' : '') + fmt(e.alpha), fmt(e.alpha_se)))}</div>`;
  if (!chanceMode()) {
    // the points field asks for it: in the panel, or above this where the
    // sheet covers the panel
    box!.hidden = true;
    box!.innerHTML = '';
    return;
  }
  box!.className = 'chance';
  const ch = schoolChance(s, lensCat || 'all', S.myPoints);
  // a held-out county's figures give an applicant from elsewhere no chance
  if (!ch && HELD_OUT.has(s.fylke) && s.programs.some(p => standing(s, p) !== 'in')) {
    box!.innerHTML = `<div class="who">${esc(t('homeBlind', s.fylke))} ${homeSelect('s-home', s.fylke)}</div>`;
    return;
  }
  if (!ch) { box!.innerHTML = `<div>${esc(t('chanceNoneInScope'))}</div>` + (adj ? chanceMore(adj) : ''); return; }
  const noPred = Math.max(0, ch.total - ch.n);
  const head = ch.likely ? t('chanceHeadL', fmtAvg(S.myPoints), ch.likely, ch.n, noPred, ch.total)
             : ch.possible ? t('chanceHeadR', fmtAvg(S.myPoints), ch.possible, ch.n, noPred, ch.total)
             : t('chanceHeadU', fmtAvg(S.myPoints), ch.n, noPred, ch.total);
  const bar = ['likely', 'possible', 'unlikely'].filter(b => ch[b])
    .map(b => `<span class="b-${b}" style="width:${100 * ch[b] / ch.n}%"></span>`).join('');
  // the spread range the footnote quotes: history buckets times the level
  // multipliers (model.json meta), i.e. the narrowest and widest s deployed
  const sf: any[] = Object.values((S.MODEL!.meta || {}).sigma_forecast || {});
  const sm: any[] = Object.values((S.MODEL!.meta || {}).sigma_level_multiplier || {});
  // ...and the level group's factor (sigma_group_multiplier): Vg1's alone in
  // the default scope, the range over both once Vg2 and up are shown
  const sg: Record<string, number> = (S.MODEL!.meta || {}).sigma_group_multiplier || {};
  const gs: number[] = S.allLevels ? Object.values(sg) : (sg.Vg1 != null ? [sg.Vg1] : []);
  // ...and the jump factor (sigma_jump_multiplier): wider after an unusual step
  const sj: number[] = Object.values((S.MODEL!.meta || {}).sigma_jump_multiplier || {});
  const mlo = (sm.length ? Math.min(...sm) : 1) * (gs.length ? Math.min(...gs) : 1) * (sj.length ? Math.min(...sj) : 1);
  const mhi = (sm.length ? Math.max(...sm) : 1) * (gs.length ? Math.max(...gs) : 1) * (sj.length ? Math.max(...sj) : 1);
  const lo = sf.length ? Math.round(Math.min(...sf) * mlo) : 5, hi = sf.length ? Math.round(Math.max(...sf) * mhi) : 8;
  // the coverage of the scope the reader is looking at: Vg1 by default, where
  // the backtest scores it apart (meta.backtest_eval_years.by_level), the
  // pooled figure once Vg2 and up are shown
  const ev = S.MODEL!.meta && S.MODEL!.meta.backtest_eval_years;
  const vg1 = ev && ev.by_level && ev.by_level.find(b => b.level === 'Vg1');
  const cov = !S.allLevels && vg1 ? vg1.coverage80 : ev && ev.coverage80;
  // a held-out county carries its own measured spread and its own coverage
  // (meta.held_out_sigma / held_out_backtest, satellite_backtest in
  // tools/model.py): the panel's ±3 to ±8 was measured on other counties'
  // cells, and covered 70% of this county's outcomes, not 80%
  const meta = S.MODEL!.meta || {};
  const heldS = e.held_out ? Math.round((meta.held_out_sigma || {})[s.fylke] || 0) : 0;
  const hb = e.held_out ? (meta.held_out_backtest || {})[s.fylke] : null;
  const hbYears = hb && hb.years && hb.years.length
    ? (hb.years.length > 1 ? `${hb.years[0]}–${hb.years[hb.years.length - 1]}` : String(hb.years[0])) : '';
  // where the county publishes round 1: what the final round does, if measured
  let fin = '';
  const fb = finalRoundBridge(s);
  if (fb) {
    // the same programme areas the head just counted (ch.progs), so the
    // note's "av n" is the head's n and the two never disagree
    let L3 = 0;
    for (const p of ch.progs) {
      const pr = predFor(s, p);      // none: an area without a waiting list, likely in every round
      if (!pr || bucketOf(chanceFinal(pr, S.myPoints, p.category, fb)) === 'likely') L3++;
    }
    fin = `<div>${esc(t('finalRoundNote', fb.to_round, L3, ch.n, L3 === ch.likely))}</div>`;
  } else if (s.round === '1') {
    fin = `<div>${esc(t('finalRoundUnknown'))}</div>`;
  }
  // what the county's publication cannot tell the reader about this chance
  if (!s.round) fin += `<div>${esc(t('chanceRoundUnknown'))}</div>`;
  const home = homeLines(s, ch.progs);
  // what it is on a line of its own, the answer large under it, and last what it leaves out
  const [what, rest] = cut(head, ': '), [answer, part] = cut(rest, '. ');
  box!.innerHTML = `<div class="h"><span class="of">${esc(what)}</span><span class="ans">${esc(capFirst(answer))}</span>${part ? `<span class="part">${esc(part)}</span>` : ''}</div><div class="bar">${bar}</div>${home.who}` + chanceMore(
    `<div>${esc(t('chanceCounts', ch.likely, ch.possible, ch.unlikely))}</div>` +
    (ch.open ? `<div>${esc(t('chanceOpenN', ch.open, ch.n))}</div>` : '') +
    (ch.open === ch.n ? '' : `<div>${esc(heldS ? t('chanceSubHeld', ch.year, e.round, heldS, s.fylke) : t('chanceSub', ch.year, e.round, lo, hi))}` +
    (home.more ? ' ' + esc(home.more) : '') +
    (e.held_out
      ? ' ' + esc(hb && hbYears ? t('chanceTested', s.fylke, Math.round(hb.coverage80 * 100), hbYears)
                                : t('chanceUntested', s.fylke))
      : cov != null ? ' ' + esc(t('chanceCal', Math.round(cov * 100))) : '') + `</div>` + fin) + adj);
}

// The photo's strip has reached the top of the sheet (.photo's sticky top in
// app.css): the name shortens to one line beside the ✕. Measured in rects, as
// the text-size zoom scales the sheet and its scrollTop differently.
let longName = false;      // it reaches in under the two buttons, and folds before it meets them
export function stickHead() {
  const sc = document.querySelector('#side > .scroll'), ph = document.getElementById('s-photo');
  const bar = ph?.querySelector('.bar');
  if (!sc || !ph || !bar) return;
  const bottom = ph.getBoundingClientRect().bottom - sc.getBoundingClientRect().top;
  const h = bar.getBoundingClientRect().height, name = ph.querySelector('.name h2'), bug = ph.querySelector('.bug');
  if (name && bug && !ph.classList.contains('stuck')) {
    const r = document.createRange();
    r.selectNodeContents(name);
    longName = !!r.getBoundingClientRect && r.getBoundingClientRect().right > bug.getBoundingClientRect().left - 6;
  }
  ph.classList.toggle('stuck', bottom <= h * (longName ? 1.97 : 1) + 1);
}
export function initSidebar() {
  addEventListener('resize', listLayout);   // not debounced: a stale class is a broken layout
  document.querySelector('#side > .scroll')?.addEventListener('scroll', stickHead, { passive: true });
  // Capture, not bubble: MapLibre's own keyboard handler listens on the canvas
  // container the dots hang inside, and it pans 100px on an arrow key whatever
  // the event's target. Both handlers ran — focus walked to the next dot while
  // the map eased under it, folding a fan-out back in (movestart) and
  // re-rendering the clusters (moveend) around the dot that had just taken
  // focus. A capture listener on the document runs first, and stopping the
  // event there keeps the walk to the markers. (Leaflet's handler acted only
  // while its container itself held focus, so this never arose.)
  document.addEventListener('keydown', ev => {
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: 0, End: 0 };
    if (!(ev.key in keys)) return;
    const els = mapKeyed(), i = els.indexOf(document.activeElement);
    if (i < 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    const j = ev.key === 'Home' ? 0 : ev.key === 'End' ? els.length - 1 : (i + keys[ev.key] + els.length) % els.length;
    els[i].setAttribute('tabindex', '-1'); els[i].dataset.pkRove = '1';
    els[j].setAttribute('tabindex', '0'); els[j].dataset.pkRove = '0';
    els[j].focus();
  }, { capture: true });
}
