import { describe, it, expect } from 'vitest';
import { loadFixtures, DATA } from './fixtures';
import { stubMap } from './mapstub';
import { runSearch, foldName } from '../src/search';
import { renderOvList, pickOv, openSearchOv, closeSearchOv } from '../src/searchov';
import { initHelpers } from '../src/helpers';
import { initListview } from '../src/listview';
import { isSheetOpen } from '../src/intro';
import { t } from '../src/i18n';
import { S } from '../src/state';

const q = () => document.getElementById('ov-q') as HTMLInputElement;
const search = (s: string) => { S.ovHits = runSearch(s) || []; q().value = s; renderOvList(); };

describe('finding a school', () => {
  it('folds the Norwegian letters so that "as" finds Ås and "sorumsand" Sørumsand', () => {
    expect(foldName('Ås')).toBe('as');
    expect(foldName('Sørumsand')).toBe('sorumsand');
    expect(foldName('Møre og Romsdal')).toBe('more og romsdal');
    expect(foldName('St. Olav')).toBe('st olav');
  });

  it('finds a school by the name pupils use for it', () => {
    loadFixtures(); initHelpers();
    expect(runSearch('katta')!.map((h: any) => h.name)).toEqual(['Hamar katedralskole']);
    expect(runSearch('Elvis')!.map((h: any) => h.name)).toEqual(['Elvebakken videregående skole']);
  });

  it('a school the map hides is listed with the reason when nothing shown matches', () => {
    loadFixtures(); initHelpers(); S.showStale = false;
    search('fagerlia');
    const row = document.querySelector('#ov-list .opt')!;
    expect(row.querySelector('span')!.textContent).toBe('Fagerlia videregående skole');
    expect(row.querySelector('.fy')!.textContent).toContain(t('staleChip', 2021));
    expect(document.querySelector('#ov-list .none')).toBeNull();
  });

  it('ranks an exact name first and finds a school by the middle of a word', () => {
    loadFixtures(); initHelpers();
    const hits = runSearch('asker')!;
    expect(hits[0].name).toBe('Asker');
    expect(runSearch('elveb')!.map((h: any) => h.name)).toEqual(['Elvebakken videregående skole']);
    // the exact tier exists because Norwegian collation puts Å after Z
    const aas = runSearch('ås')!;
    expect(aas[0].name).toBe('Ås');
    expect(runSearch('')).toBeNull();
    expect(runSearch('zzzzzz')).toEqual([]);
  });

  it('finds a school by its register name, in either written form, whatever the word order', () => {
    loadFixtures(); initHelpers();
    const first = (q: string) => (runSearch(q)!.find((h: any) => h.name) as any)?.name;
    // Akershus publishes «Asker»; the register, and every parent, says the full name
    expect(first('Asker videregående skole')).toBe('Asker');
    expect(first('asker vgs')).toBe('Asker');
    expect(first('videregående asker')).toBe('Asker');
    // Bokmål typed for a Nynorsk name
    const nn = S.DATA!.schools.find(x => / vidaregåande skule$/.test(x.name))!;
    expect(first(nn.name.replace('vidaregåande skule', 'videregående skole'))).toBe(nn.name);
    expect(runSearch('asker zzz')!.filter((h: any) => h.name)).toEqual([]);
  });

  it('a generic word after the name does not hand the first place to the alphabet', () => {
    loadFixtures(); initHelpers();
    const first = (q: string) => (runSearch(q)!.find((h: any) => h.name) as any)?.name;
    // every hit tied in the last tier, so Borgund came above Bø and Asker above Ås
    expect(first('Bø vgs')).toBe('Bø vidaregåande skule');
    expect(first('bø videregående')).toBe('Bø vidaregåande skule');
    expect(first('Ås vgs')).toBe('Ås');
    expect(first('ås videregående skole')).toBe('Ås');
    // a generic word alone still lists schools, and nonsense beside one finds none
    expect(runSearch('videregående')!.filter((h: any) => h.name).length).toBeGreaterThan(0);
    expect(runSearch('zzz vgs')!.filter((h: any) => h.name)).toEqual([]);
  });

  it('finds a school typed without the Norwegian keys', () => {
    loadFixtures(); initHelpers();
    const first = (q: string) => (runSearch(q)!.find((h: any) => h.name) as any)?.name;
    expect(foldName('Aalesund')).toBe(foldName('Ålesund'));
    expect(foldName('Hábmer')).toBe('habmer');
    expect(first('aas')).toBe('Ås');
    expect(first('Byaasen')).toBe('Byåsen videregående skole');
    expect(first('hoenefoss')).toBe('Hønefoss');
    expect(first('Förde')).toBe('Førde vidaregåande skule');
    expect(first('Foerde vgs')).toBe('Førde vidaregåande skule');
    // written out in full, and in the name's own Nynorsk
    expect(first('Foerde videregaaende skole')).toBe('Førde vidaregåande skule');
    expect(first('bø vidaregåande')).toBe('Bø vidaregåande skule');
    // the kommune answers too: «Aalesund» is how the town's own club spells it
    const aal = runSearch('aalesund')!;
    expect(aal.filter((h: any) => h.name).every((h: any) => h.kommune === 'Ålesund')).toBe(true);
    expect(aal.filter((h: any) => h.name).length).toBeGreaterThan(0);
    expect(aal.some((h: any) => h.place?.name === 'Ålesund')).toBe(true);
  });

  it('a county name answers with one county row above the schools', () => {
    loadFixtures(); initHelpers();
    const hits = runSearch('oslo')!;
    expect(hits[0].county).toBe('Oslo');
    // then the schools, with the kommune of the same name among them as a
    // place to sort the list by distance from
    expect(hits.slice(1).every((h: any) => !h.county && (h.name || h.place))).toBe(true);
    expect(hits.filter((h: any) => h.place).map((h: any) => h.place.name)).toEqual(['Oslo']);
    // "Møre" answered "Ingen treff" before the county row: no school is called it
    const more = runSearch('møre')!;
    expect(more.length).toBe(1);
    expect(more[0].county).toBe('Møre og Romsdal');
  });

  it('the overlay lists one option per hit, with the county beside the name', () => {
    loadFixtures(); initHelpers();
    search('asker');
    const opts = document.querySelectorAll('#ov-list .opt');
    expect(opts.length).toBe(S.ovHits.length);
    expect(opts[0].querySelector('span')!.textContent).toBe('Asker');
    // where the school stands, then its county
    expect(opts[0].querySelector('.fy')!.textContent).toBe('Asker, Akershus');
    expect(q().getAttribute('aria-expanded')).toBe('true');
    // the active option is the one the arrow keys have landed on
    search('ås');
    expect(S.ovHits.length).toBeGreaterThan(1);
    S.ovAct = 1; renderOvList();
    expect(document.getElementById('ov-opt-1')!.getAttribute('aria-selected')).toBe('true');
    expect(q().getAttribute('aria-activedescendant')).toBe('ov-opt-1');
    S.ovAct = -1; renderOvList();
    expect(q().hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('a kommune or post town finds the schools in it', () => {
    loadFixtures(); initHelpers();
    // «Bærum» is no school's name: its schools answer by their kommune
    const hits = runSearch('bærum')!.filter((h: any) => h.name);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h: any) => h.kommune === 'Bærum')).toBe(true);
    // the places mode lists places only, and a school never
    const pl = runSearch('bær', 'places')!;
    expect(pl.length).toBeGreaterThan(0);
    expect(pl.every((h: any) => h.place && !h.name)).toBe(true);
    expect(pl[0].place!.name).toBe('Bærum');
  });

  it('a query with no hits says so, and an empty box lists nothing', () => {
    loadFixtures(); initHelpers();
    search('zzzzzz');
    expect(document.querySelector('#ov-list .none')!.textContent).toBe(t('searchNone', (document.getElementById('ov-q') as HTMLInputElement).value.trim()));
    search('');
    expect(document.getElementById('ov-list')!.innerHTML).toBe('');
    expect(q().getAttribute('aria-expanded')).toBe('false');
  });

  it('picking a school opens its sheet; picking the county row filters the map instead', () => {
    loadFixtures(); initHelpers(); initListview(); stubMap();
    search('asker');
    pickOv(0);
    expect(S.current!.name).toBe('Asker');
    expect(document.getElementById('side')!.classList.contains('open')).toBe(true);
    search('møre');
    pickOv(0);
    expect(S.mapFylke).toBe('Møre og Romsdal');
    expect((document.getElementById('map-fylke') as HTMLSelectElement).value).toBe('Møre og Romsdal');
    // a second event on the same option is a no-op
    const before = S.mapFylke;
    pickOv(0);
    expect(S.mapFylke).toBe(before);
  });

  it('the overlay opens empty, labelled, and closes again', () => {
    loadFixtures(); initHelpers(); stubMap();
    S.ovHits = DATA.schools.slice(0, 2); S.ovAct = 3;
    openSearchOv();
    expect(isSheetOpen(document.getElementById('searchov'))).toBe(true);
    expect(q().value).toBe('');
    expect(S.ovHits).toEqual([]);
    expect(S.ovAct).toBe(-1);
    expect(q().placeholder).toBe(t('searchPh'));
    expect(document.getElementById('ov-box')!.getAttribute('aria-label')).toBe(t('searchLabel'));
    closeSearchOv(true);
    expect(isSheetOpen(document.getElementById('searchov'))).toBe(false);
  });
});
