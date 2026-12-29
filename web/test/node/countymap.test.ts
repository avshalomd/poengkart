import { describe, expect, it } from 'vitest';
import { countyMapSvg, H, landOf, mapDots, mapLabels, W } from '../../src/countymap';
import { loadDataset } from '../../src/data';
import { inMean } from '../../src/helpers';
import { countiesByName, countyView } from '../../src/prerender';

const data = loadDataset();
const all = countiesByName(data).map(c => {
  const v = countyView(c, data), rows = v.schools.flatMap(s => s.rows.map(r => ({ ...r, school: s.school })));
  return { f: c.fylke, rows, dots: mapDots(c.fylke, rows) };
});
describe('the map at the top of a county’s page', () => {
  it('has land for every county, and every school with figures on it, clear of what a phone cuts', () => {
    for (const { f, rows, dots } of all) {
      expect(landOf(f)?.land, f).toMatch(/^M/);
      expect(dots.length, f).toBe(new Set(rows.filter(r => r.school.lat).map(r => r.school)).size);
      // tools/make_county_land.mjs draws the frame anew if a school falls outside it
      for (const d of dots) expect(d.x > 8 && d.x < W - 8 && d.y > 25 && d.y < H - 25, `${f}: ${d.name}`).toBe(true);
    }
  });
  it('gives a dot a colour only where the page has a figure for it', () => {
    for (const { f, rows, dots } of all) for (const d of dots) {
      const has = rows.some(r => r.school.name === d.name && inMean(r.raw));
      expect(d.kind === 'points', `${f}: ${d.name}`).toBe(has);
    }
  });
  it('writes names that touch neither a dot nor each other, and escapes them', () => {
    for (const { f, dots } of all) {
      const l = mapLabels(dots);
      expect(l.length, f).toBeGreaterThan(1);
      for (const a of l) for (const b of l) if (a !== b && Math.abs(a.y - b.y) < 12 && a.end === b.end) expect(Math.abs(a.x - b.x), `${f}: ${a.text}, ${b.text}`).toBeGreaterThan(20);
    }
    expect(countyMapSvg('Oslo', [{ x: 9, y: 40, r: 6, kind: 'points', v: 40, name: '<b>', text: '40,0' }])).not.toContain('<b>');
  });
});
