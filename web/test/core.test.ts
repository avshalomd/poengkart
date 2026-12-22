import { describe, it, expect } from 'vitest';
import { DATA, MODEL } from './fixtures';
import { mergeLate, META_KEYS, packCore, PROGRAM_KEYS, SCHOOL_KEYS, unpackCore } from '../src/core';
import type { School } from '../src/types';

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const pick = (o: any, keys: readonly string[]) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const PRIV = [{ name: 'Privat vgs', fylke: 'Oslo', kommune: 'Oslo', lat: 59.9, lon: 10.7, round: null, programs: [], url: 'https://x.no',
  priv: { pupil_year: '2025-26', programmes: [{ code: 'STUSP1', category: 'ST', name: 'Studiespesialisering', level: 'Vg1', pupils: 60 }] } }] as unknown as School[];
// as it travels: through JSON and back
const trip = () => unpackCore(copy(packCore(copy(DATA), copy(MODEL), { schools: PRIV, pupil_year: '2025-26' })));

describe('the first data file', () => {
  it('gives back every figure, name and place it was packed from', () => {
    const { data } = trip();
    expect(data.years).toEqual(DATA.years);
    expect(data.counties).toEqual(DATA.counties);
    expect(data.updated).toEqual(DATA.updated);
    expect(data.schools.length).toBe(DATA.schools.length);
    data.schools.forEach((s, i) => {
      const was = DATA.schools[i];
      expect(pick(s, SCHOOL_KEYS)).toEqual(pick(was, SCHOOL_KEYS));
      expect(s.programs.map(p => pick(p, [...PROGRAM_KEYS, 'values', 'aliases', 'guide'])))
        .toEqual(was.programs.map((p: any) => pick(p, [...PROGRAM_KEYS, 'values', 'aliases', 'guide'])));
      // the order of the years is read too: the newest is the last (helpers.ts lastYear)
      s.programs.forEach((p, j) => expect(Object.keys(p.values)).toEqual(Object.keys(was.programs[j].values)));
    });
  });

  it('gives back every forecast, under the keys the app looks them up by', () => {
    const { model } = trip();
    const has = new Set(DATA.schools.map((s: any) => `${s.fylke}|${s.name}`));
    for (const [k, e] of Object.entries<any>(MODEL.schools)) {
      if (!has.has(k)) continue;
      const { alpha_n, alpha_rank, ...read } = e;       // the two no screen shows
      expect({ programs: {}, ...model!.schools[k] }, k).toEqual({ programs: {}, ...read });
    }
    for (const k of META_KEYS) if (k !== 'backtest_eval_years') expect(model!.meta[k]).toEqual(MODEL.meta[k]);
    expect(model!.meta.backtest_eval_years!.by_level).toEqual(MODEL.meta.backtest_eval_years.by_level);
  });

  it('puts a private school on the map, and its card in when the full file comes', () => {
    const { priv } = trip(), s = priv[0];
    expect(pick(s, ['name', 'fylke', 'kommune', 'lat', 'lon', 'round', 'programs'])).toEqual(pick(PRIV[0], ['name', 'fylke', 'kommune', 'lat', 'lon', 'round', 'programs']));
    expect(s.priv!.programmes).toEqual([{ level: 'Vg1', category: 'ST' }]);
    mergeLate(priv, copy(PRIV));
    expect(priv[0]).toBe(s);
    expect(s.priv).toEqual(PRIV[0].priv);
  });

  it('with the full file added is the full file, on the same objects', () => {
    const { data } = trip(), first = data.schools[0], row = first.programs[0];
    mergeLate(data.schools, copy(DATA).schools);
    expect(data.schools[0]).toBe(first);
    expect(first.programs[0]).toBe(row);
    expect(data.schools.map(({ _full, _pk, ...s }) => s)).toEqual(DATA.schools.map(({ _pk, ...s }: any) => s));
  });

  it('a full file from another build never moves a figure to another row', () => {
    const { data } = trip(), s = data.schools.find(x => x.programs.length > 1)!;
    const other = copy(DATA.schools.find((x: any) => x.name === s.name && x.fylke === s.fylke));
    other.programs.shift();                              // that build dropped its first row
    const before = copy(s.programs.map(p => [p.program, p.values]));
    mergeLate([s], [other]);
    expect(s.programs.map(p => [p.program, p.values])).toEqual(before);
  });
});
