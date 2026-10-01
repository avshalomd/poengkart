/* The forecast as arithmetic: the error model, a programme's predicted
   threshold, the chance of a place at a given score, and what the reader has
   picked. Nothing here touches the DOM, so the build can import it to
   prerender the programme list (templates.ts); chance.ts owns the rendering
   and re-exports these so its callers never notice the split. */
import { belowFullRecord, guideMark, HELD_OUT, isRecent, partitionPrograms, shownPrograms } from './helpers';
import { standing } from './home';
import { S } from './state';
import type { Band, Program, School } from './types';

/* ================= chance of a place =================
   tools/model.py forecasts, per programme, for the county's next publication
   year: m = the expected threshold, s = how far that forecast was typically
   off in the walk-forward backtest (wider where the history is short), and
   pi = the probability a queue forms at all. For a reader with x points
       P(place) = (1 - pi) + pi * F((x - m) / s)
   where F is the empirical distribution of the backtest's own forecast errors
   rather than a bell curve — thresholds collapse more often than they jump,
   and a Gaussian understated the chance at the low end by half. */
export const BANDS = { likely: 0.70, possible: 0.35 };
export const ZQ_GRID = Array.from({ length: 41 }, (_, i) => i / 40);
export function errCdf(z) {
  const q = S.MODEL && S.MODEL.meta && S.MODEL.meta.error_quantiles;
  if (!q) {                                   // Gaussian fallback (A&S 7.1.26)
    const a = Math.abs(z) / Math.SQRT2, tt = 1 / (1 + 0.3275911 * a);
    const erf = 1 - (((((1.061405429 * tt - 1.453152027) * tt) + 1.421413741) * tt - 0.284496736) * tt + 0.254829592) * tt * Math.exp(-a * a);
    return 0.5 * (1 + Math.sign(z) * erf);
  }
  if (z <= q[0]) return 0.005;
  if (z >= q[q.length - 1]) return 0.995;
  let i = 1;
  while (q[i] < z) i++;
  const f = (z - q[i - 1]) / ((q[i] - q[i - 1]) || 1);
  return Math.min(0.995, Math.max(0.005, ZQ_GRID[i - 1] + f * (ZQ_GRID[i] - ZQ_GRID[i - 1])));
}
// For someone the school admits last (pr.out, home.ts) the points do not help
// while the queue stands: only the chance that it does not form is left.
export const chanceOf = (pr, x) => (1 - pr.pi) + (pr.out ? 0 : pr.pi * errCdf((x - pr.m) / pr.s));
export const pct = c => Math.round(c * 100);
// The band is the band of the figure printed, not of the decimals behind it:
// 0,348 printed «35 %» on an «unlikely» chip, beside a legend whose «possible»
// band starts at 35 % and a headline that counted it as unlikely (14 rows
// nationwide at 25,0 points). What the reader can check wins.
export const bucketOf = (c): Band => {
  const r = pct(c) / 100;
  return r >= BANDS.likely ? 'likely' : r >= BANDS.possible ? 'possible' : 'unlikely';
};
// Norwegian puts a space before the unit sign, English does not. Every T
// string already splits on this; the chips printed "99 %" in both languages,
// beside a legend that said "≥ 70%".
export const pctS = c => S.lang === 'no' ? `${pct(c)} %` : `${pct(c)}%`;
export const chanceMode = () => S.myPoints !== null && !!S.MODEL;
// the model's raw entry for one programme row, or null; keys match tools/model.py
export function modelEntry(s, p) {
  const e = S.MODEL && S.MODEL.schools && S.MODEL.schools[`${s.fylke}|${s.name}`];
  if (!e || !e.programs) return null;
  const pr = e.programs[progKeyMap(s).get(p)];
  return pr ? { ...pr, year: e.year, round: e.round } : null;
}
// the forecast the app is willing to show for that row, or null. Two entries
// the model may carry are refused here, so that every consumer (dot, chance
// block, choices, list view) agrees without each having to know why:
//   a programme whose newest cell is discontinued has no next intake to
//   forecast (tools/model.py drops these too; belt and braces), and
//   a programme that never had a published poenggrense here (h = 0) gets the
//   county prior, which is not this programme's history. The row says so
//   instead of printing a percentage; and
//   a row the county footnotes as only a guide (guideMark) admits by
//   interview or skill as well as grades, so points alone give no chance.
export function predFor(s, p): (NonNullable<ReturnType<typeof modelEntry>> & { out?: 'area' | 'county' }) | null {
  const ys = Object.keys(p.values); const newest = ys[ys.length - 1];
  if (p.values[newest] === 'U' || guideMark(p)) return null;
  const pr = modelEntry(s, p);
  if (!pr || !(pr.h > 0)) return null;
  const st = standing(s, p);
  if (st === 'in') return pr;
  // a held-out county's figures do not say where a queue formed (pi is pinned
  // at 1), so there is nothing to give an applicant from outside
  return HELD_OUT.has(s.fylke) ? null : { ...pr, out: st };
}
/* A programme area that has never had a waiting list («Ingen venteliste» in
   every published year) has no poenggrense to forecast from, so the model
   gives it none. It is still the safest wish there is: everyone who applied
   got in. It counts as near-certain rather than as unknown, and at one figure
   everywhere (dot, list, sheet, wish list). A queue can still form: in earlier
   years about 96 % of these areas would have taken an average of 3,5 the next
   year and about 91 % one of 3,0, so an average under 3,5 counts a little
   lower. CHANCE_CAP is the most the combined line will print. */
export const OPEN_CHANCE = 0.95;
export const OPEN_CHANCE_LOW = 0.90;
export const OPEN_LOW_BELOW = 35;       // poeng: a karaktersnitt of 3,5
export const CHANCE_CAP = 0.95;
/** The school year the model forecasts for a county, or null where it makes no
    forecast (history_only_counties: Agder and Nordland stopped publishing). */
export const targetYear = (fylke: string): number | null => (S.MODEL?.meta as any)?.target_year?.[fylke] ?? null;
// A figure below 10,0 counts here as it does in the model: everyone with a
// full grade record got in, and whoever types a karaktersnitt has one
export function openOnly(p: Program) {
  if (guideMark(p)) return false;      // admission there is not on points alone
  const ys = Object.keys(p.values).sort();
  const cells = ys.map(y => p.values[y]).filter(v => v !== 'F');
  const open = v => v === 'open' || belowFullRecord(v);
  return cells.length > 0 && open(cells[cells.length - 1]) && !cells.some(v => typeof v === 'number' && !belowFullRecord(v));
}
/** The chance at x points in an area that never had a waiting list, or null
    where that says nothing: the row is not one, its county has no forecast, or
    its newest «Ingen venteliste» is years old (Dombås last published in 2022). */
export const openChance = (s: School, p: Program, x: number): number | null =>
  targetYear(s.fylke) === null || !isRecent(p, s.fylke) || !openOnly(p) ? null : x < OPEN_LOW_BELOW ? OPEN_CHANCE_LOW : OPEN_CHANCE;
// one school's prospects for x points over the programmes in scope
export function schoolChance(s, cat, x) {
  // Scope is the programme areas the panel LISTS for this lens — the recency
  // filter and the fortrinnsrett fold, counted exactly as the hero counts its
  // rows — so `total` is that same figure and `total - n` is the number with
  // no forecast. Reading s.programs here instead let the head quote a
  // denominator that contradicted the hero directly above it.
  const base = shownPrograms(s);
  const pp = partitionPrograms(cat === 'all' ? base : base.filter(p => p.category === cat));
  const scope = [...pp.regular, ...pp.orphans];
  const out = { n: 0, total: scope.length, likely: 0, possible: 0, unlikely: 0, open: 0, best: -1,
                bestProg: null as Program | null, year: null as number | null, progs: [] as Program[] };
  for (const p of scope) {
    const pr = predFor(s, p);
    const c = pr ? chanceOf(pr, x) : openChance(s, p, x);
    if (c === null) continue;
    if (!pr) out.open++;
    out.n++; out[bucketOf(c)]++; out.year = pr ? pr.year : targetYear(s.fylke); out.progs.push(p);
    if (c > out.best) { out.best = c; out.bestProg = p; }
  }
  return out.n ? out : null;
}
// The county's own later round, where it publishes an earlier one and has
// measured the gap on its own cells (Vestland: 1. and 3. inntak). A later round
// is a lower cutoff if the queue survives, and often no queue at all; both
// come from meta.round_bridge, per category where there are enough pairs.
export function finalRoundBridge(s) {
  const rb = S.MODEL && S.MODEL.meta && S.MODEL.meta.round_bridge;
  if (!rb || !s.round) return null;
  const b: any = (Object.values(rb) as any[]).find(b => b.fylke === s.fylke && b.from_round === s.round);
  return b && +b.to_round > +s.round ? b : null;
}
export function chanceFinal(pr, x, cat, b) {
  const bc = (b.by_category || {})[cat];
  const off = bc && bc.n >= 10 ? bc.mean : b.mean;
  const gone = bc && bc.n_had_queue >= 20 ? bc.share_vanished : b.share_vanished;
  return (1 - pr.pi) + pr.pi * (gone + (pr.out ? 0 : (1 - gone) * errCdf((x - pr.m - off) / pr.s)));
}
// The reader's own list of choices, kept across schools and visits. Anything
// that is not a list of {fylke, school, programme-key} strings is discarded on
// the spot: JSON.parse happily returns {} or [null], and either of those used
// to throw inside renderChoices() during boot and take the whole map down with
// it — a dead end the reader could not get out of, since the retry button
// reloads into the same stored value.
export const okChoice = c => c && typeof c === 'object' &&
  typeof c.f === 'string' && typeof c.s === 'string' && typeof c.k === 'string';
export function progKeyMap(s) {
  if (!s._pk) {
    s._pk = new Map();
    const occ = {};
    for (const q of s.programs) {
      const k = q.program.toLowerCase(), o = occ[k] || 0;
      occ[k] = o + 1;
      s._pk.set(q, `${k}|${q.level}|${o}`);
    }
  }
  return s._pk;
}
// (moved from chance.ts so the server side of the chat can import it without the DOM)
/* A programme area that has never had a waiting list («Ingen venteliste» in
   every published year) has no poenggrense to forecast from, so the model
   gives it none. It is still the safest wish there is: everyone who applied
   got in. It counts as near-certain rather than as unknown, at this figure,
   which is the most the combined line will print (CHANCE_CAP). */
export const OPEN_CHANCE = 0.95;
export const CHANCE_CAP = 0.95;
// A figure below 10,0 counts here as it does in the model: everyone with a
// full grade record got in, and whoever types a karaktersnitt has one
export function openOnly(p: Program) {
  if (guideMark(p)) return false;      // admission there is not on points alone
  const ys = Object.keys(p.values).sort();
  const cells = ys.map(y => p.values[y]).filter(v => v !== 'F');
  const open = v => v === 'open' || belowFullRecord(v);
  return cells.length > 0 && open(cells[cells.length - 1]) && !cells.some(v => typeof v === 'number' && !belowFullRecord(v));
}
export const isChosen = (s, p) => S.choices.some(c => c.f === s.fylke && c.s === s.name && c.k === progKeyMap(s).get(p));
