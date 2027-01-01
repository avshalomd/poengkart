export { BANDS, ZQ_GRID, errCdf, chanceOf, bucketOf, pct, pctS, chanceMode, modelEntry, predFor, schoolChance, finalRoundBridge, chanceFinal, okChoice, progKeyMap, isChosen, OPEN_CHANCE, OPEN_CHANCE_LOW, CHANCE_CAP, openOnly, openChance, targetYear } from './forecast';
import type { TextKey } from './i18n';
import { liftMapControls, renderLegend } from "./chrome";
import { bucketOf, CHANCE_CAP, chanceMode, chanceOf, openChance, okChoice, pct, pctS, predFor, progKeyMap } from "./forecast";

const UP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>';
const DOWN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
import { cssVar, esc, fmt, fmtAvg, progName, round1, slug, X_ICON } from "./helpers";
import { homeSelect, saveHome } from './homeui';
import { t } from "./i18n";
import { toast } from "./locate";
import { foldIfCrowded, mapZoom, recolourMap, reframeCard, viewSchool } from "./map";
import { EASE, easeOut, play, still } from "./motion";
import { syncPicks } from "./programs";
import { openSide, renderSide } from "./sidebar";
import { S } from './state';
import { bindTitleTips, say } from "./tips";
import type { Program, School } from './types';

export const bucketColor = b => cssVar(b === 'likely' ? '--good' : b === 'possible' ? '--dot-possible' : '--dot-unlikely');
export function pickNote(msg) {
  // the .vnote in the choices box says the same thing, but on a phone that
  // box is hidden behind the open school sheet — the refusal must appear
  // where the tap happened, or the tap looks like it did nothing
  let el = document.getElementById('pick-note');
  if (!el) {
    el = document.createElement('div');
    el.id = 'pick-note';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = '\u26a0 ' + msg;
  // Centred on the window it lay across the edge of a school sheet beside the
  // map, and over the legend's corner. Centre it on the free part instead, and
  // clear the legend beside it, or above it where the strip is too narrow.
  const sd = document.getElementById('side')!.getBoundingClientRect();
  const right = document.body.classList.contains('side-open') && sd.width > 0 && sd.left > 0 ? innerWidth - sd.left + 16 : 16;
  const lg = document.getElementById('legend')?.getBoundingClientRect();
  const nearLegend = lg && lg.height && lg.top < innerHeight - 70;
  el.style.right = right + 'px';
  el.style.left = el.style.bottom = '';
  if (nearLegend && innerWidth - right - (lg.right + 12) >= 280) el.style.left = Math.round(lg.right + 12) + 'px';
  else if (nearLegend) el.style.bottom = Math.round(innerHeight - lg.top + 12) + 'px';
  el.classList.add('show');
  clearTimeout(S.pickNoteTimer as ReturnType<typeof setTimeout>);
  S.pickNoteTimer = setTimeout(() => el.classList.remove('show'), 4500);
}
export function toggleChoice(s, p) {
  const k = progKeyMap(s).get(p);
  const i = S.choices.findIndex(c => c.f === s.fylke && c.s === s.name && c.k === k);
  S.choicesNote = null;
  if (i >= 0) { S.choices.splice(i, 1); choiceMove = { added: false }; }
  else {
    // vigo's own limits, so the list can only hold an application that could
    // actually be submitted: ten ranked wishes, and a Vg1 application names
    // at most three different utdanningsprogram
    const items = S.choices.map(resolveChoice).filter(Boolean) as Wish[];
    const refuse = (key: TextKey) => {
      S.choicesNote = key;
      renderChoices();
      // the note is rendered inside #choices; on a desktop that card scrolls,
      // and the note landed 200px below its fold with nothing else happening
      const note: any = document.querySelector('#choices .vnote'), card = document.getElementById('panel');
      const onScreen = note && note.offsetParent && card && (() => {
        const n = note.getBoundingClientRect(), c = card.getBoundingClientRect();
        // and in the window, with no sheet over it: a phone's list is read far below the card
        const over = document.elementFromPoint?.(n.left + 4, (n.top + n.bottom) / 2);
        return n.top >= c.top && n.bottom <= c.bottom + 1 && (over === undefined || (!!over && note.contains(over)));
      })();
      if (!onScreen) pickNote(t(key)); else say(t(key));
    };
    if (items.length >= 10) { refuse('vigoMaxWishes'); return; }
    if (p.level === 'Vg1') {
      const cats = new Set(items.filter(x => x.p.level === 'Vg1').map(x => x.p.category));
      if (!cats.has(p.category) && cats.size >= 3) { refuse('vigoMaxProgs'); return; }
    }
    S.choices.push({ f: s.fylke, s: s.name, k });
    choiceMove = { added: true };
  }
  saveChoices();
  renderChoices();
  syncPicks();
  say(t(i >= 0 ? 'choicesTaken' : 'choicesAdded', `${progName(p)}, ${s.name}`, S.choices.length));
}
const saveChoices = () => { try { localStorage.setItem('pk-choices', JSON.stringify(S.choices)); } catch (e) {} };
/** Put back a whole list at once (the rådgiver chat fills it, and its undo). */
export function setChoices(list: typeof S.choices) {
  S.choices = list.slice();
  S.choicesNote = null;
  saveChoices();
  renderChoices();
  syncPicks();
}
// A vigo application is ranked: the first wish is the one you get if you can.
// A wish moves one place up or down; the list is redrawn and focus stays on
// the arrow that was pressed, or its twin once the wish reaches an end.
export function moveChoice(i: number, by: number) {
  const j = i + by;
  if (j < 0 || j >= S.choices.length) return;
  [S.choices[i], S.choices[j]] = [S.choices[j], S.choices[i]];
  S.choicesNote = null;
  saveChoices();
  renderChoices();
  const btn = (d: string) => document.querySelector(`#choices .mv[data-i="${j}"][data-d="${d}"]:not([disabled])`);
  refocus(btn(by < 0 ? 'up' : 'dn'), btn(by < 0 ? 'dn' : 'up'), '#choices-copy');
}
/** One wish's chance at the reader's points, as the list prints it: a
    forecast's figure, near-certain for an area that never had a waiting list,
    or null where there is nothing to go on. */
export function wishChance(s: School, p: Program): { c: number; open: boolean; out?: boolean } | null {
  const pr = predFor(s, p);
  if (pr) return { c: chanceOf(pr, S.myPoints), open: false, out: !!pr.out };
  const c = openChance(s, p, S.myPoints!);
  return c === null ? null : { c, open: true };
}
// «over 95 %» past the cap: two areas at one school, or two schools in one
// town, are not independent draws, so a figure like «ca. 100 %» claims more
// than the arithmetic behind it knows
// With several wishes the figure is a ceiling: counted as independent they
// overstate by 3–6 points on a typical list (wish_list_check in tools/model.py),
// so it reads «inntil». One wish is that wish's own calibrated chance: «ca.»
export const anyChanceText = (c: number, n: number) => c > CHANCE_CAP ? t('choicesAnyOver', pct(CHANCE_CAP))
  : t(n > 1 ? 'choicesAnyUpTo' : 'choicesAny', pct(c));
// the same figure for the folded list's one line on a phone
export const anyChanceBrief = (c: number, n: number) => {
  const how = t('choicesBriefHow');
  return c > CHANCE_CAP ? t('choicesBrief', how.over, pct(CHANCE_CAP)) : t('choicesBrief', n > 1 ? how.upTo : how.about, pct(c));
};
/** The list as plain text, to paste into a message or a planning note. */
export function choicesText(): string {
  const items = S.choices.map(resolveChoice).filter(Boolean) as Wish[];
  const pts = chanceMode();
  const lines = [pts ? t('copyHeadPts', fmtAvg(S.myPoints)) : t('copyHead')];
  let pNone = 1, n = 0;
  items.forEach(({ s, p }, i) => {
    let tail = '';
    if (pts) {
      const w = wishChance(s, p);
      if (w) { n++; pNone *= 1 - w.c; }
      tail = !w ? t('choicesNoPred') : w.open ? t('listOpen') : `${pctS(w.c)} (${t(`band_${bucketOf(w.c)}`)}${w.out ? ', ' + t('homeCopy') : ''})`;
    }
    lines.push(`${i + 1}. ${s.name} – ${progName(p)} (${p.level})${tail ? ': ' + tail : ''}`);
  });
  if (pts && n) lines.push('', anyChanceText(1 - pNone, n) + (n < items.length ? ' ' + t('choicesPartial', n, items.length) : ''));
  const d = new Date(), dd = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
  lines.push('', t('copyFoot', location.host || 'poengkart.no', dd));
  return lines.join('\n');
}
let copied: ReturnType<typeof setTimeout>;
export async function copyChoices() {
  const txt = choicesText();
  let ok = false;
  try { await navigator.clipboard.writeText(txt); ok = true; } catch (e) {
    // no clipboard API (an http page, an old browser): the textarea way
    const ta = document.createElement('textarea');
    ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch (e2) {}
    ta.remove();
  }
  if (!ok) { toast(t('choicesCopyFail')); return; }
  // the button says it, where the reader is looking
  const b = document.getElementById('choices-copy');
  if (b) { b.textContent = t('choicesCopied'); clearTimeout(copied); copied = setTimeout(() => { if (b.isConnected) b.textContent = t('choicesCopy'); }, 2500); }
  say(t('choicesCopiedSaid'));
}
// A redraw that replaces the focused control drops focus to <body>, and a
// keyboard or screen-reader user loses their place. Put it on the first of the
// given successors that is on screen, as renderSettings does; a focus the redraw
// did not touch is left alone. A control hidden with its container (Tøm, once
// the wishes are gone) still holds focus until the browser tidies up, so it
// counts as lost too. getClientRects, not offsetParent, which is null for a
// fixed element as well as a hidden one.
export function refocus(...cands) {
  const shown = el => el && el.isConnected && el.getClientRects().length > 0;
  const a = document.activeElement;
  if (a && a !== document.body && shown(a)) return;
  for (const c of cands) {
    const el = typeof c === 'string' ? document.querySelector(c) : c;
    if (shown(el)) { el.focus({ preventScroll: true }); return; }
  }
}
/** A wish that still resolves against the dataset: the school and the row. */
export type Wish = { s: School; p: Program };
export function resolveChoice(c) {
  if (!okChoice(c) || !S.DATA) return null;
  // A school respelled without moving its address («St.Olav» became «St. Olav»,
  // 22 Sept 2026) is the same school: find it by its slug and re-key the wish.
  let s = S.DATA.schools.find(x => x.fylke === c.f && x.name === c.s);
  if (!s) {
    s = S.DATA.schools.find(x => x.fylke === c.f && slug(x.name) === slug(c.s));
    if (s) c.s = s.name;
  }
  if (!s) return null;
  const km = progKeyMap(s);
  let p = s.programs.find(q => km.get(q) === c.k);
  // A refresh that tidies a label («SK 3år» to «SK 3 år») or joins two spellings
  // of one series changes the key, and the wish was pruned for good. Find the
  // series by its name at another position, or by a former label the pipeline
  // keeps in aliases, and re-key the wish to it.
  if (!p) {
    // a joined series can also settle on one level of a «Vg2/Vg3» row
    const [name, level = ''] = c.k.split('|'), lv = q => q.level === level || level.split('/').includes(q.level);
    p = s.programs.find(q => lv(q) && q.program.toLowerCase() === name)
      || s.programs.find(q => lv(q) && (q.aliases || []).includes(name));
    if (p) c.k = km.get(p);
  }
  return p ? { s, p } : null;
}
// What the last toggle did, for the redraw it causes to show: a wish added
// opens its row at the foot of the list, and on any toggle the band bar
// re-divides from where it stood and the totals crossfade.
let choiceMove: { added: boolean } | null = null;
type ChoicesWas = { segs: Record<string, { x: number; w: number }>; head: Element | null; sum: Element | null };
function choicesWas(box: HTMLElement): ChoicesWas {
  const bar = box.querySelector('.bar'), segs = {};
  if (bar) {
    const b = bar.getBoundingClientRect();
    bar.querySelectorAll('span').forEach(sp => { const r = sp.getBoundingClientRect(); segs[sp.className] = { x: r.left - b.left, w: r.width }; });
  }
  return { segs, head: box.querySelector('.h > span')?.cloneNode(true) as Element || null,
           sum: box.querySelector('.sum')?.cloneNode(true) as Element || null };
}
function showChoiceMove(box: HTMLElement, added: boolean, was: ChoicesWas | null) {
  const calm = still(), fade = (el, ms = 200) => play(el, [{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: 'ease' });
  if (!was) {                              // the list itself has just appeared
    if (calm) fade(box);
    else play(box, [{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: EASE.out });
    return;
  }
  const row = added ? box.querySelector('.list .row:last-child') as HTMLElement : null;
  if (row && calm) fade(row);
  else if (row) {
    const cs = getComputedStyle(row);
    row.style.overflow = 'hidden';
    const open = play(row, [{ height: '0px', paddingTop: '0px', paddingBottom: '0px' },
      { height: row.offsetHeight + 'px', paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom }], { duration: 240, easing: EASE.out });
    if (open) void open.finished.catch(() => {}).then(() => { row.style.overflow = ''; }); else row.style.overflow = '';
    play(row, [{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }],
      { duration: 220, delay: 60, easing: EASE.out, fill: 'backwards' });
  }
  const lag = added ? 120 : 0, bar = box.querySelector('.bar');
  if (bar && !Object.keys(was.segs).length) fade(bar);
  else if (bar && !calm) {
    const b = bar.getBoundingClientRect();
    bar.querySelectorAll('span').forEach(sp => {
      const o = was.segs[sp.className], r = sp.getBoundingClientRect(), x = r.left - b.left;
      if (!o || !r.width || (o.x === x && o.w === r.width)) return;
      play(sp, [{ transform: `translateX(${o.x - x}px) scaleX(${o.w / r.width})` }, { transform: 'none' }],
        { duration: 320, delay: lag, easing: EASE.io, fill: 'backwards' });
    });
  }
  // The old line stays over the new one, blurring out as the new one
  // sharpens. The copy is a sibling in a class of its own (.h-was, .sum-was),
  // placed just before the line so it stands where the line stands and moves
  // with it as the new row opens: nothing that reads .h or .sum can find it.
  const cross = (now: Element | null, old: Element | null, at: Element | null, kind: string) => {
    if (!now || !old || !at || now.textContent === old.textContent) return;
    if (calm) { play(now, [{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease' }); return; }
    const ghost = document.createElement('div');
    ghost.className = `${kind}-was xf-old`;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.append(...(kind === 'sum' ? [...old.childNodes] : [old]));
    at.before(ghost);
    // a margin collapses into the one above it for the line, not for the copy
    const dy = now.getBoundingClientRect().top - ghost.getBoundingClientRect().top;
    if (dy) ghost.style.marginTop = `${parseFloat(getComputedStyle(ghost).marginTop) + dy}px`;
    const out = play(ghost, [{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(2px)' }],
      { duration: 180, delay: lag, easing: EASE.out, fill: 'both' });
    if (out) void out.finished.catch(() => {}).then(() => ghost.remove()); else ghost.remove();
    play(now, [{ opacity: 0, filter: 'blur(2px)' }, { opacity: 1, filter: 'blur(0px)' }],
      { duration: 220, delay: lag + 40, easing: EASE.out, fill: 'backwards' });
  };
  cross(box.querySelector('.h > span'), was.head, box.querySelector('.h'), 'h');
  cross(box.querySelector('.sum'), was.sum, box.querySelector('.sum'), 'sum');
}
export function renderChoices() {
  const box = document.getElementById('choices');
  if (!S.DATA) return;
  // a toggle's motion, measured from the list as it stands; none when the
  // list is not on screen (a phone's sheet covers it)
  const move = choiceMove;
  choiceMove = null;
  const was = move && !box!.hidden && box!.getClientRects().length ? choicesWas(box!) : null;
  // a school or programme the dataset has since dropped or renamed leaves an
  // entry that can never render again; prune it rather than carry it forever.
  // A re-keyed wish is saved under its new key, and two spellings joined into
  // one series keep one wish.
  const before = JSON.stringify(S.choices), seen = new Set();
  const kept = S.choices.filter(c => resolveChoice(c))
    .filter(c => { const id = `${c.f}|${c.s}|${c.k}`; return !seen.has(id) && seen.add(id); });
  if (JSON.stringify(kept) !== before) {
    S.choices = kept;
    try { localStorage.setItem('pk-choices', JSON.stringify(S.choices)); } catch (e) {}
  }
  const items = S.choices.map(resolveChoice).filter(Boolean) as Wish[];
  box!.hidden = !items.length;
  if (!items.length) return;
  const later = items.some(({ p }) => p.level !== 'Vg1');   // the level only where they differ
  let rows = '', L = 0, R = 0, U = 0, n = 0, pNone = 1;
  items.forEach(({ s, p }, i) => {
    let chip = '';
    if (chanceMode()) {
      const w = wishChance(s, p);
      if (w) {
        const b = bucketOf(w.c);
        n++; if (b === 'likely') L++; else if (b === 'possible') R++; else U++;
        pNone *= 1 - w.c;
        chip = w.open ? `<span class="ch b-likely" title="${esc(t('openNearTitle'))}">${esc(t('listOpen'))}</span>`
          : `<span class="ch b-${b}">${pctS(w.c)}</span>`;
      } else chip = `<span class="ch none">${esc(t('choicesNoPred'))}</span>`;
    }
    // each row names its own school and programme: "Remove from my choices",
    // repeated identically down a list, tells a screen reader nothing
    const what = `${progName(p)}, ${p.level}`, said = later ? what : progName(p);
    const mv = (d, glyph, off) => `<button class="mv" data-i="${i}" data-d="${d}"${off ? ' disabled' : ''}` +
      ` aria-label="${esc(t(d === 'up' ? 'choicesUpOne' : 'choicesDownOne', s.name, what, i + 1))}">${glyph}</button>`;
    rows += `<div class="row"><span class="rk" aria-hidden="true">${i + 1}.</span>` +
      `<button class="who" data-i="${i}" title="${esc(t('choicesOpen'))}"` +
        ` aria-label="${esc(t('choicesOpenOne', s.name, what))}">` +
        `<span class="sc">${esc(s.name)}</span><span class="pr">${esc(said)}</span></button>` +
      chip + `<span class="mvs">${mv('up', UP_ICON, i === 0)}${mv('dn', DOWN_ICON, i === items.length - 1)}</span>` +
      `<button class="rm" data-i="${i}"` +
        ` aria-label="${esc(t('choicesRemoveOne', s.name, what))}">${X_ICON}</button></div>`;
  });
  let sum = '';
  if (chanceMode() && n) {
    const bar = [['likely', L], ['possible', R], ['unlikely', U]]
      .map(([b, k]: any) => `<span class="b-${b}" style="width:${100 * k / n}%"></span>`).join('');
    sum = `<div class="bar">${bar}</div><div class="sum"><b>${esc(t('choicesSum', L, R, U))}</b>` +
      `<span class="any"><span class="tipped" title="${esc(t('choicesAnyTitle'))}">${esc(anyChanceText(1 - pNone, n))}</span></span>` +
      (n < items.length ? `<span class="part">${esc(t('choicesPartial', n, items.length))}</span>` : '') +
      (L ? '' : `<span class="nudge">⚠ ${esc(t('choicesNudge'))}</span>`) + `</div>`;
  } else if (!chanceMode()) {
    sum = `<div class="sum">${esc(t('choicesNoPts'))}</div>`;
  }
  // On a phone the card with three wishes ended at 486 of 812px and left the
  // map a 170px strip, with «Ingen av ønskene er sannsynlige» under the card's
  // fold. There the list folds to one line, the head with the chance and the
  // warning sign, and opens on a tap; the fold button exists only at those
  // sizes (CSS), so a wider screen shows the whole list as before.
  const brief = chanceMode() && n ? anyChanceBrief(1 - pNone, n) + (L ? '' : ' ⚠') : '';
  const words = brief.replace(/ [^ ]+\s?[\d<>].*$/, '');      // the figure is the news: where there is no room the words give way
  box!.classList.toggle('folded', !S.choicesOpen);
  box!.innerHTML = `<div class="h"><span>${esc(t('choicesHead', items.length))}</span>` +
    `<button id="choices-fold" type="button" aria-expanded="${S.choicesOpen}" aria-controls="choices-list"` +
      ` aria-label="${esc(t('choicesFoldLabel', S.choicesOpen))}">` +
      `<span class="brief">${brief && `<span class="w">${esc(words)}</span> <b>${esc(brief.slice(words.length).trim())}</b>`}</span><span class="tg">${esc(t(S.choicesOpen ? 'choicesHide' : 'choicesShow'))}</span></button>` +
    `<span class="acts"><button id="choices-copy" type="button">${esc(t('choicesCopy'))}</button>` +
    `<button id="choices-clear">${esc(t('choicesClear'))}</button></span></div>` +
    `<div class="list" id="choices-list">${rows}</div>` +
    (S.choicesNote ? `<div class="vnote">⚠ ${esc(t(S.choicesNote))}</div>` : '') + sum;
  if (move && box!.getClientRects().length) showChoiceMove(box!, move.added, was);
  box!.querySelectorAll('.who').forEach((b: any) => b.onclick = () => {
    const { s } = items[+b.dataset.i]; openSide(s);
    if (s.lat && S.map && S.view === 'map') viewSchool(s, Math.max(mapZoom(), 10));
  });
  box!.querySelectorAll('.mv').forEach((b: any) => b.onclick = () => moveChoice(+b.dataset.i, b.dataset.d === 'up' ? -1 : 1));
  document.getElementById('choices-copy')!.onclick = () => { void copyChoices(); };
  document.getElementById('choices-fold')!.onclick = () => {
    S.choicesOpen = !S.choicesOpen;
    renderChoices();
    // opened on a phone the wishes take the legend's place as well (app.css)
    liftMapControls();
    const card = document.getElementById('panel');
    if (card && S.choicesOpen && S.view === 'map') card.scrollTop = 0;
    document.getElementById('choices-fold')?.focus({ preventScroll: true });
  };
  box!.querySelectorAll('.rm').forEach((b: any) => b.onclick = () => {
    const i = +b.dataset.i, { s, p } = items[i];
    toggleChoice(s, p);
    // the redraw removed the pressed ✕: the next one takes its place, then the
    // points field once the list is gone
    const rms = document.querySelectorAll('#choices .rm');
    refocus(rms[Math.min(i, rms.length - 1)], '#my-points', '#map-cat', '#panel-sum', '#panel');
  });
  bindTitleTips(box);
  // Up to ten deliberate picks behind one small underlined word: ask once
  // rather than pop a system dialog, and forget the question after a few
  // seconds so a stray tap cannot arm it and a later one confirm it.
  const clr = document.getElementById('choices-clear');
  clr!.onclick = () => {
    if (!clr!.dataset.armed) {
      clr!.dataset.armed = '1';
      clr!.textContent = t('choicesClearSure');
      clr!.classList.add('arm');
      clearTimeout((renderChoices as any).armTimer);
      (renderChoices as any).armTimer = setTimeout(() => {
        delete clr!.dataset.armed;
        clr!.textContent = t('choicesClear');
        clr!.classList.remove('arm');
      }, 4000);
      return;
    }
    clearTimeout((renderChoices as any).armTimer);
    S.choices = [];
    try { localStorage.removeItem('pk-choices'); } catch (e) {}
    renderChoices();
    syncPicks();
    refocus('#my-points', '#map-cat', '#panel-sum', '#panel');
    say(t('choicesCleared'));             // to the eye, the list is gone
  };
}
// Both a comma and a point are typed by real readers, so both are accepted
// whatever the interface language; «4,» is read as 4. Any number of decimals:
// an average worked out by hand comes as «4,583», and refusing it with «write
// an average between 1 and 6» contradicted the figure it stood under. It is
// kept to two decimals, the precision of a poenggrense, and reprinted so.
export const AVG_OK = /^\d{1,3}([.,]\d*)?$/;
/* The field takes a grade average (karaktersnitt), 1 to 6, because that is the
   figure a pupil knows (Vestfold's intake office, 30 Sept 2026), and keeps it
   as karakterpoeng, the average × 10, the unit every poenggrense is printed
   in. A figure outside 1–6 is never corrected for the reader. One that is ten
   times too big (points typed, or a separator that did not register: «45»,
   «30,2») or a hundred times («425») comes back with the average it probably
   stands for (`sug`), to be asked about; anything else gets only the rule. */
export function parseAverage(v) {
  const txt = String(v == null ? '' : v).trim();
  if (txt === '') return { pts: null, bad: false };
  if (!AVG_OK.test(txt)) return { pts: null, bad: true };
  const n = parseFloat(txt.replace(',', '.'));
  if (n >= 1 && n <= 6) return { pts: Math.round(n * 100) / 10, bad: false };
  const sug = n >= 10 && n <= 60 ? n / 10 : n >= 100 && n <= 600 ? n / 100 : null;
  return sug === null ? { pts: null, bad: true } : { pts: null, bad: true, sug: Math.round(sug * 100) / 100 };
}
// What localStorage holds is the karakterpoeng, through the same bounds as the
// field: a stored 999 used to colour the whole map on a score nobody can have.
export function storedPoints(v) {
  const n = v == null || v === '' ? NaN : Number(v);
  return n >= 10 && n <= 60 ? round1(n) : null;
}
let ptsDraft = false, ptsText = '';
// A figure set in one go (the ✕, the calculator, a suggestion the reader
// pressed) is an average as well; it is written into the field and applied.
export function onPoints(v) {
  ptsDraft = false;
  ptsText = String(v == null ? '' : v).trim();
  setPoints(ptsText);
  commitPoints();
  fitCard();
}
/* Typed, the field does nothing until the reader submits it: the ✓ beside it,
   Enter, or leaving the field. It used to act once the typing paused for
   250ms, which questioned «30» on the way to «3,02» and recoloured the map on
   half a figure. A draft is only text; the map, the list and the sheet keep
   the last submitted average. An emptied field has nothing left to mistype,
   so it clears at once. */
export function onPointsInput(v) {
  if (String(v).trim() === '') { onPoints(''); return; }
  ptsDraft = true;
  ptsText = String(v);
  renderPointsField();
}
export function submitPoints() {
  if (!ptsDraft) return;
  ptsDraft = false;
  ptsText = ptsText.trim();
  setPoints(ptsText);
  commitPoints();
  fitCard();
}
// Where the card cannot hold the figure and the note under it, it folds to one
// line and the figure. Not under one it could not read: that asks a question.
function fitCard() {
  if (S.myPoints !== null && !S.ptsBad) foldIfCrowded();
  reframeCard();
}
/* One button beside the field, two jobs: ✓ submits a draft, ✕ clears a
   submitted figure. It is one element so that it never disappears under the
   focus. Pressing ✓ with a pointer first takes the focus from the field, which
   submits the draft and turns the button into ✕ before the click arrives; the
   job is therefore the one the button had when the pointer went down. A click
   from the keyboard (detail 0) has no such gap. */
let actWasGo = false;
export function ptsActDown() { actWasGo = ptsDraft; }
export function ptsAct(e, field) {
  const go = e && e.detail ? actWasGo : ptsDraft;
  actWasGo = false;
  if (!go) { onPoints(''); refocus(field); return; }
  submitPoints();
  // a touch leaves the focus, and the keyboard, in the field: over the map
  const a = document.activeElement as HTMLElement | null;
  if (a && (a.id === 'my-points' || a.id === 's-points')) a.blur();
}
function setPoints(v) {
  const r: any = parseAverage(v);
  S.myPoints = r.pts;
  S.ptsBad = r.bad;
  S.ptsSug = r.sug ?? null;
  try {
    if (S.myPoints === null) localStorage.removeItem('pk-points');
    else localStorage.setItem('pk-points', String(S.myPoints));
  } catch (e) {}
  return r;
}
function commitPoints() {
  const chipsWere = !!document.querySelector('#s-list .ch:not(.none)');
  renderPointsField();
  renderChoices(); recolourMap(); renderLegend();
  if (S.current) { renderSide(); if (!chipsWere) countUpChips(); }
  // On a short screen the panel stops at the legend and scrolls inside, and the
  // note a submit produces landed under its bottom edge: at 320×568 the
  // question a refused figure asks was cut through the letters, and on a phone
  // held sideways it was out of sight, in the panel and in the sheet alike.
  // Shown once the legend, whose height sets the panel's, is laid out again.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    for (const id of ['pts-note', 's-pts-note']) {
      const note = document.getElementById(id);
      if (note && !note.hidden && note.getClientRects().length) note.scrollIntoView?.({ block: 'nearest' });
    }
    // folded, the note is not shown: the figure itself is what has to be in sight
    if (document.body.classList.contains('panel-folded')) document.getElementById('my-points')?.scrollIntoView?.({ block: 'nearest' });
  }));
}
// The first chips an open sheet shows count up from 0 to their figure, 50ms
// apart, taking the colour of each band as they pass 35 and 70 %: the scale
// taught once, on the rows the reader is looking at. A later edit changes
// them without counting. The chip ends on exactly the text it was drawn with.
function countUpChips() {
  const bottom = document.querySelector('#side > .scroll')!.getBoundingClientRect().bottom;
  const chips = [...document.querySelectorAll('#s-list .ch:not(.none)')]
    .filter(c => c.getClientRects().length && c.getBoundingClientRect().top < bottom).slice(0, 10) as HTMLElement[];
  chips.forEach((c, i) => {
    if (still()) { play(c, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease' }); return; }
    play(c, [{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }],
      { duration: 200, delay: i * 50, easing: EASE.out, fill: 'backwards' });
    const text = c.textContent || '', m = text.match(/^(\d+)(\s?%)$/), band = c.className;
    if (!m) return;
    const to = +m[1], t0 = performance.now() + i * 50;
    c.style.minWidth = c.offsetWidth + 'px';            // the row does not twitch as a digit is added
    const show = (n: number) => { c.textContent = n + m[2]; c.className = band.replace(/\bb-\w+/, 'b-' + bucketOf(n / 100)); };
    show(0);
    const tick = (now: number) => {
      if (!c.isConnected) return;
      const p = Math.min(1, Math.max(0, (now - t0) / 560));
      if (p < 1) { show(Math.round(to * easeOut(p))); requestAnimationFrame(tick); return; }
      c.textContent = text; c.className = band; c.style.minWidth = '';
    };
    requestAnimationFrame(tick);
  });
}
const GO_ICON = '<svg class="xi" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
export function renderPointsField() {
  const f = document.getElementById('pts-field');
  f!.hidden = !S.MODEL;
  if (!S.MODEL) return;
  // The text both fields hold: a draft as typed, a submitted average reprinted
  // from the figure (so a language toggle changes its decimal separator), a
  // refused entry left standing for the reader to correct.
  if (!ptsDraft) ptsText = S.myPoints !== null ? fmtAvg(S.myPoints) : S.ptsBad ? ptsText : '';
  const bad = S.ptsBad && !ptsDraft;
  const draw = (inp: any, act: HTMLElement, note: HTMLElement, label: HTMLElement, field: string) => {
    label.textContent = t(inp.id === 's-points' && !ptsText ? 'ptsAsk' : 'ptsLabel');
    inp.placeholder = t('ptsPh');
    // the field being typed in is never rewritten under the reader's finger
    if (!(ptsDraft && document.activeElement === inp) && inp.value !== ptsText) inp.value = ptsText;
    inp.classList.toggle('on', S.myPoints !== null && !ptsDraft);
    inp.classList.toggle('bad', bad);
    inp.setAttribute('aria-invalid', bad ? 'true' : 'false');
    inp.setAttribute('aria-describedby', note.id);
    // an unusable value must stay removable: hiding the button whenever there
    // is no figure left the reader typing over their own mistake
    act.hidden = ptsText === '';
    if (act.classList.contains('go') !== ptsDraft || !act.firstChild) {
      act.classList.toggle('go', ptsDraft);
      act.innerHTML = ptsDraft ? GO_ICON : X_ICON;
    }
    act.setAttribute('aria-label', t(ptsDraft ? 'ptsGo' : 'ptsClear'));
    /* The note says one thing at a time, and nothing while a draft is typed:
       what a refused entry probably stands for, as a question the reader
       answers by pressing it; the rule, when there is nothing to suggest; or,
       under an accepted average, the karakterpoeng it stands for, since every
       poenggrense beside it is printed in those.
       A note that was showing when the reader starts to retype keeps its box
       and goes invisible (.held): taking it out let the panel, and in the sheet
       the chance block and the chart, jump up under the finger and back down
       on submit. */
    const held = ptsDraft && !note.hidden && note.textContent !== '';
    note.classList.toggle('held', held);
    if (held) return;
    note.classList.toggle('bad', bad);
    note.classList.toggle('hint', !bad);
    note.hidden = ptsDraft || (!bad && S.myPoints === null);
    if (note.hidden) note.textContent = '';
    else if (bad && S.ptsSug !== null) {
      const s = fmtAvg(S.ptsSug * 10);
      note.innerHTML = `${esc(t('ptsNotAvg', ptsText))} <button type="button" class="lnk">${esc(t('ptsMeant', s))}</button>`;
      // Taking the suggestion is a submit: from the keyboard the focus goes
      // back to the field, the pressed button being gone; a tap moves nothing,
      // since focusing the field would raise the phone's keyboard over the answer.
      (note.querySelector('.lnk') as HTMLElement).onclick = (e: MouseEvent) => {
        onPoints(s);
        if (!e.detail || !matchMedia('(pointer: coarse)').matches) refocus(field);
      };
    }
    else if (bad) note.textContent = t('ptsBad');
    else {
      note.innerHTML = `<span class="tipped" title="${esc(t('ptsBridgeTip'))}">${esc(t('ptsBridge', fmtAvg(S.myPoints), fmt(S.myPoints)))}</span>`;
      bindTitleTips(note);
    }
  };
  const el = (id: string) => document.getElementById(id) as HTMLElement;
  const hr = document.getElementById('home-row');
  if (hr) {
    hr.hidden = !chanceMode();
    hr.innerHTML = hr.hidden ? '' : homeSelect('my-home', S.mapFylke);
  }
  draw(el('my-points'), el('pts-act'), el('pts-note'), el('pts-label'), '#my-points');
  // the sheet's copy of the field: shown only where the sheet covers the
  // panel (body.sheet-full, sideTrap), and it follows the panel's field
  const mf = document.getElementById('s-pts');
  if (!mf || !document.getElementById('s-points')) return;
  mf.hidden = false;
  draw(el('s-points'), el('s-pts-act'), el('s-pts-note'), el('s-pts-label'), '#s-points');
}

function readChoices() {
  try {
    const raw = JSON.parse(localStorage.getItem('pk-choices') || '[]');
    S.choices = Array.isArray(raw) ? raw.filter(okChoice) : [];
  } catch (e) { S.choices = []; }
}
export function initChance() {
  readChoices();
  // both home lists, the panel's and the open school's, are redrawn by their
  // own answer: the focus goes back to the one that gave it
  document.addEventListener('change', e => {
    const el = e.target as HTMLSelectElement;
    if (!el.matches?.('select.home')) return;
    saveHome(el.value);
    commitPoints();
    refocus(`#${el.id}`);
  });
  // The list is one per browser, and a tab wrote back the one it had read when
  // it opened: a wish added in a second tab was gone after the next one here.
  // `key` is null when the whole store is cleared.
  addEventListener('storage', e => {
    if (e.key !== 'pk-choices' && e.key !== null) return;
    readChoices();
    S.choicesNote = null;
    if (S.DATA) { renderChoices(); syncPicks(); }
  });
}
