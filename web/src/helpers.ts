import { t } from "./i18n";
import { S } from './state';
import type { Program, School } from './types';

// A school's address on the site: /<fylke>/<skole>, ASCII only, so it survives
// every messaging app and every keyboard. æ ø å are the three letters people
// would type; everything else with a diacritic loses it, and every run of
// anything that is not a letter or a digit is one hyphen. tools/slug.py is the
// Python twin (make_og.py opens the school page by this address); the fixture
// table in web/test/slug.test.ts and tools/tests/test_slug.py keeps them equal.
export function slug(text: string): string {
  return text.normalize('NFC').toLowerCase()
    .replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
export const schoolPath = (s: { fylke: string; name: string }) => '/' + slug(s.fylke) + '/' + slug(s.name);
// a county's own page, the list of its schools (pages/[fylke].astro)
export const countyPath = (fylke: string) => '/' + slug(fylke);
// A school's page is titled after the school, in the tab and in a bookmark —
// the build writes this into <title> (prerender.ts) and the app keeps it there
// for as long as the sheet is open (router.ts, lang.ts). Norwegian in both
// languages: it is the site's name and the county's own word for the figures.
// Akershus and Buskerud list a school by its place alone («Asker»), but readers
// search for the whole name. The register says which words it takes: Gol is a
// «vidaregåande skule», and no school gets words the register does not give it.
const fullSchoolName = (s: School) => {
  if (/skole|skule|gymnas|vgs|videreg|vidareg/i.test(s.name)) return s.name;
  const kind = s.nsr_name?.match(/(?:videregående|vidaregåande) (?:skole|skule)/);
  return kind ? `${s.name} ${kind[0]}` : s.name;
};
export const schoolTitle = (s: School) => s.priv ? `${s.name} – privat skole | Poengkart`
  : `${fullSchoolName(s)} – poenggrenser | Poengkart`;
// the share card's title, prerendered and kept in step as sheets open and close
export const HOME_OG_TITLE = 'Poengkart – hva krevdes for å komme inn?';
export const schoolOgTitle = (s: School) => `${s.name} – hva krevdes for å komme inn?`;

/* ================= state & helpers ================= */
export const BINS = [
  { max: 30, css: '--seq-250' }, { max: 34, css: '--seq-350' }, { max: 38, css: '--seq-450' },
  { max: 42, css: '--seq-550' }, { max: Infinity, css: '--seq-700' },
];
export const BIN_EDGES = ['<30', '30–34', '34–38', '38–42', '42+'];
// A palette colour, as the stylesheet gives it now. Reading a computed style
// makes the browser restyle everything changed since the last read, and a map
// redraw reads some 600 of them between the dots it creates, so each value is
// kept for the theme it was read under: the pinned theme, the colour-blind
// palette and the OS preference are all the palette depends on.
let palette = '', darkMq: MediaQueryList | null = null;
const colours = new Map<string, string>();
let byName = false;
/** The build has no stylesheet to ask: there a colour stays its own name
    (prestill.ts), and the page's stylesheet answers in whichever theme. */
export const nameColours = (on: boolean) => { byName = on; };
export const cssVar = (n: string): string => {
  if (byName) return `var(${n})`;
  const d = document.documentElement;
  darkMq ??= matchMedia('(prefers-color-scheme: dark)');
  const now = `${d.dataset.theme}|${d.dataset.cvd}|${darkMq.matches}`;
  if (now !== palette) { palette = now; colours.clear(); }
  let v = colours.get(n);
  if (v === undefined) {
    v = getComputedStyle(d).getPropertyValue(n).trim();
    if (v) colours.set(n, v);            // empty: the stylesheet is not in yet
  }
  return v;
};
// Names in Norwegian order. localeCompare() with a locale looks the collation
// up again on every call; sorting the 1,900 programme rows makes 40,000.
const collator = new Intl.Collator('no');
export const byNorwegian = (a: string, b: string) => collator.compare(a, b);
export const REPO = 'https://github.com/avshalomd/poengkart';
export const REPO_LINK = `<a href="${REPO}" target="_blank" rel="noopener">GitHub ↗</a>`;
// Binary floats make (35,7 + 36,0) / 2 come out as 35.849999999999994, and
// toFixed(1) prints that as 35,8 — a tenth below the figure it is. Every
// published figure has at most two decimals, so round in hundredths with
// integer arithmetic: exact, and it cannot drift the way a toPrecision()
// tolerance does once a value has been through a sum, a divide and a
// subtraction (41,35 arrives as 41.349999999999994, noise at the 14th digit).
export const round1 = v => { const h = Math.round(v * 100), sg = h < 0 ? -1 : 1; return sg * Math.round(Math.abs(h) / 10) / 10; };
// a cell that is a threshold someone could have missed. 'open', F, D and U
// are not, and neither is 0,0 — see the note in schoolPressure().
export const isPoints = v => typeof v === 'number' && v > 0;
// a full grade record scores at least 10,0, so a printed figure below it means
// the last one admitted had grades missing and everyone with a full record got
// in (Oslo: fewer than seven grades count as their sum / 16 × 10); shown as
// printed, with partialRecordNote, and read as «ingen venteliste» by the model
export const MIN_POINTS = 10;
export const belowFullRecord = v => isPoints(v) && v < MIN_POINTS;
// a cell that enters an average (snitt, dot colour, the chart's mean line):
// a figure below 10,0 stays out, as «ingen venteliste» and 0,0 do. It says
// everyone with a full grade record got in, and as a value it took
// Etterstad's 2026 snitt from 25,9 to 21,0 on one programme
export const inMean = v => isPoints(v) && v >= MIN_POINTS;
// A 0 reads «Fullt» (noPoints) where the county legends it: the programme
// filled and applicants with 0,0 were still left waiting (Akershus, Vestland).
// Where the county prints the lowest points among those admitted
// (lowest_admitted_years: Nordland 2019–2021), a 0 says only that someone
// with no points got in, which lowestAdmittedNote says may mean everyone did;
// there it is the figure 0,0 and nothing more
export const zeroIsFill = (fylke: string | undefined, yr: string | null | undefined): boolean => {
  const cy = (S.DATA?.counties || []).find(c => c.fylke === fylke);
  return !(yr && cy?.lowest_admitted_years?.includes(yr));
};
// The county's footnote on the row's newest cell, or 0: Buskerud marks YSK
// (1 asterisk: interview and grades) and musikk, dans og drama and toppidrett
// (2 and 3: up to half the places by skill) «Poenggrense er kun veiledende».
// Such a row keeps its figure and its place in the snitt, says so, and gets no
// forecast or chance: grade points alone do not decide who gets in
export const guideMark = (p): number => {
  if (!p.guide) return 0;
  return p.guide[lastYear(p.values)!] || 0;
};
// The newest year in a row's figures. Year keys are integers, and an object
// lists those in ascending order, so the last one is the newest: no sort.
export const lastYear = (values: Record<string, unknown>): string | undefined => {
  let last: string | undefined;
  for (const y in values) last = y;
  return last;
};
// and the newest one any row of a scope has
export const newestYear = (progs: Program[]): string | undefined => {
  let n: string | undefined;
  for (const p of progs) { const y = lastYear(p.values); if (y !== undefined && (n === undefined || y > n)) n = y; }
  return n;
};
export const meanOf = vals => vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
// The step between the last two points of the average line: the hero's
// "endring fra <år>" and the list's ENDRING are this one number. The list used
// to compare like-for-like programmes instead, and beside an identical snitt
// the two disagreed on 109 schools and flipped sign on 30.
// The step is a change only when both means are over the same programme
// areas. Where they are not it follows which areas had a threshold, not what
// happened to any of them (9 Nov 2026, Vg1: 117 of 224 schools, 24 with the
// wrong sign; Hvam showed −2,4 while its one comparable area rose 11,6). So
// `d`, the figure the app prints, is null there; `step` stays the line's raw
// step and `same` says which case it is.
export function meanStep(progs) {
  const meanAt = year => meanOf(progs.map(p => p.values[year]).filter(inMean));
  // the years the line plots, a year with no mean being a gap in it
  const plotted = new Set<string>();
  for (const p of progs) for (const y in p.values) if (inMean(p.values[y])) plotted.add(y);
  const latest = newestYear(progs);
  // the previous year the line actually plots, not merely the previous year
  // the school appears in — otherwise the change is a step off the chart
  const prev = [...plotted].sort()[plotted.size - 2];
  const mean = latest === undefined ? null : meanAt(latest);
  const meanPrev = prev === undefined ? null : meanAt(prev);
  const step = mean !== null && meanPrev !== null ? round1(mean - meanPrev) : null;
  const same = step !== null && progs.every(p => inMean(p.values[latest as string]) === inMean(p.values[prev as string]));
  return { latest, prev, mean, meanPrev, step, same, d: same ? step : null };
}
// The whole line meanStep takes its last step of: the same mean, the same
// cells, computed for every year that has one. A year no programme put a
// number in is not a point on the line — it is a gap, and plotting it as a
// zero would draw a cliff the school never had. Unrounded, as meanStep's own
// mean and meanPrev are, so the card's line ends exactly on the sheet's figure.
export function yearMeans(progs: Program[]): [string, number][] {
  const yrs = [...new Set(progs.flatMap(p => Object.keys(p.values)))].sort();
  const out: [string, number][] = [];
  for (const y of yrs) {
    const m = meanOf(progs.map(p => p.values[y]).filter(inMean));
    if (m !== null) out.push([y, m]);
  }
  return out;
}
// What share of a scope had no waitlist at all in one year. F, U and D are
// not places anyone competed for, so they are outside the question; a 0,0
// filled up, so it counts as filled rather than as everyone getting in.
export function openMix(programs, year) {
  const cells = programs.map(p => p.values[year])
    .filter(v => v !== undefined && v !== 'F' && v !== 'U' && v !== 'D');
  const open = cells.filter(v => v === 'open' || belowFullRecord(v)).length;
  return { open, total: cells.length, filled: cells.length - open,
           mostly: cells.length > 0 && open > cells.length / 2 };
}
export const fmtNum = v => typeof v === 'number' ? round1(v).toFixed(1).replace('.', ',') : v;
export const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]!));
// every hero label starts with a capital, including the ones that open with
// «alle programområder»
export function capFirst(x) { return x.charAt(0).toUpperCase() + x.slice(1); }
// Rogaland's image handler serves nothing but the original: a width in the
// path 404s and one in the query is ignored. Those few go through the host's
// image optimiser instead; every other photo already asks its own server for a
// display-sized rendition when the dataset is built. At build time there is no
// location: the page is being built for the production host, which has it.
const optimiserHere = () => typeof location === 'undefined'
  || (location.protocol === 'https:' && !/^(localhost|127\.)/.test(location.hostname));
export const photoSrc = u => (/\/bv\.ashx\//.test(u) && optimiserHere())
  ? `/_vercel/image?url=${encodeURIComponent(u)}&w=960&q=75` : u;

// The sheet opens on the map's utdanningsprogram filter (mapCat) and follows
// it while the filter changes. Its own tabs and headings narrow or widen the
// sheet alone (S.chart.cat): on a phone the sheet covers the panel, and
// pressing «Alle» inside a school used to clear the filter the reader had set
// there without their seeing it. The selected row is sheet state too; the
// chart's mode is derived.
export const sheetLens = () => S.chart.cat ?? S.mapCat;
export const chartMode = () => S.chart.prog ? 'prog' : (sheetLens() !== 'all' ? 'cat' : 'all');

export function numericLatest(values) {
  const ys = Object.keys(values).sort();
  for (let i = ys.length - 1; i >= 0; i--)
    if (isPoints(values[ys[i]])) return [ys[i], values[ys[i]]];
  return null;
}
// a negative figure prints with a true minus (U+2212), as the zoom control's «−»
// does, rather than a hyphen
export const fmt = v => {
  const out = S.lang === 'no' ? fmtNum(v) : String(fmtNum(v)).replace(',', '.');
  return typeof out === 'string' ? out.replace(/^-/, '\u2212') : out;
};
// The reader's own figure is kept as karakterpoeng and printed as the grade
// average they typed: a tenth of it, with one decimal, or two when the second
// says something (4,5 · 4,25 · 4,0).
export const fmtAvg = p => {
  const a = (Math.round(p * 10) / 100).toFixed(2).replace(/0$/, '');
  return S.lang === 'no' ? a.replace('.', ',') : a;
};
export const X_ICON = '<svg class="xi" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
export const BUG_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + '<path d="m8 2 1.88 1.88M14.12 3.88 16 2M9 7.13v-1a3 3 0 1 1 6 0v1"/>'
  + '<path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6M12 20v-9M6.53 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M20.97 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4"/></svg>';

// `progs`: the rows the span is said beside. The map's tooltip counts the rows
// the sheet shows (visibleCount), so its span is theirs too: Randaberg's said
// «4 programområder · 2012–2026» over a sheet whose table begins in 2015, the
// three earlier years being in rows that are history or Vg2 and up.
export function yearSpan(s, progs = s.programs) {
  const last = newestYear(progs);
  if (last === undefined) return '';
  let first = last;
  for (const p of progs) for (const y in p.values) { if (y < first) first = y; break; }   // the oldest key comes first
  return first === last ? last : `${first}–${last}`;
}
// The county publishes the Norwegian name; the English one comes from Udir's
// register at build time. Falling back to the Norwegian is right for anything
// the register has never translated.
export const progName = p => (S.lang === 'en' && p.program_en) || p.program;
// Where a long word may be divided on a narrow screen: at the joint of a
// compound, with a hyphen only when it is. The browsers' own hyphenation is
// not used for it: Safari cut «Restau-rant-» with room on the next line, and
// Chromium has no Norwegian. A number keeps its unit, «SK 3 år» its letters.
const JOINT = /([a-zæøå]{4})(teknologi|teknikk|spesialisering|kompetanse|arbeider|design|produksjon|utvikling|håndverk|mekaniker|maskin|elektroniker|sekretær|dekoratør|forberedende|service|modell|fag(?:et)?(?![a-zæøå]))/g;
// no lookbehind: Safari before 16.4 refuses the whole script for one. Twice, as a joint may use up the letters before the next
const joints = (w: string) => w.replace(JOINT, '$1\u00ad$2');
export const soft = (text: string) => text
  .replace(/[A-Za-zÆØÅæøå]{13,}/g, w => w === 'Dokumentasjon' ? 'Dokumenta\u00adsjon' : w === 'Documentation' ? 'Documen\u00adtation' : joints(joints(w)).replace(/(ord|ning)(skole)/g, '$1\u00ad$2'))
  .replace(/(?:\b(Y?SK) )?(\d) (år|yrs?|years?)\b/g, (_, a, n, u) => `${a ? a + '\u00a0' : ''}${n}\u00a0${u}`)
  .replace(/(\d)-(?=year)/g, '$1-\u2060');
// «Bleikerveien 19, 1386, ASKER», as the register has it, the way it goes on a letter
export const postal = (address: string) => address.replace(/(\d{4}), ([^,]+)$/, (_, no, town) => `${no}\u00a0${town !== town.toUpperCase() ? town
  : town.toLowerCase().split(' ').map(w => /^(i|og|på)$/.test(w) ? w : w[0].toUpperCase() + w.slice(1)).join(' ')}`);
export const isPrioOnly = p => {
  let any = false;
  for (const y in p.values) { if (p.values[y] !== 'F') return false; any = true; }
  return any;
};
// A source that lists a programme twice, once with figures and once as a
// fortrinnsrett quota, should show one row. But identity here is the programme
// AND its level: a Vg3 that only ever filled on fortrinnsrett is not a
// duplicate of the Vg1 of the same name, and folding it away dropped the row
// from the list and pasted its badge onto a row that has a real threshold —
// a figure and "therefore no threshold exists" on the same line.
export const progId = p => `${p.program.toLowerCase()}|${p.level}`;
export function partitionPrograms(progs) {
  const regular = progs.filter(p => !isPrioOnly(p));
  const regNames = new Set(regular.map(progId));
  const prioNames = new Set(progs.filter(isPrioOnly).map(progId));
  const orphans = progs.filter(p => isPrioOnly(p) && !regNames.has(progId(p)));
  return { regular, orphans, prioNames };
}
// the rows the programme list actually renders: an F-only duplicate of a
// programme that also has a real row is folded away there, so any count that
// includes it contradicts the list printed right underneath
export const visibleIn = progs => { const pp = partitionPrograms(progs); return pp.regular.length + pp.orphans.length; };
export const visibleCount = s => visibleIn(shownPrograms(s));

/* A programme area with nothing in the county's last two published years is
   history, not an option a family can pick: hidden by default, one click away
   for anyone studying the past. A school that stopped publishing entirely
   keeps all its rows — hiding everything would hide the school. */
export function countyNewest(f) {
  if (!S._newestByFylke) {
    S._newestByFylke = {};
    S.DATA!.schools.forEach(s => {
      S._newestByFylke![s.fylke] = Math.max(S._newestByFylke![s.fylke] || 0, +(newestYear(s.programs) || 0));
    });
  }
  return S._newestByFylke[f] || 0;
}
export const isRecent = (p, f) => +(lastYear(p.values) || 0) >= countyNewest(f) - 1;
/* Vg1 is the year a 10. trinn family applies for; Vg2 and up are reached from
   inside a school. Five counties publish Vg1 only, but in Innlandet, Rogaland
   and Vestland the later years outnumber it, so a dot, a List value and a
   «beste sjanse» computed over every level were mostly years a first
   application cannot name. Vg1 is therefore the scope everywhere by default,
   and the later years are one control away (the panel's checkbox, the sheet's
   disclosure line) for a Vg1 pupil choosing a Vg2 programområde. A school with
   no Vg1 row keeps every row: hiding all of them would hide the school. */
export const isVg1 = p => p.level === 'Vg1';
export function levelScope(progs) {
  if (S.allLevels) return progs;
  const vg1 = progs.filter(isVg1);
  return vg1.length ? vg1 : progs;
}
// Asked for several times per school on every redraw, and it changes only with
// the two scopes, so the last answer is kept with what it was computed from.
type Shown = { of: Program[]; n: number; all: boolean; old: boolean; newest: unknown; progs: Program[] };
const shownOf = new WeakMap<School, Shown>();
export function shownPrograms(s): any[] {
  if (!S._newestByFylke) countyNewest(s.fylke);
  const k = shownOf.get(s);
  if (k && k.of === s.programs && k.n === s.programs.length && k.all === S.allLevels && k.old === S.showOld
      && k.newest === S._newestByFylke) return k.progs;
  let progs: Program[] = levelScope(s.programs);
  if (!S.showOld) {
    const cur = progs.filter(p => isRecent(p, s.fylke));
    if (cur.length) progs = cur;
  }
  shownOf.set(s, { of: s.programs, n: s.programs.length, all: S.allLevels, old: S.showOld, newest: S._newestByFylke, progs });
  return progs;
}
// the newest year in the dataset, or the one before it: anything older is a
// school the counties have stopped publishing
export const staleBefore = () => +S.DATA!.years[S.DATA!.years.length - 1] - 1;
/* A school whose newest figure, at any level, is older than that has stopped
   publishing: a school since closed or merged, or every school of a county that
   no longer publishes poenggrenser (Agder, Nordland). Hidden by default
   wherever a family browses (the map, the List, search, the county menu) and
   brought back by a setting; its own page still opens from a link or a wish.
   Measured against the dataset's newest year, not the clock: in January the
   counties have not published the new year yet, and nothing has gone stale. */
const newestOf = new WeakMap<School, number>();
export function schoolNewest(s: School) {
  let n = newestOf.get(s);
  if (n === undefined) {
    n = 0;
    for (const p of s.programs) for (const y in p.values) n = Math.max(n, +y);
    newestOf.set(s, n);
  }
  return n;
}
export const isCurrentSchool = (s: School) => schoolNewest(s) >= staleBefore();
export const shownSchools = (): School[] => S.showStale ? S.DATA!.schools : S.DATA!.schools.filter(isCurrentSchool);
// the counties with at least one school shown, in the dataset's order
export function shownCounties() {
  const f = new Set(shownSchools().map(s => s.fylke));
  return (S.DATA!.counties || []).filter(c => f.has(c.fylke));
}
// the counties every one of whose schools stopped publishing: the settings
// line names them, and the county menu lists them greyed while hidden
export const staleCounties = () => (S.DATA!.counties || [])
  .filter(c => { const ss = S.DATA!.schools.filter(s => s.fylke === c.fylke); return ss.length && !ss.some(isCurrentSchool); })
  .map(c => c.fylke);
// counties whose "ingen venteliste" is the county's own rule rather than an
// observed queue state (openRuleNote; tools/extractors/mro.py)
export const OPEN_RULE = new Set(['Møre og Romsdal']);
// counties published here but held out of the model: their source has no
// fill state (a number for every offered programme, also where everyone got
// in), so the figures are not comparable with other counties' poenggrenser
// and no fill share may be read off them. Their schools are still forecast,
// by the satellite fit on the county's own cells (heldOutNote, chanceUntested;
// HELD_OUT in tools/model.py, which tools/test_model.py checks this mirror
// against)
export const HELD_OUT = new Set(['Telemark', 'Vestfold']);
// counties that sent their figures asking that they be read as a guide only,
// since places and search patterns move them from year to year (guideOnlyNote;
// Vestfold's intake office, 28 Oct 2026, tools/extractors/vestfold.py)
export const GUIDE_ONLY = new Set(['Vestfold']);
// counties with figures only from years long past and none published today
// (Agder, Nordland): their history is shown, but the model neither fits nor
// forecasts them (historyOnlyNote; HISTORY_ONLY in tools/model.py, which
// tools/test_model.py checks this mirror against)
export const HISTORY_ONLY = new Set(['Agder', 'Nordland']);
// counties that do not publish poenggrenser and have no figures here at all
// (docs/data-notes.md)
export const MISSING_COUNTIES = ['Finnmark', 'Troms', 'Østfold'];
export function schoolPressure(s, cat) {
  // Demand, judged in the newest dataset year only. Two honest signals:
  //   mean threshold of the programmes that filled up    -> how hard, typically
  //   share of programmes that filled up at all          -> how much is in demand
  // (The earlier "highest threshold" let one niche programme speak for a whole
  // school. Note this measures demand vs capacity, not school quality.)
  // counties publish different years (Oslo and Vestland already have 2026,
  // most stop at 2025), so judge each school on the newest year IT has
  const inLevel = levelScope(s.programs);
  const scope = cat === 'all' ? inLevel : inLevel.filter(p => p.category === cat);
  const yr: any = newestYear(scope);
  if (!yr) return { kind: 'none' };
  // A dot the colour of a 2022 figure, under a legend that says "siste år",
  // is a school that looks current and is not. Show those as no data and let
  // the panel keep the history.
  if (+yr < staleBefore()) return { kind: 'stale', year: yr };
  const pool = scope.filter(p => yr in p.values && p.values[yr] !== 'F' && p.values[yr] !== 'U');
  const cells = pool.map(p => p.values[yr]);
  // Several counties publish 0,0 and legend it: the programme filled up and
  // applicants with 0,0 points were still left on the waiting list. So it is a
  // real threshold, and the most extreme one there is. It counts as filled,
  // but it stays out of the mean: as a value it dragged five schools into
  // the lowest colour band on the strength of one programme's queue.
  const zeroN = cells.filter(v => v === 0).length;
  const nums = cells.filter(inMean).sort((a, b) => a - b);
  const openN = cells.filter(v => v === 'open' || belowFullRecord(v)).length;
  const total = nums.length + openN + zeroN;
  if (!nums.length) {
    if (!total) return { kind: 'none' };
    // A 0 is a real threshold: that programme filled. It outranks "ingen
    // venteliste", so a school is open only when every cell says so; a mix
    // carries both counts for the label (ruling of 2 Sept 2026).
    return zeroN ? { kind: 'zero', year: yr, total, zeroN, openN }
                 : { kind: 'open', year: yr, total };
  }
  let top = -1, topProg = null;
  for (const p of pool) {
    const v = p.values[yr];
    if (typeof v === 'number' && v > top) { top = v; topProg = p; }
  }
  // a held-out county prints a number whether or not the programme filled,
  // so neither the filled count nor the dot size can claim one (HELD_OUT)
  const blind = HELD_OUT.has(s.fylke);
  return { kind: 'points', v: meanOf(nums), top, topProg, year: yr,
           filled: blind ? null : nums.length + zeroN, total, openN,
           mostlyOpen: openN > total / 2,
           share: blind ? null : (nums.length + zeroN) / total };
}
export const colorFor = v => v == null ? cssVar('--context') : cssVar(BINS.find(b => v < b.max)!.css);
// what a filled-without-points state says: the mix when some programmes had
// no waiting list, the plain state otherwise
export const zeroLabel = (zeroN, openN) => openN ? t('zeroMix', zeroN, openN) : t('noPoints');

export function initHelpers() {
  S.chart = { prog: null, cat: null };
}
