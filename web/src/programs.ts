import { isChosen, refocus, toggleChoice } from "./chance";
import { renderChartCard } from "./chart";
import { renderCatNote, renderLegend } from "./chrome";
import { esc, progName, sheetLens } from "./helpers";
import { t } from "./i18n";
import { renderListView } from "./listview";
import { drawMarkers, setLevels } from "./map";
import { clearScope, renderSide, setSheetLens, widenFor } from "./sidebar";
import { S } from './state';
import { play, POP, still } from "./motion";
import { listHtml } from "./templates";
import { bindTips, hideTip, showTip } from "./tips";

/* ================= program list ================= */
// A wish added or removed changes one thing in the sheet, its pick: set it
// where it stands, so its transitions run and focus never leaves it. Turning
// on, it answers with a small spring.
export function syncPicks() {
  const set = (b: any, on: boolean, name?: string) => {
    if (b.classList.contains('on') === on) return;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', t(on ? 'pickRemove' : 'pickAdd') + (name ? ` – ${name}` : ''));
    b.title = t(on ? 'pickRemove' : 'pickAdd');
    if (on && !still()) play(b, [{ transform: 'scale(.86)' }, { transform: 'none' }], POP);
  };
  const s = S.current;
  if (s) document.querySelectorAll('#s-list .pick').forEach((b: any) => set(b, isChosen(s, s.programs[+b.dataset.idx])));
  // the List view's programme-area rows carry the same toggle
  if (S.DATA) document.querySelectorAll('#listview .pick').forEach((b: any) => {
    const x = S.DATA!.schools[+b.dataset.si], p = x && x.programs[+b.dataset.idx];
    if (p) set(b, isChosen(x, p), `${progName(p)}, ${x.name}`);
  });
}
// The rows a note shows go in among those there already: the last one in sight
// stays where it is, or the reader is left among programmes they were not reading.
function holdRow(redraw: () => void) {
  const sc = document.querySelector('#side > .scroll');
  const at = [...document.querySelectorAll<HTMLElement>('#s-list .prow')].filter(r => { const b = r.getBoundingClientRect(); return b.height && b.bottom > 72 && b.top < innerHeight; }).pop();
  const top = at?.getBoundingClientRect().top || 0;
  redraw();
  const now = at && document.querySelector(`#s-list .prow[data-idx="${at.dataset.idx}"]`);
  if (now && sc) sc.scrollTop += (now.getBoundingClientRect().top - top) / (parseFloat(getComputedStyle(sc).zoom) || 1);
}
export function renderList() {
  // The sheet's utdanningsprogram lens (sheetLens). Selecting a
  // programme-area row narrows the chart but never the list or the map.
  // (The programme-area filter box was removed 2 Sept 2026 — the longest list
  // is 41 rows, short enough to scroll — so the lens is the only filter left.)
  const scope = sheetLens() !== 'all' ? sheetLens() : null;
  const el = document.getElementById('s-list');
  // the chart card may stand in a row about to be drawn again: take it home first
  const card = document.querySelector('#side .chart-card');
  if (card && el!.contains(card)) el!.after(card);
  el!.innerHTML = listHtml(S.current!, scope);
  const open = el!.querySelector('.prow.sel');
  if (card && open) open.after(card);
  el!.querySelector('.lvnote')?.addEventListener('click', () => {
    holdRow(() => setLevels(!S.allLevels));
    refocus('#s-list .lvnote', '#s-list .prow button.nm');
  });
  el!.querySelector('.oldnote')?.addEventListener('click', () => {
    S.showOld = !S.showOld;
    try { localStorage.setItem('pk-showold', S.showOld ? '1' : '0'); } catch (e) {}
    // Everything that counts the shown set follows: the lens (hiding history
    // can leave it empty), the dots and their tooltips, the legend's count,
    // the note under the select and the List view's rows.
    widenFor(S.current);
    drawMarkers(); renderLegend(); renderCatNote();
    if (S.view === 'list') renderListView();
    holdRow(renderSide);
    refocus('#s-list .oldnote', '#s-list .prow button.nm');
  });
  // Each of these redraws the list under the pressed control; the refocus puts
  // a keyboard reader back on it rather than on <body>.
  el!.querySelector('.scope-all')?.addEventListener('click', () => {
    clearScope();
    refocus('#s-list .cat-head[data-cat="' + scope + '"]', '#s-list .prow button.nm');
  });
  el!.querySelectorAll('.cat-head[data-cat]').forEach((b: any) => b.onclick = () => {
    const cat = b.dataset.cat;
    S.chart.prog = null; setSheetLens(cat);
    refocus(`#s-list .cat-head[data-cat="${cat}"]`, '#s-list .scope-all', '#s-list .prow button.nm');
  });
  // the whole row opens the programme's own line under it; its name carries the focus
  el!.querySelectorAll('.prow').forEach((r: any) => r.onclick = ev => {
    if (ev.target.closest('.pick')) return;
    // a second press on the open row closes it. The row pressed stays where it
    // is on screen, though the chart leaves a row above it
    const p = S.current!.programs[+r.dataset.idx], top = r.getBoundingClientRect().top;
    S.chart.prog = S.chart.prog === p ? null : p;
    renderChartCard(); renderList();
    const now = document.querySelector(`#s-list .prow[data-idx="${r.dataset.idx}"]`), sc = document.querySelector('#side > .scroll');
    // rects are the window's pixels, and the scroller's own are zoomed with the text size
    const z = sc ? parseFloat(getComputedStyle(sc).zoom) || 1 : 1;
    if (now && sc) sc.scrollTop += (now.getBoundingClientRect().top - top) / z;
    // the chart opens under its row: from a row low on the screen it opened out of
    // sight, and the press seemed to do nothing
    const card = S.chart.prog && document.querySelector('.chart-card');
    if (now && sc && card) {
      const v = sc.getBoundingClientRect(), over = card.getBoundingClientRect().bottom - v.bottom + 12;
      const room = now.getBoundingClientRect().top - v.top - 72;       // the school's name stands over the rows
      if (over > 0 && room > 0) sc.scrollBy({ top: Math.min(over, room) / z, behavior: still() ? 'auto' : 'smooth' });
    }
    if (S.chart.prog) play(document.querySelector('.chart-card'), [{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease' });
    refocus(`#s-list .prow[data-idx="${r.dataset.idx}"] button.nm`);
  });
  el!.querySelectorAll('.pick').forEach((k: any) => k.onclick = ev => {
    ev.stopPropagation();
    toggleChoice(S.current, S.current!.programs[+k.dataset.idx]);
    refocus(`#s-list .pick[data-idx="${k.dataset.idx}"]`);
  });
  bindTips(el);
  // what a chip or the level says on hover, on keyboard focus too
  el!.querySelectorAll('.prow button.nm').forEach((b: any) => {
    const row = b.closest('.prow'), c = row.querySelector('.ch[data-tip], .soft[data-tip]');
    const entry = t('levels')[row.querySelector('.lv')?.textContent.trim()];
    const html = c ? esc(c.dataset.tip) : entry ? `<b>${esc(entry[0])}</b><br>${esc(entry[1])}` : '';
    if (!html) return;
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) showTip(b, html); });
    b.addEventListener('blur', hideTip);
    b.addEventListener('keydown', ev => {
      if (ev.key === 'Escape' && !document.getElementById('tip')!.hidden) { hideTip(); ev.stopPropagation(); }
    });
  });
}

export function initPrograms() {
}
