import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataset } from '../../src/data';
import { SITE, countiesByName, countyHead, countyView, fillShell, homeHead, schoolHead } from '../../src/prerender';
import { esc, slug, schoolPath } from '../../src/helpers';
import { forecastLine, forecastNote, heroCells, recordHtml } from '../../src/templates';
import { predFor } from '../../src/forecast';
import { S } from '../../src/state';
import { t } from '../../src/i18n';
import type { School } from '../../src/types';

const here = path.dirname(fileURLToPath(import.meta.url));
const shell = readFileSync(path.join(here, '../../src/shell.html'), 'utf8');

describe('the build, with no DOM', () => {
  it('imports the templates and fills the shell for every school', () => {
    expect(typeof window).toBe('undefined');
    const data = loadDataset();
    expect(data.schools.length).toBeGreaterThan(50);        // the frozen slice in web/test/data, not an empty file
    for (const s of data.schools) {
      const html = fillShell(shell, s, data);
      expect(html).toContain('<aside id="side" class="open">');
      expect(html).toContain(`<h2 tabindex="-1">${esc(s.name)}</h2>`);
      expect(html.length).toBeGreaterThan(shell.length);
    }
  });
  it('every anchor still exists in the shell', () => {
    for (const a of ['<div class="photo" id="s-photo"></div>', '<div class="meta" id="s-meta"></div>', '<div class="notes" id="s-notes" hidden></div>',
                     '<div class="hero" id="s-hero"></div>', '<div class="mixwarn" id="s-mix" hidden></div>', '<div id="s-list"></div>', '<div id="s-record"></div>', '<div id="src-note"></div>', '<aside id="side">'])
      expect(shell).toContain(a);
  });
  it('paths and heads are consistent', () => {
    const data = loadDataset();
    const s = data.schools[0];
    expect(schoolHead(s, data).canonical.endsWith(schoolPath(s))).toBe(true);
    expect(schoolPath(s)).toBe('/' + slug(s.fylke) + '/' + slug(s.name));
    // the share card is the school's own, at the school's own address
    expect(schoolHead(s, data).ogImage).toBe(SITE + '/og' + schoolPath(s) + '.png');
  });
  // 32 schools have one published year, and «(2025–2025)» reads as a range of
  // one — the span is a range only when there is a range.
  it('the description spans one year as one year', () => {
    const data = loadDataset();
    expect(schoolHead(school(data, 'Asker', 'Akershus'), data).description).toContain(' (2024–2026), og forventet poenggrense for 2027/28.');
    expect(schoolHead(school(data, 'Byåsen videregående skole', 'Trøndelag'), data).description).toContain(' (2025), og forventet poenggrense for 2026/27.');
  });
  // 19 cards show no snittgrense: their hero is the sheet's own label. The alt
  // text has to describe the card that exists, not the usual one.
  it('the card alt describes the card that exists', () => {
    const data = loadDataset();
    expect(schoolHead(school(data, 'Asker', 'Akershus'), data).ogImageAlt)
      .toBe('Poengkart-kort for Asker: snittgrense 2026 og utvikling år for år.');
    const s = school(data, 'Storsteigen videregående skole', 'Innlandet');
    const alt = schoolHead(s, data).ogImageAlt;     // sets the state heroCells reads
    const first = heroCells(s, null)[0];
    expect(alt).not.toContain('snittgrense');
    expect(alt).toBe(`Poengkart-kort for ${s.name}: ${first.v} (${first.l}).`);
    expect(alt).toContain(String(first.v));
  });
});

const school = (data: { schools: School[] }, name: string, fylke: string) =>
  data.schools.find(s => s.name === name && s.fylke === fylke)!;

describe('what a crawler that runs no script reads', () => {
  const ld = (json: string | undefined) => JSON.parse(json!)['@graph'];
  it("a school's page carries every published year of every programme", () => {
    const data = loadDataset();
    const s = school(data, 'Asker', 'Akershus');
    const html = fillShell(shell, s, data);
    expect(html).toContain(recordHtml(s));
    for (const p of s.programs) for (const y of Object.keys(p.values)) expect(recordHtml(s)).toContain(`<i>${y}</i> `);
    // the county is a link to the county's page
    expect(html).toContain('<a href="/akershus">Alle skoler i Akershus</a>');
  });
  it("a school's page says what the forecast expects, in its rows and in its record, and what that is", () => {
    const data = loadDataset();
    const s = school(data, 'Asker', 'Akershus'), html = fillShell(shell, s, data);
    const lines = s.programs.map(p => forecastLine(s, p)).filter(Boolean);
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) {
      expect(l).toMatch(/^Forventet poenggrense 2027\/28: ca\.\s\d+,\d\s±\s\d+,\d/);
      expect(recordHtml(s)).toContain(`<dd>${l}</dd>`);
    }
    expect(html).toMatch(/<span class="fc">Forventet poenggrense 2027\/28/);
    expect(html).toContain(`<p class="fcnote">${forecastNote(s, 2027)}</p>`);
    // Vg2 and Vg3 are out of the list's default scope, and in the record
    const deep = data.schools.find(x => x.programs.some(p => p.level === 'Vg2' && predFor(x, p)))!;
    const p = deep.programs.find(q => q.level === 'Vg2' && predFor(deep, q))!;
    expect(recordHtml(deep)).toContain(`<dd>${forecastLine(deep, p)}</dd>`);
  });
  it("a county's page gives each row the app's own forecast, and none where the app has none", () => {
    const data = loadDataset();
    let rows = 0, without = 0, open = 0;
    for (const c of countiesByName(data)) for (const lang of ['no', 'en'] as const) {
      const v = countyView(c, data, lang), next = v.fcYear && `${v.fcYear}/${(v.fcYear + 1) % 100}`;
      const h = countyHead(v);
      expect(h.title.includes(String(next)), c.fylke).toBe(v.fcYear !== null);
      expect(h.description.includes(String(next)), c.fylke).toBe(v.fcYear !== null);
      expect(v.fcNote !== '').toBe(v.fcYear !== null);
      const have = data.schools.filter(s => s.fylke === c.fylke).some(s => S.MODEL!.schools[`${s.fylke}|${s.name}`]?.programs);
      if (!have) expect(v.fcYear, c.fylke).toBeNull();         // Agder, Nordland
      for (const r of v.schools.flatMap(s => s.rows)) {
        rows++;
        if (!r.fc) { without++; continue; }
        if (r.fc.v === t('fcNoQueue')) { open++; expect(r.cur === t('allIn') || r.prev === t('allIn') || +r.cur.replace(',', '.') < 10).toBe(true); continue; }
        expect(r.fc.v).toMatch(lang === 'en' ? /^\d+\.\d ± \d+\.\d$/ : /^\d+,\d ± \d+,\d$/);
      }
    }
    expect(without).toBeGreaterThan(0);
    expect(open).toBeGreaterThan(0);          // never had a waiting list: a word, not a figure
    expect(without).toBeLessThan(rows / 2);
  });
  it('the heads carry JSON-LD that parses, with no raw «<»', () => {
    const data = loadDataset();
    const home = homeHead(data);
    expect(ld(home.jsonLd).map(n => n['@type'])).toEqual(['WebSite', 'Dataset']);
    const s = school(data, 'Asker', 'Akershus');
    const g = ld(schoolHead(s, data).jsonLd);
    expect(g[0].itemListElement.map(i => i.item)).toEqual([SITE + '/', SITE + '/akershus', SITE + '/akershus/asker']);
    expect(g[1]['@type']).toBe('HighSchool');
    for (const c of countiesByName(data)) expect(countyHead(countyView(c, data)).jsonLd).not.toContain('<');
  });
  it("a county's page lists every school in it, each with its own link", () => {
    const data = loadDataset();
    for (const c of countiesByName(data)) {
      const v = countyView(c, data);
      expect(v.path).toBe('/' + slug(c.fylke));
      expect(v.schools.map(x => x.school.name).sort()).toEqual(data.schools.filter(x => x.fylke === c.fylke).map(x => x.name).sort());
      expect(+v.prev).toBe(+v.year - 1);
      const h = countyHead(v);
      expect(h.title).toContain(c.fylke);
      expect(h.canonical).toBe(SITE + v.path);
    }
  });
  it("a county's English page has the same schools and figures, and names its Norwegian twin", () => {
    const data = loadDataset();
    for (const c of countiesByName(data)) {
      const no = countyView(c, data), en = countyView(c, data, 'en'), h = countyHead(en);
      expect(en.path).toBe('/en' + no.path);
      expect(en.schools.map(x => x.path).sort()).toEqual(no.schools.map(x => x.path).sort());
      expect(en.schools.flatMap(x => x.rows).length).toBe(no.schools.flatMap(x => x.rows).length);
      expect(h.canonical).toBe(SITE + '/en' + no.path);
      expect(h.alternates).toEqual({ en: SITE + en.path, no: SITE + no.path });
      expect(countyHead(no).alternates).toEqual(h.alternates);
      expect(JSON.stringify(en.schools.flatMap(x => x.rows))).not.toMatch(/Ingen venteliste|\d,\d/);
    }
  });
});
