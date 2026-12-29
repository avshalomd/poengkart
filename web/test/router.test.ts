import { afterEach, describe, it, expect, beforeEach } from 'vitest';
import { S } from '../src/state';
import { loadFixtures, DATA, asker, forde } from './fixtures';
import { schoolByName, schoolBySlug, pathSegments, queryParts, schoolFromUrl, buildUrl,
         adoptLegacyUrl, readListUrl, setUrlSchool, syncUrl, unresolvedFromPath } from '../src/router';
import { schoolHead } from '../src/prerender';
import { schoolTitle, slug } from '../src/helpers';
import { t } from '../src/i18n';
import { findPlaces } from '../src/places';

beforeEach(() => {
  loadFixtures();
  S.DATA = DATA; S.current = null; S.mapFylke = 'all'; S.mapCat = 'all'; S.allLevels = false;
  history.replaceState(null, '', '/');
});

describe('resolving a school', () => {
  it('by slug pair', () => expect(schoolBySlug('akershus', 'asker')).toBe(asker()));
  it('by slug pair with æøå folded', () => expect(schoolBySlug('vestland', 'forde-vidaregaande-skule')).toBe(forde()));
  it('by the legacy name form, case- and space-tolerant', () => expect(schoolByName('Akershus', '  asker ')).toBe(asker()));
  it('unknown → null', () => { expect(schoolBySlug('akershus', 'finnes-ikke')).toBeNull(); expect(schoolByName('Akershus', 'Finnes ikke')).toBeNull(); });
  it('a merged-away name still resolves to its successor', () => {
    const merged = DATA.schools.find(s => s.merged_from?.length)!;
    expect(schoolByName(merged.fylke, merged.merged_from![0])).toBe(merged);
    expect(schoolBySlug(slug(merged.fylke), slug(merged.merged_from![0]))).toBe(merged);
  });
});

describe('the list in the address', () => {
  const plain = () => { S.view = 'list'; S.listMode = 'schools'; S.near = null; S.myPoints = null; S.listSort = { key: 'value', dir: -1 }; };
  beforeEach(plain);
  afterEach(() => { plain(); S.view = 'map'; });
  const kommune = () => asker().kommune!;
  it('says that it is the list, and nothing about an order it opens in anyway', () => {
    expect(buildUrl(null)).toBe('/?v=list');
    S.view = 'map'; expect(buildUrl(null)).toBe('/');
  });
  it('names the rows, the order and the place, and reads them back', () => {
    const near = findPlaces(kommune(), 1)[0];
    S.mapFylke = 'Akershus'; S.listMode = 'areas'; S.near = near; S.listSort = { key: 'value', dir: 1 };
    const url = buildUrl(null);
    expect(url).toBe(`/?f=Akershus&v=list&r=areas&o=value&n=${encodeURIComponent(kommune())}`);
    history.replaceState(null, '', url); plain();
    expect(readListUrl()).toBe(true);
    expect([S.listMode, S.near!.name, S.listSort]).toEqual(['areas', near.name, { key: 'value', dir: 1 }]);
  });
  it('never says where the reader is, or what they have in average', () => {
    S.near = { name: 'Der jeg er nå', kind: 'me', lat: 59.91234, lon: 10.71234 }; S.listSort = { key: 'dist', dir: 1 }; S.myPoints = 42.5;
    expect(buildUrl(null)).toBe('/?v=list');
    S.near = null; S.listSort = { key: 'chance', dir: 1 };
    expect(buildUrl(null)).toBe('/?v=list&o=chance');
  });
  it('leaves the school’s own address alone', () => expect(buildUrl(asker())).toBe('/akershus/asker'));
  it('an address that names no list, or an order there is not, changes nothing it should not', () => {
    S.listMode = 'areas'; expect(readListUrl()).toBe(false); expect(S.listMode).toBe('areas');
    history.replaceState(null, '', '/?v=list&o=-hack&n=Finnesikke');
    expect(readListUrl()).toBe(true);
    expect([S.listMode, S.near, S.listSort]).toEqual(['schools', null, { key: 'value', dir: -1 }]);
  });
});

describe('the address', () => {
  it('pathSegments reads /a/b and nothing else', () => {
    expect(pathSegments('/akershus/asker')).toEqual(['akershus', 'asker']);
    // Vercel serves the slash form too; unread, it left a pre-drawn sheet no ✕ could close
    expect(pathSegments('/akershus/asker/')).toEqual(['akershus', 'asker']);
    expect(pathSegments('/')).toBeNull(); expect(pathSegments('/report')).toBeNull(); expect(pathSegments('/a/b/c')).toBeNull();
  });
  it('queryParts decodes', () => expect(queryParts('?f=M%C3%B8re%20og%20Romsdal&c=ST&l=all')).toEqual({ f: 'Møre og Romsdal', c: 'ST', l: 'all' }));
  it('buildUrl: path for the school, query for the filters, both omitted when default', () => {
    expect(buildUrl(null)).toBe('/');
    expect(buildUrl(asker())).toBe('/akershus/asker');
    S.mapFylke = 'Oslo'; S.mapCat = 'ST'; S.allLevels = true;
    expect(buildUrl(asker())).toBe('/akershus/asker?f=Oslo&c=ST&l=all');
    expect(buildUrl(null)).toBe('/?f=Oslo&c=ST&l=all');
  });
  it('schoolFromUrl reads the path', () => {
    history.replaceState(null, '', '/akershus/asker?c=ST');
    expect(schoolFromUrl()).toBe(asker());
    history.replaceState(null, '', '/');
    expect(schoolFromUrl()).toBeNull();
  });
  it('setUrlSchool puts the open school in the tab title and takes it out again', () => {
    setUrlSchool(asker());
    expect(document.title).toBe('Asker videregående skole – poenggrenser | Poengkart');
    expect(document.title).toBe(schoolTitle(asker()));
    setUrlSchool(null);
    expect(document.title).toBe(t('pageTitle'));
  });
  it('the share head follows the sheet: canonical, og:url and og:title name the open school, then the home page', () => {
    document.head.insertAdjacentHTML('beforeend',
      '<link rel="canonical" href="https://poengkart.no/">' +
      '<meta property="og:url" content="https://poengkart.no/">' +
      '<meta property="og:title" content="Poengkart – hva krevdes for å komme inn?">');
    const head = () => [document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href,
      document.querySelector('meta[property="og:url"]')!.getAttribute('content'),
      document.querySelector('meta[property="og:title"]')!.getAttribute('content')];
    S.mapCat = 'ST';                       // a filter is not part of the canonical
    setUrlSchool(asker());
    const h = schoolHead(asker(), DATA);
    expect(head()).toEqual([h.canonical, h.canonical, h.ogTitle]);
    setUrlSchool(null);
    expect(head()).toEqual(['https://poengkart.no/', 'https://poengkart.no/',
      'Poengkart – hva krevdes for å komme inn?']);
    document.head.querySelectorAll('link[rel="canonical"], meta[property^="og:"]').forEach(e => e.remove());
  });
  it('syncUrl writes the current state', () => {
    S.current = asker(); S.mapCat = 'ST';
    syncUrl();
    expect(location.pathname + location.search).toBe('/akershus/asker?c=ST');
  });
});

describe('legacy links', () => {
  it('#s= becomes the path', () => {
    history.replaceState(null, '', '/#s=Akershus/Asker');
    expect(adoptLegacyUrl()).toBe('');
    expect(location.pathname).toBe('/akershus/asker'); expect(location.hash).toBe(''); expect(location.search).toBe('');
  });
  it('#s= with filters becomes path + query', () => {
    history.replaceState(null, '', '/#s=Akershus/Asker&f=Akershus&c=ST&l=all');
    adoptLegacyUrl();
    expect(location.pathname + location.search).toBe('/akershus/asker?f=Akershus&c=ST&l=all');
  });
  it('a hash whose whole s= is percent-encoded (the old it.todo) resolves', () => {
    history.replaceState(null, '', '/#s=Akershus%2FAsker');
    adoptLegacyUrl();
    expect(location.pathname).toBe('/akershus/asker');
  });
  it('?s= (the mailed form) becomes the path', () => {
    history.replaceState(null, '', '/?s=Akershus/Asker&f=Akershus');
    adoptLegacyUrl();
    expect(location.pathname + location.search).toBe('/akershus/asker?f=Akershus');
  });
  it('filters alone move from the hash to the query', () => {
    history.replaceState(null, '', '/#f=Oslo');
    adoptLegacyUrl();
    expect(location.pathname + location.search).toBe('/?f=Oslo');
  });
  it('an unknown school returns its name and lands on /', () => {
    history.replaceState(null, '', '/#s=Akershus/Finnes%20ikke');
    expect(adoptLegacyUrl()).toBe('Finnes ikke');
    expect(location.pathname + location.search + location.hash).toBe('/');
  });
  it('a plain path is left alone', () => {
    history.replaceState(null, '', '/akershus/asker?c=ST');
    expect(adoptLegacyUrl()).toBe('');
    expect(location.pathname + location.search).toBe('/akershus/asker?c=ST');
  });
  it('unresolvedFromPath turns the slug back into words', () => {
    history.replaceState(null, '', '/akershus/finnes-ikke');
    expect(unresolvedFromPath()).toBe('finnes ikke');
  });
});

describe('the school page head', () => {
  it('a school listed by its place alone takes the words the register gives it, and no others', () => {
    const named = (name: string, nsr_name?: string) => schoolTitle({ name, nsr_name } as any);
    expect(named('Gol', 'Gol vidaregåande skule')).toBe('Gol vidaregåande skule – poenggrenser | Poengkart');
    expect(named('St. Hallvard', 'St Hallvard videregående skole')).toBe('St. Hallvard videregående skole – poenggrenser | Poengkart');
    expect(named('Ål', 'Ål vidaregåande skole avd Ål')).toBe('Ål vidaregåande skole – poenggrenser | Poengkart');
    expect(named('Fana gymnas', 'Fana Gymnas')).toBe('Fana gymnas – poenggrenser | Poengkart');
    expect(named('Nes')).toBe('Nes – poenggrenser | Poengkart');
  });
  it('names the school in the title, the county in the description and the path in the canonical', () => {
    const h = schoolHead(asker(), DATA);
    expect(h.title).toBe('Asker videregående skole – poenggrenser | Poengkart');
    expect(h.canonical).toBe('https://poengkart.no/akershus/asker');
    expect(h.description).toContain('Asker i Akershus');
    expect(h.description).toMatch(/\(\d{4}–\d{4}\), og forventet poenggrense for \d{4}\/\d\d\.$/);
  });
});

