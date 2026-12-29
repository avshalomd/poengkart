import { closeCalc, loadCalc } from "./calc";
import { renderChoices, renderPointsField, storedPoints } from "./chance";
import { liftMapControls, renderCatNote, renderLegend, renderPanel } from "./chrome";
import { closeContact } from "./feedback";
import { loadHome } from './homeui';
import { mergeLate, unpackCore } from "./core";
import { esc } from "./helpers";
import { t } from "./i18n";
import { anySheetOpen, closeIntro, hintHelp, INTRO_SEEN, openSheetHistory, renderIntro } from "./intro";
import { advisorAddress, setView } from "./listview";
import { addLocateControl, toast, updateZoomAria } from "./locate";
import { createMap, drawMarkers, fitHome, fitVisible, foldIfCrowded, foldPanel, reframe, refoldPanel, hasWebGL, homeBounds,
         mountEngine, nameCountries, resizeMap, setMapStyle, viewSchool } from "./map";
import { quiet } from "./motion";
import { applyPrefs, closeSettings, loadPrefs, PREFS } from "./prefs";
import { runSearch } from "./search";
import { closeSearchOv, openSearchOv, pickOv, renderOvList, searchMode } from "./searchov";
import { adoptLegacyUrl, pathSegments, readListUrl, schoolFromUrl, syncUrl, respelledPath, unresolvedFromPath } from "./router";
import { applyUrlFilters, closeSide, completeSide, openSide, renderSide, sideTrap } from "./sidebar";
import { S } from './state';
import { hideTip } from "./tips";

/* ================= boot ================= */
// The map's canvas is the region a screen reader lands in. MapLibre gives it
// role="region" and a tabindex of its own and names it from the map's `locale`
// at the first paint, so a language switch is this one attribute.
export function updateMapLabels() {
  if (!S.map) return;
  S.map.getCanvas().setAttribute('aria-label', t('viewMap'));
  nameCountries();
}
// Without the dataset — or with one the map cannot be built from — every
// render is a no-op and the page settles into empty chrome over a grey
// rectangle with nothing to explain it. A build that shipped 195 schools and
// no coordinates did exactly that, in silence.
export function bootFailed(subKey) {
  try { window.va && window.va('event', { name: 'boot-failed', data: { msg: String(subKey).slice(0, 120) } }); } catch (_) {}
  // first.ts holds every press for an app that is not coming now: «Prøv igjen»
  // was held with the rest, and did nothing
  window.pkEarly?.off();
  // #panel is inside #app and goes with it: nothing here may assume it exists
  // afterwards
  document.getElementById('legend')?.setAttribute('hidden', '');
  // A school's page came with its figures in it, and they are as true without
  // the map: keep the sheet, as a page with no script shows it.
  const own = document.getElementById('own-school') && document.querySelector('#side.open');
  if (own) {
    document.documentElement.removeAttribute('data-js');
    for (const id of ['panel', 'map', 'listview']) document.getElementById(id)?.remove();
  } else {
    document.title = t('pageTitle');
    document.getElementById('app')!.innerHTML = '';
  }
  document.getElementById('app')!.insertAdjacentHTML('afterbegin',
    `<div class="boot-fail${own ? ' beside' : ''}"><p class="big">${esc(t('bootFail'))}</p>
     <p>${esc(t(subKey))}</p>
     <button class="cta" onclick="location.reload()">${esc(t('bootRetry'))}</button></div>`);
}

export { framePad } from './layout';

export async function main() {
  loadPrefs();
  applyPrefs(false);
  loadCalc();
  try {
    const l = localStorage.getItem('pk-lang');
    if (l === 'no' || l === 'en') S.lang = l;   // anything else is not a language
  } catch (e) {}
  // a link from a county's English page asks for the app in English
  if (/^#(kart-)?en$/.test(location.hash)) {
    S.lang = 'en';
    try { localStorage.setItem('pk-lang', 'en'); } catch (e) {}
  }
  // an English address cut short or misspelt is answered in English
  else if (!localStorage.getItem('pk-lang') && /^\/en(\/|$)/.test(location.pathname)) S.lang = 'en';
  try { S.showOld = localStorage.getItem('pk-showold') === '1'; } catch (e) {}
  try { S.showStale = localStorage.getItem('pk-showstale') === '1'; } catch (e) {}
  try { S.allLevels = localStorage.getItem('pk-alllevels') === '1'; } catch (e) {}
  try { S.showPrivate = localStorage.getItem('pk-private') !== '0'; } catch (e) {}
  // setLang() does this on every switch, but a fresh load never called it, so a
  // reader who had chosen English got an English page inside a document still
  // declaring itself Norwegian — wrong to a screen reader and to a translator.
  document.documentElement.lang = S.lang === 'no' ? 'no' : 'en';
  // A school's page arrives titled after the school, and the sheet it carries
  // stays open: overwriting that title here took the school out of the tab the
  // moment the script booted. The home title is this page's only when the
  // address names no school; a school path is titled by openSide below, and a
  // path no school answers to falls back after the data has been read.
  if (!pathSegments()) document.title = t('pageTitle');
  // One small file holds what the first frame, the filters, the list, the
  // search and the chances read (core.ts); <head> has already asked for it.
  // Where it takes long, say so: until then the page stands on the picture it
  // carried, and what is pressed there is kept for replayEarly below.
  const slow = setTimeout(() => toast(t('bootLoading'), 6000), 4000);
  try {
    await timed('/data/core.json', 45000, async r => {
      if (!r.ok) throw new Error(String(r.status));
      const core = unpackCore(await r.json());
      S.DATA = core.data;
      if (core.model) S.MODEL = core.model;
      S.PRIV = core.priv;
      S.full = false;
      try { S.DATA_STAMP = r.headers.get('last-modified') || ''; } catch (e) {}
    });
    // a school's page carries its own school whole: its sheet is drawn once
    const own = document.getElementById('own-school');
    if (own) mergeLate(S.DATA!.schools, [JSON.parse(own.textContent!)]);
    performance.mark('pk:data');
  } catch (e) {
    return bootFailed('bootFailSub');
  } finally { clearTimeout(slow); }
  performance.mark('pk:model');
  loadHome();
  try {
    const sp = storedPoints(localStorage.getItem('pk-points'));
    if (S.MODEL && sp !== null) S.myPoints = sp;       // renderPointsField prints it as the average
    else if (sp === null) {
      try { localStorage.removeItem('pk-points'); } catch (e) {}
    }
  } catch (e) {}
  // Open on the whole dataset. This used to open on a hard-coded Rogaland view
  // and correct itself inside a requestAnimationFrame — but rAF does not fire
  // while the tab is not being painted, so a national map could sit there
  // showing one county. Fit first, synchronously, and treat the deferred pass
  // purely as a correction for a pane that was still laying out.
  S.HOME = homeBounds();
  if (hasWebGL()) {
    createMap();
    addLocateControl();
    updateZoomAria();
  }
  let touched = false;
  if (S.map) {
    ['mousedown', 'wheel', 'touchstart'].forEach(ev => S.map!.getContainer()
      .addEventListener(ev, () => { touched = true; }, { once: true, passive: true }));
    // the panel folds on every return to the map, not the first only: a reader
    // who unfolded it to change a select is done with it once they pan again
    ['mousedown', 'wheel', 'touchstart'].forEach(ev => S.map!.getContainer()
      .addEventListener(ev, () => foldPanel(true), { passive: true }));
  }
  // A map framed against a 0×0 container sticks at max zoom over empty terrain
  // with no markers, and nothing about the page looks broken enough to explain
  // it. A container is 0×0 at boot for many unrelated reasons — a background
  // tab, a hidden iframe later revealed, a webview attached after load, a
  // restored session, a prerender — and each announces itself differently, or
  // not at all. So do not wait to be told: keep checking, cheaply, until the
  // frame is honest, and give up once the reader has moved the map themselves.
  let framed = false;
  function ensureFramed() {
    if (framed || touched || !S.map) return true;
    if (S.view !== 'map') { S.refitPending = true; return true; }   // reframed on the way back
    if (!S.map.getContainer().clientWidth) return false;             // still nothing to frame
    resizeMap();
    // the filters' own frame: a page reloaded in the list came back to the map
    // with «Oslo» in the select and the whole country in view
    if ((S.mapFylke === 'all' && S.mapCat === 'all') || !fitVisible(false)) fitHome(false);
    framed = true;
    return true;
  }
  [0, 150, 400, 900, 2000, 4000].forEach(ms => setTimeout(ensureFramed, ms));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ensureFramed(); });
  // The engine re-measures on a window resize only. A container that changes
  // size on its own (the school sheet opening beside the map, the panel
  // docking) left the map drawing to its old width: a click landed on the
  // wrong school and the right edge stayed blank. The controls are measured
  // again here too: closing a phone's full-screen sheet measured them against
  // a 0px map, and the panel's cap stayed 59px short until the next points edit.
  if (S.map && window.ResizeObserver) new ResizeObserver(() => {
    if (S.map!.getContainer().clientWidth) {
      resizeMap();
      if (S.view === 'map') liftMapControls();
    }
    ensureFramed();
  }).observe(S.map.getContainer());
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (PREFS.theme !== 'auto') return;    // a pinned theme does not follow the OS
    setMapStyle(); drawMarkers(); renderLegend(); renderCatNote(); renderPointsField();
    if (S.current) renderSide();
    // the guide draws its sample dots in the theme's colours
    if (!document.getElementById('intro')!.hidden) {
      const inside = document.getElementById('intro-body')!.contains(document.activeElement);
      renderIntro();
      if (inside) document.getElementById('intro-h')!.focus();
    }
  });
  document.getElementById('side')!.setAttribute('inert', '');
  const ovq: any = document.getElementById('ov-q');
  ovq.addEventListener('input', () => {
    S.ovAct = -1; S.ovHits = runSearch(ovq.value, searchMode()) || []; renderOvList();
  });
  ovq.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowDown') { ev.preventDefault(); S.ovAct = Math.min(S.ovAct + 1, S.ovHits.length - 1); renderOvList(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); S.ovAct = Math.max(S.ovAct - 1, -1); renderOvList(); }
    else if (ev.key === 'Enter') { ev.preventDefault(); pickOv(S.ovAct >= 0 ? S.ovAct : 0); }
  });
  document.addEventListener('keydown', ev => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    if (((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') || (ev.key === '/' && !typing)) {
      ev.preventDefault();
      if (!anySheetOpen()) openSearchOv();   // never stack two aria-modal sheets
    }
  });
  // A phone keyboard takes half the screen. The panel's height cap shrinks with
  // the viewport while the legend and map controls keep their reserve, so an
  // iPhone showed a 99px card with the points field being typed into below it,
  // out of sight. Whatever has focus in the panel is scrolled into its view.
  const panelEl = document.getElementById('panel');
  const keepPanelFocusInView = () => {
    const el = document.activeElement;
    if (el && el !== panelEl && panelEl!.contains(el)) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  panelEl!.addEventListener('focusin', () => requestAnimationFrame(keepPanelFocusInView));
  let resized, wide = innerWidth, high = innerHeight;
  addEventListener('resize', () => {
    clearTimeout(resized);
    resized = setTimeout(() => {
      resizeMap(); liftMapControls(); keepPanelFocusInView();
      // turned on its side, a phone's card has to fit again as it did at boot; a
      // keyboard changes the height alone, and a reader in a field keeps the card
      const typing = document.activeElement?.closest('#panel input');
      if (innerWidth !== wide && !typing) {
        refoldPanel();
        reframe(false);    // and the map is framed again, unless something has moved it since
      } else if (innerHeight > high + 100) { refoldPanel(); reframe(false); }   // a keyboard that shrank the window is gone
      wide = innerWidth; high = innerHeight;
      sideTrap(document.body.classList.contains('side-open'));   // a rotation crosses the breakpoint
    }, 200);
  });
  document.addEventListener('touchstart', ev => {
    // a floating tooltip should not outlive the reader's attention
    if (!(ev.target as any).closest('[title], .ch, .lv, #tip')) hideTip();
  }, { passive: true });
  addEventListener('popstate', ev => {
    // Safari has drawn the swipe back itself: a sheet that slid away once more
    // under it came and went twice
    if ((ev as any).hasUAVisualTransition) {
      document.body.classList.add('snap');
      setTimeout(() => document.body.classList.remove('snap'), 50);
    }
    // a back-gesture closes what is actually on screen: an open sheet first —
    // and re-pushes the side panel's entry the pop just consumed, so the next
    // back still closes the panel instead of leaving the page
    const sideOpen = document.getElementById('side')!.classList.contains('open');
    if (S.sideClosing) {
      // the ✕'s own back() landing: close, never treat it as a gesture on a
      // sheet — and keep the filters the reader set while it was open. The
      // entry underneath is the pre-open one; re-reading its filters undid a
      // Vg2+ or county change made from the sheet. closeSide writes the
      // current filters into that entry instead.
      S.sideClosing = false;
      if (sideOpen) closeSide(true); else syncUrl();
      if (S.sheetPushPending) { S.sheetPushPending = false; openSheetHistory(); }
      return;
    }
    if (anySheetOpen()) {
      // same priority order as the Escape handler, so the two agree
      if (!document.getElementById('contact')!.hidden) closeContact(true);
      else if (!document.getElementById('intro')!.hidden) closeIntro(true);
      else if (!document.getElementById('settings')!.hidden) closeSettings(true);
      else if (!document.getElementById('calc')!.hidden) closeCalc(true);
      else closeSearchOv(true);
      // the entry landed on is the pre-open one: a scope changed in the
      // settings sheet (the Trinn choice) is written into it, not re-read
      // from it
      syncUrl();
      if (sideOpen && !(history.state || {}).pkSide) {
        try { history.pushState({ pkSide: 1 }, ''); } catch (e) {}
      }
      return;
    }
    // An entry naming a different school is forward navigation, not a
    // back-gesture: the address bar never gets to claim a school the sheet
    // is not showing.
    const target = schoolFromUrl();
    // the entry may differ only in its filters — stepping back over a county
    // change has no school to open or close, but still has to move the controls
    const filtersMoved = applyUrlFilters();
    if (!target) syncUrl();              // the list keeps its order over a Back, and the address says so
    if (target && target !== S.current) { openSide(target); return; }
    if (!target && sideOpen) { closeSide(true); return; }
    if (filtersMoved) return;
    if (sideOpen) { closeSide(true); return; }
    // forward-navigation onto a school entry reopens it, so the address bar
    // never claims a school that is not showing
    if (target) openSide(target);
  });
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape') return;
    if (!document.getElementById('contact')!.hidden) { closeContact(); return; }
    if (!document.getElementById('intro')!.hidden) { closeIntro(); return; }
    if (!document.getElementById('settings')!.hidden) { closeSettings(); return; }
    if (!document.getElementById('calc')!.hidden) { closeCalc(); return; }
    if (!document.getElementById('searchov')!.hidden) { closeSearchOv(); return; }
    if (document.getElementById('side')!.classList.contains('open')) closeSide();
  });
  // the dots are drawn by setView below, once the address has had its say
  renderPanel(); renderLegend(); renderCatNote(); renderChoices();
  // a shared link carries the selection it was taken under, so read the filters
  // before the first frame rather than snapping the reader back to Hele landet
  // A link from before stage 3 carries the school in the fragment (#s=) or, in
  // the mailed county links, in the query (?s=). Both become the path form
  // here, in place, so the filters and the school are read from one shape.
  if (document.body.dataset.notfound) {
    const to = respelledPath();
    if (to && to !== location.pathname) { location.replace(to + location.search); return; }
  }
  const unresolved = adoptLegacyUrl();
  const framedByUrl = applyUrlFilters(true);
  let storedView = 'map';
  try { if (localStorage.getItem('pk-view') === 'list') storedView = 'list'; } catch (e) {}
  if (readListUrl()) storedView = 'list';     // a list someone sent, or this one reloaded
  // the rådgiver view: its own address (what the invitations link to), or the
  // view someone who is signed in left the app in
  if (advisorAddress()) storedView = 'adv';
  // a county page's «Se skolene i … på kartet» means the map, whatever view the
  // reader left the app in
  if (/^#(kart|kart-en|en)$/.test(location.hash)) {
    if (location.hash !== '#en') storedView = 'map';
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) {}
  }
  if (!S.map) {
    if (storedView === 'map') storedView = 'list';
    noMap();
  }
  setView(storedView);
  if (!pathSegments()) syncUrl();
  if (framedByUrl && S.view === 'map' && S.map && fitVisible(false)) touched = true;
  const linked = schoolFromUrl();
  if (!linked && unresolved) toast(t('linkNotFound', unresolved));
  else if (!linked && document.body.dataset.notfound) toast(t('linkNotFound', unresolvedFromPath()));
  if (linked) {
    if (linked.lat && S.map) {
      touched = true;                  // the deferred HOME refit must not undo this
      viewSchool(linked, 10, false);
    }
    openSide(linked, true);              // the page the reader arrived on, not one they opened
  }
  // an address no school answers to keeps the 404 page's prerendered title,
  // which is the home one — but in Norwegian, whatever the reader chose
  if (!S.current) document.title = t('pageTitle');
  if (S.view === 'map') { liftMapControls(); foldIfCrowded(); }
  document.documentElement.removeAttribute('data-still');
  performance.mark('pk:boot-done');
  replayEarly();
  let seen = true;
  try { seen = !!localStorage.getItem(INTRO_SEEN); } catch (e) {}
  // Not a modal on arrival. A reader who lands on a map they have not looked at
  // yet treats a full-screen panel as an obstacle, and closes it unread — which
  // is exactly what the first person to try this did. Mark the door instead and
  // let them reach it when the map has raised a question worth answering.
  if (!seen) hintHelp();
  await Promise.all([startEngine(), loadLate()]);
}

// no WebGL2: the list is the only view; say so once and keep the toggle honest
function noMap() {
  S.map = null;
  document.body.classList.add('no-map');
  const b = document.getElementById('view-map') as HTMLButtonElement;
  b.disabled = true; b.title = t('noMapWebGL'); b.setAttribute('aria-description', t('noMapWebGL'));
  toast(t('noMapWebGL'), 8000);
}
/** Bring the map engine in behind the first frame — or, for a reader in the
    list, when they first turn to the map (setView). The WebGL2 probe says the
    browser can make a context; the engine asks for one of its own and throws
    (GPUInitializationError) when that one fails — a driver blocklist, a lost
    context, a machine already at its handful of live ones. That reader gets
    the list, as a browser with no WebGL2 does (decision 1). */
export async function startEngine() {
  if (!S.map || S.view !== 'map') return;
  if (await mountEngine()) { updateMapLabels(); liftMapControls(); }   // the credit is a line taller than its room
  else { noMap(); setView('list'); }
  performance.mark('pk:engine');
}
/** What only an open sheet shows — photos, addresses, notes, the intake rounds'
    other figures — comes after the first frame and is added in place. Without
    it the sheets are shorter and everything else is as it was. */
async function loadLate() {
  const own = S.current?._full ? S.current : null;      // drawn whole already
  const get = (url: string) => timed(url, 60000, async r => r.ok ? await r.json() : null, 'low').catch(() => null);
  const [full, priv] = await Promise.all([get('/data/schools.json'), get('/data/private.json')]);
  await quiet();
  if (full?.schools) mergeLate(S.DATA!.schools, full.schools);
  if (priv?.schools) mergeLate(S.PRIV, priv.schools);
  S.full = true;
  if (S.current && S.current !== own) completeSide();
  performance.mark('pk:late');
}
/** What the reader pressed, chose or typed before the app was there to answer:
    first.ts kept it, and it happens now. */
function replayEarly() {
  const early = window.pkEarly;
  if (!early) return;
  early.off();
  for (const [id, { type, value }] of Object.entries(early.fields)) {
    const el = document.getElementById(id) as HTMLInputElement | null;
    if (!el) continue;
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));          // a choice is made after it is typed
    if (type === 'change') el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  if (early.click) {
    const { el, x, y } = early.click;
    ((el.isConnected ? el : document.elementFromPoint(x, y)) as HTMLElement | null)?.click();
  }
}
// A connection that opens and then says nothing never rejects, and «Laster
// kartet …» stood for as long as the tab did, with no Retry. Each request gets
// a clock that covers the body as well; 110 kB takes 18 s on a 2G link.
function timed<T>(url: string, ms: number, read: (r: Response) => Promise<T>, priority?: 'low') {
  const c = new AbortController(), timer = setTimeout(() => c.abort(), ms);
  return fetch(url, { signal: c.signal, ...(priority && { priority }) }).then(read).finally(() => clearTimeout(timer));
}
export const boot = () => main().catch(e => { console.error(e); bootFailed('bootFailApp'); });

export function initBoot() {
  // a broken deploy should show up in the analytics before a parent writes in
  window.addEventListener('error', e => { try { window.va && window.va('event', { name: 'js-error', data: { msg: String(e.message).slice(0, 120) } }); } catch (_) {} });
}
