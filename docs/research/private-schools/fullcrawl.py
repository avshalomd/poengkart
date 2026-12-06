#!/usr/bin/env python3
"""Full crawl of the private-school sites, then a grep for admission figures.

    python3 fullcrawl.py crawl [--host h ...] [--workers 6]   # fetch + cache (re-runnable, never re-fetches)
    python3 fullcrawl.py grep  [--csv fullcrawl-hits.csv]      # grep the cache, write hits + stats

Cache: ~/poengkart-private-raw/full/<host>/ with manifest.jsonl (url, status, file, fetched).
Discovery: robots.txt Sitemap lines, /sitemap.xml, /sitemap_index.xml, /wp-sitemap.xml, the
WordPress REST API (posts, pages), then in-site links, admission-like and news URLs first.
Rules: robots.txt for '*', 1.5 s between requests to one host, at most 6 hosts at once, honest
User-Agent, 403/bot wall = recorded and the host skipped. Fetching is done by curl (Python's
urllib fails TLS on some of these hosts). Scanned PDFs (no text layer) are OCR'd only if
tesseract/ocrmypdf is installed; otherwise they are listed in crawl-stats.json.
"""
import argparse, csv, hashlib, html, json, os, re, shutil, subprocess, sys, threading, time
import urllib.parse, urllib.robotparser
from concurrent.futures import ThreadPoolExecutor
from collections import deque

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import wayback as W  # hosts(), NEAR, COUNTS, text_of()

UA = 'school-admission-research/1.0'
OUT = os.path.expanduser('~/poengkart-private-raw/full')
DELAY = 1.5
CHAINS = {'akademiet.no', 'ntg.no', 'wang.no'}
CAP_PAGES, CAP_PDFS = 1500, 300
CAP_PAGES_CHAIN, CAP_PDFS_CHAIN = 3000, 600
HOST_PATH = W.HOST_PATH  # large organisations: only paths that name the school
PRIO = re.compile(W.ADMISSION.pattern + '|' + W.NEWS.pattern, re.I)
SKIP = re.compile(r'\.(css|js|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|eot|mp4|mov|mp3|zip|xml|json|'
                  r'docx?|xlsx?|pptx?)(\?|$)|/wp-json/|/feed/?$|/tag/|/author/|/wp-admin|/wp-login|'
                  r'/cart|/kasse|/login|/logg-inn|/comments/|/embed/?$|xmlrpc', re.I)
BOT = re.compile(r'just a moment|attention required|wordfence|access (limited|denied)|captcha|'
                 r'cf-browser-verification|request blocked|bot detection', re.I)

_rate_lock = threading.Lock()
_last = {}


def throttle(netloc, delay):
    with _rate_lock:
        now = time.time()
        wait = _last.get(netloc, 0) + delay - now
        _last[netloc] = max(now, _last.get(netloc, 0) + delay)
    if wait > 0:
        time.sleep(wait)


def canon(host):
    h = host.lower().split(':')[0]
    return h[4:] if h.startswith('www.') else h


def norm(u):
    p = urllib.parse.urlsplit(u)
    return canon(p.netloc) + (p.path.rstrip('/') or '/') + ('?' + p.query if p.query else '')


class Site:
    def __init__(self, host, orgnrs):
        self.host, self.orgnrs = host, sorted(orgnrs)
        self.dir = os.path.join(OUT, host)
        os.makedirs(self.dir, exist_ok=True)
        chain = host in CHAINS
        self.cap_pages = CAP_PAGES_CHAIN if chain else CAP_PAGES
        self.cap_pdfs = CAP_PDFS_CHAIN if chain else CAP_PDFS
        self.man = {}  # url -> record
        mp = os.path.join(self.dir, 'manifest.jsonl')
        if os.path.exists(mp):
            for line in open(mp):
                try:
                    r = json.loads(line)
                    self.man[r['url']] = r
                except Exception:
                    pass
        self.mf = open(mp, 'a')
        self.insite = {host}
        self.rp = None
        self.status = 'ok'
        self.notes = []
        self.consec_403 = 0
        self.nfetch = 0
        self.robots_disallowed = 0

    # ---- fetching
    def curl(self, url):
        path = os.path.join(self.dir, 'files', hashlib.sha1(url.encode()).hexdigest()[:16])
        os.makedirs(os.path.dirname(path), exist_ok=True)
        cmd = ['curl', '-sS', '-L', '--max-redirs', '6', '--connect-timeout', '20', '--max-time', '120',
               '--max-filesize', str(60 * 1024 * 1024), '-A', UA, '-o', path, '-D', path + '.hdr',
               '-w', '%{http_code}|%{content_type}|%{url_effective}', url]
        try:
            r = subprocess.run(cmd, capture_output=True, timeout=150)
            out = r.stdout.decode('utf-8', 'replace').split('|', 2)
            status = int(out[0]) if out[0].isdigit() else 0
            ctype = out[1] if len(out) > 1 else ''
            final = out[2] if len(out) > 2 else url
            err = r.stderr.decode('utf-8', 'replace').strip()[:200] if r.returncode else ''
        except Exception as e:
            status, ctype, final, err = 0, '', url, str(e)[:200]
        if os.path.exists(path + '.hdr'):
            os.remove(path + '.hdr')
        return status, ctype, final, err, path

    def fetch(self, url, force_host_delay=True):
        """Cached fetch. Returns record {url,status,ctype,file,final,fetched}."""
        if url in self.man:
            return self.man[url]
        p = urllib.parse.urlsplit(url)
        if self.rp is not None and not self.rp.can_fetch('*', url):
            self.robots_disallowed += 1
            rec = {'url': url, 'status': -1, 'ctype': '', 'file': None, 'final': url,
                   'fetched': time.strftime('%Y-%m-%d'), 'err': 'robots'}
        else:
            throttle(p.netloc.lower(), self.delay)
            status, ctype, final, err, path = self.curl(url)
            self.nfetch += 1
            if status == 429 or status == 503:
                time.sleep(30)
                throttle(p.netloc.lower(), self.delay)
                status, ctype, final, err, path = self.curl(url)
            ok = status == 200 and os.path.exists(path)
            rec = {'url': url, 'status': status, 'ctype': ctype, 'file': None, 'final': final,
                   'fetched': time.strftime('%Y-%m-%d'), 'err': err}
            if ok:
                ext = '.pdf' if 'pdf' in ctype.lower() or p.path.lower().endswith('.pdf') else (
                    '.json' if 'json' in ctype.lower() else ('.xml' if 'xml' in ctype.lower() else '.html'))
                os.replace(path, path + ext)
                rec['file'] = os.path.relpath(path + ext, self.dir)
            elif os.path.exists(path):
                os.remove(path)
            if status in (401, 403, 429):
                self.consec_403 += 1
            elif status:
                self.consec_403 = 0
        self.man[url] = rec
        self.mf.write(json.dumps(rec) + '\n')
        self.mf.flush()
        return rec

    def body(self, rec):
        if not rec.get('file'):
            return b''
        return open(os.path.join(self.dir, rec['file']), 'rb').read()

    def text(self, rec):
        return self.body(rec).decode('utf-8', 'replace')

    # ---- crawl
    def accept(self, url):
        p = urllib.parse.urlsplit(url)
        if p.scheme not in ('http', 'https') or canon(p.netloc) not in self.insite:
            return None
        if p.query and not re.fullmatch(r'(p|page_id|id)=\d+', p.query):
            return None
        path = urllib.parse.unquote(p.path)
        if SKIP.search(path) and not path.lower().endswith('.pdf'):
            return None
        m = re.search(r'/page/(\d+)', path)
        if m and int(m.group(1)) > 40:
            return None
        if self.host in HOST_PATH and not HOST_PATH[self.host].search(path) and path.strip('/'):
            return None
        return urllib.parse.urlunsplit((p.scheme, p.netloc.lower(), p.path, p.query, ''))

    def run(self):
        self.delay = DELAY
        base = None
        home = None
        for cand in ('https://%s/' % self.host, 'https://www.%s/' % self.host, 'http://%s/' % self.host):
            rec = self.fetch(cand)
            if rec['status'] == 200:
                home, base = rec, cand
                break
            last = rec
        if home is None:
            st = last['status']
            self.status = 'blocked (HTTP %s)' % st if st in (401, 403, 429) else 'unreachable (%s %s)' % (
                st, last.get('err', ''))
            return self.finish()
        fin = urllib.parse.urlsplit(home['final'])
        self.insite.add(canon(fin.netloc))
        if BOT.search(self.text(home)[:20000]) and len(self.body(home)) < 20000:
            self.status = 'blocked (bot wall on front page)'
            return self.finish()
        # robots
        self.rp = None
        rb = urllib.robotparser.RobotFileParser()
        rr = self.fetch(urllib.parse.urljoin(home['final'], '/robots.txt'))
        sitemaps = []
        if rr['status'] == 200:
            txt = self.text(rr)
            if '<html' not in txt[:500].lower():
                rb.parse(txt.splitlines())
                self.rp = rb
                sitemaps = [s.strip() for s in re.findall(r'(?im)^\s*sitemap:\s*(\S+)', txt)]
                cd = rb.crawl_delay('*')
                if cd:
                    self.delay = min(max(DELAY, float(cd)), 10)
        root = '%s://%s' % (fin.scheme, fin.netloc)
        q_hi, q_lo = deque(), deque()
        queued = set()
        n_html = n_pdf = 0

        def push(u, hi=False):
            c = self.accept(u)
            if not c:
                return
            k = norm(c)
            if k in queued:
                return
            queued.add(k)
            path = urllib.parse.unquote(urllib.parse.urlsplit(c).path)
            (q_hi if hi or PRIO.search(path) or path.strip('/') == '' else q_lo).append(c)

        # sitemaps
        todo_sm = deque(sitemaps + [root + p for p in ('/sitemap.xml', '/sitemap_index.xml', '/wp-sitemap.xml')])
        seen_sm, sm_n = set(), 0
        sm_urls = 0
        while todo_sm and sm_n < 60:
            sm = todo_sm.popleft()
            if sm in seen_sm:
                continue
            seen_sm.add(sm)
            rec = self.fetch(sm)
            sm_n += 1
            if rec['status'] != 200:
                continue
            txt = self.text(rec)
            if '<loc' not in txt:
                continue
            for loc in re.findall(r'<loc>\s*(?:<!\[CDATA\[)?\s*([^<\s\]]+)', txt):
                loc = html.unescape(loc)
                if re.search(r'\.xml(\.gz)?(\?|$)', loc) or re.search(r'sitemap', loc, re.I) and '<sitemapindex' in txt:
                    if canon(urllib.parse.urlsplit(loc).netloc) in self.insite:
                        todo_sm.append(loc)
                else:
                    sm_urls += 1
                    push(loc)
        self.notes.append('sitemap urls %d' % sm_urls)
        # WordPress REST
        wp = 0
        for kind in ('posts', 'pages'):
            for pg in range(1, 41):
                u = '%s/wp-json/wp/v2/%s?per_page=100&page=%d' % (root, kind, pg)
                rec = self.fetch(u)
                if rec['status'] != 200:
                    break
                try:
                    arr = json.loads(self.body(rec).decode('utf-8', 'replace'))
                except Exception:
                    break
                if not isinstance(arr, list) or not arr:
                    break
                wp += len(arr)
                for it in arr:
                    if isinstance(it, dict) and it.get('link'):
                        push(it['link'], hi=True)
                if len(arr) < 100:
                    break
        if wp:
            self.notes.append('wp-rest items %d' % wp)
        push(home['final'], hi=True)

        # breadth-first
        while (q_hi or q_lo) and self.consec_403 < 6:
            u = (q_hi or q_lo).popleft()
            is_pdf = urllib.parse.urlsplit(u).path.lower().endswith('.pdf')
            if is_pdf and n_pdf >= self.cap_pdfs or not is_pdf and n_html >= self.cap_pages:
                continue
            rec = self.fetch(u)
            if rec['status'] != 200:
                continue
            ct = rec['ctype'].lower()
            if is_pdf or 'pdf' in ct:
                n_pdf += 1
                continue
            if 'html' not in ct and 'xml' not in ct:
                continue
            n_html += 1
            t = self.text(rec)
            for h in re.findall(r'''(?i)\bhref\s*=\s*["']([^"'#]+)''', t):
                h = html.unescape(h.strip())
                if h.startswith(('mailto:', 'tel:', 'javascript:', 'data:')):
                    continue
                push(urllib.parse.urljoin(rec['final'], h))
        if self.consec_403 >= 6:
            self.status = 'blocked mid-crawl (repeated 401/403/429)'
        elif q_hi or q_lo:
            self.status = 'ok (cap reached)' if True else 'ok'
        self.notes.append('robots-disallowed %d' % self.robots_disallowed)
        return self.finish()

    def finish(self):
        pages = sum(1 for r in self.man.values() if r['status'] == 200 and r['file'] and not r['file'].endswith('.pdf'))
        pdfs = sum(1 for r in self.man.values() if r['status'] == 200 and (r['file'] or '').endswith('.pdf'))
        st = {'host': self.host, 'orgnrs': self.orgnrs, 'pages': pages, 'pdfs': pdfs, 'status': self.status,
              'fetched_now': self.nfetch, 'notes': self.notes}
        json.dump(st, open(os.path.join(self.dir, 'crawl.json'), 'w'))
        return st


def cmd_crawl(a):
    hs = W.hosts()
    todo = [h for h in sorted(hs) if not a.host or h in a.host]
    # biggest chains first so they do not finish last
    todo.sort(key=lambda h: (h not in CHAINS, h))
    log = open(os.path.expanduser('~/poengkart-private-raw/agents2/work-crawl/crawl.log'), 'a')

    def work(h):
        try:
            st = Site(h, hs[h]).run()
        except Exception as e:
            st = {'host': h, 'status': 'error: %s' % e}
        log.write(json.dumps(st, ensure_ascii=False) + '\n')
        log.flush()
        return st
    with ThreadPoolExecutor(a.workers) as ex:
        for st in ex.map(work, todo):
            print(st['host'], st.get('pages'), st.get('pdfs'), st['status'], flush=True)


# ------------------------------------------------------------------ grep
NUM = W.NUM
EXTRA = [
    ('points', re.compile(r'(?:du|man|elever?|søkere?)\s+(?:trengte|trengde|trong|trengs|måtte ha|må ha)\s+(?:minst\s+|over\s+|ca\.?\s+)?' + NUM + r'[^.\n]{0,100}', re.I)),
    ('points', re.compile(r'(?:måtte ha|trengte|trong)\s+(?:minst\s+|over\s+)?' + NUM + r'[^.\n]{0,80}', re.I)),
    ('points', re.compile(r'(?:l[åa]gaste|l[åa]gest[ea]|laveste|lavaste|nedre grense|laveste inntak\w*|siste (?:elev|søker)\w*)[^.!?\n]{0,120}?' + NUM, re.I)),
    ('points', re.compile(r'(?:alle|samtlige)\s+(?:søkere?\s+|søkjarar\s+|elever\s+)?med\s+(?:over|minst|høyere enn|høgare enn|snitt\s+(?:over|på)|karakter\w*\s+(?:over|på))\s*' + NUM + r'[^.\n]{0,80}', re.I)),
    ('points', re.compile(r'(?:kom inn|kome inn|fikk plass|ble tatt opp|vart tatt opp|slapp inn)[^.!?\n]{0,60}?(?:med|på|over|under)\s+' + NUM + r'[^.\n]{0,60}', re.I)),
    ('points', re.compile(r'(?:snitt|karaktersnitt|gjennomsnitt|poeng(?:grense|sum)?)\w*\s+(?:var|ble|vart|på|er|:)\s*(?:ca\.?\s*|omtrent\s*)?' + NUM, re.I)),
    ('applicants', re.compile(r'(?<!\d)\d{1,4}\s+(?:søk[ej]ar\w*|søkere)\s+(?:til|på|om|mot)\s+(?:de\s+|dei\s+)?(?:\w+\s+){0,3}?(?<!\d)\d{1,4}\s+(?:elev)?(?:plass\w*|studieplass\w*)[^.\n]{0,60}', re.I)),
    ('applicants', re.compile(r'(?<!\d)\d{1,4}\s+(?:elev)?(?:plass\w*)[^.\n]{0,40}?(?<!\d)\d{1,4}\s+(?:søk[ej]ar\w*|søkere|søknad\w*)[^.\n]{0,60}', re.I)),
    ('applicants', re.compile(r'(?:rekord\w*\s+)?(?:søkertall|søkjartal)\w*[^.\n]{0,100}?(?<!\d)\d{2,4}(?!\d)[^.\n]{0,60}', re.I)),
    ('applicants', re.compile(r'(?<!\d)\d{1,4}\s+(?:førstevalg|1\.?\s*valg|førsteprioritet\w*)[^.\n]{0,80}|(?:førstevalg|førsteprioritet)\w*[^.\n]{0,40}?(?<!\d)\d{2,4}(?!\d)[^.\n]{0,40}', re.I)),
    ('waitlist', re.compile(r'(?:venteliste|ventelista|ventelistan)\w*\s+(?:på|med|av|er|var|hadde|inneholder|består)?\s*(?:[^.\n]{0,30}?)(?<!\d)\d{1,4}(?!\d)[^.\n]{0,60}', re.I)),
    ('waitlist', re.compile(r'(?<!\d)\d{1,4}\s+(?:elever|søkere|søkjarar)?\s*(?:på|står på|stod på|sto på|i)\s+venteliste\w*[^.\n]{0,50}', re.I)),
    ('places', re.compile(r'(?<!\d)\d{1,3}\s+(?:ledige\s+|nye\s+)?(?:elev|studie|inntaks)?plass\w*(?:\s+(?:på|til|i|ved|for)\s+[^.\n]{1,60})?', re.I)),
    ('places', re.compile(r'(?:inntak|opptak|kapasitet|rammen|ramme)\w*\s+(?:er|på|var|er satt til|:)\s*(?<!\d)\d{2,3}(?!\d)\s*(?:elever|plasser|elevplasser)[^.\n]{0,60}', re.I)),
    ('pupils', re.compile(r'(?<!\d)\d{2,4}\s+elever\s+(?:på|i|ved|går|fordelt)\s+[^.\n]{0,80}', re.I)),
]
NOISE = re.compile(r'kr\.?\s*\d|\d\s*kr\b|nok\b|\bkroner|prosent|%|telefon|tlf|\bmobil|org\.?\s*nr|'
                   r'\b(?:19|20)\d\d\s*[-–/]\s*(?:19|20)?\d\d\b.*(?:skoleår)|\d{1,2}\.\s*(?:januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember)', re.I)
KEEP_WORDS = re.compile(r'poeng|snitt|karakter|søk|plass|venteliste|førstevalg|kom inn|opptak|inntak|elever', re.I)


def json_text(path):
    try:
        d = json.load(open(path, encoding='utf-8', errors='replace'))
    except Exception:
        return ''
    out = []

    def walk(x):
        if isinstance(x, str):
            if len(x) > 20:
                t = html.unescape(re.sub(r'(?i)<(br|/p|/li|/h\d)[^>]*>', '\n', x))
                out.append(re.sub(r'<[^>]+>', ' ', t))
        elif isinstance(x, dict):
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    walk(d)
    return '\n'.join(out)


def next_data_text(path):
    t = open(path, 'rb').read().decode('utf-8', 'replace')
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', t, re.S)
    if not m:
        return ''
    tmp = path + '.nd.tmp'
    open(tmp, 'w').write(m.group(1))
    s = json_text(tmp)
    os.remove(tmp)
    return s


def pdf_text(path):
    tp = path + '.txt'
    if os.path.exists(tp):
        return open(tp, encoding='utf-8', errors='replace').read()
    t = W.text_of(path, 'pdf')
    open(tp, 'w', encoding='utf-8').write(t)
    return t


def ocr_available():
    return shutil.which('tesseract') or shutil.which('ocrmypdf')


def cmd_grep(a):
    hs = W.hosts()
    rows, seen, stats, scanned = [], set(), [], []
    for h in sorted(os.listdir(OUT)):
        d = os.path.join(OUT, h)
        mp = os.path.join(d, 'manifest.jsonl')
        if not os.path.isfile(mp):
            continue
        recs = {}
        for line in open(mp):
            r = json.loads(line)
            recs[r['url']] = r
        cj = {}
        if os.path.exists(os.path.join(d, 'crawl.json')):
            cj = json.load(open(os.path.join(d, 'crawl.json')))
        npg = npdf = nscan = 0
        for r in recs.values():
            if r['status'] != 200 or not r['file']:
                continue
            f = os.path.join(d, r['file'])
            texts = []
            if f.endswith('.pdf'):
                npdf += 1
                t = pdf_text(f)
                if len(t.strip()) < 200:
                    nscan += 1
                    scanned.append((h, r['url']))
                    continue
                texts.append(t)
            elif f.endswith('.json'):
                texts.append(json_text(f))
            elif f.endswith('.xml'):
                continue
            else:
                npg += 1
                texts.append(W.text_of(f, 'html'))
                nd = next_data_text(f)
                if nd:
                    texts.append(nd)
            for t in texts:
                for kind, rx in [('points', W.NEAR), ('applicants', W.COUNTS)] + EXTRA:
                    for hit in rx.finditer(t):
                        lo, hi = max(0, hit.start() - 150), min(len(t), hit.end() + 150)
                        quote = re.sub(r'\s+', ' ', t[lo:hi]).strip()
                        core = re.sub(r'\W+', '', hit.group(0).lower())
                        key = (h, kind, core)
                        if key in seen:
                            continue
                        seen.add(key)
                        rows.append([h, ';'.join(sorted(hs.get(h, []))), kind, quote, r['url'],
                                     os.path.join(h, r['file'])])
        stats.append({'host': h, 'orgnrs': sorted(hs.get(h, [])), 'pages': npg, 'pdfs': npdf,
                      'scanned_pdfs': nscan, 'status': cj.get('status', 'not crawled'),
                      'notes': cj.get('notes', [])})
    with open(a.csv, 'w', newline='') as fh:
        w = csv.writer(fh)
        w.writerow(['host', 'orgnrs', 'kind', 'quote', 'url', 'file'])
        w.writerows(rows)
    json.dump({'ocr_installed': bool(ocr_available()), 'stats': stats, 'scanned_pdfs': scanned},
              open(os.path.expanduser('~/poengkart-private-raw/agents2/work-crawl/crawl-stats.json'), 'w'), indent=1, ensure_ascii=False)
    print(len(rows), 'hits;', len(scanned), 'scanned PDFs; ocr installed:', bool(ocr_available()))


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['crawl', 'grep'])
    ap.add_argument('--host', nargs='*')
    ap.add_argument('--workers', type=int, default=6)
    ap.add_argument('--csv', default=os.path.join(HERE, 'fullcrawl-hits.csv'))
    a = ap.parse_args()
    {'crawl': cmd_crawl, 'grep': cmd_grep}[a.cmd](a)
