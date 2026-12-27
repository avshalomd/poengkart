/* A chart the model asks for. It writes a SELECT and says what kind of chart;
   the rows go from the database to the page, so the figures are the
   database's own and cost no output tokens. */
import type { Chart } from '../web/src/advisor-shared.ts';
import { query } from './db.ts';

export interface ChartAsk { kind: Chart['kind']; title: string; y: string; x?: string; sql: string; mark?: { at: number; name: string } }
const MOST = { line: 4, bar: 3, scatter: 1 };
/** Rows to a chart, or an Error whose message tells the model what to change. */
export function chartOf({ kind, title, y, x, sql, mark }: ChartAsk): { chart: Chart; told: Record<string, unknown> } {
  const { columns, rows, cut_off } = query(sql);
  if (cut_off) throw new Error('More rows than a chart can hold: aggregate, filter or add LIMIT.');
  if (columns.length < 2) throw new Error('The SELECT must give the x value or the name first and the value second.');
  const num = (v: unknown) => v === null || typeof v === 'number';
  if (!rows.every(r => num(r[1])) || !rows.some(r => r[1] !== null)) throw new Error(rows.length ? 'The second column must be the value to draw, a number.' : 'The SELECT gave no rows: check the names in it.');
  if (kind !== 'bar' && !rows.every(r => typeof r[0] === 'number')) throw new Error(`The first column of a ${kind} chart must be a number, such as the year. For names use bar.`);
  const by = new Map<string, Chart['series'][number]['points']>();
  for (const r of rows) {
    const name = kind === 'scatter' ? '' : r[2] == null ? '' : String(r[2]), list = by.get(name) || by.set(name, []).get(name)!;
    if (kind !== 'scatter' && list.some(p => p[0] === r[0])) throw new Error(`Two values for ${r[0]}${name ? ` in ${name}` : ''}: give one row for each${columns.length > 2 ? '' : ', or name the series in a third column'}.`);
    list.push(kind === 'scatter' ? [r[0] as number, r[1] as number | null, String(r[2] ?? '')] : [kind === 'bar' ? String(r[0] ?? '') : r[0] as number, r[1] as number | null]);
  }
  if (by.size > MOST[kind]) throw new Error(`${by.size} series: a ${kind} chart is readable with at most ${MOST[kind]}. Choose the ones that matter, or use another kind.`);
  const xs = new Set(rows.map(r => r[0])).size;
  if (kind === 'line' && xs < 3) throw new Error('A line needs three points or more: use bar, or say it in words.');
  if (kind === 'bar' && (xs > 25 || xs < 2)) throw new Error(xs < 2 ? 'One bar is no chart: say the figure in words.' : `${xs} bars are too many: keep to 25.`);
  const series = [...by].map(([name, points]) => ({ name, points: kind === 'line' ? points.sort((a, b) => +a[0] - +b[0]) : points }));
  const chart: Chart = { kind, title, y, ...(x ? { x } : {}), series, ...(mark ? { mark } : {}) };
  const said = 'The chart stands above your answer, and its figures can be opened as a table: do not repeat them as one. Say in one to three sentences what it shows.';
  if (kind !== 'scatter' || rows.length <= 20) return { chart, told: { drawn: said, columns, rows } };
  return { chart, told: { drawn: said, points: rows.length, ...fit(rows.filter(r => r[1] !== null) as [number, number][]) } };
}
/** How two measures go together, for a scatter nobody reads point by point. */
export function fit(xy: [number, number, ...unknown[]][]) {
  const n = xy.length, mx = xy.reduce((a, p) => a + p[0], 0) / n, my = xy.reduce((a, p) => a + p[1], 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const [a, b] of xy) { sxx += (a - mx) ** 2; syy += (b - my) ** 2; sxy += (a - mx) * (b - my); }
  const r3 = (v: number) => Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null;
  return { n, mean_x: r3(mx), mean_y: r3(my), correlation: r3(sxy / Math.sqrt(sxx * syy)), slope: r3(sxy / sxx) };
}
