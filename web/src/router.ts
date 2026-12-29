/* The address. A school is a path (/akershus/asker), the filters are the
   query string (?f=Oslo&c=ST&l=all, omitted when "all"). The list adds how it
   stands: v=list, its rows (r=areas), its order (o=name, or o=-chance for the
   highest first; omitted when it is the one the list opens in) and the place it
   measures from (n=Voss). So a reload and a sent link show the same list. The
   reader's average, home and own position are never in an address. Until stage 3 all of it was the fragment
   (#s=Fylke/Skole&f=…), which a static host never sees; those links are still
   in the wild, so adoptLegacyUrl() turns one into the path form at boot.
   The history-state flags (pkSide: the one entry of an open-sheet episode;
   pkSheet: an overlay sheet's entry) are unchanged — the sheets' close paths
   still history.back() onto them. */
import { S } from './state';
import { HOME_OG_TITLE, slug, schoolOgTitle, schoolPath, schoolTitle } from './helpers';
import { t } from './i18n';
import { findPlaces } from './places';
import { foldName } from './search';
import type { School } from './types';

// the county's own short name wins outright; the register's full name and a
// merged-away name are fallbacks, never able to shadow another school's name
function pick(inFylke: School[], match: (x: string) => boolean): School | null {
  return inFylke.find(x => match(x.name))
      // nsr_name also holds the geocoder's provenance sentinels "(manual)" and
      // "(stedsnavn)"; those are not names and must not open a school
      || inFylke.find(x => { const a = x.nsr_name || ''; return !!a && a[0] !== '(' && match(a); })
      || inFylke.find(x => (x.merged_from || []).some(match))
      || null;
}
export function schoolByName(fylke: string, name: string): School | null {
  // a pasted link may carry stray spaces or decomposed å/ø from another app
  const key = name.trim().normalize('NFC').toLowerCase();
  const inFylke = (S.DATA?.schools || []).filter(x => x.fylke === fylke);
  return pick(inFylke, x => x.toLowerCase() === key);
}
export function schoolBySlug(fylkeSlug: string, nameSlug: string): School | null {
  const inFylke = (S.DATA?.schools || []).filter(x => slug(x.fylke) === fylkeSlug);
  return pick(inFylke, x => slug(x) === nameSlug);
}
export function pathSegments(pathname = location.pathname): [string, string] | null {
  // Vercel's cleanUrls serves /fylke/skole/ too: the page arrived with its sheet
  // pre-drawn, the app found no school in the address, and the ✕ did nothing
  const m = /^\/([^/]+)\/([^/]+)\/?$/.exec(pathname);
  return m ? [m[1], m[2]] : null;
}
export function queryParts(search = location.search): Record<string, string> {
  const out: Record<string, string> = {};
  new URLSearchParams(search).forEach((v, k) => { out[k] = v; });
  return out;
}
export function schoolFromUrl(): School | null {
  const seg = pathSegments();
  return seg ? schoolBySlug(seg[0], seg[1]) : null;
}
export function buildUrl(s: School | null): string {
  const q = new URLSearchParams();
  if (S.mapFylke !== 'all') q.set('f', S.mapFylke);
  if (S.mapCat !== 'all') q.set('c', S.mapCat);
  if (S.allLevels) q.set('l', 'all');
  if (!s && S.view === 'list') {
    q.set('v', 'list');
    if (S.listMode === 'areas') q.set('r', 'areas');
    const { key, dir } = S.listSort, usual = usualSort(), own = S.near && S.near.kind !== 'me' ? S.near.name : '';
    if ((key !== usual.key || dir !== usual.dir) && (key !== 'dist' || own)) q.set('o', (dir < 0 ? '-' : '') + key);
    if (own) q.set('n', own);
  }
  const qs = q.toString();
  // a private school has no prerendered page: its sheet opens over the map's own address
  return (s && !s.priv ? schoolPath(s) : '/') + (qs ? '?' + qs : '');
}
/** The order the list opens in: by distance from a place, programme areas by the chance, schools by the threshold. */
export const usualSort = () => S.near ? { key: 'dist', dir: 1 } : { key: S.listMode === 'areas' && S.myPoints !== null ? 'chance' : 'value', dir: -1 };
const SORTS = ['name', 'dist', 'value', 'delta', 'fc', 'chance'];
/** The list as the address says it stands, at boot; false where it names no list. An
    order whose column is not there (the chance, with no average entered) is left to
    renderListView(). */
export function readListUrl(): boolean {
  const p = queryParts();
  if (p.v !== 'list') return false;
  S.listMode = p.r === 'areas' ? 'areas' : 'schools';
  const at = p.n ? findPlaces(p.n, 1)[0] : null;
  S.near = at && foldName(at.name) === foldName(p.n) ? { name: at.name, kind: at.kind, lat: at.lat, lon: at.lon } : null;
  const [, down, key] = /^(-?)(\w+)$/.exec(p.o || '') || [];
  S.listSort = SORTS.includes(key) ? { key, dir: down ? -1 : 1 } : usualSort();
  return true;
}
export const schoolUrl = (s: School) => buildUrl(s);
// The tab says what the sheet says: a school's own title while its sheet is
// open — the very string the build prerendered into that page's <title> — and
// the app's own title, in the reader's language, once nothing is open.
// openSide's first push writes it too: that branch pushes the address itself
// and never reaches setUrlSchool.
export const docTitle = (s: School | null) => s ? schoolTitle(s) : t('pageTitle');
// Chrome on Android shares the canonical, not the address bar, and the head was
// written once by the build: a school opened from the map went out as the home
// page, and a school's page closed to the map kept naming the school. The
// 404 page names no canonical and keeps none.
export function setDocHead(s: School | null) {
  document.title = docTitle(s);
  const link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) return;
  const url = new URL(s && !s.priv ? schoolPath(s) : '/', link.href).href;
  link.href = url;
  document.querySelector('meta[property="og:url"]')?.setAttribute('content', url);
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', s && !s.priv ? schoolOgTitle(s) : HOME_OG_TITLE);
}
export function setUrlSchool(s: School | null) {
  setDocHead(s);
  try { history.replaceState(history.state, '', buildUrl(s)); } catch (e) {}
}
// A filter change is a place you can come back to, so it gets its own history
// entry rather than editing the current one — except while a sheet is open:
// an open sheet is ONE entry (see openSide), and a filter changed inside it
// rewrites that entry, or the ✕'s back() would land on the sheet's own entry.
export function syncUrl(push?: boolean) {
  try {
    const h = buildUrl(S.current);
    if (h === location.pathname + location.search) return;
    const st = history.state || {};
    if (push && !st.pkSide && !st.pkSheet) history.pushState(history.state, '', h);
    else history.replaceState(history.state, '', h);
  } catch (e) {}
}
const safe = (v: string) => { try { return decodeURIComponent(v); } catch (e) { return v; } };
// The fragment form (#s=Fylke/Skole&f=&c=&l=) and the query form (?s=…, what
// the mailed county links carry because Gmail's redirect drops a fragment)
// both become path + query, in place, before the filters are read. Returns
// the school name a link asked for when no school answers to it, else ''.
export function adoptLegacyUrl(): string {
  const hash = (location.hash || '').replace(/^#/, '');
  const fromHash: Record<string, string> = {};
  if (hash) hash.split('&').forEach(kv => { const i = kv.indexOf('='); if (i > 0) fromHash[kv.slice(0, i)] = kv.slice(i + 1); });
  const q = new URLSearchParams(location.search);
  const legacy = ['s', 'f', 'c', 'l'].some(k => k in fromHash) || q.has('s');
  if (!legacy) return '';
  const sRaw = 's' in fromHash ? safe(fromHash.s) : (q.get('s') || '');
  const m = /^([^/]+)\/(.+)$/.exec(sRaw);
  const fy = m ? m[1] : '', name = m ? m[2] : '';
  const pickKey = (k: string) => (k in fromHash ? safe(fromHash[k]) : q.get(k)) || '';
  const nq = new URLSearchParams();
  for (const k of ['f', 'c', 'l']) { const v = pickKey(k); if (v) nq.set(k, v); }
  const school = fy ? schoolByName(fy, name) : null;
  const qs = nq.toString();
  const keepPath = !sRaw && pathSegments() ? location.pathname : '/';
  const target = (school ? schoolPath(school) : keepPath) + (qs ? '?' + qs : '');
  try { history.replaceState(history.state, '', target); } catch (e) {}
  return sRaw && !school ? name.trim() : '';
}
// The 404 page keeps the address it was asked for; the toast names it in words.
export function unresolvedFromPath(): string {
  const seg = pathSegments();
  return seg ? safe(seg[1]).replace(/-+/g, ' ') : safe(location.pathname).replace(/^\/|\/$/g, '');
}
// An address that differs from a real page only in its spelling: /Akershus/Asker,
// /trøndelag, a capital from a phone's keyboard. Returns that page, or ''.
export function respelledPath(): string {
  const seg = pathSegments();
  const county = (v: string) => { const f = slug(safe(v)); return (S.DATA?.counties || []).some(c => slug(c.fylke) === f) ? '/' + f : ''; };
  if (!seg) return county(location.pathname);
  const s = schoolBySlug(slug(safe(seg[0])), slug(safe(seg[1])));
  if (s) return schoolPath(s);
  const f = seg[0].toLowerCase() === 'en' ? county(seg[1]) : '';   // a county's English page
  return f && '/en' + f;
}
