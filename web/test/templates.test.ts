import { describe, it, expect, beforeEach } from 'vitest';
import { S } from '../src/state';
import { loadFixtures, DATA, asker, forde } from './fixtures';
import { stubMap } from './mapstub';
import { esc, guideMark, initHelpers, schoolPressure } from '../src/helpers';
import { predFor } from '../src/forecast';
import { openSide } from '../src/sidebar';
import { t } from '../src/i18n';
import { photoHtml, metaHtml, notesHtml, heroHtml, srcNoteHtml, listHtml, recordHtml } from '../src/templates';

// The DOM the client renders must be the DOM the build prerendered: same
// strings, so nothing moves when the script takes over a school page.
const norm = (html: string) => { const d = document.createElement('div'); d.innerHTML = html; return d.innerHTML; };
// …a container as the template left it. One thing the client does AFTER it
// assigns the string that no string can carry: MapLibre builds the location map
// inside the empty #s-minimap. Undo that one; any other difference is a
// template that has drifted from what the sheet renders.
const rendered = (id: string) => {
  const d = document.createElement('div');
  d.innerHTML = document.getElementById(id)!.innerHTML;
  const mini = d.querySelector('#s-minimap');
  if (mini) { mini.innerHTML = ''; mini.removeAttribute('class'); mini.removeAttribute('style'); }
  return d.innerHTML;
};

const sample = () => {
  const merged = DATA.schools.find(s => s.merged_from?.length)!;
  const noPhoto = DATA.schools.find(s => !s.photo && s.lat)!;
  const elvebakken = DATA.schools.find(s => s.name === 'Elvebakken videregående skole')!;
  return [asker(), forde(), merged, noPhoto, elvebakken];
};

beforeEach(() => { loadFixtures(); initHelpers(); S.DATA = DATA; S.lang = 'no'; S.mapCat = 'all'; S.mapFylke = 'all'; S.allLevels = false; S.showOld = false; stubMap(); });

describe('the sheet renders what the templates say', () => {
  it.each(sample().map(s => [s.name, s] as const))('%s', (_n, s) => {
    openSide(s);
    expect(rendered('s-photo')).toBe(norm(photoHtml(s)));
    expect(rendered('s-meta')).toBe(norm(metaHtml(s)));
    expect(rendered('s-notes')).toBe(norm(notesHtml(s)));
    expect(document.getElementById('s-notes')!.hidden).toBe(!notesHtml(s));
    const { hero, mix } = heroHtml(s, null);
    expect(rendered('s-hero')).toBe(norm(hero));
    expect(rendered('s-mix')).toBe(norm(mix));
    expect(document.getElementById('s-mix')!.hidden).toBe(!mix);
    expect(rendered('src-note')).toBe(norm(srcNoteHtml()));
    expect(rendered('s-list')).toBe(norm(listHtml(s, null)));
    expect(rendered('s-record')).toBe(norm(recordHtml(s)));
  });
  it('the templates are strings of the school, not of the DOM', () => {
    const s = asker();
    const before = document.body.innerHTML;
    const a = photoHtml(s) + metaHtml(s) + heroHtml(s, null).hero + listHtml(s, null);
    expect(document.body.innerHTML).toBe(before);
    expect(a).toContain('>Asker</h2>');
    expect(a).toContain('class="prow');
  });
  it('a row after an unusual step says so, with both figures, and only that row', () => {
    // Randaberg's Vg1 TIF went 30,0 → 11,3 as Rogaland printed it; the model
    // widened that forecast and carries the step as j
    const s = DATA.schools.find(x => x.name === 'Randaberg videregående skole')!;
    const html = listHtml(s, null);
    expect(html.match(/class="jump"/g)).toHaveLength(1);
    expect(html).toContain(esc(t('jumpTitle', '30,0', '2025', '11,3', '2026', '18,7')));
    expect(listHtml(asker(), null)).not.toContain('class="jump"');
  });
  it('a reader who has typed nothing sees the forecast and what it is; with points the block above says it', () => {
    const plain = listHtml(asker(), null);
    expect(plain.match(/<p class="fcnote">/g)).toHaveLength(1);
    expect(plain).toMatch(/<span class="fc">Forventet poenggrense \d{4}/);
    expect(plain).not.toMatch(/class="ch b-/);              // the chance itself stays opt-in
    S.myPoints = 40;
    const lines = (h: string) => h.match(/<span class="fc">[^<]+/g);
    const withPoints = listHtml(asker(), null);
    expect(withPoints).not.toContain('class="fcnote"');
    expect(lines(withPoints)).toEqual(lines(plain));
    // Agder has no forecast: no line and nothing to explain
    S.myPoints = null;
    const agder = DATA.schools.find(x => x.fylke === 'Agder');
    if (agder) expect(listHtml(agder, null)).not.toContain('Forventet');
  });
  it('the level chip is marked .tipped in the string, not by the script', () => {
    // bindTips() marks it on the same condition after the render; the build has
    // no script, so the prerendered page must carry the mark itself
    S.allLevels = true;
    expect(listHtml(asker(), null)).toContain('class="lv tipped"');
    S.allLevels = false;
  });
  it('says Vg1 once, in the hero, while every row is Vg1', () => {
    expect(listHtml(asker(), null)).not.toContain('class="lv');
    expect(heroHtml(asker(), null).hero).toMatch(/på\sVg1\si\s\d{4}/);
  });
  it('the lens narrows the hero and the list the same way it does on screen', () => {
    const s = asker();
    S.mapCat = 'ST'; openSide(s);
    expect(rendered('s-hero')).toBe(norm(heroHtml(s, 'ST').hero));
    expect(rendered('s-list')).toBe(norm(listHtml(s, 'ST')));
  });
});

describe('a county held out of the model', () => {
  it('says on every Telemark school that its figures are not comparable', () => {
    loadFixtures();
    const html = notesHtml({ name: 'Skien videregående skole', fylke: 'Telemark', programs: [] } as any);
    expect(html).toContain(esc(t('heldOutNote', 'Telemark')));
    const other = notesHtml({ name: 'Asker', fylke: 'Akershus', programs: [] } as any);
    expect(other).not.toContain('ikke sammenlignes');
    expect(other).not.toContain('cannot be compared');
  });
  it('says on every Vestfold school that its figures are a guide only, as the county asked', () => {
    loadFixtures();
    const html = notesHtml({ name: 'Horten videregående skole', fylke: 'Vestfold', programs: [] } as any);
    expect(html).toContain(esc(t('heldOutNote', 'Vestfold')));
    expect(html).toContain(esc(t('guideOnlyNote', 'Vestfold')));
    expect(html).toContain('veiledende');
    const telemark = notesHtml({ name: 'Skien videregående skole', fylke: 'Telemark', programs: [] } as any);
    expect(telemark).not.toContain('veiledende');
  });
  it('explains a printed threshold below 10,0 and only there', () => {
    loadFixtures();
    const rm = (values: any) => ({ program: 'Restaurant- og matfag', level: 'Vg1', category: 'RM', values });
    const etterstad: any = { name: 'Etterstad videregående skole', fylke: 'Oslo', programs: [rm({ 2025: 'open', 2026: 6.0 })] };
    expect(notesHtml(etterstad)).toContain(esc(t('partialRecordNote')));
    const full: any = { name: 'Etterstad videregående skole', fylke: 'Oslo', programs: [rm({ 2025: 10.0, 2026: 0 })] };
    expect(notesHtml(full)).not.toContain(esc(t('partialRecordNote')));
  });
  it('names the county that published a moved school’s years, Nordland’s supplement and a register renaming', () => {
    loadFixtures();
    S.DATA = { ...DATA, counties: [...DATA.counties, { fylke: 'Nordland', supplement_years: ['2013', '2014', '2015'] }] };
    const hs = (values: any) => ({ program: 'Helse- og oppvekstfag', level: 'Vg1', category: 'HS', values, former_names: ['Helse- og sosialfag'] });
    const royken: any = { name: 'Røyken', fylke: 'Akershus', former_county: { Buskerud: ['2012', '2013', '2014'] },
                          programs: [hs({ 2012: 30.1, 2025: 38.2 })] };
    const html = notesHtml(royken);
    expect(html).toContain(esc(t('formerCountyNote', '2012–2014', 'Buskerud')));
    expect(html).toContain(esc(t('formerNameNote', 'Helse- og oppvekstfag', 'Helse- og sosialfag')));
    const bodo: any = { name: 'Bodø videregående skole', fylke: 'Nordland', programs: [{ ...hs({ 2013: 31.0, 2021: 33.4 }), former_names: undefined }] };
    const nb = notesHtml(bodo);
    expect(nb).toContain(esc(t('supplementNote', '2013')));
    expect(nb).not.toContain(esc(t('formerNameNote', 'Helse- og oppvekstfag', 'Helse- og sosialfag')));
    expect(notesHtml({ name: 'Asker', fylke: 'Akershus', programs: [] } as any)).not.toContain('fylkeskommune');
    S.DATA = DATA;
  });
  it('speaks only of the years and programme areas the sheet shows', () => {
    loadFixtures(); initHelpers();
    const row = (program: string, level: string, values: any, extra: any = {}) => ({ program, level, category: 'ST', values, ...extra });
    const school: any = { name: 'Prøve videregående skole', fylke: 'Prøvefylke', programs: [
      row('Studiespesialisering', 'Vg1', { 2015: 30.4, 2025: 28.5, 2026: 20.7 }),
      // history: nothing in the county's last two years, hidden until asked for
      row('Elektrofag', 'Vg1', { 2012: 31.0, 2017: 29.5 }, { former_names: ['Elektro'] }),
      // Vg2 and up: one control away
      row('Kjøretøy', 'Vg2', { 2013: 'open', 2026: 33.0 }),
    ] };
    S.DATA = { ...DATA, schools: [...DATA.schools, school], counties: [...DATA.counties,
      { fylke: 'Prøvefylke', round: '2', round_years: { 2012: '1', 2015: null, 2017: '1' }, reprint_years: ['2012', '2013'] }] } as any;
    S._newestByFylke = null;
    const first = (ys: string) => esc(t('roundYearNote', ys, '1', '2'));
    const unknown = esc(t('roundYearNote', '2015', null, '2'));
    // the default sheet: Vg1 without the history rows, a table that starts in 2015
    let html = notesHtml(school);
    expect(html).toContain(unknown);
    expect(html).not.toContain(first('2012 og 2017'));
    expect(html).not.toContain('2012');
    expect(html).not.toContain(esc(t('formerNameNote', 'Elektrofag', 'Elektro')));
    // the history rows shown: their years and their old name are explained
    S.showOld = true;
    html = notesHtml(school);
    expect(html).toContain(first('2012 og 2017'));
    expect(html).toContain(esc(t('reprintNote', '2012')));
    expect(html).toContain(esc(t('formerNameNote', 'Elektrofag', 'Elektro')));
    // every level shown: the Vg2 row's 2013 joins
    S.allLevels = true;
    expect(notesHtml(school)).toContain(esc(t('reprintNote', '2012 og 2013')));
    // read with the chart above them, so never behind a fold
    expect(notesHtml(school)).not.toContain('<details');
    S.showOld = false; S.allLevels = false; S.DATA = DATA; S._newestByFylke = null;
  });
  it('a 0 in a lowest-admitted year is the figure 0,0, not «Fullt»; elsewhere it stays «Fullt»', () => {
    loadFixtures(); initHelpers();
    S.DATA = { ...DATA, counties: [...DATA.counties, { fylke: 'Nordland', lowest_admitted_years: ['2019', '2020', '2021'] }] };
    const prog = (values: any) => [{ program: 'Restaurant- og matfag', level: 'Vg1', category: 'RM', values }];
    const bodo: any = { name: 'Bodø videregående skole', fylke: 'Nordland', programs: prog({ 2020: 24.1, 2021: 0 }) };
    const row = listHtml(bodo, null);
    expect(row).toContain(`0,0<small>2021</small>`);
    expect(row).not.toContain(t('noPointsShort'));
    // all the scope has is that 0: the hero prints it, not «Fullt – siste inntatte uten poeng»
    const only: any = { ...bodo, programs: prog({ 2021: 0 }) };
    expect(heroHtml(only, null).hero).toContain('>0,0<');
    expect(heroHtml(only, null).hero).not.toContain(t('noPoints'));
    const asker0: any = { name: 'Asker', fylke: 'Akershus', programs: prog({ 2024: 30.2, 2025: 0 }) };
    expect(listHtml(asker0, null)).toContain(t('noPointsShort'));
    S.DATA = DATA;
  });
  it('never claims how many Telemark programmes filled: no filled count, no size from it', () => {
    loadFixtures();
    const yr = DATA.years[DATA.years.length - 1];
    const progs = [{ program: 'Elektro', level: 'Vg1', category: 'EL', values: { [yr]: 12.8 } },
                   { program: 'Helse', level: 'Vg1', category: 'HO', values: { [yr]: 38.1 } }];
    const tm: any = schoolPressure({ name: 'Skien', fylke: 'Telemark', programs: progs } as any, 'all');
    expect(tm.kind).toBe('points');
    expect(tm.filled).toBeNull();
    expect(tm.share).toBeNull();
    const ak: any = schoolPressure({ name: 'Asker', fylke: 'Akershus', programs: progs } as any, 'all');
    expect(ak.filled).toBe(2);
    expect(ak.share).toBe(1);
  });
});

describe('the programme list in English', () => {
  it('groups the rows exactly as the Norwegian sheet does: a lone row named after its programme stands without a heading', () => {
    loadFixtures(); initHelpers();
    const heads = (html: string) => (html.match(/class="cat-head"/g) || []).length;
    let solo = 0;
    for (const s of DATA.schools) {
      S.lang = 'no'; const no = listHtml(s, null);
      S.lang = 'en'; const en = listHtml(s, null);
      expect(heads(en), s.name).toBe(heads(no));
      if (!heads(no)) solo++;
    }
    S.lang = 'no';
    expect(solo).toBeGreaterThan(0);        // the case exists in the dataset
  });
});

describe('the chance explains itself', () => {
  it('every chance chip has the forecast it is measured against beside it', () => {
    S.myPoints = 43;
    const s = asker();
    const html = listHtml(s, null);
    const d = document.createElement('div'); d.innerHTML = html;
    const rows = [...d.querySelectorAll('.prow')].filter(r => r.querySelector('.ch:not(.none)'));
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.querySelector('.fc')!.textContent).toMatch(/^Forventet poenggrense \d{4}.*: ca\.\s\d+,\d\s±\s\d+,\d/);
    S.myPoints = null;
  });
  it('a row the county footnotes as only a guide prints the county’s sentence and no chance', () => {
    // Buskerud's YSK cells: admitted on interview and grades, «Poenggrense er
    // kun veiledende». Hønefoss YSK read 57,8 with a chance from points alone
    const s = asker();
    S.myPoints = 43;
    const before = document.createElement('div'); before.innerHTML = listHtml(s, null);
    const row0 = [...before.querySelectorAll('.prow')].find(r => r.querySelector('.ch:not(.none)'))!;
    const p = s.programs[+(row0 as HTMLElement).dataset.idx!];
    const newest = Object.keys(p.values).sort().pop()!;
    expect(predFor(s, p)).not.toBeNull();
    p.guide = { [newest]: 1 };
    try {
      expect(guideMark(p)).toBe(1);
      expect(predFor(s, p)).toBeNull();
      const d = document.createElement('div'); d.innerHTML = listHtml(s, null);
      const row = d.querySelector(`.prow[data-idx="${(row0 as HTMLElement).dataset.idx}"]`)!;
      expect(row.querySelector('.ch')).toBeNull();
      expect(row.querySelector('.fc.guide')!.textContent).toBe(`${t('guideRow', 1)} ${t('guideRowNoChance')}`);
      // with points off the sentence stays and nothing is said about a chance
      S.myPoints = null;
      d.innerHTML = listHtml(s, null);
      expect(d.querySelector('.fc.guide')!.textContent).toBe(t('guideRow', 1));
      // a row that reads «Ingen venteliste» has no poenggrense to call a guide
      expect(t('guideRow', 3, false)).toBe('Inntil 50 % av elevene tas inn etter en kombinasjon av ferdighet og karakterer.');
      // a mark on an older year only is history, not the row's state
      p.guide = { '1999': 2 };
      expect(guideMark(p)).toBe(0);
    } finally { delete p.guide; S.myPoints = null; }
  });
  it('a programme the county has closed reads «Utgått», with no chance and no + to wish for it', () => {
    // Ullern's forskerlinje: Oslo's intake office said it no longer admits
    const s = asker();
    S.myPoints = 43;
    const before = document.createElement('div'); before.innerHTML = listHtml(s, null);
    const row0 = [...before.querySelectorAll('.prow')].find(r => r.querySelector('.pick'))! as HTMLElement;
    const p = s.programs[+row0.dataset.idx!];
    const next = String(+Object.keys(p.values).sort().pop()! + 1);
    p.values[next] = 'U';
    try {
      const d = document.createElement('div'); d.innerHTML = listHtml(s, null);
      const row = d.querySelector(`.prow[data-idx="${row0.dataset.idx}"]`)!;
      expect(row.querySelector('.val')!.textContent).toBe(t('gone'));
      expect(row.querySelector('.pick')).toBeNull();
      expect(row.querySelector('.ch:not(.none)')).toBeNull();
    } finally { delete p.values[next]; S.myPoints = null; }
  });
  it('the unusual-change tip speaks of the forecast only on a row that has one', () => {
    expect(t('jumpTitle', '40,7', '2025', '57,8', '2026', '17,1')).toContain('Prognosen');
    const guide = t('jumpTitle', '40,7', '2025', '57,8', '2026', '17,1', false);
    expect(guide).not.toContain('Prognosen');
    expect(guide.endsWith('Sjekk kilden før du stoler på tallet.')).toBe(true);
  });
  it('the hero names one programme area’s figure a poenggrense, several an average with its range', () => {
    const s = asker();
    const { hero } = heroHtml(s, null);
    expect(hero).toMatch(/Snitt av grensene \d+,\d–\d+,\d|Poenggrense/);
    expect(hero).not.toMatch(/>Snitt ·/);
  });
});
