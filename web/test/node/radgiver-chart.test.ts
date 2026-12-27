// Charts and calculations in the chat: the rows come from the database, and
// what cannot be drawn honestly is sent back to the model with the reason.
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadData } from '../../../server/data.ts';
import { database, query } from '../../../server/db.ts';
import { chartOf } from '../../../server/figure.ts';
import { findReport, loadReport } from '../../../server/report.ts';
import { type Action, makeTools } from '../../../server/tools.ts';
import { take, type Turn } from '../../src/advisor-shared';
import { chartHtml, curve, ticks } from '../../src/radgiver-chart';

const here = path.dirname(fileURLToPath(import.meta.url));
beforeAll(() => { loadData(path.join(here, '../data')); database(path.join(here, '../../../data')); loadReport(path.join(here, '../../../docs')); });
const v = (rows: string) => `SELECT * FROM (VALUES ${rows})`;
const line = { kind: 'line' as const, title: 'Utvikling', y: 'Poenggrense' };

describe('calculations', () => {
  it('has the measures SQLite lacks, and leaves out what is missing', () => {
    expect(query(`SELECT median(column1), quantile(column1, 0.75), round(stdev(column1), 3) FROM (VALUES (1), (2), (3), (NULL), (10))`).rows[0]).toEqual([2.5, 4.75, 4.082]);
    expect(query(`SELECT slope(column1, column2), corr(column1, column2) FROM (VALUES (2020, 40), (2021, 41.5), (2022, 43))`).rows[0]).toEqual([1.5, 1]);
    expect(query('SELECT median(NULL), stdev(4)').rows[0]).toEqual([null, null]);
    // the mean of a pupil's grades, as points
    expect(query('SELECT round(avg(column1) * 10, 2) FROM (VALUES (4), (5), (3), (4))').rows[0]).toEqual([40]);
  });
});

describe('a chart', () => {
  it('takes its series from the third column, and keeps a missing year as a gap', () => {
    const { chart, told } = chartOf({ ...line, sql: v("(2022, 40.1, 'A'), (2023, NULL, 'A'), (2024, 42, 'A'), (2022, 30, 'B')") });
    expect(chart.series).toEqual([{ name: 'A', points: [[2022, 40.1], [2023, null], [2024, 42]] }, { name: 'B', points: [[2022, 30]] }]);
    expect(told.rows).toHaveLength(4);
    const html = chartHtml(chart, 600);
    expect(html.match(/<path[^>]* d="M[^L"]*M[^L"]*"/)).toBeTruthy();       // no line across 2023
    expect(html).toContain('Der linjen er brutt');
    expect(html).toContain('<td class="num">40,1</td>');
  });
  it.each([
    ['names on a line', { ...line, sql: v("('A', 1), ('B', 2), ('C', 3)") }, /use bar/],
    ['two values for one year', { ...line, sql: v('(2022, 1), (2022, 2), (2023, 3)') }, /Two values for 2022/],
    ['five series', { ...line, sql: v("(1, 1, 'a'), (1, 1, 'b'), (1, 1, 'c'), (1, 1, 'd'), (1, 1, 'e')") }, /at most 4/],
    ['no rows', { ...line, sql: 'SELECT year, points FROM thresholds WHERE 0' }, /no rows/],
    ['words as values', { ...line, sql: v("(1, 'x')") }, /a number/],
    ['one bar', { ...line, kind: 'bar' as const, sql: v("('A', 1)") }, /no chart/],
    ['something else than a question', { ...line, sql: 'DROP TABLE schools' }, /Only a single SELECT/],
  ])('sends back %s', (_, ask, why) => { expect(() => chartOf(ask)).toThrow(why); });
  it('tells the model how a cloud of dots lies, not every dot', () => {
    const { told } = chartOf({ ...line, kind: 'scatter', x: 'Søkere', sql: `SELECT id, id * 2, name FROM schools` });
    expect(told).toMatchObject(database().prepare('SELECT count(*) n FROM schools').get()!.n as number > 20 ? { correlation: 1, slope: 2 } : { columns: expect.anything() });
  });
  it('draws bars from zero, to both sides of it, and prints every name as text', () => {
    const { chart } = chartOf({ ...line, kind: 'bar', mark: { at: 38, name: 'Elev <A>' }, sql: v("('Å <b>', 40), ('B', -2)") });
    const html = chartHtml(chart, 600);
    expect(html).toContain('Å &lt;b&gt;');
    expect(html).toContain('Elev &lt;A&gt;: 38');
    expect(html).toContain('class="c0 neg"');
    expect(html).not.toMatch(/NaN|undefined/);
  });
  it('is sent to the page and kept with the answer, three at most', async () => {
    const got: Action[] = [], t: Turn = { ask: '', text: '', steps: [] };
    const tool: any = makeTools(a => got.push(a)).find((x: any) => x.name === 'draw_chart');
    const once = (n = 1) => tool.run(tool.parse({ ...line, sql: v(`(1, ${n}), (2, 2), (3, 3)`) }));
    for (let i = 0; i < 3; i++) await once(i);
    // the same one again is not drawn again
    expect(await once(2)).toContain('already above');
    await expect(once(3)).rejects.toThrow(/Three charts/);
    for (const action of got) take(t, { t: 'action', action });
    expect(t.charts).toHaveLength(3);
    expect(t.wishes).toBeUndefined();
  });
  it('draws a soft line that goes through every point and never beyond two neighbours', () => {
    const p: [number, number][] = [[0, 10], [10, 40], [20, 42], [30, 5], [40, 5]], n = curve(p).match(/-?[\d.]+/g)!.map(Number);
    expect(curve([])).toBe('');
    expect(curve([[3, 4]])).toBe('M3.0 4.0');
    p.slice(1).forEach(([x, y], i) => {
      const [, y1, , y2, x3, y3] = n.slice(2 + i * 6, 8 + i * 6), lo = Math.min(p[i][1], y), hi = Math.max(p[i][1], y);
      expect([x3, y3]).toEqual([x, y]);
      for (const v of [y1, y2]) { expect(v).toBeGreaterThanOrEqual(lo); expect(v).toBeLessThanOrEqual(hi); }
    });
  });
  it('puts round figures on the axis', () => {
    expect(ticks(37.2, 45.1, 4)).toEqual([36, 38, 40, 42, 44, 46]);
    expect(ticks(0, 100, 4)).toEqual([0, 50, 100]);
  });
});

describe('the report', () => {
  it.each([
    ['interval coverage', /coverage/i], ['new programme without history', /series|history/i], ['intake round effect Vestland', /inntak/],
    ['limitations what the model cannot know', /cannot know|Limitations/],
  ])('has a passage on %s', (q, want) => {
    const r = findReport(q);
    expect(r.passages.map(p => p.section + p.text).join(' ')).toMatch(want);
    expect(JSON.stringify(r).length).toBeLessThan(12_000);
  });
  // asked how far to trust a chance, the model took the thresholds' interval for it
  it('says with every answer how the chances did, in all ten tenths', () => {
    const did = findReport('how sure').how_the_chances_did.chance_given_and_share_who_got_a_place_2025_2026!;
    expect(did.split('; ')).toHaveLength(10);
    expect(did).toMatch(/^0–10%: \d.*; 90–100%: 9\d/);
  });
});
