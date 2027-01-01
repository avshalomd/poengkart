import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

/* Every page as it was built, read as text: no browser, all of them in a second
   or two. What shipped and was found by a reader or a search engine: a title
   twice, a link to a page that is not there, «undefined» in a sentence. */
const dist = path.resolve('web/dist');
const { images, redirects, rewrites = [] } = JSON.parse(readFileSync('vercel.json', 'utf8'));
const answered = [...redirects, ...rewrites].filter((r: any) => !r.has).map((r: any) => r.source);

const plain = (s: string) => s.replace(/&amp;/g, '&').replace(/&#38;/g, '&').replace(/&quot;/g, '"');
const hostAllowed = (host: string) => images.remotePatterns.some(({ hostname: h }: { hostname: string }) => h.startsWith('**.') ? host.endsWith(h.slice(2)) : host === h);

test('every built page is whole', () => {
  const files = new Set(readdirSync(dist, { recursive: true }).map(f => String(f).split(path.sep).join('/')).filter(f => !statSync(path.join(dist, f)).isDirectory()));
  const pages = [...files].filter(f => f.endsWith('.html'));
  expect(pages.length, 'web/dist has no pages: npm run build').toBeGreaterThan(100);
  const wrong = new Map<string, string[]>();
  for (const f of pages) {
    const say = (what: string) => wrong.set(what, [...wrong.get(what) ?? [], f]);
    const html = readFileSync(path.join(dist, f), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const live = html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/g, ' ');
    const head = live.slice(0, live.indexOf('</head>')), body = live.slice(live.indexOf('</head>'));
    // the report is prose about statistics and may say «undefined»
    const read = [body.replace(/<[^>]+>/g, ' '), ...[...live.matchAll(/\s(?:alt|title|aria-label|content|placeholder)="([^"]*)"/g)].map(m => m[1])].join(' ');
    const leak = /\bundefined\b|\bNaN\b|\[object /.exec(read);
    if (leak && f !== 'report.html') say(`«${read.slice(Math.max(0, leak.index - 30), leak.index + 20).replace(/\s+/g, ' ')}»`);

    for (const [what, where, re] of [['title', head, /<title>[^<]{5,}<\/title>/g], ['h1', body, /<h1\b/g], ['description', head, /<meta name="description" content="[^"]{20,}"/g], ['language', head, /<html[^>]* lang="/g]] as const) {
      const n = (where.match(re) ?? []).length;
      if (n !== 1) say(`${n} of: ${what}`);
    }
    const ids = [...live.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
    for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) say(`two parts called #${id}`);

    for (const [attr, , raw] of live.matchAll(/\s(href|src|srcset|content)="([^"]*)"/g)) {
      // a link with no slash in front is counted from the page it stands on; of a content="…" only an address is one
      if (/^(#|data:|mailto:|tel:)/.test(raw) || /\scontent=/.test(attr) && !/^(\/|https:\/\/poengkart\.no)/.test(raw)) continue;
      const url = new URL(plain(raw).trim().split(' ')[0], 'https://poengkart.no/' + f.replace(/(index)?\.html$/, ''));
      if (url.hostname !== 'poengkart.no') continue;
      const at = decodeURIComponent(url.pathname).slice(1);
      if (at.startsWith('_vercel/image')) {
        const src = url.searchParams.get('url') ?? '';
        if (/^https?:/.test(src) && !hostAllowed(new URL(src).hostname)) say(`a picture from ${new URL(src).hostname}, which vercel.json does not let through`);
      } else if (at && !at.startsWith('_vercel/') && !at.startsWith('api/') && !files.has(at) && !files.has(at + '.html') && !files.has(at + '/index.html') && !answered.includes('/' + at)) say(`a link to /${at}, which is not there`);
    }
  }
  expect([...wrong].map(([what, where]) => `${what} (${where.length} pages, first ${where[0]})`)).toEqual([]);
});
