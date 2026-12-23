import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { stubMap } from './mapstub';
import { choicesText, initChance, toggleChoice, wishChance } from '../src/chance';
import { bugContext } from '../src/feedback';
import { chanceFinal, chanceOf, finalRoundBridge, modelEntry, predFor } from '../src/forecast';
import { initHelpers } from '../src/helpers';
import { areaFirst, areasOf, homesOf, okHome, postcodesFor, RULES, standing } from '../src/home';
import { loadHome, saveHome } from '../src/homeui';
import { t } from '../src/i18n';
import { initListview } from '../src/listview';
import { openSide } from '../src/sidebar';
import { S } from '../src/state';

// The shipped files, not the frozen slice: the rules name schools and kommuner,
// so a school the dataset renames or adds has to fail here, not go unnoticed.
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f: string) => JSON.parse(readFileSync(path.join(here, '../public/data', f), 'utf8'));
const DATA = read('schools.json'), MODEL = read('model.json');
const school = (f: string, n: string) => DATA.schools.find((s: any) => s.fylke === f && s.name.startsWith(n))!;
const prog = (s: any, n: string) => s.programs.find((p: any) => p.program === n && p.level === 'Vg1')!;
const at = (f: string, n: string, p: string, home: string | null) => { const s = school(f, n); return standing(s, prog(s, p), home); };
const ST = 'Studiespesialisering';

beforeEach(() => {
  localStorage.clear();
  S.DATA = DATA; S.MODEL = MODEL; S.lang = 'no'; S.home = null; S.myPoints = 42; S.choices = []; S.current = null;
  S.mapCat = 'all'; S.mapFylke = 'all'; S.allLevels = false; S._newestByFylke = null;
});

describe('the intake areas', () => {
  it('cover every kommune once, but for the ones the counties put in two', () => {
    expect(Object.fromEntries(Object.keys(RULES).map(f => [f, homesOf(f).length])))
      .toEqual({ Akershus: 21, Trøndelag: 38, Vestland: 44 });      // Vestland's 43, Kinn in two halves
    for (const [f, twice] of [['Akershus', ['Enebakk']], ['Trøndelag', []], ['Vestland', ['Austevoll']]] as const) {
      const all = RULES[f].areas.flatMap(a => a.homes);
      expect(all.filter((k, i) => all.indexOf(k) !== i)).toEqual(twice);
    }
  });
  it('hold every school of the three counties, in the region the county prints', () => {
    for (const s of DATA.schools.filter((x: any) => RULES[x.fylke])) {
      expect(areasOf(s).length, s.name).toBeGreaterThan(0);
      if (s.inntaksregion) expect(areasOf(s), s.name).toEqual([s.inntaksregion]);
    }
  });
  it('name only schools the dataset has', () => {
    const v = RULES.Vestland, names = [...Object.keys(v.schools!), ...Object.values(v.also!).flat(), ...Object.values(v.postcodes!).flat().flatMap(([ss]) => ss)];
    for (const n of names.filter(x => !x.startsWith('@'))) expect(DATA.schools.some((s: any) => s.fylke === 'Vestland' && s.name === n), n).toBe(true);
    for (const [f, n] of [['Innlandet', 'Hadeland videregående skole'], ['Buskerud', 'Ringerike'], ['Buskerud', 'Hønefoss']])
      expect(DATA.schools.some((s: any) => s.fylke === f && s.name === n), n).toBe(true);
  });
});

describe('who goes first', () => {
  it('Trøndelag: the region, except the programmes the regulation opens to the county', () => {
    expect(at('Trøndelag', 'Strinda', ST, 'Trøndelag/Trondheim')).toBe('in');
    expect(at('Trøndelag', 'Strinda', ST, 'Trøndelag/Stjørdal')).toBe('area');
    expect(at('Trøndelag', 'Strinda', 'Idrettsfag', 'Trøndelag/Stjørdal')).toBe('in');
    // Fosen has no music programme, so its applicants count as residents where there is one
    expect(at('Trøndelag', 'Heimdal', 'Musikk, dans og drama, musikk', 'Trøndelag/Osen')).toBe('in');
    expect(at('Trøndelag', 'Heimdal', 'Musikk, dans og drama, musikk', 'Trøndelag/Namsos')).toBe('area');
  });
  it('Akershus: the region, Enebakk in two, and nobody where a region lacks the programme', () => {
    expect(at('Akershus', 'Ski', ST, 'Akershus/Enebakk')).toBe('in');
    expect(at('Akershus', 'Lillestrøm', ST, 'Akershus/Enebakk')).toBe('in');
    expect(at('Akershus', 'Asker', ST, 'Akershus/Enebakk')).toBe('area');
    expect(at('Akershus', 'Skedsmo', 'Håndverk, design og produktutvikling', 'Akershus/Vestby')).toBe('in');
  });
  it('Vestland: the area, the schools a kommune also counts at, and the county-wide offers', () => {
    expect(at('Vestland', 'Bergen katedral', ST, 'Vestland/Voss')).toBe('area');
    expect(at('Vestland', 'Bergen katedral', ST, 'Vestland/Alver')).toBe('in');
    expect(at('Vestland', 'Knarvik', ST, 'Vestland/Bergen')).toBe('in');
    expect(at('Vestland', 'Knarvik', ST, 'Vestland/Askøy')).toBe('area');
    expect(at('Vestland', 'Åsane', 'Idrettsfag', 'Vestland/Voss')).toBe('in');
    const s = school('Vestland', 'Knarvik'), vg2 = s.programs.find((p: any) => p.level === 'Vg2')!;
    expect(standing(s, vg2, 'Vestland/Voss')).toBe('in');          // the area counts at Vg1 only
    expect(postcodesFor(school('Vestland', 'Odda'), 'Vestland/Etne')).toBe('5596 og 5598');
    expect(postcodesFor(school('Vestland', 'Odda'), 'Vestland/Stord')).toBeNull();
  });
  it('every county: its own residents before others; free choice, nearest school and landslinjer change nothing inside', () => {
    expect(at('Oslo', 'Elvebakken', ST, 'Akershus/Bærum')).toBe('county');
    expect(at('Oslo', 'Elvebakken', ST, 'Oslo')).toBe('in');
    expect(at('Innlandet', 'Gjøvik', ST, 'Innlandet')).toBe('in');
    expect(at('Innlandet', 'Hadeland', ST, 'Akershus/Lunner')).toBe('in');
    const s = DATA.schools.find((x: any) => x.programs.some((p: any) => /landslinje/i.test(p.program)))!;
    expect(standing(s, s.programs.find((p: any) => /landslinje/i.test(p.program)), 'Oslo')).toBe('in');
  });
});

describe('the chance', () => {
  it('unanswered, or at home, is the model’s own', () => {
    const s = school('Trøndelag', 'Strinda'), p = prog(s, ST);
    expect(predFor(s, p)).toEqual(modelEntry(s, p));
    S.home = 'Trøndelag/Trondheim';
    expect(predFor(s, p)).toEqual(modelEntry(s, p));
  });
  it('from outside is the chance of no waiting list, whatever the points, and never higher', () => {
    let n = 0;
    for (const home of ['Trøndelag/Stjørdal', 'Akershus/Asker', 'Vestland/Voss', 'Oslo']) {
      for (const s of DATA.schools) for (const p of s.programs) {
        S.home = null; const a = predFor(s, p); S.home = home; const b = predFor(s, p);
        if (!a || !b?.out) continue;
        n++;
        expect(chanceOf(b, 60)).toBeCloseTo(1 - a.pi, 10);
        expect(chanceOf(b, 42)).toBeLessThanOrEqual(chanceOf(a, 42));
        const fb = finalRoundBridge(s);
        if (fb) expect(chanceFinal(b, 60, p.category, fb)).toBeGreaterThanOrEqual(chanceOf(b, 60));
      }
    }
    expect(n).toBeGreaterThan(1000);
  });
  it('is withheld where the county’s figures do not say where a queue formed', () => {
    const s = school('Telemark', 'Skien'), p = prog(s, ST);
    expect(predFor(s, p)).not.toBeNull();
    S.home = 'Oslo';
    expect(predFor(s, p)).toBeNull();
    expect(wishChance(s, p)).toBeNull();
  });
});

describe('the question', () => {
  it('keeps a kommune in this browser, and drops anything else it finds there', () => {
    saveHome('Trøndelag/Stjørdal');
    expect(localStorage.getItem('pk-home')).toBe('Trøndelag/Stjørdal');
    S.home = null; loadHome(); expect(S.home).toBe('Trøndelag/Stjørdal');
    for (const bad of ['Trøndelag', 'Oslo/Oslo', 'Trøndelag/7500', '{}']) {
      expect(okHome(bad)).toBe(false);
      localStorage.setItem('pk-home', bad); loadHome();
      expect(S.home).toBeNull(); expect(localStorage.getItem('pk-home')).toBeNull();
    }
    saveHome(''); expect(localStorage.getItem('pk-home')).toBeNull();
  });
  it('stands in the school’s box, takes an answer, and names the home nowhere it could leave the page', () => {
    initHelpers(); initListview(); stubMap(); initChance();
    const s = school('Trøndelag', 'Strinda');
    openSide(s);
    const who = () => document.querySelector('#s-chance .who')!;
    expect(who().textContent).toContain(t('homeFirst', 'Trondheim'));
    const sel = document.getElementById('s-home') as HTMLSelectElement;
    expect(sel.querySelector('optgroup')!.label).toBe('Trøndelag');
    sel.value = 'Trøndelag/Stjørdal';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(S.home).toBe('Trøndelag/Stjørdal');
    expect(who().textContent).toContain(t('homeOutArea', 'Trondheim'));
    expect(who().querySelector('.lnk')!.textContent).toBe(t('homeSet', 'Stjørdal'));
    toggleChoice(s, prog(s, ST));
    expect(choicesText()).toContain(t('homeCopy'));
    expect(choicesText() + JSON.stringify(bugContext(s, 'side')) + location.href).not.toContain('Stjørdal');
  });
  it('says what Innlandet’s nearest-school rule means, not that residents go first', () => {
    initHelpers(); initListview(); stubMap();
    openSide(school('Innlandet', 'Gjøvik'));
    expect(document.querySelector('#s-chance .who')).toBeNull();
    expect(document.getElementById('s-chance')!.textContent).toContain(t('homeInnlandet'));
    expect(areaFirst(school('Innlandet', 'Gjøvik'), prog(school('Innlandet', 'Gjøvik'), ST))).toBe(false);
  });
});
