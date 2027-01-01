/* The rådgiver's tools: ready-made lookups for the questions counsellors ask
   most, one door to the whole database in SQL (db.ts), and one action the
   page carries out (the wish list). They only read public figures. Names are
   resolved here, never by the model, and every chance is the page's own. */
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { homesOf, okHome, homeName, WHOLE } from '../web/src/home.ts';
import { progKeyMap } from '../web/src/forecast.ts';
import { MISSING_COUNTIES, schoolNewest, slug, staleBefore } from '../web/src/helpers.ts';
import type { Chart } from '../web/src/advisor-shared.ts';
import type { Program, School } from '../web/src/types.ts';
import { CHANCE_CAP } from '../web/src/forecast.ts';
import {
  AREA_LAW, CATS, type Cats, chanceAt, CHANCE_CAP_PCT, countyFacts, currentPrograms, data, findCategory, findFylke, km, pct, privateCard,
  privateOffer, privateSchools, programSummary, resolvePrivate, resolveProgram, resolveSchool, schoolCard, SCHOOLS_PER_PROGRAMME,
  siteLink, wishChance, words,
} from './data.ts';
import { chartOf } from './figure.ts';
import { findReport } from './report.ts';
import { findRules } from './rules.ts';
import { programmeById, programmeId, query, SCHEMA, schoolId } from './db.ts';

export type Action = { type: 'chart'; chart: Chart } | { type: 'wishes'; wishes: { f: string; s: string; k: string }[]; average: number | null };

const Average = z.number().min(1).max(6).describe('karaktersnitt, 1–6 (karakterpoeng divided by 10)');
const Home = z.string().max(60).optional()
  .describe('where the pupil lives: a county, or a kommune in Akershus, Trøndelag or Vestland. Leave it out when unknown: the chance is then for a pupil from the school\'s own area');
const County = z.string().max(40).optional().describe('fylke');

class Miss extends Error { constructor(readonly info: Record<string, unknown>) { super('miss'); } }

/** «Voss», «Vestland/Voss» or «Oslo» as the page stores a home. */
export function findHome(txt?: string | null): string | null {
  if (!txt?.trim()) return null;
  if (okHome(txt as unknown)) return txt;
  const w = slug(txt.split('/').pop()!);
  for (const f of ['Akershus', 'Trøndelag', 'Vestland']) {
    const k = homesOf(f).find(x => slug(homeName(x)) === w);
    if (k) return `${f}/${k}`;
  }
  const whole = WHOLE.find(f => slug(f) === w);
  if (whole) return whole;
  // a kommune in a county that admits from the whole county
  const s = data().schools.find(x => slug(x.kommune || '') === w && WHOLE.includes(x.fylke));
  if (s) return s.fylke;
  throw new Miss({ error: `"${txt}" is not a county, nor a kommune Poengkart knows. In Akershus, Trøndelag and Vestland give the kommune; elsewhere the county.` });
}

function school(name: string, fylke?: string | null): School {
  const m = resolveSchool(name, fylke);
  if ('school' in m) return m.school;
  if ('ambiguous' in m) throw new Miss({ error: `"${name}" matches several schools.`, candidates: m.ambiguous.map(schoolCard) });
  const pv = resolvePrivate(name, fylke);
  if (pv && !Array.isArray(pv)) throw new Miss({ error: `${pv.name} is a private school: it runs its own intake and publishes no poenggrense, so there is no threshold, forecast or chance.`, private_school: privateCard(pv) });
  throw new Miss({ error: `No school in Poengkart matches "${name}"${fylke ? ` in ${fylke}` : ''}.` });
}
/** A programme at a school. «Voss» is two schools: the one that has it. */
function placed(w: { school: string; fylke?: string; programme: string }): { s: School; p: Program } {
  const s = school(w.school, w.fylke);
  try { return { s, p: programme(s, w.programme) }; } catch (e) {
    const q = words(w.school), also = data().schools.filter(x => x !== s && x.fylke === s.fylke && q.length && q.every(y => words(x.name).includes(y)))
      .flatMap(x => { const m = resolveProgram(x, w.programme); return 'prog' in m ? [{ s: x, p: m.prog }] : []; });
    if (also.length === 1) return also[0];
    throw e;
  }
}
type Wish = { school: string; fylke?: string; programme: string };
/** «Elektro og datateknologi, SK 3 år» is one programme, but the model may cut it
    at the comma and send two wishes. Put together again what is one name at the school. */
function mend(wishes: Wish[]): Wish[] {
  const out: Wish[] = [], bare = (w: Wish) => w.programme.replace(/\s*\(Vg\d\)\s*$/i, '');
  const at = (w: Wish) => { try { return placed(w).p; } catch (e) { if (e instanceof Miss) return null; throw e; } };
  for (let i = 0; i < wishes.length; i++) {
    const w = wishes[i];
    let end = i + 1;
    while (end < wishes.length && wishes[end].school === w.school) end++;
    let whole: Wish | null = null;
    for (; end > i + 1 && !whole; end--) {
      const joined = { ...w, programme: wishes.slice(i, end).map(bare).join(', ') }, p = at(joined);
      // «Elektro» and then «Elektro, SK 3 år» are two wishes: the second is a name of its own
      const tail = (x: Wish) => { const q = at(x); return (!q || q === p || q.level !== 'Vg1') && !words(w.programme).every(y => words(x.programme).includes(y)); };
      if (p && p.level === 'Vg1' && p.program.includes(',') && wishes.slice(i + 1, end).every(x => tail(x) && (p !== at(w) || /^SK\b/i.test(x.programme)))) { whole = joined; break; }
    }
    out.push(whole || w);
    if (whole) i = end - 1;
  }
  return out;
}
function programme(s: School, txt: string): Program {
  const m = resolveProgram(s, txt);
  if ('prog' in m) return m.prog;
  if ('ambiguous' in m) throw new Miss({ error: `"${txt}" matches several programmes at ${s.name}: name one of them.`,
    candidates: m.ambiguous.map(p => `${p.program} (${p.level})`) });
  throw new Miss({ error: `${s.name} has no current programme matching "${txt}".`, offered_vg1: currentPrograms(s).map(p => p.program) });
}
/** A named place («near Drammen»): the middle of the schools in a kommune or
    post town of that name. */
function centreOf(txt: string) {
  const q = words(txt).join(' ');
  const hits = data().schools.filter(s => words(s.kommune || '').join(' ') === q || words(s.sted || '').join(' ') === q);
  if (!hits.length) throw new Miss({ error: `No school stands in a kommune or town called "${txt}". Try the nearest larger town, or a county.` });
  return { lat: hits.reduce((a, s) => a + s.lat, 0) / hits.length, lon: hits.reduce((a, s) => a + s.lon, 0) / hits.length, fylke: hits[0].fylke };
}
function county(txt?: string | null) {
  if (!txt) return null;
  const f = findFylke(txt);
  if (!f) throw new Miss(countyFacts(txt) as Record<string, unknown>);
  return f;
}
function category(txt?: string | null): Cats | null {
  if (!txt) return null;
  const c = findCategory(txt);
  if (!c) throw new Miss({ error: `Unknown utdanningsprogram "${txt}".`, known: Object.entries(CATS).map(([k, v]) => `${k} ${v.no}`) });
  return c;
}
/** Private schools in the same county, place and programme: a public-school
    answer says that they exist. */
function privateAlso(f: { fylke: string } | null, cat: Cats | null, centre: { lat: number; lon: number } | null, radius: number) {
  const n = privateSchools().filter(s => (!f || s.fylke === f.fylke) && (!cat || privateOffer(s, cat).some(x => x.level === 'Vg1'))
    && (!centre || km(centre, s) <= radius)).length;
  return n || undefined;
}

type Row = { s: School; p: Program };
/** «Helse- og oppvekstfag, SK 3 år» beside «Helse- og oppvekstfag»: the chances differ widely. */
const variants = ({ s, p }: Row) => { const o = currentPrograms(s).filter(x => x !== p && p.level === 'Vg1' && x.program.startsWith(`${p.program},`)).map(x => x.program); return o.length ? `${o.join(' and ')}: another offer with a chance of its own. If they asked for that one, look it up by its full name.` : undefined; };
/** What vigo's and the county's own rules say about a list, in order. */
export function listFlags(rows: Row[], chances: (number | null)[] | null, told = false): string[] {
  const flags: string[] = [];
  const vg1 = rows.filter(r => r.p.level === 'Vg1');
  if (rows.length > 10) flags.push('More than 10 wishes.');
  const cats = new Set(vg1.map(r => r.p.category));
  if (cats.size > 3) flags.push('More than 3 different Vg1 utdanningsprogram, which vigo does not allow.');
  // one wish alone is a question about that wish, not a list
  if (rows.length < 2) return flags;
  if (vg1.length && cats.size < 3) flags.push(told ? `${cats.size} of the 3 utdanningsprogram. You have said so in this conversation: leave it out of the answer, unless this is another pupil or they ask about it.` : `This pupil's list has only ${cats.size} different Vg1 utdanningsprogram (more schools with the same one raise the chance of a place in it, but are not a second programme). The right to a place is to one of three applied for; with fewer, the pupil can be placed in one they did not choose. Say it without a paragraph or a link, unless find_rules gave you one.`);
  const counties = new Set(rows.map(r => r.s.fylke));
  if (counties.size > 1) flags.push('Schools in several counties: an applicant normally applies in the home county, and other counties take their own residents first.');
  for (const [f, max] of Object.entries(SCHOOLS_PER_PROGRAMME)) for (const c of cats) {
    const n = new Set(vg1.filter(r => r.s.fylke === f && r.p.category === c).map(r => r.s.name)).size;
    if (n > max) flags.push(`${n} schools for ${CATS[c as Cats]?.no || c} in ${f}, where the county allows ${max} per utdanningsprogram: not a list to propose, and its any_place is not a chance the pupil can have. Look at ${max} of them.`);
  }
  if (chances && rows.length && !chances.some(c => c !== null && c >= 0.7)) flags.push('No wish is likely (70 % or more): there is no safe option on the list.');
  if (chances) {
    chances.slice(0, -1).forEach((c, i) => { if (c !== null && c >= 0.95) flags.push(`Wish ${i + 1} is close to certain, so the wishes below it will hardly ever be used.`); });
    if (chances.every((c, i) => c !== null && (!i || c >= chances[i - 1]!))) flags.push('The order is right as it is, the uncertain before the safe: do not advise moving a safer wish up.');
    else if (chances.every(c => c !== null) && cats.size === 1) flags.push(`A likelier wish stands above a less likely one, which is then hardly used. The uncertain first: ${rows.map((r, i) => ({ n: r.s.name, c: chances[i]! })).sort((a, b) => a.c - b.c).map(x => x.n).join(', ')}.`);
  }
  return flags;
}

/** The chance of at least one place, the same figure in the same words as under the
    page's own list (anyChanceText in chance.ts). Counted as independent it is a
    ceiling: a hard year hits all the schools at once (technical report, 7.5). */
export function anyOf(known: number[]): string | undefined {
  if (!known.length) return undefined;
  const any = 1 - known.reduce((a, c) => a * (1 - c), 1);
  return any > CHANCE_CAP ? `over ${CHANCE_CAP_PCT} %` : `${known.length > 1 ? 'up to' : 'about'} ${pct(any)} %`;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
/** A list of like rows as a table: the keys once, and what every row has in
    common once. The model reads every result again with each later question,
    and this is about half the tokens. */
export function compact(v: unknown): unknown {
  if (Array.isArray(v)) {
    if (v.length < 3 || !v.every(isObj)) return v.map(compact);
    const rows = v as Obj[], keys = [...new Set(rows.flatMap(r => Object.keys(r).filter(k => r[k] !== undefined)))];
    const same = keys.filter(k => rows.every(r => !isObj(r[k]) && !Array.isArray(r[k]) && r[k] === rows[0][k]));
    const columns = keys.filter(k => !same.includes(k));
    return { ...(same.length ? { every_row: Object.fromEntries(same.map(k => [k, rows[0][k]])) } : {}), columns, rows: rows.map(r => columns.map(k => compact(r[k]) ?? null)) };
  }
  return isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, compact(x)])) : v;
}
/** Whom a chance is for when nobody said where the pupil lives. */
const forWhom = (fylker: string[]) => fylker.some(f => f in AREA_LAW) ? 'a pupil from the school\'s own area' : 'a pupil who lives in the county';
/** The tools for one request. `emit` hands the page an action to carry out;
    `told`: the answers so far have said that a Vg1 list needs three programmes. */
export function makeTools(emit: (a: Action) => void = () => {}, screen: () => unknown = () => ({ wishes: [] }), told = false) {
  const tool = <S extends z.ZodType>(name: string, description: string, inputSchema: S, run: (a: z.infer<S>) => unknown) =>
    betaZodTool({ name, description, inputSchema, eager_input_streaming: true, run: async (a: z.infer<S>) => {
      try { return JSON.stringify(compact(run(a))); } catch (e) {
        if (e instanceof Miss) return JSON.stringify(e.info);
        throw e;     // the runner hands the message back as an error result
      }
    } });

  const charts = new Set<string>();
  return [
    tool('query_database',
      `Run one read-only SELECT (SQLite) on Poengkart's own database and get the rows. This is the way to answer anything the other tools do not: counts, rankings, trends, comparisons across schools, counties, years and levels, a whole class at once, how sure the forecasts have been. At most 120 rows come back, so aggregate, filter and LIMIT.\n\n${SCHEMA}\n\nExamples:\nWITH pupils(label, average) AS (VALUES ('A', 3.6), ('B', 4.4)) SELECT u.label, p.school, chance(p.id, u.average) AS c FROM pupils u JOIN programmes p ON p.fylke = 'Rogaland' AND p.level = 'Vg1' AND p.category = 'EL' AND p.offered_now ORDER BY 1, 3 DESC\nSELECT school, max(CASE WHEN year = 2026 THEN points END) - max(CASE WHEN year = 2024 THEN points END) AS change FROM thresholds WHERE fylke = 'Oslo' AND level = 'Vg1' AND category = 'ST' GROUP BY programme_id ORDER BY change DESC`,
      z.object({ sql: z.string().min(8).max(6000) }),
      ({ sql }) => ({ ...query(sql), ...(/chance\s*\(/i.test(sql) ? { chances: '70 and over sannsynlig, 35-69 mulig, under 35 lite sannsynlig' } : {}) })),

    tool('find_programmes',
      'Every school that offers a programme in a county or near a place, with the latest poenggrense, the forecast and, when an average is given, the chance of a place. Use it to build a list or to find alternatives. Ordered from the most to the least competitive unless sort says otherwise; bands counts all matches, also those not shown.',
      z.object({
        programme: z.string().max(80).describe('an utdanningsprogram (code or name) or the name of a programområde, Vg2 and Vg3 included'),
        fylke: County,
        near: z.string().max(60).optional().describe('a kommune or town; distances are in a straight line from it'),
        max_km: z.number().int().min(1).max(500).optional().describe('default: the nearest ring (30, 60 or 100 km) that holds at least 5 matches'),
        average: Average.optional(), home: Home,
        level: z.enum(['Vg1', 'Vg2', 'Vg3']).optional(),
        sort: z.enum(['threshold', 'chance', 'distance']).default('threshold'),
        limit: z.number().int().min(1).max(40).default(12),
      }),
      ({ programme: want, fylke, near, max_km, average, home, level, sort, limit }) => {
        const f = county(fylke), centre = near ? centreOf(near) : null, cat = findCategory(want), at = findHome(home);
        const pts = average == null ? null : average * 10;
        let rows = data().schools.filter(s => schoolNewest(s) >= staleBefore() && (!f || s.fylke === f.fylke)).flatMap(s => {
          const d = centre ? km(centre, s) : null;
          if (max_km && d !== null && d > max_km) return [];
          return currentPrograms(s, 'all')
            .filter(p => cat ? p.category === cat && p.level === (level || 'Vg1')
              : (!level || p.level === level) && words(want).every(w => words(p.program).some(n => n.startsWith(w))))
            .map(p => ({ s, p, d, x: wishChance(s, p, pts, at) as Record<string, any> }));
        });
        let within = max_km;
        if (centre && !max_km) {
          within = [30, 60, 100].find(r => rows.filter(x => x.d! <= r).length >= 5);
          if (within) rows = rows.filter(x => x.d! <= within!);
        }
        if (!rows.length) throw new Miss({ error: `No school matches "${want}"${f ? ` in ${f.fylke}` : ''}${near ? ` near ${near}` : ''}.`, known_utdanningsprogram: Object.values(CATS).map(c => c.no) });
        const by = { threshold: (r: any) => -(r.x.expected_threshold ?? 0), chance: (r: any) => -(r.x.chance ?? -1), distance: (r: any) => r.d ?? 0 }[sort];
        rows.sort((a, b) => by(a) - by(b) || a.s.name.localeCompare(b.s.name, 'nb'));
        const bands: Record<string, number> = {};
        if (average != null) for (const r of rows) { const b = r.x.band || 'no_figure'; bands[b] = (bands[b] || 0) + 1; }
        const schools = new Set(rows.map(r => r.s)).size;
        const top = cat && (level || 'Vg1') === 'Vg1' ? [...rows].filter(r => r.x.band === 'likely').sort((a, b) => b.x.chance - a.x.chance)[0] : undefined;
        return { matches: rows.length, schools: schools < rows.length ? `${schools}: some have a variant too` : undefined, order_in_a_wish_list: average != null ? 'the lowest chance as wish 1, the highest as the last wish: a safe wish on top throws away all below it' : undefined, within_km: within, average, home: at || undefined, bands: average != null ? bands : undefined, safe_last_wish: top ? `${top.s.name}, ${top.x.chance} %: a safe third or last wish, also after others in the same programme` : undefined, chances_are_for: average != null && !at ? forWhom(rows.map(r => r.s.fylke)) : undefined,
          private_schools_also: privateAlso(f, cat, centre, within || 30),
          rows: rows.slice(0, limit).map(({ s, p, d, x }) => ({ programme_id: programmeId(p), school: s.name, fylke: s.fylke, link: siteLink(s), km: d ?? undefined,
            programme: p.program, level: p.level, latest: Object.entries(programSummary(s, p, null, 1).poenggrenser)[0], ...x })) };
      }),

    tool('school_details',
      'One public school: its programmes with the poenggrenser of recent years, the forecast and, when an average is given, the chance of a place.',
      z.object({ school: z.string().max(120), fylke: County, average: Average.optional(), home: Home,
        level: z.enum(['Vg1', 'all']).default('Vg1'), years: z.number().int().min(1).max(15).default(5) }),
      ({ school: n, fylke, average, home, level, years }) => {
        const s = school(n, fylke), at = findHome(home);
        return { ...schoolCard(s), school_id: schoolId(s), address: s.address, website: s.url, intake_round: s.round || undefined, average, home: at || undefined,
          programmes: currentPrograms(s, level === 'all' ? 'all' : 'Vg1').slice(0, 45).map(p => {
            const { key: _key, ...r } = programSummary(s, p, average == null ? null : average * 10, years, at);
            return { programme_id: programmeId(p), ...r };
          }) };
      }),

    tool('check_wishes',
      'Check one or many pupils\' wish lists in one call: the chance of each wish, the chance of at least one, and what breaks a rule or leaves the list without a safe option. For a what-if (another average, another order), give the same pupil twice with different labels. Labels must not identify anyone: use A, B, C or 1, 2, 3.',
      z.object({ pupils: z.array(z.object({
        label: z.string().max(12), average: Average.optional(), home: Home,
        wishes: z.array(z.object({ school: z.string().max(120), fylke: County, programme: z.string().max(160).describe('the programme as they wrote it, with «SK 3 år» or another variant kept in the same name («Elektro og datateknologi, SK 3 år» is one wish, not two), and the level for Vg2 and Vg3: «Elenergi og ekom (Vg2)»') })).min(1).max(12),
      })).min(1).max(40) }),
      ({ pupils }) => { const short: string[] = [], out = pupils.map(u => {
        try {
          const at = findHome(u.home);
          const got = mend(u.wishes).map(w => { try { return placed(w); } catch (e) { if (e instanceof Miss) return e.info; throw e; } });
          const rows = got.filter((r): r is Row => 's' in r);
          const cs = u.average == null ? null : rows.map(r => chanceAt(r.s, r.p, u.average! * 10, at));
          const n = new Set(rows.map(r => r.p.category)).size, vg1 = rows.length > 1 && rows.every(r => r.p.level === 'Vg1');
          if (vg1 && n < 3 && !told) short.push(`${u.label} has ${n} and needs ${3 - n} more`);
          const known = (cs || []).filter((c): c is number => c !== null);
          return { label: u.label, average: u.average, home: at || undefined,
            wishes: got.map((r, i) => 's' in r ? { rank: i + 1, programme_id: programmeId((r as Row).p), school: (r as Row).s.name, link: siteLink((r as Row).s), programme: (r as Row).p.program, level: (r as Row).p.level, not_looked_up: variants(r as Row),
              ...wishChance((r as Row).s, (r as Row).p, u.average == null ? null : u.average * 10, at) } : { rank: i + 1, ...r }),
            any_place: anyOf(known),
            without_figure: cs ? cs.length - known.length || undefined : undefined,
            flags: listFlags(rows, cs, told) };
        } catch (e) { if (e instanceof Miss) return { label: u.label, ...e.info }; throw e; }
      }); return { different_utdanningsprogram_of_the_3_a_vg1_list_needs: short.length ? short.join('; ') : undefined, pupils: out }; }),

    tool('average_needed',
      'The karaktersnitt a pupil needs for a given chance of a place: the lowest average, to two decimals, that gives at least that chance. null means no average reaches it.',
      z.object({
        programmes: z.array(z.object({ school: z.string().max(120), fylke: County, programme: z.string().max(160) })).max(20).optional(),
        programme_ids: z.array(z.number().int().positive()).max(60).optional().describe('ids from another tool, instead of names'),
        chances: z.array(z.number().int().min(5).max(99)).min(1).max(5).default([50, 70, 90]), home: Home,
      }),
      ({ programmes, programme_ids, chances, home }) => {
        const at = findHome(home);
        const rows: (Row | Record<string, unknown>)[] = [
          ...(programmes || []).map(w => { try { return placed(w); } catch (e) { if (e instanceof Miss) return e.info; throw e; } }),
          ...(programme_ids || []).map(id => programmeById(id) || { error: `No programme has id ${id}.` })];
        return { home: at || undefined, rows: rows.map(r => {
          if (!('s' in r)) return r;
          const { s, p } = r as Row;
          const need = (c: number) => { for (let a = 100; a <= 600; a++) { const v = chanceAt(s, p, a / 10, at); if (v !== null && pct(v) >= c) return a / 100; } return null; };
          return { programme_id: programmeId(p), school: s.name, link: siteLink(s), programme: p.program, level: p.level, ...wishChance(s, p, null, at),
            average_for: Object.fromEntries(chances.map(c => [`${c} %`, need(c)])) };
        }) };
      }),

    tool('county_info',
      'How a county admits, as Poengkart has it: free choice, areas or nearest school, which intake round its figures are from, which years and levels exist, and its own source. With home (a kommune in Akershus, Trøndelag or Vestland) it names the pupil\'s intake area and the schools where they stand first in line. Its official_page can be opened with web_fetch for what a county announces there (dates, forms, this year\'s offer).',
      z.object({ fylke: z.string().max(40), home: Home }), ({ fylke, home }) => countyFacts(fylke, findHome(home))),

    tool('find_rules',
      'The admission rules word for word: opplæringslova, opplæringsforskrifta, forvaltningsloven on appeals, and with fylke that county\'s own inntaksforskrift. Deadlines, points, fortrinnsrett, individuell behandling, omvalg, moving, waiting lists, appeals. Search with a few Norwegian words for the rule («klagefrist inntak», «søknadsfrist fortrinnsrett»), or a paragraph («§ 4-21»); also lists other paragraphs you can ask for. Within a paragraph a part marked «Endret» with a date replaces the older wording of the same ledd.',
      z.object({ query: z.string().min(2).max(200), fylke: County }),
      ({ query: q, fylke }) => {
        const f = fylke ? data().counties.find(x => slug(x.fylke) === slug(fylke))?.fylke || MISSING_COUNTIES.find(m => slug(m).startsWith(slug(fylke))) : undefined;
        if (fylke && !f) throw new Miss({ error: `Unknown county "${fylke}".` });
        return findRules(q, f);
      }),

    tool('draw_chart',
      'Draw a chart above your answer, filled by a SELECT on the same database as query_database (functions and VALUES too). Columns in this order: the year or the name; the value; and for several series their name. line: a development over years, at most 4 series. bar: names compared, at most 25, already in the order to show, series for two or three years side by side. scatter: two measures against each other, x, y, name of the point. Use the short name of a school without «videregående skole».',
      z.object({
        kind: z.enum(['line', 'bar', 'scatter']), title: z.string().min(3).max(90).describe('what it shows, in the language of the answer, with the level, place and years'),
        y: z.string().max(40).describe('what the value is, with its unit: «Poenggrense», «Sjanse i prosent»'), x: z.string().max(40).optional().describe('for scatter: what x is'),
        sql: z.string().min(8).max(6000),
        mark: z.object({ at: z.number(), name: z.string().max(30) }).optional().describe('a line across at one value, such as a pupil\'s points: { at: 38, name: «Elev A» }'),
      }),
      a => { 
        const { chart, told } = chartOf(a), same = JSON.stringify([chart.kind, chart.series]);
        if (charts.has(same)) return { drawn: 'This chart is already above your answer. Do not draw it again: write the answer.' };
        if (charts.size === 3) throw new Error('Three charts are enough for one answer.');
        charts.add(same);
        emit({ type: 'chart', chart });
        return told;
      }),

    tool('forecast_report',
      'What Poengkart has published about its figures and its forecast model: how a forecast and a chance are worked out, what goes into them, how they were tested and how far they missed, what they cannot know, how the figures were collected and what differs between counties. Ask in a few English words («interval coverage», «new programme no history», «intake rounds Vestland»). For how the forecasts did in one county, school or programme use the backtest table instead.',
      z.object({ query: z.string().min(3).max(120) }), ({ query: q }) => findReport(q)),

    tool('private_schools',
      'Private upper-secondary schools: what each states about admission, how and when to apply, fees, programmes and applicants. They publish no poenggrense, so there is never a threshold or a chance. A single match by name gives the full card.',
      z.object({ query: z.string().max(80).optional(), near: z.string().max(60).optional(), fylke: County,
        utdanningsprogram: z.string().max(60).optional(), limit: z.number().int().min(1).max(25).default(10) }),
      ({ query: q, near, fylke, utdanningsprogram, limit }) => {
        const f = county(fylke), cat = category(utdanningsprogram), centre = near ? centreOf(near) : null;
        let pool = privateSchools().filter(s => (!f || s.fylke === f.fylke) && (!cat || privateOffer(s, cat).some(x => x.level === 'Vg1')));
        if (q) { const r = resolvePrivate(q, f?.fylke); pool = (r ? Array.isArray(r) ? r : [r] : []).filter(s => pool.includes(s)); }
        const rows = pool.map(s => ({ s, d: centre ? km(centre, s) : undefined })).sort((a, b) => (a.d ?? 0) - (b.d ?? 0) || a.s.name.localeCompare(b.s.name, 'nb'));
        return { matches: rows.length, schools: rows.slice(0, limit).map(({ s, d }) => ({ ...privateCard(s, rows.length === 1 && !!q), km: d })) };
      }),

    tool('on_screen',
      'The average, home and wish list in the site\'s own fields on the counsellor\'s screen. Only when they refer to them («listen min», «ønskene på kartet»): they may belong to another pupil than the one asked about.',
      z.object({}), () => screen()),

    tool('set_wish_list',
      'Put a list into the site\'s own wish list («Ønsker») on the counsellor\'s screen, replacing what is there; the page offers an undo. Only when they ask for it.',
      z.object({ wishes: z.array(z.object({ school: z.string().max(120), fylke: County, programme: z.string().max(160) })).min(1).max(10), average: Average.optional() }),
      ({ wishes, average }) => {
        const rows = wishes.map(placed);
        emit({ type: 'wishes', average: average ?? null, wishes: rows.map(({ s, p }) => ({ f: s.fylke, s: s.name, k: progKeyMap(s).get(p)! })) });
        return { done: true, wishes: rows.map(({ s, p }, i) => `${i + 1}. ${s.name}, ${p.program} (${p.level})`) };
      }),
  ];
}

/** What a tool was asked, in a few of the question's own words, for the line
    the page shows while the reader waits. */
export function whatOf(name: string, json: string): string {
  let a: any;
  try { a = JSON.parse(json || '{}'); } catch { return ''; }
  const names = (list: any) => Array.isArray(list) ? list.map(x => x?.school) : [];
  const picked = name === 'query_database'
    // the counties and kinds of programme a query names
    ? [...String(a.sql).matchAll(/'([^']{2,40})'/g)].map(m => data().counties.find(c => c.fylke === m[1])?.fylke || CATS[m[1]]?.no)
    : name === 'web_fetch' ? [(() => { try { return new URL(a.url).hostname.replace(/^www\./, ''); } catch { return ''; } })()]
    : name === 'check_wishes' ? (a.pupils?.length > 1 ? [] : names(a.pupils?.[0]?.wishes))
    : name === 'draw_chart' ? [a.title]
    : name === 'average_needed' ? names(a.programmes)
    : [a.query, CATS[a.programme]?.no || a.programme, a.school, a.near || a.fylke, name === 'find_rules' ? '' : a.home?.split('/').pop()];
  const out = [...new Set(picked.filter((x): x is string => typeof x === 'string' && !!x))];
  return (out.length > 3 ? out.slice(0, 3).join(', ') + ' …' : out.join(', ')).slice(0, 90);
}
