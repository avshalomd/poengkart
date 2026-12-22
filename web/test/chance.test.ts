import { describe, it, expect } from 'vitest';
import { loadFixtures, asker, DATA } from './fixtures';
import { stubMap } from './mapstub';
import { openSide, renderChance } from '../src/sidebar';
import { initHelpers } from '../src/helpers';
import { areaRows } from '../src/listview';
import { t } from '../src/i18n';
import { OPEN_CHANCE, OPEN_CHANCE_LOW, openChance, wishChance, predFor, chanceOf, bucketOf, schoolChance, errCdf } from '../src/chance';
import { S } from '../src/state';

describe('chance of a place', () => {
  it('errCdf is a distribution function: monotone, clamped near 0 far left and near 1 far right', () => {
    // With S.MODEL loaded, errCdf reads meta.error_quantiles and clamps to
    // [0.005, 0.995] outside the fitted grid rather than approaching 0/1
    // exactly (see the comments in src/chance.ts) — the Gaussian fallback
    // used only when the model carries no error_quantiles does approach 0/1.
    loadFixtures();
    expect(errCdf(-1e6)).toBeCloseTo(0.005, 6);
    expect(errCdf(1e6)).toBeCloseTo(0.995, 6);
    let prev = -1;
    for (let z = -30; z <= 30; z += 0.5) { const v = errCdf(z); expect(v).toBeGreaterThanOrEqual(prev); prev = v; }
  });

  it('predFor returns the forecast triple for a programme the model knows', () => {
    loadFixtures();
    const s = asker();
    // predFor(s, p) takes one of the school's own programme rows (not a model
    // key): find one the model actually has a forecast for.
    const p = s.programs.find((prog: any) => predFor(s, prog));
    expect(p).toBeTruthy();
    const pred = predFor(s, p);
    expect(pred).toMatchObject({ m: expect.any(Number), s: expect.any(Number), pi: expect.any(Number) });
    expect(pred!.pi).toBeGreaterThanOrEqual(0); expect(pred!.pi).toBeLessThanOrEqual(1);
  });

  it('chanceOf rises with points, is bounded, and is 1 − π far below the threshold', () => {
    loadFixtures();
    const s = asker();
    const p = s.programs.find((prog: any) => predFor(s, prog));
    const pred = predFor(s, p);
    // chanceOf(pr, x): the prediction comes first, the reader's points second.
    // errCdf clamps at 0.005/0.995 rather than 0/1 (see the test above), so
    // chanceOf's extremes sit within pi * 0.005 of (1 - pi) and 1, not on them.
    const at = (x: number) => chanceOf(pred, x);
    expect(at(-1000)).toBeCloseTo(1 - pred!.pi, 2);
    expect(at(1000)).toBeCloseTo(1, 2);
    let prev = 0;
    for (let x = 0; x <= 60; x += 1) { const v = at(x); expect(v).toBeGreaterThanOrEqual(prev - 1e-12); expect(v).toBeLessThanOrEqual(1); prev = v; }
  });

  it('bucketOf bands at 70% and 35%', () => {
    expect(bucketOf(0.95)).toBe('likely'); expect(bucketOf(0.70)).toBe('likely');
    expect(bucketOf(0.69)).toBe('possible'); expect(bucketOf(0.35)).toBe('possible');
    expect(bucketOf(0.34)).toBe('unlikely'); expect(bucketOf(0)).toBe('unlikely');
    // a chip that prints «35 %» or «70 %» sits in the band the legend gives that figure
    expect(bucketOf(0.34805)).toBe('possible'); expect(bucketOf(0.3449)).toBe('unlikely');
    expect(bucketOf(0.6951)).toBe('likely'); expect(bucketOf(0.6949)).toBe('possible');
  });

  it('schoolChance aggregates the scope’s chances, counts summing to n', () => {
    // schoolChance(s, cat, x) takes the county-lens category and the reader's
    // points explicitly; it does not itself gate on S.myPoints (callers do,
    // via chanceMode()) so it returns an aggregate even for x = null.
    loadFixtures();
    const s = asker();
    S.myPoints = 45;
    const c = schoolChance(s, 'all', 45);
    expect(c).not.toBeNull();
    expect(c!.n).toBeGreaterThan(0);
    expect(c!.n).toBeLessThanOrEqual(c!.total);
    expect(c!.likely + c!.possible + c!.unlikely).toBe(c!.n);
    expect(c!.best).toBeGreaterThanOrEqual(0); expect(c!.best).toBeLessThanOrEqual(1);
  });

  // Roald Amundsen (Akershus) has one forecast and one area that never had a
  // waiting list: the dot said 8 % where one row's own words were «Ingen venteliste»
  const amundsen = () => DATA.schools.find((s: any) => s.name === 'Roald Amundsen') as any;
  it('an area that never had a waiting list counts in the school’s chance, at 95 %, or 90 % under a snitt of 3,5', () => {
    loadFixtures();
    const s = amundsen(), low = schoolChance(s, 'all', 30)!, mid = schoolChance(s, 'all', 35)!;
    expect(low.open).toBe(1);
    expect(low.best).toBeGreaterThanOrEqual(OPEN_CHANCE_LOW);
    expect(low.progs.some((p: any) => !predFor(s, p) && openChance(s, p, 30) === OPEN_CHANCE_LOW)).toBe(true);
    expect(mid.progs.some((p: any) => openChance(s, p, 35) === OPEN_CHANCE)).toBe(true);
    expect(low.likely + low.possible + low.unlikely).toBe(low.n);
    expect(low.year).toBe(predForYear(s));
  });
  const predForYear = (s: any) => s.programs.map((p: any) => predFor(s, p)).find(Boolean)!.year;

  it('dot, areas list, school sheet and wish list give a never-queued area the same figure', () => {
    loadFixtures(); initHelpers(); stubMap();
    const s = amundsen(); S.myPoints = 30;
    const p = schoolChance(s, 'all', 30)!.progs.find((q: any) => !predFor(s, q))!;
    expect(wishChance(s, p)!.c).toBe(OPEN_CHANCE_LOW);
    expect(areaRows().find(r => r.p === p)!.c).toBe(OPEN_CHANCE_LOW);
    openSide(s); renderChance(s, 'all');
    const chips = [...document.querySelectorAll('#s-list .ch:not(.none)')].map(c => c.textContent);
    expect(chips).toHaveLength(schoolChance(s, 'all', 30)!.n);
    expect(chips).toContain('90 %');
    expect(document.getElementById('s-chance')!.textContent).toContain(t('chanceOpenN', 1, 2));
  });

  it('counts nothing where the last «Ingen venteliste» is old, or the county has no forecast', () => {
    loadFixtures();
    S.myPoints = 40;
    const old = DATA.schools.find((s: any) => /Dombås/.test(s.name)) as any;
    expect(schoolChance(old, 'all', 40)).toBeNull();
    const s = amundsen(), p = schoolChance(s, 'all', 40)!.progs.find((q: any) => !predFor(s, q))!;
    expect(openChance({ ...s, fylke: 'Nordland' }, p, 40)).toBeNull();
  });
});
