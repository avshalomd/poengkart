import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DATA, MODEL } from './fixtures';
import { mapThrowsOnce } from './mapstub';
import { packCore } from '../src/core';
import { main, framePad, bootFailed, updateMapLabels, initBoot } from '../src/boot';
import { isSheetOpen } from '../src/intro';
import { showTip } from '../src/tips';
import { initHelpers, schoolPath, shownSchools } from '../src/helpers';
import { initChance } from '../src/chance';
import { initMap } from '../src/map';
import { initChrome } from '../src/chrome';
import { initSidebar } from '../src/sidebar';
import { initListview } from '../src/listview';
import { initIntro } from '../src/intro';
import { initTips } from '../src/tips';
import { t } from '../src/i18n';
import { S } from '../src/state';
import { unresolvedFromPath } from '../src/router';

/* The whole app, booted against the fixture files in place of the network.
   Everything below is the state a first frame leaves behind. */
const serve = (body: any) => ({ ok: true, headers: { get: () => 'Tue, 16 Sep 2026 20:00:00 GMT' }, json: async () => body });
const network = (schools: any = DATA, model: any = MODEL) => vi.fn(async (u: string) =>
  /core\.json$/.test(u) ? serve(schools && packCore(schools, model, null)) : /schools\.json$/.test(u) ? serve(schools)
  : { ok: false, headers: { get: () => null }, json: async () => ({}) });

function initAll() {
  // the same order main.ts runs them in, minus the modules with no state to set
  initHelpers(); initChance(); initMap(); initChrome(); initSidebar();
  initListview(); initIntro(); initTips();
}

describe('boot', () => {
  beforeEach(() => {
    // the WebGL2 probe answers false in happy-dom, and main() builds no map
    // without it: hand it a context — one that answers getExtension, as the
    // probe hands the context back through it — freshly for every test here
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ getExtension: () => null } as any);
    // main() leaves six deferred reframes behind (ensureFramed); setup.ts's fake
    // timers park them instead of letting them fire into the next test's document
    S.DATA = null; S.MODEL = null; S.map = null; S.miniMap = null; S.loc = null; S.webgl = null;
    S.current = null; S.myPoints = null; S.lang = 'no'; S.mapCat = 'all'; S.mapFylke = 'all';
    S.allLevels = false; S.showOld = false; S.choices = []; S.view = 'map'; S._newestByFylke = null;
    history.replaceState(null, '', '/');
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  /* First, so that exactly one set of the listeners main() installs is live:
     every call adds another, and a second copy would answer these events too. */
  it('wires the page up: forward navigation, the search shortcut and the back gesture', async () => {
    vi.stubGlobal('fetch', network());
    initAll(); initBoot();
    await main();
    // the deferred reframes: with a 0×0 container in happy-dom each one gives up
    vi.advanceTimersByTime(5000);
    // a tab brought back to the front reframes the map; with the list on screen
    // that is deferred until the map is visible again (boot.ts's own branch)
    S.view = 'list'; S.refitPending = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(S.refitPending).toBe(true);
    S.view = 'map'; S.refitPending = false;

    // a history entry naming another school is forward navigation, not a
    // back-gesture: the sheet follows the address rather than closing
    const elvebakken = DATA.schools.find((s: any) => /^Elvebakken/.test(s.name))!;
    history.pushState(null, '', schoolPath(elvebakken));
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(S.current!.name).toBe(elvebakken.name);
    expect(document.getElementById('side')!.classList.contains('open')).toBe(true);

    // the back gesture closes what is on screen
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(document.getElementById('side')!.classList.contains('open')).toBe(false);
    S.sideClosing = true;                       // the ✕'s own back() landing
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(S.sideClosing).toBe(false);

    // "/" opens the search overlay; typing, arrowing and Enter open a school
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
    expect(isSheetOpen(document.getElementById('searchov'))).toBe(true);
    const q = document.getElementById('ov-q') as HTMLInputElement;
    q.value = 'asker';
    q.dispatchEvent(new Event('input', { bubbles: true }));
    expect(S.ovHits.length).toBeGreaterThan(0);
    expect(document.querySelectorAll('#ov-list .opt').length).toBe(S.ovHits.length);
    q.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(S.ovAct).toBe(0);
    q.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(S.ovAct).toBe(-1);
    q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(S.current!.name).toBe('Asker');
    expect(isSheetOpen(document.getElementById('searchov'))).toBe(false);

    // a floating tooltip does not outlive the reader's attention
    showTip(document.getElementById('panel')!, 'hei');
    expect(document.getElementById('tip')!.hidden).toBe(false);
    document.getElementById('app')!.dispatchEvent(new Event('touchstart', { bubbles: true }));
    expect(document.getElementById('tip')!.hidden).toBe(true);
    // a resize re-measures once the debounce has run out
    window.dispatchEvent(new Event('resize'));
    vi.advanceTimersByTime(300);
    expect(document.documentElement.style.getPropertyValue('--panel-reserve')).toMatch(/px$/);
  });

  it('reads both datasets, builds the map and draws the first frame', async () => {
    vi.stubGlobal('fetch', network());
    initAll();
    await main();
    expect(S.DATA!.schools.length).toBe(DATA.schools.length);
    expect(S.MODEL).toBeTruthy();
    expect(S.DATA_STAMP).toContain('2026');
    expect(S.map).toBeTruthy();
    expect(S.HOME).toBeTruthy();
    expect((S.map as any).getStyle()).toMatch(/^\/map\/(voyager|dark-matter)\.json$/);
    // the loading card is gone and the chrome is painted
    expect(document.querySelector('#map .boot-pending')).toBeNull();
    expect((document.getElementById('map-fylke') as HTMLSelectElement).options.length).toBeGreaterThan(1);
    expect(document.getElementById('legend-bins')!.children.length).toBeGreaterThan(0);
    expect(document.getElementById('map')!.classList.contains('maplibregl-map')).toBe(true);
    expect(document.querySelector('#map canvas')!.getAttribute('aria-label')).toBe(t('viewMap'));
    expect(document.getElementById('side')!.hasAttribute('inert')).toBe(true);
  });

  it('a stored language, points, scope and view are in force on the first frame', async () => {
    localStorage.setItem('pk-lang', 'en');
    localStorage.setItem('pk-points', '45');
    localStorage.setItem('pk-alllevels', '1');
    localStorage.setItem('pk-view', 'list');
    vi.stubGlobal('fetch', network());
    initAll();
    await main();
    expect(S.lang).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(S.myPoints).toBe(45);
    expect(S.allLevels).toBe(true);
    expect(S.view).toBe('list');
    expect(document.getElementById('listview')!.hidden).toBe(false);
    expect(document.querySelectorAll('#listview tbody tr').length).toBeGreaterThan(0);
    // with points and a forecast the legend turns into the three chance bands
    expect(document.getElementById('legend-bins')!.children.length).toBe(3);
  });

  it('a stored points value nobody can have is dropped rather than colouring the map', async () => {
    localStorage.setItem('pk-points', '999');
    vi.stubGlobal('fetch', network());
    initAll();
    await main();
    expect(S.myPoints).toBeNull();
    expect(localStorage.getItem('pk-points')).toBeNull();
  });

  it('a link from before stage 3 lands on the school’s own path', async () => {
    history.replaceState(null, '', '/#s=Akershus/Asker');
    vi.stubGlobal('fetch', network());
    initAll();
    await main();
    expect(location.pathname).toBe('/akershus/asker');
    expect(location.search + location.hash).toBe('');
    expect(S.current!.name).toBe('Asker');
    expect(document.getElementById('side')!.classList.contains('open')).toBe(true);
  });

  it('a deep link opens the school it names, with the county and lens it was taken under', async () => {
    history.replaceState(null, '', '/#s=Akershus/Asker&f=Akershus&c=ST');
    vi.stubGlobal('fetch', network());
    initAll();
    await main();
    expect(S.mapFylke).toBe('Akershus');
    expect(S.mapCat).toBe('ST');
    expect(S.current!.name).toBe('Asker');
    expect(document.getElementById('side')!.classList.contains('open')).toBe(true);
    expect(document.querySelector('#s-photo .name')!.textContent).toContain('Asker');
    expect(location.pathname + location.search).toBe('/akershus/asker?f=Akershus&c=ST');
  });

  it('a link to a school that does not exist says so instead of opening nothing', async () => {
    history.replaceState(null, '', '/#s=Akershus/Finnes%20ikke');
    vi.stubGlobal('fetch', network());
    initAll();
    await main();
    expect(S.current).toBeNull();
    expect(document.getElementById('toast')!.hidden).toBe(false);
    expect(location.pathname).toBe('/');
  });

  it('a legacy fragment link is adopted into the query string once', async () => {
    history.replaceState(null, '', '/#f=Oslo&c=ST');
    vi.stubGlobal('fetch', network());
    initAll();
    await main();
    expect(location.search).toContain('f=Oslo');
    expect(location.search).toContain('c=ST');
    expect(location.hash).toBe('');
    expect(S.mapFylke).toBe('Oslo');
    history.replaceState(null, '', '/');
  });

  it('a dataset that cannot be fetched leaves an explanation and a way to retry', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, headers: { get: () => null }, json: async () => ({}) })));
    initAll();
    await main();
    expect(document.querySelector('#app .boot-fail .big')!.textContent).toBe(t('bootFail'));
    expect(document.querySelector('#app .boot-fail .cta')!.textContent).toBe(t('bootRetry'));
    expect(document.getElementById('legend')!.hasAttribute('hidden')).toBe(true);
  });

  it('the help hint is marked on a first visit only', async () => {
    vi.stubGlobal('fetch', network());
    initAll();
    await main();
    expect(document.getElementById('help-btn')!.classList.contains('hint')).toBe(true);
    expect(localStorage.getItem('pk-help-hint')).toBe('1');
  });

  it('without WebGL the app opens as a list, says why, and keeps the map toggle out of reach', async () => {
    vi.restoreAllMocks();                                // happy-dom: getContext('webgl2') is null
    vi.stubGlobal('fetch', network());
    localStorage.setItem('pk-view', 'map');
    initAll();
    await main();
    expect(S.map).toBeNull();
    expect(S.view).toBe('list');
    expect(document.body.classList.contains('no-map')).toBe(true);
    const b = document.getElementById('view-map') as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.title).toBe(t('noMapWebGL'));
    vi.advanceTimersByTime(50);
    expect(document.getElementById('toast')!.textContent).toBe(t('noMapWebGL'));
    expect(document.getElementById('listview')!.hidden).toBe(false);
  });

  it('without WebGL and a 404 path, the WebGL notice shows first and the not-found notice follows once it hides', async () => {
    vi.restoreAllMocks();                                // happy-dom: getContext('webgl2') is null
    vi.stubGlobal('fetch', network());
    document.body.dataset.notfound = '1';
    try {
      initAll();
      await main();
      vi.advanceTimersByTime(30);
      expect(document.getElementById('toast')!.textContent).toBe(t('noMapWebGL'));
      // the WebGL notice's own 8s, then the queued not-found notice's own reveal
      vi.advanceTimersByTime(8000);
      vi.advanceTimersByTime(30);
      expect(document.getElementById('toast')!.textContent).toBe(t('linkNotFound', unresolvedFromPath()));
    } finally {
      delete document.body.dataset.notfound;    // setup.ts only replaces #app's innerHTML, not body's own attributes
    }
  });

  it('a map the engine cannot build leaves the reader the list, not the boot-failure screen', async () => {
    // the probe (beforeEach) says WebGL2 is there, and MapLibre's constructor
    // throws all the same. Unguarded, main() rejected and the reader got the
    // boot-failure screen instead of the list the spec gives a browser with no
    // map — the same list the no-WebGL path above lands on.
    mapThrowsOnce();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', network());
    localStorage.setItem('pk-view', 'map');
    initAll();
    await main();
    expect(S.map).toBeNull();
    expect(S.view).toBe('list');
    expect(document.body.classList.contains('no-map')).toBe(true);
    expect((document.getElementById('view-map') as HTMLButtonElement).disabled).toBe(true);
    expect(document.querySelector('#app .boot-fail')).toBeNull();
    vi.advanceTimersByTime(50);
    expect(document.getElementById('toast')!.textContent).toBe(t('noMapWebGL'));
    expect(document.getElementById('listview')!.hidden).toBe(false);
    expect(err).toHaveBeenCalled();                    // and the reason is in the console
  });

  it('bootFailed and framePad stand on their own', () => {
    S.DATA = DATA;
    // framePad measures #panel, and the failure screen below removes it: the
    // order here is the order the app itself can only take
    const pad = framePad();
    expect(Object.keys(pad).sort()).toEqual(['bottom', 'left', 'right', 'top']);
    expect(Object.values(pad).every(n => n >= 12)).toBe(true);
    bootFailed('bootFailSub');
    expect(document.querySelector('#app .boot-fail')).toBeTruthy();
    expect(document.querySelector('#app .boot-fail p:last-of-type')!.textContent).toBe(t('bootFailSub'));
    S.map = null;
    expect(updateMapLabels()).toBeUndefined();     // nothing to label before the map exists
  });
});
