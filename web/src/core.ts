/* The first data file. Three files used to stand between a visitor and the
   first dot: every figure, note, photo credit and address of 288 schools, the
   model with its whole backtest record, and the private schools' info cards.
   Together 223 kB over the wire, and the map, the panel, the list, the search
   and the chances read about a quarter of it.

   This module is both ends of the short form. The build packs it
   (pages/data/core.json.ts) from the same generated files, column by column,
   so the compressor sees like beside like; the page unpacks it into the very
   shapes the app already reads (types.ts). What it leaves out is what only an
   open school sheet shows, and mergeLate() adds that in place when the full
   files have arrived after the first frame.

   Lossless for the fields it carries: test/core.test.ts unpacks the live
   shape and compares it field by field, and no figure is rounded. */
import { progKeyMap } from './forecast';
import type { CellValue, County, Dataset, Forecast, Model, ModelMeta, Priv, Program, School } from './types';

/** A list that must name every member of U: one left out is a type error here,
    not a field that is undefined on the site and present in every unit test. */
const every = <U extends string>() => <const T extends readonly U[]>(
  list: T & ([Exclude<U, T[number]>] extends [never] ? unknown : { missing: Exclude<U, T[number]> })): T => list;

/** The model's meta keys the app reads (forecast.ts, sidebar.ts). The other
    twenty-odd are the model's own record of how it was fitted. */
export const META_KEYS = every<keyof ModelMeta>()(['error_quantiles', 'round_bridge', 'sigma_forecast', 'sigma_level_multiplier',
  'sigma_group_multiplier', 'sigma_jump_multiplier', 'jump_points', 'backtest_eval_years',
  'target_year',
  'held_out_sigma', 'held_out_backtest']);

/** What only an open sheet shows, so it may come later (mergeLate). A new field
    of School goes here or in SCHOOL_KEYS; the type check asks which. */
type LateSchool = 'fylkesnummer' | 'catchment' | 'orgnr' | 'url' | 'address' | 'inntaksregion' | 'photo' | 'photo_source'
  | 'photo_page' | 'photo_credit' | 'photo_license' | 'photo_position' | 'photo_note' | 'wiki_url' | 'wiki_extract'
  | 'former_county' | 'uncertain_years';
/** The fields of a school the packed file carries beside its programmes. */
export const SCHOOL_KEYS = every<Exclude<keyof School, LateSchool | 'programs' | 'priv' | '_pk' | '_full'>>()(['name', 'fylke', 'round', 'nsr_name', 'lat', 'lon', 'kommune', 'sted', 'merged_from', 'merged_year']);
/** The fields of a programme it carries beside its figures. */
export const PROGRAM_KEYS = ['program', 'program_en', 'level', 'category'] as const;

export interface Core {
  years: number[];
  counties: County[];
  updated?: Dataset['updated'];
  /** one column per school field; '' where the school has none */
  schools: Record<string, Column>;
  /** every distinct programme, one column per field */
  programs: Record<string, Column>;
  /** per school: its programmes, as places in `programs` */
  has: number[][];
  /** one line per programme row, one cell per year from the row's first */
  cells: string;
  /** per programme row that has them: [row, value] */
  aliases: [number, string[]][];
  guide: [number, Record<string, number>][];
  model: { meta: Record<string, unknown>; schools: Record<string, Column>; rows: Record<string, Column> } | null;
  private: { pupil_year: string; schools: Record<string, Column>; offers: string[] } | null;
}

const TOKEN: Record<string, string> = { open: 'o', F: 'F', D: 'D', U: 'U' };
const VALUE: Record<string, CellValue> = { o: 'open', F: 'F', D: 'D', U: 'U' };
// a poenggrense has one decimal, six of them two: tenths, so most cells lose
// their decimal point
const cellOut = (v: CellValue | undefined) => v === undefined ? '' : typeof v === 'number' ? String(+(v * 10).toFixed(2)) : TOKEN[v];
const cellIn = (c: string): CellValue => c.charCodeAt(0) < 65 ? +c / 10 : VALUE[c];

// A column is an array with '' where a row has nothing — or, where nine rows in
// ten have nothing, the rows that do: { row: value }.
type Column = any[] | Record<string, any>;
const columns = (rows: any[], keys: readonly string[]): Record<string, Column> => Object.fromEntries(keys.map(k => {
  const has = rows.flatMap((r, i) => r[k] === undefined ? [] : [[i, r[k]]]);
  return [k, has.length * 10 < rows.length ? Object.fromEntries(has) : rows.map(r => r[k] ?? '')];
}));
const uncolumn = (cols: Record<string, Column>, i: number, into: any = {}) => {
  for (const k in cols) { const v = cols[k][i]; if (v !== undefined && v !== '') into[k] = v; }
  return into;
};

/* ================= pack (the build) ================= */
export function packCore(data: Dataset, model: Model | null, priv: { schools: School[]; pupil_year: string } | null): Core {
  const rows = data.schools.flatMap(s => s.programs);
  const keyOf = (p: Program) => PROGRAM_KEYS.map(k => p[k]).join('|');
  const distinct = [...new Map(rows.map(p => [keyOf(p), p])).values()]
    .sort((a, b) => a.program < b.program ? -1 : a.program > b.program ? 1 : keyOf(a) < keyOf(b) ? -1 : 1);
  const place = new Map(distinct.map((p, i) => [keyOf(p), i]));
  const rowsWith = <K extends 'aliases' | 'guide'>(k: K) =>
    rows.flatMap((p, i) => p[k] ? [[i, p[k]] as [number, NonNullable<Program[K]>]] : []);
  const entry = (s: School) => model?.schools[`${s.fylke}|${s.name}`];
  const forecasts = data.schools.flatMap(s => {
    const e = entry(s), km = progKeyMap(s);
    delete s._pk;                       // the cache is the client's, not the file's
    return s.programs.map(p => e?.programs?.[km.get(p)!]);
  });
  return {
    years: data.years, counties: data.counties, updated: data.updated,
    // 0: no round stated; the register's name, or the post town, is the name before it
    schools: columns(data.schools.map(s => ({ ...s, round: s.round ?? 0,
      nsr_name: s.nsr_name === s.name ? 0 : s.nsr_name, sted: s.sted === s.kommune ? 0 : s.sted })), SCHOOL_KEYS),
    programs: columns(distinct, PROGRAM_KEYS),
    has: data.schools.map(s => s.programs.map(p => place.get(keyOf(p))!)),
    cells: rows.map(p => data.years.map(y => cellOut(p.values[y])).join(',').replace(/,+$/, '')).join('\n'),
    aliases: rowsWith('aliases'), guide: rowsWith('guide'),
    model: model && {
      meta: Object.fromEntries(META_KEYS.filter(k => k in model.meta).map(k => [k, k !== 'backtest_eval_years' ? model.meta[k]
        : (({ coverage80, by_level }) => ({ coverage80, by_level }))(model.meta[k]!)])),
      schools: columns(data.schools.map(s => { const e = entry(s); return e ? { ...e, round: e.round ?? 0 } : {}; }), ['year', 'round', 'held_out', 'alpha', 'alpha_se']),
      rows: columns(forecasts.map(f => f ?? {}), ['m', 's', 'pi', 'h', 'j']),
    },
    private: priv && {
      pupil_year: priv.pupil_year,
      schools: columns(priv.schools, ['name', 'fylke', 'kommune', 'lat', 'lon']),
      offers: priv.schools.map(s => (s.priv!.programmes || []).map(p => `${p.level}:${p.category}`).join()),
    },
  };
}

/* ================= unpack (the page) ================= */
export function unpackCore(c: Core): { data: Dataset; model: Model | null; priv: School[] } {
  const lines = c.cells.split('\n'), years = c.years.map(String);
  const P = c.programs, R = c.model?.rows;
  const schools: School[] = [], model: Model | null = c.model && { meta: c.model.meta, schools: {} };
  let row = 0;
  c.has.forEach((has, i) => {
    const first = row;
    const programs = has.map(k => {
      const values: Record<string, CellValue> = {}, cells = lines[row++].split(',');
      for (let y = 0; y < cells.length; y++) if (cells[y]) values[years[y]] = cellIn(cells[y]);
      return { program: P.program[k], program_en: P.program_en[k], level: P.level[k], category: P.category[k], values } as Program;
    });
    const s = uncolumn(c.schools, i, { programs }) as School;
    s.round = s.round || null;
    if (s.nsr_name as unknown === 0) s.nsr_name = s.name;
    if (s.sted as unknown === 0) s.sted = s.kommune;
    schools.push(s);
    const e = R && uncolumn(c.model!.schools, i);
    if (e?.year) {
      e.round = e.round || null;
      const km = progKeyMap(s);
      programs.forEach((p, j) => {
        const n = first + j;
        if (R!.m[n] === '') return;
        const f: Forecast = { m: R!.m[n], s: R!.s[n], pi: R!.pi[n], h: R!.h[n] };
        if (R!.j[n]) f.j = R!.j[n];
        (e.programs ??= {})[km.get(p)!] = f;
      });
      model!.schools[`${s.fylke}|${s.name}`] = e;
    }
  });
  const all = schools.flatMap(s => s.programs);
  for (const [i, v] of c.aliases) all[i].aliases = v;
  for (const [i, v] of c.guide) all[i].guide = v;
  const priv = (c.private?.offers || []).map((o, i) => ({
    ...uncolumn(c.private!.schools, i), round: null, programs: [],
    priv: { pupil_year: c.private!.pupil_year, programmes: o ? o.split(',').map(x => { const [level, category] = x.split(':'); return { level, category }; }) : [] } as unknown as Priv,
  }) as unknown as School);
  return { data: { years: c.years, counties: c.counties, updated: c.updated, schools }, model, priv };
}

/* ================= the rest, when it comes ================= */
/** A school's full record, added to the one the app already holds: the object
    stays the same, since the open sheet, the dots, the search index and the
    wishes all point at it. A row is matched by its place and its name, so a
    file from another build adds what it can and never moves a figure. */
export function mergeSchool(s: School, full: School) {
  const { programs, ...rest } = full;
  Object.assign(s, rest, { _full: true });
  s.programs.forEach((p, i) => {
    const q = programs[i];
    if (q && q.program === p.program && q.level === p.level) Object.assign(p, q);
  });
}
export function mergeLate(have: School[], full: School[]) {
  const by = new Map(full.map(s => [`${s.fylke}|${s.name}`, s]));
  for (const s of have) { const f = by.get(`${s.fylke}|${s.name}`); if (f) mergeSchool(s, f); }
}
