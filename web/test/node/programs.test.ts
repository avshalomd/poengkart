import { describe, it, expect } from 'vitest';
import { loadDataset } from '../../src/data';
import { SITE, countyView, programHead, programPages, programSummary, programView } from '../../src/prerender';
import { CATS } from '../../src/i18n';
import { schoolPath, slug } from '../../src/helpers';

const data = loadDataset(), pages = programPages(data);
const county = (f: string) => data.counties.find(c => c.fylke === f)!;

describe('a page per programme in a county', () => {
  it('has an address of its own, never a school’s', () => {
    expect(pages.length).toBeGreaterThan(20);
    expect(new Set(pages.map(p => p.path)).size).toBe(pages.length);
    // not only among this slice's schools: no school may be called what a programme is
    const programs = new Set(Object.values(CATS).map(c => slug(c.no)));
    for (const s of data.schools) expect(programs.has(schoolPath(s).split('/')[2]), s.name).toBe(false);
  });
  it('lists every Vg1 row of the programme, from three schools up, and none for a county that stopped', () => {
    for (const p of pages) {
      const v = programView(p.county, p.cat, data);
      expect(v.path).toBe(p.path);
      expect(v.schools, p.path).toBeGreaterThanOrEqual(3);
      const want = data.schools.filter(s => s.fylke === p.county.fylke)
        .flatMap(s => s.programs.filter(q => q.category === p.cat && q.level === 'Vg1' && (q.values[v.year] ?? q.values[v.prev]) !== undefined));
      expect(v.rows.length, p.path).toBe(want.length);
    }
    expect(pages.some(p => ['Agder', 'Nordland'].includes(p.county.fylke))).toBe(false);
  });
  it('ranks by the newest figure, then the full, then the open', () => {
    for (const p of pages) {
      const raw = programView(p.county, p.cat, data).rows.map(r => r.raw);
      const nums = raw.filter(r => typeof r === 'number') as number[];
      expect(nums).toEqual([...nums].sort((a, b) => b - a));
      expect(raw.slice(0, nums.length), p.path).toEqual(nums);           // every figure above every word
    }
  });
  it('says the same as the county’s page, figure for figure', () => {
    for (const p of pages.slice(0, 12)) {
      const c = countyView(p.county, data), v = programView(p.county, p.cat, data);
      for (const r of v.rows) {
        const same = c.schools.find(s => s.path === r.path)!.rows.find(x => x.prog === r.prog && x.level === r.level && x.cur === r.cur && x.prev === r.prev)!;
        expect(r.fc).toEqual(same.fc);
      }
    }
  });
  it('sums the table up in words that match it', () => {
    const v = programView(county('Akershus'), 'ST', data), said = programSummary(v);
    const figs = v.rows.filter(r => typeof r.raw === 'number' && r.raw > 0);
    expect(said).toContain(`den høyeste poenggrensen ${figs[0].cur} (${figs[0].school.name})`);
    expect(said).toContain(`den laveste ${figs[figs.length - 1].cur} (`);
  });
  it('has a head in each language that names the programme, the county and its twin', () => {
    for (const p of pages) {
      const no = programHead(programView(p.county, p.cat, data)), en = programHead(programView(p.county, p.cat, data, 'en'));
      expect(no.canonical).toBe(SITE + p.path);
      expect(en.canonical).toBe(SITE + '/en' + p.path);
      expect(no.alternates).toEqual(en.alternates);
      expect(no.title).toContain(`${CATS[p.cat].no} i ${p.county.fylke}`);
      expect(en.title).toContain(`${CATS[p.cat].en} in ${p.county.fylke}`);
      const g = JSON.parse(no.jsonLd!)['@graph'];
      expect(g[0].itemListElement.map(i => i.item)).toEqual([SITE + '/', SITE + '/' + slug(p.county.fylke), SITE + p.path]);
      expect(no.jsonLd).not.toContain('<');
    }
  });
});
