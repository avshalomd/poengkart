import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { loadFixtures, DATA, asker } from './fixtures';
import { stubMap } from './mapstub';
import { S } from '../src/state';
import { t } from '../src/i18n';
import { initHelpers } from '../src/helpers';
import { initListview, setNear, setView, setListMode, renderListView } from '../src/listview';
import { initChance } from '../src/chance';
import { respelledPath, unresolvedFromPath } from '../src/router';
import { locate, addLocateControl } from '../src/locate';
import { heroCells } from '../src/templates';

// What the test round with eight simulated readers found on 22 Dec 2026.
const own = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
const geolocation = (impl: any) => Object.defineProperty(navigator, 'geolocation', { value: impl, configurable: true });

beforeEach(() => {
  loadFixtures(); initHelpers(); initListview(); stubMap();
  S.lang = 'no'; S.mapFylke = 'all'; S.mapCat = 'all'; S.near = null; S.allLevels = false; S.listMode = 'schools'; S.loc = null;
  history.replaceState(null, '', '/');
});
afterEach(() => {
  vi.useRealTimers();
  if (own) Object.defineProperty(navigator, 'geolocation', own); else delete (navigator as any).geolocation;
});

describe('sorting the list from where the reader is', () => {
  it('asks for the position once, and sorts from it', () => {
    const ask = vi.fn((ok: any) => ok({ coords: { latitude: 59.83, longitude: 10.43, accuracy: 20 } }));
    geolocation({ getCurrentPosition: ask });
    setView('list');
    setNear({ kind: 'me', name: '', lat: 0, lon: 0 } as any);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(S.near).toMatchObject({ kind: 'me', lat: 59.83, lon: 10.43 });
    expect(document.querySelector('#listview tbody tr .sc a')!.textContent).toBe('Asker');
  });
});

describe('the locate button far from every school', () => {
  it('says so and leaves the map where it was', () => {
    vi.useFakeTimers();
    geolocation({ getCurrentPosition: (ok: any) => ok({ coords: { latitude: 40.7, longitude: -74, accuracy: 25 } }) });
    addLocateControl(); locate();
    vi.advanceTimersByTime(30);
    expect(S.loc).toBeNull();
    expect(document.querySelector('#map .pk-loc')).toBeNull();
    expect(document.getElementById('toast')!.textContent).toContain(t('locFar'));
  });
});

describe('two tabs, one wish list', () => {
  it('a wish added in another tab is read here, and other keys are not', () => {
    S.choices = [];
    localStorage.setItem('pk-choices', '[]');
    initChance();
    const wish = [{ f: 'Akershus', s: 'Asker', k: 'studiespesialisering|Vg1|0' }];
    localStorage.setItem('pk-choices', JSON.stringify(wish));
    dispatchEvent(new StorageEvent('storage', { key: 'pk-view' }));
    expect(S.choices).toEqual([]);
    dispatchEvent(new StorageEvent('storage', { key: 'pk-choices' }));
    expect(S.choices).toEqual(wish);
    S.choices = []; localStorage.removeItem('pk-choices');
  });
});

describe('an address that is only spelled differently', () => {
  const at = (p: string) => { history.replaceState(null, '', p); return respelledPath(); };
  it('finds the school page', () => expect(at('/Akershus/Asker')).toBe('/akershus/asker'));
  it('finds the county page', () => {
    expect(at('/Rogaland')).toBe('/rogaland');
    expect(at('/tr%C3%B8ndelag')).toBe('/trondelag');
    expect(at('/en/Rogaland')).toBe('/en/rogaland');
    expect(at('/en/finnes-ikke')).toBe('');
  });
  it('is empty for one that does not exist, or that cannot be decoded', () => {
    expect(at('/akershus/finnes-ikke')).toBe('');
    expect(at('/finnes-ikke')).toBe('');
    expect(at('/%E0%A4%A')).toBe('');
  });
  it('the notice names it in readable letters', () => {
    history.replaceState(null, '', '/akershus/bl%C3%A5-skole');
    expect(unresolvedFromPath()).toBe('blå skole');
  });
});

describe('what the figures say about themselves', () => {
  it('one unlikely programme area is «1 av 1», not «alle 1»', () => {
    expect((t as any)('chanceHeadU', '3,0', 1, 0, 0)).toContain('på 1 av 1 programområde');
    expect((t as any)('chanceHeadU', '3,0', 4, 0, 0)).toContain('på alle 4 programområdene');
  });

  it('a school figure that rests on some of the areas says how many', () => {
    const p = (id: string, v: any) => ({ ...asker().programs[0], name: id, program: id, category: 'ST', level: 'Vg1', values: { 2026: v } });
    const s: any = { ...asker(), programs: [p('A', 40), p('B', 'open'), p('C', 'open')] };
    const text = (x: any) => JSON.stringify(heroCells(x, null));
    expect(text(s)).toContain((t as any)('heroTypicalSome', 1, 3));
    s.programs = [p('A', 40), p('B', 42)];
    expect(text(s)).toContain(t('heroTypicalAll'));
  });

  it('a school that admits on documentation is not «Ingen data» in the list', () => {
    const s: any = DATA.schools.find(x => x.programs.length)!;
    const kept = s.programs;
    try {
      const y = Object.keys(kept[0].values).sort().at(-1)!;
      s.programs = [{ ...kept[0], values: { [y]: 'D' } }];
      S.mapFylke = s.fylke; S.mapCat = 'all'; S.allLevels = true; S.showStale = true;
      setView('list'); renderListView();
      const row = [...document.querySelectorAll('#listview tbody tr')].find(r => r.querySelector('.sc a')!.textContent === s.name)!;
      expect(row.textContent).toContain(t('docAdmShort'));
      expect(row.textContent).not.toContain(t('listNoData'));
    } finally { s.programs = kept; S.allLevels = false; S.showStale = false; }
  });

  it('a county that publishes only Vg1 says so when Vg2 and Vg3 are on', () => {
    S.allLevels = true; setView('list');
    const foot = () => [...document.querySelectorAll('#listview .foot')].map(f => f.textContent).join(' ');
    expect(foot()).toContain('Bare Vg1 er publisert i');
    S.allLevels = false; renderListView();
    expect(foot()).not.toContain('Bare Vg1 er publisert i');
  });
});
