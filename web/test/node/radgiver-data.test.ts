// What the rådgiver knows: names to schools and programmes, the tools, and the
// database, all on the frozen fixture. Every chance must be the page's own.
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { AREA_LAW, chanceAt, countyFacts, data, findCategory, loadData, pct, resolveProgram, resolveSchool } from '../../../server/data.ts';
import { loadRules } from '../../../server/rules.ts';
import { database, planCost, programmeById, programmeId, query } from '../../../server/db.ts';
import { type Action, anyOf, findHome, listFlags, makeTools } from '../../../server/tools.ts';
import { anyChanceText } from '../../src/chance';
import { chanceOf, predFor } from '../../src/forecast';

const here = path.dirname(fileURLToPath(import.meta.url));
beforeAll(() => { loadData(path.join(here, '../data')); database(path.join(here, '../../../data')); });

const actions: Action[] = [];
const run = async (name: string, input: any) => {
  const t: any = makeTools(a => actions.push(a)).find((x: any) => x.name === name);
  return expand(JSON.parse(await t.run(t.parse(input))));
};
/** A result as it was before compact() made tables of its lists. */
const expand = (v: any): any => Array.isArray(v) ? v.map(expand) : !v || typeof v !== 'object' ? v
  : Array.isArray(v.columns) && Array.isArray(v.rows) && Array.isArray(v.rows[0]) && !('truncated' in v) ? v.rows.map((r: any[]) => ({ ...v.every_row, ...Object.fromEntries(v.columns.map((c: string, i: number) => [c, expand(r[i]) ?? undefined])) }))
  : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, expand(x)]));
const find = (s: string, p: string) => { const school = (resolveSchool(s) as any).school; return { s: school, p: (resolveProgram(school, p) as any).prog }; };

describe('names', () => {
  it('finds a school and a programme from the words people type', () => {
    expect((resolveSchool('blindern vgs') as any).school.name).toBe('Blindern videregående skole');
    expect(resolveSchool('Galtvort')).toEqual({ none: true });
    expect(findCategory('helse- og oppvekstfag')).toBe('HS');
    expect(findCategory('elektro')).toBe('EL');
    expect(find('Sandvika', 'Studiespesialisering (Vg1)').p).toMatchObject({ program: 'Studiespesialisering', level: 'Vg1' });
    expect(countyFacts('Østfold')).toMatchObject({ in_poengkart: false });
  });
  it('turns a place into a home the page knows', () => {
    expect(findHome('Voss')).toBe('Vestland/Voss');
    expect(findHome('oslo')).toBe('Oslo');
    expect(findHome('Sandnes')).toBe('Rogaland');
    expect(findHome('')).toBeNull();
    expect(() => findHome('Narnia')).toThrow();
  });
});

describe('the database', () => {
  it('gives every chance as the page gives it', () => {
    const { s, p } = find('Sandvika', 'studiespesialisering'), pr = predFor(s, p)!;
    const [[c]] = query(`SELECT chance(${programmeId(p)}, 4.2)`).rows;
    expect(c).toBe(pct(chanceOf(pr, 42)));
    // and so for every programme that has a figure
    const rows = query('SELECT id, chance(id, 3.7) FROM programmes ORDER BY id LIMIT 200').rows as [number, number | null][];
    for (const [id, got] of rows) { const r = programmeById(id)!, want = chanceAt(r.s, r.p, 37); expect(got).toBe(want === null ? null : pct(want)); }
  });
  it('counts where the pupil lives', () => {
    const { p } = find('Førde', 'studiespesialisering'), id = programmeId(p);
    const [[own, away]] = query(`SELECT chance(${id}, 5.5, 'Vestland/Sunnfjord'), chance(${id}, 5.5, 'Oslo')`).rows as number[][];
    expect(own).toBeGreaterThan(away);
    expect(() => query(`SELECT chance(${id}, 4, 'Narnia')`)).toThrow(/unknown home/);
  });
  it('holds the published figures, with a word where there is none', () => {
    const n = data().schools.flatMap(s => s.programs).reduce((a, p) => a + Object.keys(p.values).length, 0);
    expect(query('SELECT count(*) FROM thresholds').rows).toEqual([[n]]);
    expect(query("SELECT count(*) FROM thresholds WHERE (points IS NULL) = (status = 'points')").rows).toEqual([[0]]);
    expect(Number(query('SELECT count(*) FROM backtest').rows[0][0])).toBeGreaterThan(10_000);
  });
  it('finds names without the Norwegian letters getting in the way', () => {
    expect(query("SELECT name FROM schools WHERE fold(name) LIKE '%' || fold('Bjørnholt') || '%'").rows).toEqual([['Bjørnholt videregående skole']]);
  });
  it('only reads', () => {
    for (const sql of ['DELETE FROM schools', 'SELECT 1; DROP TABLE schools', 'WITH x AS (SELECT 1) DELETE FROM schools',
      "ATTACH '/etc/passwd' AS x", 'PRAGMA query_only = OFF', 'WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n) SELECT * FROM n', 'SELECT zeroblob(1000000000)'])
      expect(() => query(sql), sql).toThrow();
    expect(query('SELECT count(*) FROM schools').rows[0][0]).toBe(data().schools.length);
  });
  it('sends back a query that would never end, and cuts a long answer', () => {
    expect(() => query('SELECT count(*) FROM backtest a, backtest b')).toThrow(/too many rows/);
    expect(() => query('WITH a AS MATERIALIZED (SELECT * FROM backtest) SELECT count(*) FROM a x, a y')).toThrow(/too many rows/);
    expect(planCost(database(), "WITH u(l, a) AS (VALUES ('A', 3.2), ('B', 4.1)) SELECT l, count(*) FROM u JOIN programmes p ON p.level = 'Vg1' WHERE chance(p.id, a) > 70 GROUP BY l")).toBeLessThan(1_000_000);
    const r = query('SELECT * FROM thresholds');
    expect(r.row_count).toBeLessThanOrEqual(200);
    expect(r.cut_off).toMatch(/more rows/);
    expect(query('SELECT * FROM schools LIMIT 2').limit_reached).toMatch(/LIMIT 2/);
    expect(query('SELECT * FROM schools LIMIT 1').limit_reached).toBeUndefined();
  });
});

describe('the tools', () => {
  it('list a programme near a place, the most competitive first', async () => {
    const r = await run('find_programmes', { programme: 'ST', fylke: 'Oslo', average: 4.5 });
    expect(r.matches).toBe(r.rows.length);
    const e = r.rows.map((x: any) => x.expected_threshold ?? 0);
    expect(e).toEqual([...e].sort((a, b) => b - a));
    expect(r.rows[0].link).toMatch(/^\/oslo\//);
    const near = await run('find_programmes', { programme: 'Helse- og oppvekstfag', near: 'Sandnes', max_km: 20 });
    expect(near.rows.every((x: any) => x.km <= 20)).toBe(true);
    expect(await run('find_programmes', { programme: 'ST', near: 'Narnia' })).toMatchObject({ error: expect.stringContaining('Narnia') });
  });
  it('check a class in one call, each pupil on their own', async () => {
    const r = await run('check_wishes', { pupils: [
      { label: 'A', average: 2, wishes: [{ school: 'Blindern', programme: 'Studiespesialisering' }, { school: 'Asker', programme: 'ST' }] },
      { label: 'B', average: 5.5, wishes: [{ school: 'Sandvika', programme: 'ST' }, { school: 'Galtvort', programme: 'ST' }, { school: 'Asker', programme: 'ST' }] },
      { label: 'C', average: 4, home: 'Narnia', wishes: [{ school: 'Asker', programme: 'ST' }] },
    ] });
    expect(r.pupils[0].flags.join(' ')).toMatch(/no safe option/);
    expect(r.pupils[0].flags.join(' ')).toMatch(/only 1 different/);
    expect(r.different_utdanningsprogram_of_the_3_a_vg1_list_needs).toBe('A has 1 and needs 2 more; B has 1 and needs 2 more');
    expect(r.pupils[2].flags).toBeUndefined();
    expect(r.pupils[1].wishes.map((w: any) => !!w.error)).toEqual([false, true, false]);
    expect(r.pupils[1].any_place).toMatch(/%$/);
    expect(r.pupils[2].error).toMatch(/Narnia/);
  });
  it('several wishes give the figure the list on the map gives, in the same words', () => {
    const page = (cs: number[]) => /(inntil|over|ca\.) \d+ %/.exec(anyChanceText(1 - cs.reduce((a, c) => a * (1 - c), 1), cs.length))![0];
    for (const cs of [[0.1, 0.13, 0.53], [0.93, 0.78, 0.77], [0.4], [0.05, 0.06], [0.95], [0.952]])
      expect(anyOf(cs)!.replace('up to', 'inntil').replace('about', 'ca.')).toBe(page(cs));
    expect(anyOf([0.1, 0.13, 0.53])).toBe('up to 63 %');
    expect(anyOf([])).toBeUndefined();
  });
  it('one programme that was cut at its comma is one wish, and two programmes stay two', async () => {
    const s = data().schools.find(x => x.programs.some(p => p.program === 'Elektro og datateknologi, SK 3 år') && x.programs.some(p => p.program === 'Elektro og datateknologi'))!;
    const of = async (...p: string[]) => (await run('check_wishes', { pupils: [{ label: 'A', average: 4, wishes: p.map(programme => ({ school: s.name, fylke: s.fylke, programme })) }] })).pupils[0].wishes.map((w: any) => w.programme);
    expect(await of('Elektro og datateknologi', 'SK 3 år (Vg1)')).toEqual(['Elektro og datateknologi, SK 3 år']);
    expect(await of('Elektro og datateknologi', 'Elektro og datateknologi, SK 3 år')).toEqual(['Elektro og datateknologi', 'Elektro og datateknologi, SK 3 år']);
  });
  it('say nothing of a list when one wish is asked about, and leave a right order alone', () => {
    const st = find('Bjertnes', 'Studiespesialisering');
    expect(listFlags([st], [0.1])).toEqual([]);
    expect(listFlags([st, find('Bjertnes', 'Elektro og datateknologi')], [0.1, 0.8]).join(' ')).toMatch(/order is right/);
    expect(listFlags([st, find('Bjertnes', 'Elektro og datateknologi')], [0.8, 0.1]).join(' ')).not.toMatch(/order is right|uncertain first/);
    expect(listFlags([st, find('Drammen', 'Studiespesialisering')], [0.8, 0.1]).join(' ')).toMatch(/uncertain first: Drammen.*, Bjertnes/);
  });
  it('say once that a list needs three programmes, and never propose more schools than the county allows', async () => {
    const schools = ['Dalane', 'Gand', 'Randaberg', 'Godalen'].map(school => ({ school, fylke: 'Rogaland', programme: 'Elektro og datateknologi' }));
    const four = await run('check_wishes', { pupils: [{ label: 'A', average: 3.2, wishes: schools }] });
    expect(four.pupils[0].flags.join(' ')).toMatch(/4 schools .* allows 3 .* not a list to propose/);
    const again: any = makeTools(undefined, undefined, true).find(t => t.name === 'check_wishes'), r = JSON.parse(await again.run({ pupils: [{ label: 'A', average: 3.2, wishes: schools.slice(0, 3) }] }));
    expect(r.different_utdanningsprogram_of_the_3_a_vg1_list_needs).toBeUndefined();
    expect(r.pupils[0].flags.join(' ')).toMatch(/leave it out/);
  });
  it('count schools apart from programmes, and say whom a chance is for', async () => {
    const r = await run('find_programmes', { programme: 'EL', near: 'Stavanger', average: 3.2 });
    expect(r.matches).toBeGreaterThan(parseInt(r.schools)); expect(r.chances_are_for).toMatch(/lives in the county/); expect(r.safe_last_wish).toMatch(/%: a safe/);
    expect((await run('find_programmes', { programme: 'ST', fylke: 'Vestland', average: 4 })).chances_are_for).toMatch(/own area/);
  });
  it('say what a list breaks', () => {
    const rows = [find('Bjertnes', 'Elektro og datateknologi'), find('Bjertnes', 'Helse- og oppvekstfag'), find('Drammen', 'Idrettsfag'), find('Bjertnes', 'Salg, service og reiseliv')];
    const f = listFlags(rows, [0.97, 0.5, 0.2, 0.9]).join(' ');
    expect(f).toMatch(/More than 3/); expect(f).toMatch(/several counties/); expect(f).toMatch(/Wish 1 is close to certain/);
  });
  it('find the average that is needed, and no lower one', async () => {
    const { rows: [r] } = await run('average_needed', { programmes: [{ school: 'Sandvika', programme: 'ST' }], chances: [50, 90] });
    const { s, p } = find('Sandvika', 'studiespesialisering'), a = r.average_for['50 %'];
    expect(pct(chanceAt(s, p, a * 10)!)).toBeGreaterThanOrEqual(50);
    expect(pct(chanceAt(s, p, a * 10 - 0.1)!)).toBeLessThan(50);
    expect(r.average_for['90 %']).toBeGreaterThan(a);
  });
  it('hand the page a wish list, and never a private school', async () => {
    actions.length = 0;
    await run('set_wish_list', { wishes: [{ school: 'Sandvika', programme: 'ST' }], average: 4.2 });
    expect(actions).toEqual([{ type: 'wishes', average: 4.2, wishes: [{ f: 'Akershus', s: 'Sandvika', k: 'studiespesialisering|Vg1|0' }] }]);
    expect(await run('set_wish_list', { wishes: [{ school: 'Kristelig Gymnasium', programme: 'ST' }] })).toMatchObject({ error: expect.stringMatching(/private school/) });
    expect(actions).toHaveLength(1);
    expect((await run('private_schools', { query: 'Kristelig Gymnasium' })).schools[0].poenggrense).toMatch(/none published/);
  });
});

describe('what people wrote from the regulations', () => {
  it('names the regulation that is in the file now: a county that has a new one must be read again', () => {
    const { laws } = loadRules(path.join(here, '../../../data'));
    for (const [f, a] of Object.entries(AREA_LAW)) expect(a.law, f).toContain(laws.find(l => l.fylke === f)!.ref.replace('forskrift/', 'FOR-'));
  });
});
