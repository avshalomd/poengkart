import { renderPointsField } from "./chance";
import { renderCatNote, renderLegend } from "./chrome";
import { esc, isCurrentSchool, staleBefore, staleCounties } from "./helpers";
import { t } from "./i18n";
import { hideSheet, openSheetHistory, setModalTrap, showSheet } from "./intro";
import { setLang } from "./lang";
import { openAdvisor } from "./listview";
import { drawMarkers, setLevels, setMapStyle, setPrivate, setStale } from "./map";
import { listLayout, renderSide, sideTrap } from "./sidebar";
import { S } from './state';
import { bindTitleTips } from "./tips";
import type { Prefs } from './types';

/* ================= preferences: theme, text size, colours ================= */
export const PREFS: Prefs = { theme: 'auto', font: 'n', cvd: false };
export function loadPrefs() {
  try {
    const th = localStorage.getItem('pk-theme');
    if (th === 'light' || th === 'dark') PREFS.theme = th;
    const f = localStorage.getItem('pk-font');
    if (f === 'lg' || f === 'xl') PREFS.font = f;
    PREFS.cvd = localStorage.getItem('pk-cvd') === '1';
  } catch (e) {}
}
export function applyPrefs(rerender) {
  const de = document.documentElement;
  if (PREFS.theme === 'auto') delete de.dataset.theme; else de.dataset.theme = PREFS.theme;
  if (PREFS.font === 'n') delete de.dataset.font; else de.dataset.font = PREFS.font;
  if (PREFS.cvd) de.dataset.cvd = '1'; else delete de.dataset.cvd;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m: any) => {
    m.content = PREFS.theme === 'dark' ? '#0e1116' : PREFS.theme === 'light' ? '#2a78d6' : m.dataset.c;
  });
  try {
    if (PREFS.theme === 'auto') localStorage.removeItem('pk-theme');
    else localStorage.setItem('pk-theme', PREFS.theme);
    if (PREFS.font === 'n') localStorage.removeItem('pk-font');
    else localStorage.setItem('pk-font', PREFS.font);
    if (PREFS.cvd) localStorage.setItem('pk-cvd', '1');
    else localStorage.removeItem('pk-cvd');
  } catch (e) {}
  if (rerender && S.map) {
    setMapStyle(); drawMarkers(); renderLegend(); renderCatNote(); renderPointsField();
    if (S.current) renderSide();
    listLayout();                                               // a text size moves the breakpoints
    sideTrap(document.body.classList.contains('side-open'));
  }
}
/** Signed in to the rådgiver view on this browser, as far as it knows (radgiver.ts). */
const signedIn = () => { try { return !!localStorage.getItem('pk-adv'); } catch (e) { return false; } };
export function renderSettings() {
  document.getElementById('settings-h')!.textContent = t('settingsLabel');
  document.getElementById('settings-x')!.setAttribute('aria-label', t('close'));
  const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"' +
    ' stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/>' +
    '<path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"' +
    ' stroke-linejoin="round" aria-hidden="true"><path d="M20.4 14.3A8.5 8.5 0 0 1 9.7 3.6a8.5 8.5 0 1 0 10.7 10.7z"/></svg>';
  // opts: [value, contents, spoken label] — contents may be an icon, the
  // spoken label is what a screen reader (and the tooltip) gets
  // tip: what the setting covers, on the label for a pointer or a finger and as
  // the group's description for a screen reader
  const row = (key, label, opts, cur, tip = '') => `<div class="row"><div class="t"><span${tip ? ` class="tipped" title="${esc(tip)}"` : ''}>${esc(label)}</span></div>` +
    `<div class="seg" role="group" aria-label="${esc(label)}"${tip ? ` aria-describedby="set-${key}-tip"` : ''}>` + opts.map(([v, html, spoken]) =>
    `<button type="button" data-k="${key}" data-v="${v}" class="${cur === v ? 'on' : ''}"` +
    ` aria-pressed="${cur === v}"${spoken ? ` aria-label="${esc(spoken)}" title="${esc(spoken)}"` : ''}>${html}</button>`)
    .join('') + `</div>` + (tip ? `<span id="set-${key}-tip" hidden>${esc(tip)}</span>` : '') + `</div>`;
  const stale = S.DATA ? S.DATA.schools.filter(s => !isCurrentSchool(s)).length : 0;
  const goneF = S.DATA ? staleCounties() : [];
  const goneTxt = goneF.length < 2 ? goneF.join('') : goneF.slice(0, -1).join(', ') + t('listAnd') + goneF[goneF.length - 1];
  document.getElementById('settings-body')!.innerHTML =
    // what the map and the list show, how the app looks, and the way in for the invited
    `<section><h3>${esc(t('setGrpShow'))}</h3>` + row('levels', t('levelsSumLabel'), [['1', 'Vg1'], ['all', esc(t('levelsChipAll'))]], S.allLevels ? 'all' : '1', t('setLevelsHint')) +
    (stale ? row('stale', t('setStale'), [['0', esc(t('setStaleHide'))], ['1', esc(t('setStaleShow'))]], S.showStale ? '1' : '0',
      t('setStaleHint', stale, staleBefore(), goneTxt)) : '') +
    (S.PRIV.length ? row('private', t('setPrivate'), [['0', esc(t('setStaleHide'))], ['1', esc(t('setStaleShow'))]], S.showPrivate ? '1' : '0',
      t('setPrivateHint', S.PRIV.length)) : '') + `</section><section><h3>${esc(t('setGrpLook'))}</h3>` +
    row('lang', t('langLabel'), [['no', 'NO'], ['en', 'EN']], S.lang) +
    row('theme', t('setTheme'), [['auto', esc(t('setThemeAuto'))], ['light', SUN, t('setThemeLight')], ['dark', MOON, t('setThemeDark')]], PREFS.theme) +
    row('font', t('setFont'), [['n', esc(t('setFontN'))], ['lg', esc(t('setFontL'))], ['xl', esc(t('setFontX'))]], PREFS.font) +
    row('cvd', t('setColors'), [['0', esc(t('setColorsStd'))], ['1', esc(t('setColorsCvd'))]], PREFS.cvd ? '1' : '0') + '</section><section>' +
    // not a choice but a door: the rådgiver view, for those who are invited
    `<div class="row"><div class="t"><span class="tipped" title="${esc(t('setAdvHint'))}">${esc(t('setAdv'))}</span></div>` +
    `<button type="button" class="door" aria-describedby="set-adv-tip">${esc(t(signedIn() ? 'setAdvOpen' : 'setAdvIn'))}</button>` +
    `<span id="set-adv-tip" hidden>${esc(t('setAdvHint'))}</span></div></section>`;
  bindTitleTips(document.getElementById('settings-body'));
  (document.querySelector('#settings .door') as HTMLElement).onclick = () => { closeSettings(); openAdvisor(); };
  document.getElementById('settings-body')!.querySelectorAll('.seg button').forEach((b: any) => {
    b.onclick = () => {
      const k = b.dataset.k, v = b.dataset.v;
      if (k === 'lang') setLang(v);            // re-renders this sheet
      else if (k === 'levels') { setLevels(v === 'all'); renderSettings(); }
      else if (k === 'stale') { setStale(v === '1'); renderSettings(); }
      else if (k === 'private') { setPrivate(v === '1'); renderSettings(); }
      else {
        if (k === 'cvd') PREFS.cvd = v === '1';
        else PREFS[k] = v;
        applyPrefs(true); renderSettings();
      }
      // innerHTML replaced the pressed button; put focus back on its successor
      (document.querySelector(`#settings .seg button[data-k="${k}"][data-v="${v}"]`) as any)?.focus();
    };
  });
}
export function openSettings() {
  renderSettings();
  showSheet('settings');
  setModalTrap();
  openSheetHistory();
  setTimeout(() => (document.querySelector('#settings .seg button.on') as any)?.focus(), 40);
}
export function closeSettings(fromHistory?) {
  if (!fromHistory && (history.state || {}).pkSheet) { history.back(); return; }
  hideSheet('settings');
  setModalTrap();
  // a text size can turn the school sheet full-screen and hide the panel with
  // this button in it, and focus() on a hidden button left focus on <body>
  const b: any = document.getElementById('settings-btn');
  (b && b.offsetParent ? b : document.querySelector('#side.open #s-photo .close') || document.getElementById('panel'))?.focus();
}

export function initPrefs() {
}
