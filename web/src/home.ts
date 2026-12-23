/* Where the reader lives, and who a school admits first.

   A poenggrense is the points of the last one admitted among the applicants
   the school takes first. In three counties that is the residents of an intake
   area (inntaksområde), and in every county it is the county's own residents
   before anyone else's (opplæringsforskrifta § 4-14). Someone living outside
   gets a place only when nobody in that queue is left waiting, so their chance
   is the chance that no waiting list forms (chanceOf in forecast.ts), whatever
   their points.

   Read from the rules themselves, 22 Dec 2026:
     Akershus   FOR-2025-02-13-354 § 4-1, and the county's page «Søke
                skoleplass» (Enebakk, Jevnaker and Lunner)
     Trøndelag  FOR-2026-10-14-2285 § 1-1, in force from 1 Jan 2027
     Vestland   FOR-2020-09-29-3380 §§ 2-1 and 2-2, and the areas the county
                showed counsellors on 3 Dec 2025 (radgjevarsamling-hovudinntak)
   Innlandet and Telemark steer by nearest school instead of by area. In
   Innlandet that binds the first wish only and points decide the rest
   (FOR-2024-12-17-3529 § 2-4); Telemark's own table of nearest schools was
   not found. Both are said in words and change no figure.

   Nothing here touches the DOM: forecast.ts imports it, and so does the build. */
import { S } from './state';
import type { Program, School } from './types';

type Area = { name: string; homes: string[] };
type Rule = {
  areas: Area[];
  /** schools that lie in another area than their kommune says, or in two */
  schools?: Record<string, string[]>;
  /** a home whose applicants count as residents at more schools: a school's
      name, or «@kommune» for every school there */
  also?: Record<string, string[]>;
  /** the same for some postcodes of a home only: said, not computed */
  postcodes?: Record<string, [string[], string][]>;
  /** programmes that take applicants from the whole county */
  open: (p: Program) => boolean;
  /** Akershus: an offer missing from any one area is open to all. Elsewhere
      only those whose own area lacks it count as residents everywhere */
  missingOpensAll?: boolean;
};
const V = (n: string) => `${n} vidaregåande skule`;
const BERGEN = '@Bergen', VOSS = '@Voss';

export const RULES: Record<string, Rule> = {
  Akershus: {
    areas: [
      { name: 'Asker og Bærum', homes: ['Asker', 'Bærum'] },
      { name: 'Follo', homes: ['Enebakk', 'Frogn', 'Nesodden', 'Nordre Follo', 'Vestby', 'Ås'] },
      { name: 'Romerike', homes: ['Aurskog-Høland', 'Eidsvoll', 'Enebakk', 'Gjerdrum', 'Hurdal', 'Jevnaker', 'Lillestrøm', 'Lunner',
        'Lørenskog', 'Nannestad', 'Nes', 'Nittedal', 'Rælingen', 'Ullensaker'] },
    ],
    open: () => false, missingOpensAll: true,
  },
  Trøndelag: {
    areas: [
      { name: 'Trondheim', homes: ['Trondheim'] },
      { name: 'Trøndelag sør', homes: ['Frøya', 'Heim', 'Hitra', 'Holtålen', 'Melhus', 'Midtre Gauldal', 'Oppdal', 'Orkland', 'Rennebu', 'Rindal', 'Røros', 'Skaun'] },
      { name: 'Fosen', homes: ['Indre Fosen', 'Osen', 'Ørland', 'Åfjord'] },
      { name: 'Innherred-Værnes', homes: ['Frosta', 'Inderøy', 'Levanger', 'Malvik', 'Meråker', 'Selbu', 'Steinkjer', 'Stjørdal', 'Tydal', 'Verdal'] },
      { name: 'Namdal', homes: ['Flatanger', 'Grong', 'Høylandet', 'Leka', 'Lierne', 'Namsos', 'Namsskogan', 'Nærøysund', 'Overhalla', 'Røyrvik', 'Snåsa'] },
    ],
    open: p => ['FD', 'IM', 'ID', 'KD', 'MK', 'NA', 'RM'].includes(p.category) || /entreprenørskap/i.test(p.program),
  },
  Vestland: {
    areas: [
      { name: 'Sunnhordland', homes: ['Austevoll', 'Bømlo', 'Etne', 'Fitjar', 'Kvinnherad', 'Stord', 'Sveio', 'Tysnes'] },
      { name: 'Hardanger og Voss', homes: ['Eidfjord', 'Kvam', 'Samnanger', 'Ullensvang', 'Ulvik', 'Vaksdal', 'Voss'] },
      { name: 'Stor-Bergen', homes: ['Askøy', 'Austevoll', 'Bergen', 'Bjørnafjorden', 'Osterøy', 'Øygarden'] },
      { name: 'Nordhordland', homes: ['Alver', 'Austrheim', 'Fedje', 'Masfjorden', 'Modalen'] },
      { name: 'Indre Sogn', homes: ['Aurland', 'Luster', 'Lærdal', 'Sogndal', 'Vik', 'Årdal'] },
      { name: 'HAFS', homes: ['Askvoll', 'Fjaler', 'Gulen', 'Hyllestad', 'Solund'] },
      { name: 'Sunnfjord og Sogn', homes: ['Høyanger', 'Kinn sør', 'Sunnfjord'] },
      { name: 'Nordfjord', homes: ['Bremanger', 'Gloppen', 'Kinn nord', 'Stad', 'Stryn'] },
    ],
    schools: { [V('Flora')]: ['Sunnfjord og Sogn'], [V('Måløy')]: ['Nordfjord'] },
    also: {
      Kvinnherad: [V('Odda')], Tysnes: [V('Fusa'), 'Os gymnas', V('Os')],
      Samnanger: [V('Fusa'), V('Osterøy'), BERGEN], Vaksdal: [V('Osterøy'), BERGEN], Kvam: [V('Fusa')],
      Bergen: [V('Knarvik')], Alver: [BERGEN], Aurland: [VOSS], Vik: [VOSS],
      Gulen: [V('Austrheim'), V('Knarvik')], Solund: [V('Austrheim'), V('Flora')],
      'Kinn sør': [V('Måløy')], 'Kinn nord': [V('Flora')], Bremanger: [V('Flora')],
    },
    postcodes: {
      Kvinnherad: [[[V('Fusa'), V('Kvam')], '5635, 5636 og 5637']],
      Etne: [[[V('Odda')], '5596 og 5598']],
      Sogndal: [[[V('Høyanger')], '6898 og 6899']],
      Askvoll: [[[V('Førde')], '6983, 6986 og 6987']],
      Høyanger: [[[V('Knarvik')], '5962 og 5965'], [[V('Dale')], '6946 og 6947']],
      Sunnfjord: [[[V('Firda')], '6841 og 6843'], [[V('Dale')], '6971, 6973, 6976 og 6977']],
      Gloppen: [[[V('Førde')], '6821–6823, 6826–6829 og 6831'], [[V('Flora')], '6829 og 6831']],
      Bremanger: [[[V('Førde')], '6721 og 6723']],
    },
    // «fylkesdekkande tilbod»: no area points there
    open: p => ['ID', 'MD', 'NA'].includes(p.category) || /forberedende IB|SK 3 år|YSK/i.test(p.program),
  },
};
/** The counties with one queue for all their residents (or none we can compute):
    the county itself is as finely as the app asks. */
export const WHOLE = ['Agder', 'Buskerud', 'Finnmark', 'Innlandet', 'Møre og Romsdal', 'Nordland', 'Oslo', 'Rogaland', 'Telemark', 'Troms', 'Vestfold', 'Østfold'];
// Akershus buys places for these two in the neighbouring counties
const BORDER: Record<string, string[]> = {
  Jevnaker: ['Hadeland videregående skole', 'Ringerike', 'Hønefoss'], Lunner: ['Hadeland videregående skole', 'Ringerike', 'Hønefoss'],
};

/** «Fylke» or «Fylke/kommune», the form a home is stored in. */
export const homesOf = (f: string): string[] => [...new Set((RULES[f]?.areas || []).flatMap(a => a.homes))].sort((a, b) => a.localeCompare(b, 'nb'));
export const okHome = (v: unknown): v is string => {
  if (typeof v !== 'string') return false;
  const [f, k] = v.split('/');
  return k === undefined ? WHOLE.includes(f) : homesOf(f).includes(k);
};
export const homeName = (h: string) => h.split('/').pop()!;

const areasOfHome = (r: Rule, k: string) => r.areas.filter(a => a.homes.includes(k)).map(a => a.name);
/** The intake areas a school lies in; none where its county has no areas. */
export function areasOf(s: School): string[] {
  const r = RULES[s.fylke];
  return !r || s.priv ? [] : r.schools?.[s.name] || areasOfHome(r, s.kommune || '');
}

// Which areas offer a Vg1 programme in the county's newest figures.
let offerOf: unknown = null, offers = new Map<string, Set<string>>();
function offered(s: School, p: Program): Set<string> {
  if (offerOf !== S.DATA) {
    offerOf = S.DATA; offers = new Map();
    const newest: Record<string, string> = {};
    const all = (S.DATA?.schools || []).filter(x => RULES[x.fylke]);
    for (const x of all) for (const q of x.programs) for (const y in q.values) if (y > (newest[x.fylke] || '')) newest[x.fylke] = y;
    for (const x of all) for (const q of x.programs) {
      const v = q.values[newest[x.fylke]];
      if (q.level !== 'Vg1' || v === undefined || v === 'U') continue;
      const k = `${x.fylke}|${q.program}`;
      if (!offers.has(k)) offers.set(k, new Set());
      areasOf(x).forEach(a => offers.get(k)!.add(a));
    }
  }
  return offers.get(`${s.fylke}|${p.program}`) || new Set();
}
/** Does this programme put the residents of the school's area first at all? */
export function areaFirst(s: School, p: Program): boolean {
  const r = RULES[s.fylke];
  if (!r || p.level !== 'Vg1' || r.open(p) || /landslinje/i.test(p.program) || !areasOf(s).length) return false;
  const has = offered(s, p);
  return r.missingOpensAll ? has.size >= r.areas.length : has.size > 1;
}
/** How the reader stands in this programme's queue: 'in' (or no home given),
    'area' (the area's own go first) or 'county' (the county's own go first). */
export function standing(s: School, p: Program, home = S.home): 'in' | 'area' | 'county' {
  if (!home || /landslinje/i.test(p.program)) return 'in';
  const [f, k] = home.split('/');
  if (f !== s.fylke) return k && BORDER[k]?.includes(s.name) ? 'in' : 'county';
  if (!areaFirst(s, p)) return 'in';
  const r = RULES[f], mine = areasOfHome(r, k), its = areasOf(s);
  if (its.some(a => mine.includes(a))) return 'in';
  if ((r.also?.[k] || []).some(x => x === s.name || x === `@${s.kommune}`)) return 'in';
  const has = offered(s, p);
  return !r.missingOpensAll && !mine.some(a => has.has(a)) ? 'in' : 'area';
}
/** The postcodes of the reader's kommune that count as the school's own area. */
export const postcodesFor = (s: School, home = S.home): string | null => {
  const [f, k] = (home || '').split('/');
  return f !== s.fylke ? null : (RULES[f]?.postcodes?.[k] || []).filter(([ss]) => ss.includes(s.name)).map(([, c]) => c).join(', ') || null;
};
