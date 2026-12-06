#!/usr/bin/env python3
"""Crawl the websites of the private upper-secondary schools in private-vgs.csv
and keep what bears on admission and programmes.

Stdlib only. Meant to run on a machine with open internet (most school sites
are outside the cloud allowlist).

    python3 docs/research/private-schools/scrape.py --out ~/poengkart-private-raw
    python3 docs/research/private-schools/scrape.py --out DIR --only 974117797,913279727

For each school it writes DIR/<orgnr>/:
    pages.jsonl   one line per fetched page: url, depth, title, text (HTML -> text)
    pdf/*.pdf     PDFs whose link text or URL looks like admission/rules/programmes
    meta.json     start url, final url, counts, errors
and DIR/summary.jsonl with one line per school. Re-running skips schools that
already have a meta.json (use --force to redo).
"""
import argparse, csv, html, json, os, re, sys, time, urllib.parse, urllib.request
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.abspath(__file__))
CSV = os.path.join(HERE, 'private-vgs.csv')
UA = {'User-Agent': 'Mozilla/5.0 (compatible; poengkart-research/1.0)',
      'Accept-Language': 'nb-NO,nb;q=0.9,no;q=0.8,en;q=0.5'}

# links worth following, best first
PRIORITY = [
    re.compile(r'inntak|opptak|admission', re.I),
    re.compile(r's[øo]knad|s[øo]k(e|ja|je)?[-_ ]?(om|her|skoleplass|plass)|apply|ny[-_ ]?elev|for[-_ ]?s[øo]kere', re.I),
    re.compile(r'poeng|karakter|venteliste|frist|vigo', re.I),
    re.compile(r'utdanningsprogram|linje|studiespes|tilbud|program|fag|vg1|vg2|vg3|idrett|musikk|yrkesfag', re.I),
    re.compile(r'om[-_ ]?skolen|om[-_ ]?oss|kontakt', re.I),
]
SKIP = re.compile(r'\.(jpe?g|png|gif|svg|webp|mp4|mov|zip|docx?|xlsx?|pptx?|ics)(\?|$)|'
                  r'/(wp-login|feed|tag|author|kalender|calendar|nyheter/page)/|'
                  r'mailto:|tel:|javascript:|facebook\.|instagram\.|youtube\.|linkedin\.|twitter\.|x\.com', re.I)
PDF_WANT = re.compile(r'inntak|opptak|reglement|s[øo]k|poeng|karakter|tilbud|program|brosjyre|fag', re.I)


class Page(HTMLParser):
    BLOCK = {'p', 'div', 'li', 'tr', 'br', 'h1', 'h2', 'h3', 'h4', 'h5', 'section', 'article', 'td', 'th'}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links, self.parts, self.title = [], [], ''
        self._a, self._skip, self._t = None, 0, False

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style', 'noscript', 'svg'):
            self._skip += 1
        elif tag == 'title':
            self._t = True
        elif tag == 'a':
            self._a = [dict(attrs).get('href'), '']
        if tag in self.BLOCK:
            self.parts.append('\n')

    def handle_endtag(self, tag):
        if tag in ('script', 'style', 'noscript', 'svg'):
            self._skip = max(0, self._skip - 1)
        elif tag == 'title':
            self._t = False
        elif tag == 'a' and self._a:
            self.links.append(tuple(self._a))
            self._a = None
        if tag in self.BLOCK:
            self.parts.append('\n')

    def handle_data(self, d):
        if self._t:
            self.title += d
        if self._skip:
            return
        self.parts.append(d)
        if self._a:
            self._a[1] += d

    def text(self):
        t = ''.join(self.parts).replace('\xa0', ' ')
        t = re.sub(r'[ \t]+', ' ', t)
        return re.sub(r'\n\s*\n+', '\n', t).strip()


def site_key(host):
    parts = host.lower().split('.')
    if parts[-2:] == ['vgs', 'no'] and len(parts) >= 3:      # x.vgs.no is one school
        return '.'.join(parts[-3:])
    return '.'.join(parts[-2:])


def fetch(url, timeout=25):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        ctype = r.headers.get('Content-Type', '')
        data = r.read(15_000_000)
        return r.geturl(), ctype, data


def score(url, text):
    s = (text or '') + ' ' + urllib.parse.unquote(url)
    for i, rx in enumerate(PRIORITY):
        if rx.search(s):
            return i
    return len(PRIORITY)


def crawl(start, outdir, max_pages, delay):
    os.makedirs(os.path.join(outdir, 'pdf'), exist_ok=True)
    start = start if re.match(r'https?://', start) else 'https://' + start
    meta = {'start': start, 'pages': 0, 'pdfs': 0, 'errors': []}
    try:
        final, ctype, data = fetch(start)
    except Exception as e:
        try:                                   # some sites only answer on http
            final, ctype, data = fetch(start.replace('https://', 'http://', 1))
        except Exception as e2:
            meta['errors'].append(f'start: {e} / {e2}'[:300])
            return meta
    meta['final'] = final
    key = site_key(urllib.parse.urlparse(final).netloc)
    seen, queue = set(), [(0, 0, final, data, ctype)]   # (score, depth, url, prefetched data, ctype)
    out = open(os.path.join(outdir, 'pages.jsonl'), 'w', encoding='utf-8')
    queued = {final}
    while queue and meta['pages'] < max_pages:
        queue.sort(key=lambda x: (x[0], x[1]))
        sc, depth, url, data, ctype = queue.pop(0)
        if url in seen:
            continue
        seen.add(url)
        if data is None:
            time.sleep(delay)
            try:
                url2, ctype, data = fetch(url)
            except Exception as e:
                meta['errors'].append(f'{url}: {e}'[:300])
                continue
        if 'pdf' in ctype.lower() or url.lower().split('?')[0].endswith('.pdf'):
            name = re.sub(r'[^\w.-]+', '_', urllib.parse.unquote(url.split('/')[-1].split('?')[0]))[-120:] or 'file.pdf'
            if not name.lower().endswith('.pdf'):
                name += '.pdf'
            with open(os.path.join(outdir, 'pdf', name), 'wb') as f:
                f.write(data)
            out.write(json.dumps({'url': url, 'depth': depth, 'pdf': name}, ensure_ascii=False) + '\n')
            meta['pdfs'] += 1
            continue
        if 'html' not in ctype.lower():
            continue
        p = Page()
        try:
            p.feed(data.decode('utf-8', 'replace'))
        except Exception as e:
            meta['errors'].append(f'parse {url}: {e}'[:300])
            continue
        out.write(json.dumps({'url': url, 'depth': depth, 'title': p.title.strip(),
                              'text': p.text()[:60000]}, ensure_ascii=False) + '\n')
        out.flush()
        meta['pages'] += 1
        for href, txt in p.links:
            if not href or SKIP.search(href):
                continue
            u = urllib.parse.urljoin(url, href).split('#')[0]
            pu = urllib.parse.urlparse(u)
            if pu.scheme not in ('http', 'https') or site_key(pu.netloc) != key or u in queued:
                continue
            s = score(u, txt)
            is_pdf = u.lower().split('?')[0].endswith('.pdf')
            if is_pdf and not PDF_WANT.search((txt or '') + ' ' + urllib.parse.unquote(u)):
                continue
            if s >= len(PRIORITY) and depth >= 1:     # off-topic links only from the front page
                continue
            queued.add(u)
            queue.append((s, depth + 1, u, None, ''))
    out.close()
    return meta


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True)
    ap.add_argument('--only', help='comma-separated orgnr')
    ap.add_argument('--max-pages', type=int, default=40)
    ap.add_argument('--delay', type=float, default=0.6)
    ap.add_argument('--force', action='store_true')
    a = ap.parse_args()
    out = os.path.expanduser(a.out)
    os.makedirs(out, exist_ok=True)
    only = set(a.only.split(',')) if a.only else None
    rows = [r for r in csv.DictReader(open(CSV, encoding='utf-8'))
            if r['in_scope'] == '1' and (not only or r['orgnr'] in only)]
    summ = open(os.path.join(out, 'summary.jsonl'), 'a', encoding='utf-8')
    for i, r in enumerate(rows, 1):
        d = os.path.join(out, r['orgnr'])
        if os.path.exists(os.path.join(d, 'meta.json')) and not a.force:
            continue
        os.makedirs(d, exist_ok=True)
        if not r['url']:
            meta = {'start': None, 'errors': ['no url in NSR']}
        else:
            meta = crawl(r['url'], d, a.max_pages, a.delay)
        meta.update(orgnr=r['orgnr'], name=r['name'])
        json.dump(meta, open(os.path.join(d, 'meta.json'), 'w'), ensure_ascii=False, indent=1)
        summ.write(json.dumps(meta, ensure_ascii=False) + '\n')
        summ.flush()
        print(f"[{i}/{len(rows)}] {r['name'][:45]:45} pages={meta.get('pages', 0)} pdfs={meta.get('pdfs', 0)}"
              f"{' ERR' if meta['errors'] else ''}", flush=True)


if __name__ == '__main__':
    main()
