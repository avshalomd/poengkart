import { beforeEach, describe, expect, it } from 'vitest';
import { privateHtml } from '../src/private';
import { S } from '../src/state';
import type { School } from '../src/types';

const school = (programmes: any[]): School => ({
  name: 'Prøveskolen', fylke: 'Oslo', programs: [],
  priv: { ranking: 'grades', channel: 'school', deadline: '03-01', pupil_year: '2025-26', programmes, figures: [] },
} as any);

describe('a private school\'s pupil counts', () => {
  beforeEach(() => { S.lang = 'no'; S.allLevels = false; });

  it('says its rows are Vg1 and its total the whole school', () => {
    const html = privateHtml(school([
      { code: 'STUSP1', category: 'ST', name: 'Studiespesialisering', level: 'Vg1', pupils: 34 },
      { code: 'STREA2', category: 'ST', name: 'Realfag', level: 'Vg2', pupils: 20 },
    ]));
    expect(html).toContain('34 elever på Vg1');
    expect(html).toContain('54 elever på hele skolen, Vg1–Vg3');
    expect(html).not.toContain('Realfag');
  });

  it('gives one utdanningsprogram one Vg1 row', () => {
    const html = privateHtml(school([
      { code: 'STSSA1', category: 'ST', name: 'Studiespesialiserende, humanistfag 1. år', level: 'Vg1', pupils: 29 },
      { code: 'STREA1', category: 'ST', name: 'Studiespesialiserende, realfag 1. år', level: 'Vg1', pupils: 14 },
      { code: 'MEMOK1', category: 'MK', name: 'Medier og kommunikasjon', level: 'Vg1', pupils: 31 },
    ]));
    expect(html.match(/Studiespesialisering/g)).toHaveLength(1);
    expect(html).toContain('43 elever på Vg1');
    expect(html.indexOf('43 elever')).toBeLessThan(html.indexOf('31 elever'));
  });

  it('opens by saying what a public school\'s sheet has that this one lacks, and why', () => {
    const html = privateHtml(school([]));
    expect(html.indexOf('pv-note')).toBeGreaterThan(-1);
    expect(html.indexOf('pv-note')).toBeLessThan(html.indexOf('pv-card'));
    expect(html).toContain('Ingen poenggrense for denne skolen.');
    expect(html).toContain('offentliggjør ikke poenggrenser');
    expect(html).toContain('sjanse for plass');
    S.lang = 'en';
    expect(privateHtml(school([]))).toContain('No admission threshold for this school.');
  });

  it('draws no applicants card where nothing was published', () => {
    expect(privateHtml(school([]))).not.toContain('Søkertall');
    const s = school([]);
    s.priv!.figures = [{ year: '2026/27', scope: 'vg1', applicants: 199, source: 'https://lvs.no/x', source_name: 'lvs.no' }];
    expect(privateHtml(s)).toContain('199 søkere');
    expect(privateHtml(s)).toContain('viser ikke sjansen');
  });

  it('says when the school takes applicants after the deadline', () => {
    const s = school([]);
    expect(privateHtml(s)).toContain('<dd>1. mars</dd>');
    s.priv!.rolling = true;
    expect(privateHtml(s)).toContain('<dd>1. mars, deretter løpende inntak</dd>');
  });

  it('prints the school fee in the unit the school states it in, with its page', () => {
    const s = school([]);
    expect(privateHtml(s)).not.toContain('Skolepenger');
    s.priv!.fee = { min: 23500, max: 23500, per: 'year', year: '2027/28', source: 'https://skole.no/priser' };
    expect(privateHtml(s)).toContain('<dt>Skolepenger</dt><dd>23 500 kr per år (2027/28)</dd>');
    expect(privateHtml(s)).toContain('<a href="https://skole.no/priser" target="_blank" rel="noopener">Skolens priser ↗</a>');
    s.priv!.fee = { min: 1850, max: 2050, per: 'month', months: 10, source: 'https://skole.no/priser' };
    expect(privateHtml(s)).toContain('<dd>1 850–2 050 kr per måned i 10 måneder</dd>');
    s.priv!.fee = { min: 31260, max: 31260, per: 'year', year: '2027/28', extra: true, source: 'https://skole.no/priser' };
    expect(privateHtml(s)).toContain('<dd>31 260 kr per år (2027/28), pluss kostnader til idrett</dd>');
    s.priv!.fee = { none: true, source: 'https://skole.no/om' };
    expect(privateHtml(s)).toContain('<dt>Skolepenger</dt><dd>Ingen skolepenger</dd>');
    S.lang = 'en';
    s.priv!.fee = { min: 14865, max: 14865, per: 'semester', source: 'https://skole.no/priser' };
    expect(privateHtml(s)).toContain('<dt>School fees</dt><dd>NOK 14 865 per half-year</dd>');
  });

  it('prints what boarding costs under the school fee', () => {
    const s = school([]);
    expect(privateHtml(s)).not.toContain('Internat');
    s.priv!.fee = { min: 2084, max: 2268, per: 'month', year: '2026/27', source: 'https://skole.no/prisar' };
    s.priv!.board = { min: 7200, max: 8700, per: 'month', year: '2026/27', source: 'https://skole.no/internat' };
    const html = privateHtml(s);
    expect(html).toContain('<dt>Skolepenger</dt><dd>2 084–2 268 kr per måned (2026/27)</dd><dt>Internat</dt><dd>7 200–8 700 kr per måned (2026/27)</dd>');
    expect(html.match(/Skolens priser/g)).toHaveLength(1);
    expect(html).toContain('href="https://skole.no/prisar"');
    s.priv!.board = { min: 7600, max: 7600, per: 'month', from: true, source: 'https://skole.no/internat' };
    expect(privateHtml(s)).toContain('<dd>fra 7 600 kr per måned</dd>');
    s.priv!.board = { min: 4332, max: 4755, per: 'month', meals: 4400, source: 'https://skole.no/internat' };
    expect(privateHtml(s)).toContain('<dd>4 332–4 755 kr per måned, pluss kost 4 400 kr per måned</dd>');
    delete s.priv!.fee;
    expect(privateHtml(s)).toContain('href="https://skole.no/internat"');
  });

  it('names a level beside each row when the later years are on', () => {
    S.allLevels = true;
    const html = privateHtml(school([
      { code: 'STUSP1', category: 'ST', name: 'Studiespesialisering', level: 'Vg1', pupils: 34 },
      { code: 'STREA2', category: 'ST', name: 'Realfag', level: 'Vg2', pupils: 20 },
    ]));
    expect(html).toContain('<span class="pv-lvl">Vg2</span>');
    expect(html).not.toContain('på Vg1');
  });
});
