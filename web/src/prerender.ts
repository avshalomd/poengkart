/* What the build knows about a page before any script runs: the head of the
   home page today, verbatim, the site origin every absolute URL uses, and the
   school's own sheet, written into the shell from the same templates the
   client renders with. */
import { HOME_OG_TITLE, countyPath, levelScope, meanStep, progName, schoolOgTitle, schoolPath, schoolTitle, shownPrograms, slug } from './helpers';
import { loadModel } from './data';
import { OPEN_LOW_BELOW, openChance, targetYear } from './forecast';
import { CATS, schoolYear, t } from './i18n';
import { S } from './state';
import { cellText, forecastNote, forecastOf, heroCells, heroHtml, listHtml, metaHtml, notesHtml, photoHtml, recordHtml, srcNoteHtml } from './templates';
import type { Still } from './prestill';
import type { CellValue, County, Dataset, Program, School } from './types';

export const SITE = 'https://poengkart.no';

export interface HeadProps {
  title: string;
  description: string;
  canonical: string;
  ogTitle: string;
  ogDescription: string;
  twitterDescription: string;
  ogImage: string;
  ogImageAlt: string;
  /** schema.org JSON-LD, already serialised by jsonLd() */
  jsonLd?: string;
  /** a county's page comes in two languages; every other page is Norwegian */
  lang?: Lang;
  alternates?: Record<string, string>;
}

// JSON-LD goes into a <script> element: a «</script>» in a name would end it
export const jsonLd = (obj: unknown) => JSON.stringify(obj).replace(/</g, '\\u003c');
const crumbs = (items: [string, string][]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
});

export const HOME_HEAD: HeadProps = {
  title: 'Poengkart – poenggrenser for videregående skole',
  description: 'Poenggrensene for 288 videregående skoler i tolv fylker, 2012–2026. Se hva som krevdes for å komme inn på hvert programområde, på kart og i liste.',
  canonical: SITE + '/',
  ogTitle: HOME_OG_TITLE,
  ogDescription: 'Poenggrensene for 288 videregående skoler i tolv fylker, 2012–2026, på kart. Se hva som krevdes for å få plass, og hvordan grensene har endret seg.',
  twitterDescription: 'Poenggrensene for 288 videregående skoler i tolv fylker, 2012–2026, på kart.',
  ogImage: SITE + '/og.png',
  ogImageAlt: 'Kart over Norge med 288 videregående skoler som prikker, fargelagt etter poenggrense, og skolesiden for Elvebakken videregående skole med bilde, snittgrense og utvikling år for år.',
};

// The home page says what the site is and what the dataset is: Google lists a
// schema.org Dataset in Dataset Search, and the download is the same file the
// map reads.
export function homeHead(data: Dataset): HeadProps {
  const ys = data.years, first = ys[0], last = ys[ys.length - 1];
  return {
    ...HOME_HEAD,
    jsonLd: jsonLd({
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebSite', '@id': SITE + '/#website', name: 'Poengkart', url: SITE + '/', inLanguage: 'nb' },
        {
          '@type': 'Dataset',
          name: `Poenggrenser for videregående skoler i Norge ${first}–${last}`,
          description: `Poenggrensene (karakterpoeng for siste inntatte søker) for ${data.schools.length} videregående skoler i ${data.counties.length} fylker, per programområde og år, ${first}–${last}, samlet fra fylkeskommunenes egne publikasjoner.`,
          url: SITE + '/',
          inLanguage: 'nb',
          isAccessibleForFree: true,
          keywords: ['poenggrenser', 'videregående skole', 'inntak', 'karakterpoeng', 'programområde', 'Vg1'],
          temporalCoverage: `${first}/${last}`,
          spatialCoverage: { '@type': 'Place', name: 'Norge' },
          creator: { '@type': 'Person', name: 'Abshalom Dayan' },
          ...(data.updated?.date ? { dateModified: data.updated.date } : {}),
          distribution: [{ '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: SITE + '/data/schools.json' }],
          isPartOf: { '@id': SITE + '/#website' },
        },
      ],
    }),
  };
}

// The state the sheet's own functions read, as the client sets it up on a
// fresh load: Norwegian, no lens, Vg1 scope, no history, no reader. Both
// entries below set it, because [skole].astro evaluates schoolHead() and
// fillShell() in one expression and neither may depend on the other's order.
function prepareState(data: Dataset, lang: Lang = 'no') {
  S.DATA = data; S.MODEL = loadModel(); S.lang = lang;
  S.mapCat = 'all'; S.mapFylke = 'all'; S.allLevels = false; S.showOld = false; S.showStale = false;
  // no reader yet: no chips, no picks, no selected row. S.chart is the whole
  // object because initHelpers() — the client's only writer of it — never runs
  // in the build, and `S.chart.prog = null` would be a set on undefined.
  S.myPoints = null; S.choices = []; S.chart = { prog: null, cat: null };
}

// The head of a school's page: the school's name in the title and the share
// title, the county and the span of years in the description, the canonical
// address, and its own card — /og/<fylke>/<skole>.png, drawn at build time by
// web/src/pages/og/[fylke]/[skole].png.ts from the same statistic the sheet
// shows.
export function schoolHead(s: School, data: Dataset): HeadProps {
  prepareState(data);        // heroCells below reads the dataset, the language and the scope
  const years = [...new Set(s.programs.flatMap(p => Object.keys(p.values)))].sort();
  const latest = years[years.length - 1] || '';
  // 32 schools have one published year, and «(2025–2025)» reads as a range
  // that is not one
  const span = !years.length ? '' : years.length > 1 ? ` (${years[0]}–${latest})` : ` (${latest})`;
  const path = schoolPath(s);
  const fc = s.programs.map(p => forecastOf(s, p)).find(f => f);
  const description = `Poenggrenser for ${s.name} i ${s.fylke}: hva som krevdes for å komme inn på hvert programområde, år for år${span}${fc ? `, og forventet poenggrense for ${schoolYear(fc.year)}` : ''}.`;
  // 19 of the 217 cards (before Telemark) show no snittgrense — their hero is the sheet's own
  // label («Ingen venteliste», «Fullt – siste inntatte uten poeng»), and the
  // card has no line either (cards/card.ts). The alt describes the card that
  // exists, in the hero cell's own words rather than in new ones.
  const first = heroCells(s, null)[0];
  const ogImageAlt = meanStep(shownPrograms(s)).mean === null
    ? `Poengkart-kort for ${s.name}: ${first.v} (${first.l}).`
    : `Poengkart-kort for ${s.name}: snittgrense ${latest} og utvikling år for år.`;
  return {
    title: schoolTitle(s),
    description,
    canonical: SITE + path,
    ogTitle: schoolOgTitle(s),
    ogDescription: description,
    twitterDescription: description,
    ogImage: SITE + '/og' + path + '.png',
    ogImageAlt,
    jsonLd: jsonLd({
      '@context': 'https://schema.org',
      '@graph': [
        crumbs([['Poengkart', SITE + '/'], [s.fylke, SITE + countyPath(s.fylke)], [s.name, SITE + path]]),
        {
          // the school is the page's subject; its url is the school's own site
          '@type': 'HighSchool', '@id': SITE + path + '#skole', name: s.name,
          ...(s.url ? { url: s.url.startsWith('http') ? s.url : 'https://' + s.url } : {}),
          ...(s.address ? { address: s.address } : {}),
          ...(s.lat ? { geo: { '@type': 'GeoCoordinates', latitude: s.lat, longitude: s.lon } } : {}),
        },
      ],
    }),
  };
}

// The six containers of the sheet, as they stand in shell.html, and the
// aside itself. A replacement that finds no anchor throws: an edit to the
// markup must not turn the prerender off silently.
const ANCHORS: [string, (s: School) => string][] = [
  // photoHtml() runs photoSrc() here, where there is no `location` at all, so
  // optimiserHere() is true and the 40 county-hosted photos (the bv.ashx
  // handler, which serves nothing but the original) are written into the page
  // as /_vercel/image?url=… — byte-equal to what the client computes on
  // production and on a Vercel preview deployment. Only the LOCAL preview
  // server (astro dev / astro preview) has no image optimiser: there those 40
  // photos are a broken image until boot re-renders the sheet with the
  // county's own URL.
  ['<div class="photo" id="s-photo"></div>', s => `<div class="photo" id="s-photo">${photoHtml(s)}</div>`],
  ['<div class="meta" id="s-meta"></div>', s => `<div class="meta" id="s-meta">${metaHtml(s)}</div>`],
  ['<div class="notes" id="s-notes" hidden></div>', s => { const n = notesHtml(s); return n ? `<div class="notes" id="s-notes">${n}</div>` : '<div class="notes" id="s-notes" hidden></div>'; }],
  ['<div class="hero" id="s-hero"></div>', s => `<div class="hero" id="s-hero">${heroHtml(s, null).hero}</div>`],
  ['<div class="mixwarn" id="s-mix" hidden></div>', s => { const m = heroHtml(s, null).mix; return m ? `<div class="mixwarn" id="s-mix">${m}</div>` : '<div class="mixwarn" id="s-mix" hidden></div>'; }],
  ['<div id="s-list"></div>', s => `<div id="s-list">${listHtml(s, null)}</div>`],
  ['<div id="s-record"></div>', s => `<div id="s-record">${recordHtml(s)}</div>`],
  ['<div id="src-note"></div>', () => `<div id="src-note">${srcNoteHtml()}</div>`],
  ['<aside id="side">', () => '<aside id="side" class="open">'],
];

// The picture the page carries until the app takes over (prestill.ts), put in
// the shell: the panel and the legend with their words in, and the map. A
// school's page opens on the school, not on the country, so it carries no
// coastline and no dots. The shell's comments are for whoever edits it.
const STILL: [RegExp, 'panel' | 'legend'][] = [
  [/(<div id="panel"[^>]*>)[\s\S]*?(?=<\/div>\s*<div id="map">)/, 'panel'],
  [/(<div id="legend"[^>]*>)[\s\S]*?(?=<\/div>\s*<div id="intro")/, 'legend'],
];
export function dressShell(shell: string, s: Still, home: boolean): string {
  let out = shell;
  for (const [at, part] of STILL) {
    if (!at.test(out)) throw new Error(`prerender: anchor not found in shell.html: ${at}`);
    out = out.replace(at, (_, open) => open + s[part]);
  }
  out = out.replace(/<!--(?!fylker)[\s\S]*?-->/g, '').replace(/\n\s*\n+/g, '\n');
  return out.replace('<div id="map"></div>', () => `<div id="map" class="maplibregl-map">${home ? s.map : s.controls}</div>`
    + (home ? `<script type="application/json" id="still-data">${json(s.data)}</script>` : ''));
}
const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
/** The sheet's drawn parts (prestill.ts stillSheet) in the places the shell has for them. */
export function dressSheet(html: string, parts: Record<string, string>): string {
  const at: Record<string, RegExp> = {
    '.chart-card': /<div class="chart-card">[\s\S]*?(?=\s*<div class="notes")/,
    '#s-chance': /<div class="chance" id="s-chance" hidden><\/div>/,
    '#s-pts': /<div class="field" id="s-pts" hidden>[\s\S]*?(?=\s*<div class="chance)/,
  };
  for (const [q, part] of Object.entries(parts)) {
    if (!at[q]?.test(html)) throw new Error(`prerender: no place in shell.html for ${q}`);
    html = html.replace(at[q], () => part);
  }
  return html;
}
/** The page's own school whole, for the app to draw its sheet with (boot.ts). */
export const ownSchool = (s: School) => `<script type="application/json" id="own-school">${json({ ...s, _pk: undefined })}</script>`;

// The shell with one school's sheet open in it, rendered the way the client
// renders it on a fresh load: Norwegian, no lens, Vg1 scope, no history.
export function fillShell(shell: string, school: School, data: Dataset): string {
  prepareState(data);
  S.current = school;
  let out = shell;
  for (const [anchor, render] of ANCHORS) {
    if (!out.includes(anchor)) throw new Error(`prerender: anchor not found in shell.html: ${anchor}`);
    out = out.replace(anchor, render(school));
  }
  return out;
}

/* ---- a county's page (pages/[fylke].astro): every school in it, the Vg1
   figures of the county's two newest years, the forecast for the next, and a
   link to each school ---- */
export interface CountyRow { prog: string; level: string; cur: string; prev: string; fc: { v: string; extra: string } | null;
  /** its utdanningsprogram, whether the row is that programme itself (not a variant of it), and the newest figure as published */
  cat: string; plain: boolean; raw: CellValue | undefined }
export interface CountySchool { school: School; path: string; rows: CountyRow[]; newest: string }
export type Lang = 'no' | 'en';
export interface CountyView { county: County; lang: Lang; path: string; other: string; year: string; prev: string; first: string; schools: CountySchool[];
  /** the intake forecast, and the sentence on what the forecast is; null where the county has none */
  fcYear: number | null; fcNote: string }

export function countyView(c: County, data: Dataset, lang: Lang = 'no'): CountyView {
  prepareState(data, lang);  // the programme names and cellText follow the language
  const inCounty = data.schools.filter(s => s.fylke === c.fylke)
    .sort((a, b) => a.name.localeCompare(b.name, 'nb'));
  const years = inCounty.flatMap(s => s.programs.flatMap(p => Object.keys(p.values))).sort();
  const year = years[years.length - 1] || '', first = years[0] || '';
  const prev = String(+year - 1);
  const cats = Object.keys(CATS);
  let fcYear: number | null = null;
  const fcCell = (s: School, p: Program): CountyRow['fc'] => {
    const f = forecastOf(s, p);
    if (f) fcYear = f.year;
    else if (openChance(s, p, OPEN_LOW_BELOW) !== null) { fcYear ??= targetYear(s.fylke); return { v: t('fcNoQueue'), extra: '' }; }
    return f && { v: f.v, extra: f.extra.join(' · ') };
  };
  const schools = inCounty.map(s => {
    const progs = levelScope(s.programs).filter(p => p.values[year] !== undefined || p.values[prev] !== undefined)
      .slice().sort((a, b) => cats.indexOf(a.category) - cats.indexOf(b.category) || progName(a).localeCompare(progName(b), 'nb'));
    const cell = (p, y) => p.values[y] === undefined ? '–' : cellText(s.fylke, y, p.values[y]);
    const newest = s.programs.flatMap(p => Object.keys(p.values)).sort().pop() || '';
    return { school: s, path: schoolPath(s), newest,
             rows: progs.map(p => ({ prog: progName(p), level: p.level, cur: cell(p, year), prev: cell(p, prev), fc: fcCell(s, p),
               cat: p.category, plain: p.program.toLowerCase() === CATS[p.category].no.toLowerCase(), raw: p.values[year] })) };
  });
  const at = (l: Lang) => (l === 'en' ? '/en' : '') + countyPath(c.fylke);
  return { county: c, lang, path: at(lang), other: at(lang === 'en' ? 'no' : 'en'), year, prev, first, schools,
           fcYear, fcNote: fcYear ? forecastNote(c, fcYear) : '' };
}

const mapAlt = (lang: Lang) => lang === 'en' ? 'Map of Norway with the upper secondary schools as dots, coloured by admission threshold.' : HOME_HEAD.ogImageAlt;
export function countyHead(v: CountyView): HeadProps {
  const { county: c, year, first } = v, next = v.fcYear && schoolYear(v.fcYear);
  const n = v.schools.filter(s => s.rows.length).length;   // the ones the page has figures for
  const en = v.lang === 'en';
  const ogTitle = en ? `Admission thresholds in ${c.fylke} ${year}` : `Poenggrenser ${c.fylke} ${year}`;
  // the forecast is what no other site has, so it goes where a search shows it
  const title = next ? `${ogTitle} ${en ? 'and forecast' : 'og prognose'} ${next} | Poengkart`
    : en ? `${ogTitle} – upper secondary schools (videregående) | Poengkart` : `${ogTitle} – videregående skoler | Poengkart`;
  const description = en
    ? `The admission thresholds (poenggrenser) for ${n} upper secondary schools in ${c.fylke}, Norway: what it took to get into each programme area in ${year} and ${v.prev}${next ? `, and the expected threshold for ${next}` : ''}.`
    : `Poenggrensene for ${n} videregående skoler i ${c.fylke}: hva som krevdes for å komme inn på hvert programområde i ${year} og ${v.prev}${next ? `, og forventet poenggrense for ${next}` : `, med tall tilbake til ${first}`}.`;
  return {
    title, description, canonical: SITE + v.path, lang: v.lang,
    alternates: { [v.lang]: SITE + v.path, [en ? 'no' : 'en']: SITE + v.other },
    ogTitle, ogDescription: description, twitterDescription: description,
    ogImage: SITE + '/og.png',
    ogImageAlt: mapAlt(v.lang),
    jsonLd: jsonLd({
      '@context': 'https://schema.org',
      '@graph': [
        crumbs([['Poengkart', SITE + '/'], [c.fylke, SITE + v.path]]),
        { '@type': 'ItemList', name: en ? `Upper secondary schools in ${c.fylke}` : `Videregående skoler i ${c.fylke}`, inLanguage: en ? 'en' : 'nb',
          itemListElement: v.schools.map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: s.school.name, url: SITE + s.path })) },
      ],
    }),
  };
}

/* ---- a page per utdanningsprogram in a county (pages/[fylke]/[program].astro):
   every school that offers it at Vg1, highest poenggrense first ---- */
export interface ProgramRow extends CountyRow { school: School; path: string }
export interface ProgramView { county: County; cat: string; name: string; lang: Lang; path: string; other: string;
  year: string; prev: string; fcYear: number | null; fcNote: string; rows: ProgramRow[]; schools: number }

// «studiespesialisering» in running text; «IT & media production» keeps its capitals
export const lowerFirst = (x: string) => /^.[A-Z]/.test(x) ? x : x[0].toLowerCase() + x.slice(1);
// two schools are no comparison, and a page with little on it is one a search leaves out
const MIN_SCHOOLS = 3;
const catSlug = (cat: string) => slug(CATS[cat].no);
const ofCat = (v: CountyView, cat: string): ProgramRow[] => v.schools
  .flatMap(s => s.rows.filter(r => r.cat === cat && r.level === 'Vg1').map(r => ({ ...r, school: s.school, path: s.path })));
/** The programmes a county has a page for, in the app's own order: those at
    least MIN_SCHOOLS schools have figures for in the county's two newest years. A county
    that stopped publishing has none: its figures are no guide to an application. */
export function countyPrograms(v: CountyView, data: Dataset): { cat: string; name: string; path: string }[] {
  if (+v.year < data.years[data.years.length - 1] - 1) return [];
  return Object.keys(CATS).filter(cat => new Set(ofCat(v, cat).map(r => r.path)).size >= MIN_SCHOOLS)
    .map(cat => ({ cat, name: CATS[cat][v.lang], path: `${v.path}/${catSlug(cat)}` }));
}
/** Every such page there is, for the routes, the sitemap and the links between them. */
type ProgramPage = { county: County; cat: string; path: string };
const pagesOf = new WeakMap<Dataset, ProgramPage[]>();   // every page asks for the whole list
export function programPages(data: Dataset): ProgramPage[] {
  let out = pagesOf.get(data);
  if (!out) pagesOf.set(data, out = countiesByName(data).flatMap(county => countyPrograms(countyView(county, data), data)
    .map(p => ({ county, cat: p.cat, path: p.path }))));
  return out;
}

// Highest first. «Fullt» filled and comes under every figure; then the rows
// where everyone got in; then the ones with no figure of their own this year.
const rank = (r: CountyRow) => typeof r.raw === 'number' && r.raw > 0 ? r.raw
  : r.raw === 0 ? 0 : r.raw === 'open' ? -1 : r.raw === undefined ? -3 : -2;
export function programView(c: County, cat: string, data: Dataset, lang: Lang = 'no'): ProgramView {
  const v = countyView(c, data, lang);
  const rows = ofCat(v, cat).sort((a, b) => rank(b) - rank(a) || a.school.name.localeCompare(b.school.name, 'nb') || a.prog.localeCompare(b.prog, 'nb'));
  const at = (base: string) => `${base}/${catSlug(cat)}`;
  return { county: c, cat, name: CATS[cat][lang], lang, path: at(v.path), other: at(v.other), year: v.year, prev: v.prev,
           fcYear: rows.some(r => r.fc) ? v.fcYear : null, fcNote: v.fcNote, rows, schools: new Set(rows.map(r => r.path)).size };
}
/** What the table says, in two sentences: its top, its bottom, and where there was no queue. */
export function programSummary(v: ProgramView): string {
  const figs = v.rows.filter(r => typeof r.raw === 'number' && r.raw > 0), open = v.rows.filter(r => r.raw === 'open').length;
  const hi = figs[0], lo = figs[figs.length - 1], n = v.rows.length, en = v.lang === 'en', out: string[] = [];
  if (figs.length > 1 && hi.raw !== lo.raw) out.push(en
    ? `In ${v.year} the highest threshold was ${hi.cur} (${hi.school.name}) and the lowest ${lo.cur} (${lo.school.name}).`
    : `I ${v.year} var den høyeste poenggrensen ${hi.cur} (${hi.school.name}) og den laveste ${lo.cur} (${lo.school.name}).`);
  if (open) out.push(en
    ? `${open} of the ${n} entries below had no waiting list.`
    : `${open} av de ${n} tilbudene under hadde ingen venteliste.`);
  return out.join(' ');
}
export function programHead(v: ProgramView): HeadProps {
  const { county: c, year, name } = v, en = v.lang === 'en', next = v.fcYear && schoolYear(v.fcYear);
  const ogTitle = en ? `${name} in ${c.fylke}: admission thresholds ${year}` : `${name} i ${c.fylke}: poenggrenser ${year}`;
  const title = ogTitle + (next ? (en ? ` and forecast ${next}` : ` og prognose ${next}`) : '');
  const description = en
    ? `What it took to get into ${lowerFirst(name)} (${lowerFirst(CATS[v.cat].no)}) at ${v.schools} upper secondary schools in ${c.fylke}, Norway: the admission thresholds for ${year} and ${v.prev}${next ? `, and the expected threshold for ${next}` : ''}.`
    : `Hva som krevdes for å komme inn på ${lowerFirst(name)} på ${v.schools} videregående skoler i ${c.fylke}: poenggrensene for ${year} og ${v.prev}${next ? `, og forventet poenggrense for ${next}` : ''}.`;
  const ranked = [...new Map(v.rows.map(r => [r.path, r.school.name])).entries()];
  return {
    title, description, canonical: SITE + v.path, lang: v.lang,
    alternates: { [v.lang]: SITE + v.path, [en ? 'no' : 'en']: SITE + v.other },
    ogTitle, ogDescription: description, twitterDescription: description,
    ogImage: SITE + '/og.png', ogImageAlt: mapAlt(v.lang),
    jsonLd: jsonLd({
      '@context': 'https://schema.org',
      '@graph': [
        crumbs([['Poengkart', SITE + '/'], [c.fylke, SITE + v.path.replace(/\/[^/]+$/, '')], [name, SITE + v.path]]),
        { '@type': 'ItemList', name: ogTitle, inLanguage: en ? 'en' : 'nb',
          itemListElement: ranked.map(([path, school], i) => ({ '@type': 'ListItem', position: i + 1, name: school, url: SITE + path })) },
      ],
    }),
  };
}

// the counties in the order a reader looks for them: by name
export const countiesByName = (data: Dataset) =>
  data.counties.slice().sort((a, b) => a.fylke.localeCompare(b.fylke, 'nb'));
