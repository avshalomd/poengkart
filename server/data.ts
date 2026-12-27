/* The rådgiver's view of the dataset: the same schools.json and model.json the
   page loads, read through the app's own forecast arithmetic (forecast.ts) so
   that every chance the chat quotes is the chance the wish list prints beside
   it. Nothing here touches the DOM; the page's state object only carries the
   two files, which is all forecast.ts reads from it. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { S } from '../web/src/state.ts';
import {
  bucketOf, CHANCE_CAP, chanceOf, openChance, openOnly, predFor, progKeyMap,
} from '../web/src/forecast.ts';
import {
  guideMark, HELD_OUT, HISTORY_ONLY, isPrioOnly, isRecent, MISSING_COUNTIES, schoolNewest, schoolPath, slug, staleBefore, zeroIsFill,
} from '../web/src/helpers.ts';
import { areasOf, RULES } from '../web/src/home.ts';
import { CATS } from '../web/src/i18n.ts';
import type { CellValue, County, Dataset, Model, Program, School } from '../web/src/types.ts';

export { CATS };
export type Cats = keyof typeof CATS;

let loaded = false;
/** Read the generated files once; `dir` is web/public/data unless a test
    points it at the fixture. private.json is optional, as it is for the page. */
export function loadData(dir = join(process.cwd(), 'web/public/data')) {
  if (loaded) return;
  S.DATA = JSON.parse(readFileSync(join(dir, 'schools.json'), 'utf8')) as Dataset;
  S.MODEL = JSON.parse(readFileSync(join(dir, 'model.json'), 'utf8')) as Model;
  try {
    const priv = JSON.parse(readFileSync(join(dir, 'private.json'), 'utf8'));
    S.PRIV = Array.isArray(priv?.schools) ? priv.schools : [];
  } catch (e) { S.PRIV = []; }
  loaded = true;
}
export const data = () => { loadData(); return S.DATA!; };
export const privateSchools = (): School[] => { loadData(); return S.PRIV; };

/* ---------- words to things ---------- */

// what a family types around a school's name and means nothing by
const NOISE = new Set(['videregaende', 'vidaregaande', 'skole', 'skule', 'vgs', 'vg', 'vgs.', 'school', 'upper',
  'secondary', 'high', 'the', 'i', 'pa', 'avd', 'avdeling']);
export const words = (s: string, all = false) => slug(s).split('-').filter(w => w && (all || !NOISE.has(w)));
/** Straight-line kilometres. */
export const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r;
  return Math.round(Math.sqrt(x * x + y * y) * 6371);
};

/** How well a query names a school: 0 is no match. Every word of the query
    must begin a word of the school's name, kommune or post town. */
function schoolScore(s: School, q: string[]): number {
  if (!q.length) return 0;
  const name = words(s.name), place = [...words(s.kommune || ''), ...words(s.sted || '')];
  let score = 0;
  for (const w of q) {
    if (name.includes(w)) score += 3;
    else if (name.some(n => n.startsWith(w))) score += 2;
    else if (place.includes(w)) score += 1;
    else return 0;
  }
  if (name.join(' ') === q.join(' ')) score += 5;
  return score;
}

export function findFylke(txt?: string | null): County | null {
  if (!txt) return null;
  const w = slug(txt);
  return data().counties.find(c => slug(c.fylke) === w || slug(c.fylke).startsWith(w)) || null;
}

export type SchoolMatch = { school: School } | { ambiguous: School[] } | { none: true };
export function resolveSchool(name: string, fylke?: string | null): SchoolMatch {
  const f = findFylke(fylke);
  const pool = data().schools.filter(s => !f || s.fylke === f.fylke);
  const exact = pool.filter(s => slug(s.name) === slug(name));
  if (exact.length === 1) return { school: exact[0] };
  const q = words(name);
  const scored = pool.map(s => ({ s, v: schoolScore(s, q) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
  if (!scored.length) return { none: true };
  const top = scored.filter(x => x.v === scored[0].v);
  // a current school beats one that stopped publishing under the same words
  const cur = top.filter(x => schoolNewest(x.s) >= staleBefore());
  const best = cur.length ? cur : top;
  return best.length === 1 ? { school: best[0].s } : { ambiguous: best.slice(0, 6).map(x => x.s) };
}

/** A category code from a code, a Norwegian or English programme name. */
export function findCategory(txt?: string | null): Cats | null {
  if (!txt) return null;
  const up = txt.trim().toUpperCase();
  if (up in CATS) return up as Cats;
  const w = slug(txt);
  for (const [k, v] of Object.entries(CATS)) if (slug(v.no) === w || slug(v.en) === w) return k as Cats;
  for (const [k, v] of Object.entries(CATS)) if (slug(v.no).startsWith(w) || slug(v.en).startsWith(w)) return k as Cats;
  // informal names families use
  const alias: Record<string, Cats> = {
    studiespes: 'ST', studie: 'ST', 'general-studies': 'ST', idrett: 'ID', sport: 'ID', helse: 'HS',
    elektro: 'EL', bygg: 'BA', tip: 'TP', teknikk: 'TP', mus: 'MD', musikk: 'MD', dans: 'MD', drama: 'MD',
    medier: 'MK', media: 'MK', it: 'IM', restaurant: 'RM', kokk: 'RM', frisor: 'FD', naturbruk: 'NA', salg: 'SR',
    kunst: 'KD', design: 'KD', handverk: 'DT', pabygg: 'PB',
  };
  return alias[w] || null;
}

/** The programme rows a family can still apply to at a school: recent, and
    not a fortrinnsrett-only duplicate of a row that has a threshold. */
export function currentPrograms(s: School, level: 'Vg1' | 'all' = 'Vg1'): Program[] {
  const pool = level === 'Vg1' ? s.programs.filter(p => p.level === 'Vg1') : s.programs;
  const recent = pool.filter(p => isRecent(p, s.fylke));
  const use = recent.length ? recent : pool;
  const withFigure = new Set(use.filter(p => !isPrioOnly(p)).map(p => `${p.program.toLowerCase()}|${p.level}`));
  return use.filter(p => !isPrioOnly(p) || !withFigure.has(`${p.program.toLowerCase()}|${p.level}`));
}

export type ProgMatch = { prog: Program } | { ambiguous: Program[] } | { none: true };
export function resolveProgram(s: School, txt: string): ProgMatch {
  const km = progKeyMap(s);
  const byKey = s.programs.find(p => km.get(p) === txt);
  if (byKey) return { prog: byKey };
  // the tools print a row as «Studiespesialisering (Vg1)», and a model hands it back so
  const lv = /^(.*?)[\s,–-]*\(?\b(Vg[1-3])\)?\s*$/i.exec(txt.trim());
  if (lv && lv[1]) {
    const level = 'Vg' + lv[2].slice(2), m = resolveProgram(s, lv[1]);
    if ('prog' in m && m.prog.level === level) return m;
    const rows = 'ambiguous' in m ? m.ambiguous.filter(p => p.level === level)
      : currentPrograms(s, 'all').filter(p => p.level === level && slug(p.program) === slug(lv[1]));
    if (rows.length === 1) return { prog: rows[0] };
    if (rows.length) return { ambiguous: rows };
  }
  const cur = currentPrograms(s, 'all');
  const w = slug(txt);
  const exact = cur.filter(p => slug(p.program) === w || slug(p.program_en || '') === w);
  const vg1Exact = exact.filter(p => p.level === 'Vg1');
  if (vg1Exact.length === 1) return { prog: vg1Exact[0] };
  if (exact.length === 1) return { prog: exact[0] };
  const cat = findCategory(txt);
  if (cat) {
    const inCat = cur.filter(p => p.category === cat && p.level === 'Vg1');
    if (inCat.length === 1) return { prog: inCat[0] };
    if (inCat.length > 1) return { ambiguous: inCat };
  }
  const q = w.split('-').filter(Boolean);
  const loose = cur.filter(p => {
    const n = [...slug(p.program).split('-'), ...slug(p.program_en || '').split('-')];
    return q.every(x => n.some(y => y.startsWith(x)));
  });
  const vg1 = loose.filter(p => p.level === 'Vg1');
  if (vg1.length === 1) return { prog: vg1[0] };
  if (loose.length === 1) return { prog: loose[0] };
  if (loose.length) return { ambiguous: loose.slice(0, 8) };
  return { none: true };
}

/* ---------- things to words ---------- */

export type Status = 'points' | 'filled_no_points' | 'open' | 'priority' | 'documentation' | 'discontinued';
/** One published cell as the database holds it: a figure, or why there is none. */
export function cell(v: CellValue, fylke: string, year: string): { points: number | null; status: Status } {
  if (typeof v === 'number') return v === 0 && zeroIsFill(fylke, year) ? { points: null, status: 'filled_no_points' } : { points: v, status: 'points' };
  return { points: null, status: ({ open: 'open', F: 'priority', D: 'documentation', U: 'discontinued' } as Record<string, Status>)[v] };
}
const cellShort = (v: CellValue, s: School, year: string) => { const c = cell(v, s.fylke, year); return c.points ?? c.status; };

export const siteLink = (s: School) => schoolPath(s);

/** Run `fn` as the page would for a pupil who lives at `home` («Vestland/Voss»,
    «Oslo», or null for the school's own area). forecast.ts reads the home from
    the page's state object, so it is set for the length of one synchronous
    call: nothing else can run in between, and it never outlives the call. */
export function livingAt<T>(home: string | null, fn: () => T): T {
  const was = S.home;
  S.home = home;
  try { return fn(); } finally { S.home = was; }
}

/** The chance (0 to 1) the page prints for a programme at `points`, or null
    where it prints none. Every chance in the chat, the SQL function included,
    comes from here. */
export function chanceAt(s: School, p: Program, points: number, home: string | null = null): number | null {
  return livingAt(home, () => {
    const pr = predFor(s, p);
    return pr ? chanceOf(pr, points) : openChance(s, p, points);
  });
}

export const pct = (c: number) => Math.round(c * 100);

/** A programme's forecast, and its chance at `points` where they are given. */
export function wishChance(s: School, p: Program, points: number | null, home: string | null = null) {
  return livingAt(home, () => {
    const pr = predFor(s, p);
    const out: Record<string, unknown> = {};
    if (pr) {
      out.forecast_year = pr.year;
      out.expected_threshold = +pr.m.toFixed(1);
      out.typical_error = pr.s;
      out.queue_chance = pct(pr.pi);
      out.history_years = pr.h;
      if (pr.out) out.lives_outside = pr.out === 'area'
        ? 'applicants from the school\'s own intake area go first: the points help only if no waiting list forms'
        : 'the county\'s own applicants go first: the points help only if no waiting list forms';
    } else if (openOnly(p)) out.note = 'never had a waiting list in the published years';
    else out.note = guideMark(p) ? 'admission is not by grades alone here (interview, audition or skill), so there is no chance figure'
      : 'no forecast: too little history, discontinued, or no poenggrense published';
    if (points != null) {
      const c = pr ? chanceOf(pr, points) : openChance(s, p, points);
      if (c !== null) { out.chance = pct(c); out.band = bucketOf(c); }
      // which side of the forecast the pupil is on, so that nobody has to work it out
      if (pr) out.pupil_against_forecast = `${+Math.abs(points - pr.m).toFixed(1)} points ${points >= pr.m ? 'above' : 'below'}`;
    }
    if (HELD_OUT.has(s.fylke)) out.caveat = `${s.fylke}'s forecasts rest on few years and were never tested against a known result`;
    return out;
  });
}

export function programSummary(s: School, p: Program, points: number | null, years = 4, home: string | null = null) {
  const ys = Object.keys(p.values).sort().slice(-years);
  return {
    key: progKeyMap(s).get(p),
    programme: p.program,
    programme_en: p.program_en,
    level: p.level,
    utdanningsprogram: CATS[p.category as Cats]?.no || p.category,
    poenggrenser: Object.fromEntries(ys.map(y => [y, cellShort(p.values[y], s, y)])),
    ...wishChance(s, p, points, home),
  };
}

export function schoolCard(s: School) {
  return {
    school: s.name, fylke: s.fylke, kommune: s.kommune, sted: s.sted,
    link: siteLink(s),
    stopped_publishing: schoolNewest(s) < staleBefore() || undefined,
  };
}

/* Each county's own admission model, from docs/radgiver-research.md §3a
   (county pages 2024–26). They change year to year, hence the caveat the
   tool carries with them. */
/** How many schools a county lets one applicant list per utdanningsprogram,
    where a counsellor source states it (docs/radgiver-research.md, 3a; the
    counties change it, so a flag says "check", it does not refuse). */
export const SCHOOLS_PER_PROGRAMME: Record<string, number> = { Rogaland: 3, Oslo: 6, Buskerud: 10 };

const COUNTY_MODEL: Record<string, string> = {
  Oslo: 'Fritt skolevalg: ønsker are evaluated in order, by points; ties by lottery (loddtrekning). Up to 6 schools per programme.',
  Akershus: 'Fritt skolevalg within three regions (Asker/Bærum, Follo, Romerike); applicants are prioritised to their own region.',
  Buskerud: 'Fritt skolevalg; three utdanningsprogram and up to ten schools.',
  Rogaland: 'Open application across the county; up to three schools per utdanningsprogram; applicants from other counties come after the county\'s own.',
  Vestland: 'Eight inntaksområder: you may apply anywhere in the county, but a school takes the residents of its own area first (area points). Three intake rounds before August.',
  Trøndelag: 'Five inntaksområder under the regulation in force from 1 January 2027: a school takes the residents of its own area first.',
};

/** Each county's own page on applying, checked 27 Dec 2026. Web fetch only opens
    an address a tool has named, and unlike a search it costs nothing beyond
    the page's own tokens. */
const COUNTY_PAGE: Record<string, string> = {
  Agder: 'https://agderfk.no/vare-tjenester/skole-og-opplaring/skolestruktur-innhold-og-rammeverk/inntaksregler-og-inntaksmodell/',
  Akershus: 'https://afk.no/tjenester/skole-og-opplaring/opplaring-i-skole/soke-skoleplass/',
  Buskerud: 'https://bfk.no/tjenester/skole-og-opplaring/opplaring-i-skole/soke-skoleplass/',
  Finnmark: 'https://www.ffk.no/tjenester/skole-og-opplaring/opplaring-i-skole-for-elever/inntak-til-videregaende-opplaring/slik-soker-du-skoleplass/',
  Innlandet: 'https://innlandetfylke.no/tjenester/skole-og-utdanning/opplaring-i-skole/soke-skoleplass/',
  'Møre og Romsdal': 'https://mrfylke.no/tenester/skole-og-opplaring/innsoking-til-vidaregaande-opplaring/sok-vidaregaande-opplaring/',
  Oslo: 'https://videregaende.osloskolen.no/inntak/inntak/inntaksregler-og-poengberegning/',
  Rogaland: 'https://www.rogfk.no/vare-tjenester/skole-og-utdanning/opplaring-i-skole/soke-skoleplass/',
  Telemark: 'https://www.telemarkfylke.no/no/meny/tjenester/opplaring-og-folkehelse/opplaring-i-skole/soke-skoleplass/',
  Troms: 'https://www.tromsfylke.no/tjenester/skole-og-opplaring/opplaring-i-skole/soke-skoleplass/',
  Vestfold: 'https://www.vestfoldfylke.no/no/meny/tjenester/opplaring/opplaring-i-skole/soke-skoleplass/',
  Vestland: 'https://www.vestlandfylke.no/utdanning-og-karriere/elev/soknad-inntak/',
  'Østfold': 'https://ofk.no/tjenester/skole-og-opplaring/opplaring-i-skole/soke-skoleplass/',
};

const AREA_LAW: Record<string, { law: string; county_wide_programmes: string }> = {
  Akershus: { law: 'FOR-2025-02-13-354 § 4-1', county_wide_programmes: 'Vg1 programmes that are not offered in all three areas' },
  Trøndelag: { law: 'FOR-2026-10-14-2285 § 1-1', county_wide_programmes: `${['FD', 'IM', 'ID', 'KD', 'MK', 'NA', 'RM'].map(k => CATS[k].no).join('; ')}; entreprenørskap` },
  Vestland: { law: 'FOR-2020-09-29-3380 §§ 2-1 and 2-2', county_wide_programmes: `${['ID', 'MD', 'NA'].map(k => CATS[k].no).join('; ')}; forberedende IB; three-year programmes that give both a trade and studiekompetanse` },
};
/** The intake areas as the chances reckon with them (home.ts): one pupil's,
    with the schools where they stand in the first queue, or all of them. */
export function intakeAreas(fylke: string, home?: string | null) {
  const r = RULES[fylke];
  if (!r) return undefined;
  const [f, k] = (home || '').split('/');
  const rule = {
    how: 'Residents of a school\'s own area are admitted first, by points among themselves. Someone from another area gets a place only when no resident is left waiting, however many points they have. So the area matters exactly where there is a waiting list.',
    ...AREA_LAW[fylke],
  };
  if (f !== fylke || !k) return { ...rule, areas: Object.fromEntries(r.areas.map(a => [a.name, a.homes.join(', ')])) };
  const mine = r.areas.filter(a => a.homes.includes(k)), names = mine.map(a => a.name), also = r.also?.[k] || [];
  const all = data().schools.filter(s => s.fylke === fylke);
  const own = all.filter(s => areasOf(s).some(a => names.includes(a)));
  return {
    ...rule, home: k, area: names.join(' and '), municipalities: mine.map(a => a.homes.join(', ')).join('; '),
    own_area_schools: own.map(s => s.name).join(', '),
    also_first_queue_at: all.filter(s => !own.includes(s) && also.some(x => x === s.name || x === `@${s.kommune}`)).map(s => s.name).join(', ') || undefined,
    some_postcodes_also: r.postcodes?.[k]?.map(([ss, c]) => `${ss.join(', ')}: ${c}`).join('; '),
  };
}

export function countyFacts(fylkeTxt: string, home?: string | null) {
  const c = findFylke(fylkeTxt);
  if (!c) {
    const miss = MISSING_COUNTIES.find(m => slug(m).startsWith(slug(fylkeTxt)));
    return miss ? { fylke: miss, in_poengkart: false, official_page: COUNTY_PAGE[miss], note: `Poengkart has no poenggrenser for ${miss} yet; find_rules has the county's regulation.` }
                : { error: `Unknown county "${fylkeTxt}". Counties with data: ${data().counties.map(x => x.fylke).join(', ')}.` };
  }
  const ys = data().schools.filter(s => s.fylke === c.fylke).flatMap(s => s.programs.flatMap(p => Object.keys(p.values))).map(Number);
  return {
    fylke: c.fylke, in_poengkart: true, schools: c.schools,
    years: `${Math.min(...ys)}–${Math.max(...ys)}`,
    inntak_published: c.round ? `${c.round}. inntak` : 'the county does not number its intake round',
    admission_model: COUNTY_MODEL[c.fylke] || (c.free_choice
      ? 'Fritt skolevalg: admission to a school is by points across the county.'
      : 'Not fully free choice: the county also weighs where the applicant lives (nærskole or inntaksområde rules).'),
    intake_areas: intakeAreas(c.fylke, home),
    admission_model_caveat: 'County rules change from year to year: find_rules has the county\'s regulation.',
    history_only: HISTORY_ONLY.has(c.fylke) || undefined,
    forecasts_less_certain: HELD_OUT.has(c.fylke) || undefined,
    levels: c.levels, source: c.source, official_page: COUNTY_PAGE[c.fylke],
  };
}

export const CHANCE_CAP_PCT = Math.round(CHANCE_CAP * 100);

/* ---------- private schools (data/private.json) ----------
   Info cards only, as on the page (private.ts): the schools run their own
   intake and publish no poenggrense, so there is no threshold, forecast or
   chance, and they are not in the wish list. Every fact is the school's own
   or a newspaper's, with its source. */

/** A private school whose name matches the query, or null; same word rules as
    resolveSchool. The register name (nsr_name) counts too. */
export function resolvePrivate(name: string, fylke?: string | null): School | School[] | null {
  const f = findFylke(fylke);
  const pool = privateSchools().filter(s => !f || s.fylke === f.fylke);
  const exact = pool.filter(s => slug(s.name) === slug(name) || slug((s as any).nsr_name || '') === slug(name));
  if (exact.length === 1) return exact[0];
  const q = words(name);
  if (!q.length) return null;
  const hit = (s: School) => {
    const n = [...words(s.name), ...words((s as any).nsr_name || '')], place = words(s.kommune || '');
    return q.every(w => n.some(x => x.startsWith(w)) || place.includes(w));
  };
  const all = pool.filter(hit);
  return all.length === 1 ? all[0] : all.length ? all.slice(0, 6) : null;
}

const RANKING: Record<string, string> = {
  grades: 'grades (karakterer)', 'grades+sport': 'grades and a sport assessment',
  'grades+audition': 'grades and an audition (opptaksprøve)', need: 'a documented need for adapted teaching (tilrettelagt opplæring)',
  assessment: 'the school\'s overall assessment', priority: 'the school\'s own priority rules',
};
const CHANNEL: Record<string, string> = {
  school: 'the school\'s own application form, not vigo', vigo: 'vigo.no', both: 'vigo.no and the school\'s own form',
};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const money = (n: number) => n.toLocaleString('en').replace(/,/g, ' ');
function priceText(x: any): string | undefined {
  if (!x) return undefined;
  if (x.none) return 'no school fee';
  if (x.min == null) return undefined;
  const per = ({ year: 'per year', month: 'per month', semester: 'per half-year' } as Record<string, string>)[x.per] || '';
  const amt = x.max != null && x.max !== x.min ? `NOK ${money(x.min)}–${money(x.max)}` : `NOK ${money(x.min)}`;
  return [amt, per, x.year ? `(${x.year})` : ''].filter(Boolean).join(' ');
}

/** Which programmes a private school runs, by level (Udir's pupil counts). */
export function privateOffer(s: School, cat?: Cats | null) {
  const progs = ((s as any).priv?.programmes || []) as { category: string; name: string; level: string; pupils?: number }[];
  return progs.filter(p => !cat || p.category === cat);
}

export function privateCard(s: School, full = false) {
  const p = (s as any).priv || {};
  const vg1 = privateOffer(s).filter(x => x.level === 'Vg1');
  const d = /^(\d{2})-(\d{2})$/.exec(p.deadline || '');
  const card: Record<string, unknown> = {
    school: s.name, private: true, fylke: s.fylke, kommune: s.kommune,
    link: siteLink(s),
    vg1_utdanningsprogram: [...new Set(vg1.map(x => x.category))].map(c => CATS[c as Cats]?.no || c),
    admission_based_on: RANKING[p.ranking] || 'not stated by the school',
    apply_through: CHANNEL[p.channel] || undefined,
    deadline: d ? `${+d[2]} ${MONTHS[+d[1] - 1]}${p.rolling ? ', then rolling intake while places last' : ''}` : undefined,
    school_fee: priceText(p.fee),
  };
  if (!full) return card;
  const figs = (p.figures || []) as any[];
  return {
    ...card,
    address: s.address, website: s.url, admission_rules: p.rules_url || undefined,
    fee_source: p.fee?.source, boarding: priceText(p.board), boarding_source: p.board?.source,
    programmes: privateOffer(s).map(x => ({ programme: x.name, level: x.level, utdanningsprogram: CATS[x.category as Cats]?.no || x.category, pupils: x.pupils })),
    pupils_school_year: p.pupil_year ? p.pupil_year.replace('-', '/') : undefined,
    pupils_total: privateOffer(s).reduce((a, x) => a + (x.pupils || 0), 0) || undefined,
    applicants: figs.length ? figs.map(f => ({ school_year: f.year, scope: f.scope, applicants: f.applicants, places: f.places, source: f.source_name || f.source })) : undefined,
    poenggrense: 'none published: private schools run their own intake and do not publish thresholds, so Poengkart has no threshold, forecast or chance for this school',
  };
}
