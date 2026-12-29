/* The sheet as strings. Every function here is data in, HTML out: the client
   (sidebar.ts, programs.ts) assigns the strings and then wires the DOM; the
   build (pages/[fylke]/[skole].astro through prerender.ts) writes the same
   strings into the page, so a school's page carries the school before any
   script runs and nothing moves when the script takes over. This module must
   stay importable without a DOM: state, helpers, i18n, types — and no map engine. */
import { S } from './state';
import { t, CATS } from './i18n';
import { esc, fmt, photoSrc, capFirst, shownPrograms, visibleIn, openMix, zeroLabel, staleBefore, OPEN_RULE, HELD_OUT, GUIDE_ONLY, HISTORY_ONLY, belowFullRecord,
         partitionPrograms, numericLatest, progId, progName, soft, countyPath, levelScope, isRecent, isVg1, inMean, meanStep, guideMark, zeroIsFill, BUG_ICON, X_ICON, postal } from './helpers';
import { areasOf } from './home';
import { bucketOf, chanceFinal, chanceMode, chanceOf, finalRoundBridge, isChosen, modelEntry, openChance, pct, pctS, predFor } from './forecast';
import type { School, County, Program } from './types';

export interface HeroCell { v: string | number; l: string; cls?: string; ti?: string; mixed?: true }

// esc() protects the attribute but not the scheme, and every one of these
// comes from a scrape rather than from us
const web = u => (/^https?:\/\//i.test(u || '') ? u : '');

export function photoHtml(s: School): string {
  // the pipeline stores the credit with a Norwegian "Foto:" prefix; the label
  // is UI text and follows the language, the credited name does not
  const creditText = t('photoCredit', (s.photo_credit
    || (s.photo_source === 'commons' ? 'Wikimedia Commons' : 'Wikipedia')).replace(/^\s*(foto|photo)\s*:\s*/i, ''));
  const creditHref = web(s.photo_page) || web(s.wiki_url) || '';
  const credit = s.photo
    ? `<div class="credit">` + (creditHref
        ? `<a href="${esc(creditHref)}" target="_blank" rel="noopener">${esc(creditText)}</a>`
        : esc(creditText)) + '</div>'
    : '';
  const pos = s.photo_position ? ` style="--photo-pos:${esc(s.photo_position)}"` : '';
  // The ✕ and the report button ride a bar that stays at the top of the sheet
  // while the photo scrolls up under it; the photo's last strip, with the
  // name, stays too (.photo in app.css). On the photo itself, the ✕ scrolled
  // away with it, and on a phone that left no way out of a long sheet but the
  // Back gesture.
  return `<div class="bar">` +
    `<button class="close bug" onclick="openBug(current, this)" aria-label="${esc(t('bugSchoolLabel'))}">${BUG_ICON}</button>` +
    `<button class="close" onclick="closeSide()" aria-label="${esc(t('closeAria'))}">${X_ICON}</button>` +
    `</div>` +
    (s.photo ? `<img src="${esc(photoSrc(s.photo))}" data-full="${esc(s.photo)}"`
                 + ` alt="" loading="lazy"${pos}>`
                 : `<div id="s-minimap"></div>`) +
    `<div class="veil"></div>` +
    `<div class="name"><h2 tabindex="-1">${esc(s.name)}</h2><p class="where">${esc([...new Set([s.sted || s.kommune, s.fylke].filter(Boolean))].join(', '))}</p></div>${credit}`;
}
// meta links
export function metaHtml(s: School): string {
  const meta: string[] = [];
  if (s.url) meta.push(`<a href="${esc(s.url.startsWith('http') ? s.url : 'https://' + s.url)}" target="_blank" rel="noopener">${t('website')} ↗</a>`);
  if (web(s.wiki_url)) meta.push(`<a href="${esc(s.wiki_url)}" target="_blank" rel="noopener">${t('wiki')} ↗</a>`);
  // the county's own page lists every school in it: a link a crawler can follow
  // out of the sheet, and a reader can too
  if (s.fylke) meta.push(`<a href="${S.lang === 'en' ? '/en' : ''}${countyPath(s.fylke)}">${esc(t('countyLink', s.fylke))}</a>`);
  if (s.address) meta.push(`<span>${esc(postal(s.address))}</span>`);
  return meta.join('');
}
// which intake the figures are from, and whether they stop years back: what the
// headline figure rests on, so it stands under it
const heroTags = (s: School): string => {
  const newest = [...new Set(s.programs.flatMap(p => Object.keys(p.values)))].sort().pop();
  return (s.round
    ? `<span class="round" title="${esc(t('roundTitle'))}">${capFirst(t('roundChip', s.round))}</span>`
    : `<span class="round unknown" title="${esc(t('roundUnknownTitle'))}">${capFirst(t('roundUnknown'))}</span>`) +
    // the map shows this school as "no data"; say why, where the history is
    (newest && +newest < staleBefore()
      ? `<span class="round stale" title="${esc(t('staleTitle'))}">${t('staleChip', newest)}</span>` : '');
};
// 2012, 2013, 2014 and 2016 -> "2012–2014 og 2016": a run of three or more
// years reads as a span
const yearList = (ys: string[]): string => {
  const runs: number[][] = [];
  for (const y of ys.map(Number).sort((a, b) => a - b)) {
    const last = runs[runs.length - 1];
    if (last && y === last[last.length - 1] + 1) last.push(y); else runs.push([y]);
  }
  const parts = runs.flatMap(r => r.length > 2 ? [`${r[0]}–${r[r.length - 1]}`] : r.map(String));
  return parts.length < 2 ? parts.join('') : parts.slice(0, -1).join(', ') + t('listAnd') + parts[parts.length - 1];
};
// the county's own history of this school, where it is not one school's own
export function notesHtml(s: School): string {
  const notes: string[] = [];
  if (s.merged_from && s.merged_year) {
    notes.push(t('mergedNote', s.merged_from.join(t('listAnd')), s.merged_year, s.merged_from.length));
  }
  for (const [f, ys] of Object.entries(s.former_county || {})) notes.push(t('formerCountyNote', yearList(ys), f));
  if (s.uncertain_years && s.uncertain_years.length) {
    notes.push(t('uncertainNote', s.uncertain_years.join(', ')));
  }
  const cy: Partial<County> = (S.DATA!.counties || []).find(c => c.fylke === s.fylke) || {};
  // The notes stand beside the chart and the rows, so they speak of the years
  // and programme areas shown there (shownPrograms): Vg1, without the areas
  // that are history, unless the reader has asked for more. Randaberg's sheet
  // said «the figures for 2012 and 2017 are from the 1st intake» over a table
  // that began in 2015 and had a dash at 2017; both years were in rows it hid.
  const shown: Program[] = shownPrograms(s);
  const has = (y: string) => shown.some(p => y in p.values);
  const byRound = new Map<string | null, string[]>();
  for (const [y, r] of Object.entries(cy.round_years || {})) {
    if (has(y)) byRound.set(r, [...(byRound.get(r) || []), y]);
  }
  for (const [r, ys] of byRound) notes.push(t('roundYearNote', yearList(ys), r, cy.round || null));
  const reprinted = (cy.reprint_years || []).filter(has);
  if (reprinted.length) notes.push(t('reprintNote', yearList(reprinted)));
  const decoded = (cy.decoded_years || []).filter(has);
  if (decoded.length) notes.push(t('decodedNote', yearList(decoded)));
  const added = (cy.supplement_years || []).filter(has);
  if (added.length) notes.push(t('supplementNote', yearList(added)));
  const lowest = (cy.lowest_admitted_years || []).filter(has);
  if (lowest.length) notes.push(t('lowestAdmittedNote', yearList(lowest)));
  const renamed = new Map<string, string>();
  for (const p of shown) for (const was of p.former_names || []) renamed.set(`${p.program}|${was}`, was);
  for (const [k, was] of renamed) notes.push(t('formerNameNote', k.split('|')[0], was));
  // where "ingen venteliste" is the county's own rule, say so beside the rows
  if (OPEN_RULE.has(s.fylke) && shown.some(p => Object.values(p.values).includes('open'))) {
    notes.push(t('openRuleNote'));
  }
  if (shown.some(p => Object.values(p.values).some(belowFullRecord))) notes.push(t('partialRecordNote'));
  // where the county's figures are not comparable and it is outside the
  // model, say so on every school
  const open: string[] = [];
  if (HELD_OUT.has(s.fylke)) open.push(t('heldOutNote', s.fylke));
  if (GUIDE_ONLY.has(s.fylke)) open.push(t('guideOnlyNote', s.fylke));
  if (HISTORY_ONLY.has(s.fylke)) open.push(t('historyOnlyNote', s.fylke));
  const ps = (ns: string[]) => ns.map(n => `<p>${esc(n)}</p>`).join('');
  return ps([...open, ...notes]);
}
// the hero figure and the mix warning under it describe one scope: the rows
// the lens leaves, and the step between the last two years of their mean
const heroScope = (s: School, lensCat: string | null) => {
  const base = shownPrograms(s);
  const scopePrograms = lensCat ? base.filter(p => p.category === lensCat) : base;
  const step = meanStep(scopePrograms);
  return { scopePrograms, step };
};
// One statistic everywhere: the dot on the map, this figure and the blue
// line are all the mean of the same cells, and the change is the last step
// of that line — so a reader can check the subtraction and it comes out.
// What a mean cannot say on its own is how much of the school never had a
// waitlist, so that is spelled out underneath instead of hidden in it.
export function heroCells(s: School, lensCat: string | null): HeroCell[] {
  const cells: HeroCell[] = [];
  const { scopePrograms, step } = heroScope(s, lensCat);
  const { latest, prev, mean, meanPrev }: any = step;
  const nFig = scopePrograms.filter(p => inMean(p.values[latest])).length, nAll = visibleIn(scopePrograms);
  // «alle programområder» under a figure from one of six (Solør: Elektro's 37,5,
  // the rest «Fullt» or «Ingen venteliste») said it was every area's
  // one programme area on the sheet is named: «alle programområder» was one
  const only = nAll === 1 && scopePrograms.find(p => latest in p.values && p.values[latest] !== 'F');
  const scopeLabel = lensCat ? CATS[lensCat][S.lang] : only ? progName(only)
    : mean !== null && nFig < nAll ? t('heroTypicalSome', nFig, nAll) : t('heroTypicalAll');
  const scopeText = t('heroScope', scopeLabel, latest, scopePrograms.every(isVg1));
  if (mean !== null) {
    // One cell is that programme area's poenggrense; several are averaged, and
    // the average named with its range: «44,1» over Katedralskolen's ST read as
    // the line to beat, when plain ST needed 47,5 and IB 40,6.
    const nums = scopePrograms.map(p => p.values[latest]).filter(inMean);
    const lbl = nums.length > 1 ? t('heroMeanOf', fmt(Math.min(...nums)), fmt(Math.max(...nums))) : t('heroTypical');
    cells.push({ v: fmt(mean), l: t('heroFor', lbl, scopeText) });
    if (meanPrev !== null) {
      const d = step.d;
      // the two means are not over the same programme areas: no figure, and
      // the reason where the figure would be (see meanStep)
      if (!step.same) cells.push({ v: '\u2014', l: t('heroDeltaMixed', prev), cls: 'none-v',
                                   ti: t('deltaMixedTip', prev, latest), mixed: true });
      else cells.push({ v: (d! > 0 ? '+' : '') + fmt(d), l: t('heroDelta', prev),
                        cls: d! > 0 ? 'up' : d! < 0 ? 'dn' : '', ti: t('heroDeltaBasis') });
    }
  } else if (!scopePrograms.length) {
    // the lens names a programme this school does not offer: say that, rather
    // than let the no-cells fallback claim "everyone admitted"
    cells.push({ v: '\u2013', l: `${scopeLabel} ${t('notOffered')}` });
  } else {
    const last = scopePrograms.map(p => p.values[latest]).filter(v => v !== undefined);
    // a 0 outranks "ingen venteliste": see schoolPressure
    const zeroN = last.filter(v => v === 0).length, openN = last.filter(v => v === 'open').length;
    const label = zeroN && !zeroIsFill(s.fylke, latest) ? fmt(0)
                : zeroN ? zeroLabel(zeroN, openN)
                : openN ? t('allIn')
                : last.includes('D') ? t('docAdm')
                : last.includes('F') ? t('priority')
                : last.length && last.every(v => v === 'U') ? t('gone')
                : t('allIn');
    cells.push({ v: label, l: scopeText });
  }
  return cells;
}
export function heroHtml(s: School, lensCat: string | null): { hero: string; mix: string } {
  const cells = heroCells(s, lensCat);
  const { scopePrograms, step } = heroScope(s, lensCat);
  const { latest, mean }: any = step;
  const hero =
    cells.map(c => `<div class="cell${c.mixed ? ' mixed' : ''}"${c.ti ? ` title="${esc(c.ti)}"` : ''}>` +
                   `<div class="v ${c.cls || ''}">${c.v}</div><div class="l">${capFirst(c.l)}</div></div>`).join('') +
    `<div class="tags">${heroTags(s)}</div>`;
  const mix = openMix(scopePrograms, latest);
  const warn = !(mix.mostly && mean !== null) ? ''
    : `<span class="sign" aria-hidden="true">⚠</span><span>` +
      esc(t('mostlyOpenNote', mix.open, mix.total, latest,
             scopePrograms.map(p => p.values[latest]).filter(inMean).length)) + `</span>`;
  return { hero, mix: warn };
}
// One published cell as words: the list's own labels, without the tips.
export function cellText(fylke: string, year: string, v: School['programs'][number]['values'][string]): string {
  if (typeof v === 'number') return v === 0 && zeroIsFill(fylke, year) ? t('noPointsShort') : String(fmt(v));
  return v === 'open' ? t('allIn') : v === 'F' ? t('priority') : v === 'D' ? t('docAdmShort') : t('gone');
}
/* The forecast of one row, for every reader: the expected poenggrense, how far
   off it typically is, and what is worth saying beside it. `extra` is empty for
   most rows; a county with no fill state (HELD_OUT) has its share pinned at 1
   and never claims a queue or the lack of one. null where the app shows no
   forecast (predFor). */
export function forecastOf(s: School, p: Program): { year: number; v: string; extra: string[] } | null {
  const pr = predFor(s, p);
  if (!pr) return null;
  const free = HELD_OUT.has(s.fylke) ? 0 : Math.round((1 - pr.pi) * 100);
  return { year: pr.year, v: `${fmt(pr.m)} ± ${fmt(pr.s)}`,
           extra: [...(free >= 10 ? [t('fcOpen', free)] : []), ...(pr.h === 1 ? [t('lowHist')] : [])] };
}
/** The same as one line: «Forventet poenggrense 2027/28: ca. 43,1 ± 4,9. …» */
export function forecastLine(s: School, p: Program): string {
  const pr = predFor(s, p), f = forecastOf(s, p);
  return pr && f ? t('fcLine', pr.year, fmt(pr.m), fmt(pr.s)) + (f.extra.length ? `. ${capFirst(f.extra.join(', '))}` : '') : '';
}
/** What the figure is and how sure it is, for a reader who has typed nothing. */
export const forecastNote = (s: Pick<School, 'fylke' | 'round'>, year: number) =>
  t('fcNote', year, s.round, HELD_OUT.has(s.fylke) ? s.fylke : null);
const LEVEL_ORDER = ['Vg1', 'Vg2', 'Vg2/Vg3', 'Vg3', 'Vg4'];
// Every figure the school has, every level and every year, newest first, in a
// closed <details> at the foot of the sheet. The chart and the list show one
// year or one line at a time; this is the whole record as text, for a
// counsellor who wants it in one place and for a crawler that runs no script.
// The forecast leads each programme area that has one, Vg2 and Vg3 included.
export function recordHtml(s: School): string {
  const cats = Object.keys(CATS);
  const progs = s.programs.filter(p => Object.keys(p.values).length)
    .slice().sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)
      || cats.indexOf(a.category) - cats.indexOf(b.category) || progName(a).localeCompare(progName(b), 'nb'));
  if (!progs.length) return '';
  const rows = progs.map(p => {
    const ys = Object.keys(p.values).sort().reverse();
    const fc = forecastLine(s, p);
    return `<dt>${esc(progName(p))} <small>${p.level}</small></dt>` + (fc ? `<dd>${esc(fc)}</dd>` : '') +
      `<dd class="ys">${ys.map(y => { const v = cellText(s.fylke, y, p.values[y]); return `<span${/^\p{L}/u.test(v) ? ' class="w"' : ''}><i>${y}</i> ${esc(v)}</span>`; }).join(' ')}</dd>`;
  }).join('');
  return `<details class="record fold"><summary>${esc(t('recordTitle'))}</summary><dl>${rows}</dl></details>`;
}
export function srcNoteHtml(): string {
  return `<details class="src fold"><summary>${esc(t('srcTitle'))}</summary><p>${esc(t('srcNote'))}</p></details>` +
    `<p>${esc(t('srcShort'))} <button class="lnk" onclick="contactOpener = this; openContact('tall')">${esc(t('srcNoteLink'))}</button></p>`;
}
// The pick's face: a fill, a + and a ✓, all present in both states. .on
// spreads the fill from the centre and turns the + into the ✓, as transitions,
// so the button changes where it stands and a second press turns it back
// mid-way (syncPicks updates it in place rather than redrawing the list).
export const PICK_FACE = '<span class="fill" aria-hidden="true"></span>' +
  '<svg class="ip" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>' +
  '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
export function listHtml(s: School, scope: string | null): string {
  const base = shownPrograms(s);
  const inScope = base.filter(p => !scope || p.category === scope);
  const { regular, orphans, prioNames } = partitionPrograms(inScope);
  const byCat = {};
  [...regular, ...orphans].forEach(p => (byCat[p.category] = byCat[p.category] || []).push(p));
  let html = '';
  if (scope) {
    // the rows the lens hides, of those the list would show without it: counted
    // over every row, «(+34)» promised history rows that «Vis alle» never showed
    const hidden = visibleIn(base) - visibleIn(inScope);
    html += `<div class="scope-chip"><span>${CATS[scope][S.lang]}</span>` +
            `<button type="button" class="scope-all">${t('scopeAll')}${hidden ? ` (+${hidden})` : ''}</button></div>`;
  }
  const badged = new Set();  // badge only the first row per program name
  let grouped = false, fcYear: number | null = null;
  for (const c of Object.keys(CATS).filter(c => byCat[c])) {
    const list = byCat[c];
    list.sort((a, b) => (numericLatest(b.values)?.[1] ?? -1) - (numericLatest(a.values)?.[1] ?? -1));
    // A group of one whose row carries the group's own name said the same thing
    // twice, a heading over itself («STUDIESPESIALISERING 1» above
    // «Studiespesialisering»). That row stands alone; a rule sets it off from
    // the group above, whose last row it otherwise seemed to be.
    // Compared in Norwegian whatever the language: the English row carries Udir's
    // title and the English heading the app's short form, so they never matched
    // and the English sheet set «Sports 1» over «Sports and Physical Education».
    const solo = list.length === 1 && list[0].program.toLowerCase() === CATS[c].no.toLowerCase();
    if (!solo) html += `<button class="cat-head" data-cat="${c}" aria-pressed="${scope === c}"><span>${CATS[c][S.lang]}</span><span class="cnt">${list.length}</span></button>`;
    for (const p of list) {
      // headline value: newest non-priority cell (F is a quota fact, not a value)
      let latestYear: string | null = null, lv;
      const ys = Object.keys(p.values).sort();
      for (let i = ys.length - 1; i >= 0; i--) {
        if (p.values[ys[i]] !== 'F') { latestYear = ys[i]; lv = p.values[ys[i]]; break; }
      }
      // A programme whose NEWEST cell is F is a fortrinnsrett programme today,
      // whatever an older year says: Bergeland's Vg3 Medier (2019 U, then F
      // every year since) read "Utgått" and offered a + it cannot have.
      const orphan = latestYear === null || p.values[ys[ys.length - 1]] === 'F';
      const hasF = ys.some(y => p.values[y] === 'F');
      const val = orphan ? `<span class="soft" data-tip="${esc(t('fortrinnTitle'))}">${t('priority')} ⓘ</span>`
        : lv === 0 && zeroIsFill(s.fylke, latestYear) ? `<span class="soft" data-tip="${esc(t('noPoints'))} – ${esc(t('noPointsTitle'))}">${t('noPointsShort')} ⓘ</span>`
        : typeof lv === 'number' ? `${fmt(lv)}<small>${latestYear}</small>`
        : lv === 'open' ? `<span class="soft">${t('allIn')}</span>`
        : lv === 'D' ? `<span class="soft" data-tip="${esc(t('docAdm'))} – ${esc(t('docTitle'))}">${t('docAdmShort')} ⓘ</span>`
        : `<span class="soft">${t('gone')}</span>`;
      // an unusual newest step (the model's j): the two newest figures, named
      let jump = '', jumpTxt = '';
      const je = typeof lv === 'number' ? modelEntry(s, p) : null;
      if (je && je.j != null) {
        const ny = ys.filter(y => inMean(p.values[y])).slice(-2);   // the model's step reads figures of 10,0 and up
        if (ny.length === 2) {
          jumpTxt = t('jumpTitle', fmt(p.values[ny[0]]), ny[0], fmt(p.values[ny[1]]), ny[1], fmt(Math.abs(je.j)), !guideMark(p));   // a guide row has no forecast to speak of
          jump = `<span class="jump" data-tip="${esc(jumpTxt)}">${t('jumpFlag')} ⓘ</span>`;
        }
      }
      const key = progId(p);
      let badge = '';
      if (!orphan && (prioNames.has(key) || hasF) && !badged.has(key)) {
        badged.add(key);
        badge = `<span class="fbadge" title="${esc(t('fortrinnTitle'))}">${t('prioBadge')}</span>`;
      }
      const sel = S.chart.prog === p ? ' sel' : '';
      let chip = '', chipTxt = '', line = '', lineCls = 'fc';   // the line under the name
      const gm = guideMark(p);
      // The percentage is measured against this forecast, not against the
      // figure at the row's end: printed only in the chip's tip, 11 of 12
      // first-time readers (26 Sept 2026 walkthroughs) saw «sannsynlig»
      // beside a higher poenggrense and stopped trusting the chance. The
      // share with no waiting list is what lifts a row whose expected
      // threshold is above the reader's points; say it where it matters.
      // It stands there without points too, so that a page read from a search
      // says it (ADR 0001, as amended 22 Dec 2026).
      const fcTxt = orphan ? '' : forecastLine(s, p);
      if (fcTxt) { line = esc(fcTxt); fcYear = predFor(s, p)!.year; }
      if (chanceMode() && !orphan) {
        const pr = predFor(s, p);
        if (pr) {
          const ch = chanceOf(pr, S.myPoints);
          // a held-out county's fill probability is pinned at 1 by construction
          // (its source has no fill state), so the row never claims a queue
          let tip = t('chTitle', pct(ch), pr.year, fmt(pr.m), fmt(pr.s),
                      HELD_OUT.has(s.fylke) ? null : pct(pr.pi), pr.h);
          const fb = finalRoundBridge(s);
          if (fb) tip += ' ' + t('finalRoundChip', fb.to_round, pct(chanceFinal(pr, S.myPoints, p.category, fb)));
          if (pr.out) tip = t('homeTip', pr.out === 'area' ? areasOf(s).join(t('listAnd')) : s.fylke, pct(ch));
          chip = `<span class="ch b-${bucketOf(ch)}" data-tip="${esc(tip)}">${pctS(ch)}</span>`;
          chipTxt = tip + (pr.h === 1 ? ` (${t('lowHist')})` : '');
        } else if (openChance(s, p, S.myPoints!) !== null) {
          // the row's own end already says «Ingen venteliste»
          const oc = openChance(s, p, S.myPoints!)!;
          chip = `<span class="ch b-${bucketOf(oc)}" data-tip="${esc(t('openNearTitle'))}">${pctS(oc)}</span>`;
          chipTxt = `${pctS(oc)}. ${t('openNearTitle')}`;
        } else if (!gm && (modelEntry(s, p) || {}).h === 0) {
          chip = `<span class="ch none" data-tip="${esc(t('noHistTitle'))}">${t('noHist')}</span>`;
          chipTxt = t('noHistTitle');
        }
      }
      // the county's own footnote on the row, with or without points: the
      // figure is only a guide, and (with points) why there is no chance
      if (gm && !orphan) {
        const why = t('guideRow', gm, typeof lv === 'number') + (chanceMode() ? ' ' + t('guideRowNoChance') : '');
        line = esc(why); lineCls = 'fc guide';
        chipTxt = why;
      }
      const on = isChosen(s, p), idx = s.programs.indexOf(p);
      // A button inside a button is invalid, and a screen reader read the whole
      // row as one control: the + had no name of its own and no role, and the
      // chips' help was unreachable. The name is now the row's button, the + a
      // button beside it, and what the chips and the figure say is the name's
      // description.
      // no + on a programme that is gone: a wish list is an application, and
      // nobody can apply to an «Utgått» row (Ullern's forskerlinje offered one)
      const pick = orphan || lv === 'U' ? '' : `<button type="button" class="pick${on ? ' on' : ''}" data-idx="${idx}"` +
        ` aria-pressed="${on}" aria-label="${esc(t(on ? 'pickRemove' : 'pickAdd'))}" title="${esc(t(on ? 'pickRemove' : 'pickAdd'))}">${PICK_FACE}</button>`;
      // the level's glossary entry: the row's description below, and the chip's
      // own .tipped mark — written here on the very condition bindTips() marks
      // it on, so a prerendered page is already the page the script takes over
      // and no dotted underline appears at boot
      const lvl = t('levels')[p.level];
      // on the row only where the rows can differ: with Vg1 alone on the sheet
      // every row carried the same «Vg1», and the hero's label says it once
      const lvChip = S.allLevels || !isVg1(p) ? `<span class="lv${lvl ? ' tipped' : ''}">${esc(p.level)}</span>` : '';
      const valTxt = orphan ? t('fortrinnTitle')
        : lv === 0 && zeroIsFill(s.fylke, latestYear) ? `${t('noPoints')} – ${t('noPointsTitle')}`
        : typeof lv === 'number' ? `${fmt(lv)} (${latestYear})`
        : lv === 'open' ? t('allIn')
        : lv === 'D' ? `${t('docAdm')} – ${t('docTitle')}`
        : t('gone');
      const desc = [chipTxt || fcTxt, lvl ? `${p.level}: ${lvl[1]}` : p.level, valTxt, jumpTxt]
        .filter(Boolean).map(x => String(x).trim().replace(/\.$/, '')).join('. ') + '.';
      // the level leads the line and an unusual step ends it: beside the name they
      // took the width the name needs on a phone
      line = [lvChip, [line, jump].filter(Boolean).join('. ')].filter(Boolean).join(' ');
      html += `<div class="prow${sel}${orphan ? ' muted' : ''}${solo && grouped ? ' solo' : ''}" data-cat="${c}" data-idx="${idx}">` +
              `<button type="button" class="nm" aria-expanded="${S.chart.prog === p}" aria-describedby="pd-${idx}"${p.official ? ` title="${esc(t('officialName', p.official))}"` : ''}>${esc(soft(progName(p)))}${badge}</button>` +
              `${chip}<span class="end"><span class="val">${val}</span>${pick}</span>` +
              (line ? `<span class="${lineCls}">${line}</span>` : '') + `<span id="pd-${idx}" hidden>${esc(desc)}</span></div>`;
    }
    grouped = !solo;
  }
  // the disclosure for history: how many rows the recency filter is hiding
  // from this view (same lens), or the way back once shown
  const inLevel = levelScope(s.programs);
  const hiddenMatch = S.showOld ? []
    : inLevel.filter(p => !base.includes(p) && (!scope || p.category === scope));
  const anyOld = inLevel.some(p => !isRecent(p, s.fylke));
  let oldBtn = '';
  if (hiddenMatch.length) oldBtn = `<button class="oldnote">${esc(t('oldHidden', hiddenMatch.length))}</button>`;
  else if (S.showOld && anyOld) oldBtn = `<button class="oldnote">${esc(t('oldShown'))}</button>`;
  // the disclosure for the later years: the Vg2+ rows the level default keeps
  // out of this view (same lens, same recency rule), or the way back to Vg1
  const later = s.programs.filter(p => !inLevel.includes(p) && (!scope || p.category === scope)
                                             && (S.showOld || isRecent(p, s.fylke)));
  const anyLater = s.programs.some(p => !isVg1(p));
  let lvBtn = '';
  // its own class: the history line's handler binds to the first .oldnote, and
  // a shared class made one click flip both toggles
  if (later.length) lvBtn = `<button class="lvnote">${esc(t('levelsHidden', later.length))}</button>`;
  else if (S.allLevels && anyLater) lvBtn = `<button class="lvnote">${esc(t('levelsShown'))}</button>`;
  // the scope chip alone is not content: an empty row set says "no matches"
  // whether or not a chip sits above it
  if (![...regular, ...orphans].length) html += `<div class="cat-head">${t('noMatch')}</div>`;
  // with points set, the block over the list says it (chanceSub)
  const note = fcYear && !chanceMode() ? `<p class="fcnote">${esc(forecastNote(s, fcYear))}</p>` : '';
  return html + note + lvBtn + oldBtn;
}
