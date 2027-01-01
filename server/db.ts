/* The dataset as a database the chat can question in SQL.

   It is built in memory from the same generated files the page and the
   repository publish, so nothing in it is private and there is nothing to
   write to: the rows live and die with the process. The point of it is
   chance(): the page's own forecast arithmetic as an SQL function, so that a
   question over a whole county, or a whole class, still gives the figures the
   map gives. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { okHome } from '../web/src/home.ts';
import { guideMark, HELD_OUT, isRecent, schoolNewest, staleBefore } from '../web/src/helpers.ts';
import { predFor, progKeyMap } from '../web/src/forecast.ts';
import type { Program, School } from '../web/src/types.ts';
import { fit } from './figure.ts';
import { CATS, type Cats, cell, chanceAt, data, km, pct, privateSchools, siteLink, words } from './data.ts';

/** What the model is told about the tables; keep it in step with build(). */
export const SCHEMA = `schools(id, fylke, name, kommune, town, lat, lon, link, website, publishes_now)
  one public school. link is its page on the site. publishes_now = 0: the county has stopped publishing figures for it, but the school is there and its programmes count.
programmes(id, school_id, fylke, school, programme, programme_en, level, category, category_name, offered_now, guide_only)
  one programme area at one school. level: Vg1, Vg2, Vg3, Vg4. category: ${Object.entries(CATS).map(([k, v]) => `${k} ${v.no}`).join(', ')}. guide_only = 1: admission also by interview, audition or skill, so no chance is computed.
thresholds(programme_id, fylke, school, programme, level, category, year, round, points, status, admitted_mean)
  one published figure per programme and year (intake year, 2012-2026). points is the poenggrense, NULL when status is not 'points'. status: points, open (ingen venteliste: every qualified applicant got in), filled_no_points (full, the last admitted had no points), priority (filled by fortrinnsrett), documentation (admission by documentation or interview), discontinued (not offered). admitted_mean is the average of everyone admitted, published by Rogaland only.
other_rounds(programme_id, fylke, school, programme, level, category, year, round, points, status)
  the same figures from another intake round (Vestland 3rd, Akershus 1st).
forecasts(programme_id, fylke, school, programme, level, category, year, expected, typical_error, queue_chance, history_years, less_certain)
  the model's forecast for the coming intake. queue_chance (0-1) is the chance that a waiting list, and so a poenggrense, forms at all.
applicants(programme_id, fylke, school, programme, level, year, places, places_basis, applicants)
  first-choice applicants and places, only where the county publishes them (Innlandet, Oslo, Rogaland).
backtest(fylke, school, programme, level, category, year, actual, forecast, queue_chance, actual_status)
  how the model would have forecast each year 2020-2026 from the years before it, beside what happened. actual_status: num, open, zero.
private_schools(name, fylke, kommune, lat, lon, link, website)
  private schools publish no poenggrense.
Functions:
  chance(programme_id, average [, home]) -> chance of a place in percent (0-100), NULL where the site gives none. average is a karaktersnitt 1-6. home is where the pupil lives, 'Fylke' or 'Fylke/kommune'; leave it out for a pupil from the school's own area.
  fold(text) -> lower case without å/ø/æ, spaces as '-'; use it to match names: fold(school) LIKE '%' || fold('Foss') || '%' ORDER BY length(school), so that Foss comes before Hønefoss.
  km(lat1, lon1, lat2, lon2) -> kilometres in a straight line.
  Aggregates besides avg, sum, min, max and count: median(v), quantile(v, 0.9), stdev(v), corr(x, y), slope(x, y) (change in y for each x, such as points a year). NULLs are left out. sqrt, pow, ln and exp are there too.`;

const csv = (path: string): Record<string, string>[] => {
  const rows: string[][] = [];
  let row: string[] = [], cur = '', q = false;
  const txt = readFileSync(path, 'utf8').replace(/\r/g, '');
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) { if (c !== '"') cur += c; else if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); cur = ''; rows.push(row); row = []; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const head = rows.shift()!;
  return rows.filter(r => r.length === head.length).map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
};
const num = (v?: string) => v === undefined || v === '' ? null : Number(v);

let db: DatabaseSync | null = null;
const progs: { s: School; p: Program }[] = [];
const ids = new Map<Program, number>();
const schoolIds = new Map<School, number>();
const sizes = new Map<string, number>();

function build(dir: string): DatabaseSync {
  const d = new DatabaseSync(':memory:');
  d.exec(`
    CREATE TABLE schools(id INTEGER PRIMARY KEY, fylke TEXT, name TEXT, kommune TEXT, town TEXT, lat REAL, lon REAL, link TEXT, website TEXT, publishes_now INTEGER);
    CREATE TABLE programmes(id INTEGER PRIMARY KEY, school_id INTEGER, fylke TEXT, school TEXT, programme TEXT, programme_en TEXT, level TEXT, category TEXT, category_name TEXT, offered_now INTEGER, guide_only INTEGER);
    CREATE TABLE thresholds(programme_id INTEGER, fylke TEXT, school TEXT, programme TEXT, level TEXT, category TEXT, year INTEGER, round TEXT, points REAL, status TEXT, admitted_mean REAL);
    CREATE TABLE other_rounds(programme_id INTEGER, fylke TEXT, school TEXT, programme TEXT, level TEXT, category TEXT, year INTEGER, round TEXT, points REAL, status TEXT);
    CREATE TABLE forecasts(programme_id INTEGER PRIMARY KEY, fylke TEXT, school TEXT, programme TEXT, level TEXT, category TEXT, year INTEGER, expected REAL, typical_error REAL, queue_chance REAL, history_years INTEGER, less_certain INTEGER);
    CREATE TABLE applicants(programme_id INTEGER, fylke TEXT, school TEXT, programme TEXT, level TEXT, year INTEGER, places INTEGER, places_basis TEXT, applicants INTEGER);
    CREATE TABLE backtest(fylke TEXT, school TEXT, programme TEXT, level TEXT, category TEXT, year INTEGER, actual REAL, forecast REAL, queue_chance REAL, actual_status TEXT);
    CREATE TABLE private_schools(name TEXT, fylke TEXT, kommune TEXT, lat REAL, lon REAL, link TEXT, website TEXT);
    BEGIN`);
  const into = (t: string, n: number) => d.prepare(`INSERT INTO ${t} VALUES(${Array(n).fill('?').join(',')})`);
  const iS = into('schools', 10), iP = into('programmes', 11), iT = into('thresholds', 11), iO = into('other_rounds', 10),
    iF = into('forecasts', 12), iA = into('applicants', 9), iB = into('backtest', 10), iV = into('private_schools', 7);
  const byKey = new Map<string, number>();
  data().schools.forEach((s, i) => {
    schoolIds.set(s, i + 1);
    iS.run(i + 1, s.fylke, s.name, s.kommune || null, s.sted || null, s.lat, s.lon, siteLink(s), s.url || null, +(schoolNewest(s) >= staleBefore()));
    const keys = progKeyMap(s);
    for (const p of s.programs) {
      const id = progs.push({ s, p });
      ids.set(p, id);
      byKey.set(`${s.fylke}|${s.name}|${keys.get(p)}`, id);
      const at = [id, s.fylke, s.name, p.program, p.level, p.category] as const;
      const ys = Object.keys(p.values);
      iP.run(id, i + 1, s.fylke, s.name, p.program, p.program_en || null, p.level, p.category, CATS[p.category as Cats]?.no || p.category,
        +(isRecent(p, s.fylke) && p.values[ys[ys.length - 1]] !== 'U'), +!!guideMark(p));
      for (const y of ys) {
        const c = cell(p.values[y], s.fylke, y);
        iT.run(...at, +y, s.round || null, c.points, c.status, (p as any).means?.[y] ?? null);
      }
      for (const r of ['1', '3']) for (const [y, v] of Object.entries((p as any)[`values_r${r}`] || {})) {
        const c = cell(v as any, s.fylke, y);
        iO.run(...at, +y, r, c.points, c.status);
      }
      const f = predFor(s, p);
      if (f) iF.run(...at, f.year, f.m, f.s, f.pi, f.h, +HELD_OUT.has(s.fylke));
    }
  });
  for (const r of csv(join(dir, 'applicants.csv')))
    iA.run(byKey.get(r.series) ?? null, r.fylke, r.school, r.program, r.level, num(r.year), num(r.places), r.places_basis, num(r.applicants));
  for (const r of csv(join(dir, 'model-backtest.csv')))
    iB.run(r.fylke, r.school, r.program, r.level, r.category, num(r.year), num(r.actual), num(r.forecast), num(r.p_fill), r.state);
  for (const s of privateSchools()) iV.run(s.name, s.fylke, s.kommune || null, s.lat, s.lon, siteLink(s), s.url || null);
  d.exec(`COMMIT;
    CREATE INDEX t_p ON thresholds(programme_id, year); CREATE INDEX t_y ON thresholds(year, category);
    CREATE INDEX o_p ON other_rounds(programme_id); CREATE INDEX p_s ON programmes(school_id); CREATE INDEX a_p ON applicants(programme_id)`);
  for (const t of ['schools', 'programmes', 'thresholds', 'other_rounds', 'forecasts', 'applicants', 'backtest', 'private_schools'])
    sizes.set(t, Number((d.prepare(`SELECT count(*) n FROM ${t}`).get() as any).n));
  d.function('chance', { varargs: true, deterministic: true } as any, ((id: Cell, avg: Cell, home?: Cell) => {
    const r = progs[Number(id) - 1];
    if (!r || typeof avg !== 'number' || avg < 1 || avg > 6) return null;
    if (home != null && !okHome(home)) throw new Error(`unknown home "${home}": give 'Fylke' or, in Akershus, Trøndelag and Vestland, 'Fylke/kommune'`);
    const c = chanceAt(r.s, r.p, avg * 10, (home as string) || null);
    return c === null ? null : pct(c);
  }) as any);
  d.function('fold', { deterministic: true } as any, ((t: Cell) => t == null ? null : words(String(t), true).join('-')) as any);
  d.function('km', { deterministic: true } as any, ((a: number, b: number, c: number, e: number) =>
    [a, b, c, e].some(v => v == null) ? null : km({ lat: a, lon: b }, { lat: c, lon: e })) as any);
  const list = { start: () => [] as any, step: (a: any, ...v: any[]) => { if (v.every(x => typeof x === 'number')) a.push(v); return a; } };
  const over = (name: string, result: (a: number[][]) => number | null) =>
    d.aggregate(name, { ...list, varargs: true, deterministic: true, result: (a: any) => { const r = a.length ? result(a) : null; return r === null || !Number.isFinite(r) ? null : r; } } as any);
  const at = (a: number[], q: number) => { a.sort((x, y) => x - y); const i = Math.min(1, Math.max(0, q)) * (a.length - 1), lo = Math.floor(i); return a[lo] + (a[Math.ceil(i)] - a[lo]) * (i - lo); };
  over('median', a => at(a.map(x => x[0]), 0.5));
  over('quantile', a => at(a.map(x => x[0]), a[0][1]));
  over('stdev', a => { const m = a.reduce((s, x) => s + x[0], 0) / a.length; return a.length < 2 ? null : Math.sqrt(a.reduce((s, x) => s + (x[0] - m) ** 2, 0) / (a.length - 1)); });
  over('corr', a => fit(a as any).correlation);
  over('slope', a => fit(a as any).slope);
  d.exec('PRAGMA query_only = ON');
  return d;
}

export function database(dir = join(process.cwd(), 'data')): DatabaseSync { return db ??= build(dir); }
/** The database's id of a programme or a school, as query_database knows it. */
export const programmeId = (p: Program) => { database(); return ids.get(p)!; };
export const schoolId = (s: School) => { database(); return schoolIds.get(s)!; };
export const programmeById = (id: number) => { database(); return progs[id - 1] || null; };

/* ---------- a query's price, before it runs ----------
   node:sqlite can neither time a statement out nor interrupt one, and it runs
   on the only thread there is. So the plan is read first: nested loops
   multiply, everything else adds, and a statement that would walk more rows
   than a real question needs is sent back. */
const MAX_STEPS = 30_000_000, SEARCHED = 40, UNKNOWN = 25_000;
type Node = { id: number; parent: number; detail: string };
export function planCost(d: DatabaseSync, sql: string): number {
  const nodes = d.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as unknown as Node[];
  const made = new Map<string, number>();
  const cost = (parent: number): number => {
    let loops = 1, rest = 0;
    for (const n of nodes.filter(x => x.parent === parent)) {
      const inner = cost(n.id);
      let m: RegExpExecArray | null;
      if ((m = /^(?:MATERIALIZE|CO-ROUTINE) (\S+)/.exec(n.detail))) { made.set(m[1], inner); rest += inner; }
      else if ((m = /^SCAN (\d+)-?\s?CONSTANT ROW/.exec(n.detail))) loops *= Number(m[1]);
      else if ((m = /^SCAN (\S+)/.exec(n.detail))) loops *= sizeOf(m[1], sql, made);
      else if (/^SEARCH /.test(n.detail)) loops *= SEARCHED;
      else if (/^CORRELATED/.test(n.detail)) loops *= Math.max(inner, 1);
      else rest += inner;
    }
    return loops + rest;
  };
  return cost(0);
}
// the plan names a table by its alias
function sizeOf(name: string, sql: string, made: Map<string, number>): number {
  if (made.has(name)) return made.get(name)!;
  if (sizes.has(name)) return sizes.get(name)!;
  const m = new RegExp(`\\b(\\w+)\\s+(?:as\\s+)?${name.replace(/\W/g, '')}\\b`, 'i').exec(sql);
  return m ? sizes.get(m[1].toLowerCase()) ?? made.get(m[1]) ?? UNKNOWN : UNKNOWN;
}

const MAX_ROWS = 120, MAX_CHARS = 16_000;
/** What SQLite can put in a cell, or hand a function of ours. */
export type Cell = string | number | null;

/** Run one SELECT. Throws an Error whose message is meant for the model. */
export function query(sql: string) {
  const d = database();
  const one = sql.trim().replace(/;\s*$/, '');
  if (!/^(select|with)\b/i.test(one)) throw new Error('Only a single SELECT (or WITH … SELECT) is allowed.');
  const bare = one.replace(/'(?:[^']|'')*'/g, "''");
  if (bare.includes(';')) throw new Error('One statement at a time.');
  if (/\brecursive\b/i.test(bare)) throw new Error('Recursive queries are not allowed.');
  const no = /\b(zeroblob|randomblob|printf|format|load_extension|generate_series)\s*\(/i.exec(bare);
  if (no) throw new Error(`${no[1]}() is not allowed.`);
  if (planCost(d, one) > MAX_STEPS) throw new Error('That query would walk too many rows. Join on ids, or filter by county, level, category or year first.');
  const st = d.prepare(one);
  st.setReturnArrays(true);
  const columns = st.columns().map(c => c.name);
  const rows: Cell[][] = [];
  let chars = 0, more = false;
  for (const r of st.iterate() as unknown as Iterable<Cell[]>) {
    // 3.3999999999999986 is 3.4 to a reader, and four tokens
    const row = r.map(v => typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v);
    chars += JSON.stringify(row).length;
    if (rows.length === MAX_ROWS || chars > MAX_CHARS) { more = true; break; }
    rows.push(row);
  }
  // its own LIMIT hid Foss behind Hønefoss and Raufoss, and the school was said not to exist
  const lim = Number(/\blimit\s+(\d+)\s*$/i.exec(one)?.[1]);
  return { columns, rows, row_count: rows.length, ...(!more && lim > 1 && rows.length === lim ? { limit_reached: `your LIMIT ${lim} was reached: there may be more rows, so do not say that anything is missing` } : {}), ...(more ? { cut_off: `more rows exist; only the first ${rows.length} are shown: aggregate, filter or add LIMIT` } : {}) };
}
