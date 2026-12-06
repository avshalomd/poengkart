#!/usr/bin/env python3
"""Render-crawl of private-school sites that the plain crawler (fullcrawl.py) cannot read.

    rendercrawl.py list                          # which hosts are in scope now (groups 1-4)
    rendercrawl.py crawl [--host h ...] [--max 600] [--workers 3]
    rendercrawl.py grep  [--csv rendercrawl-hits.csv]

Ordinary headless Chromium through Playwright (no stealth, no proxies, no CAPTCHA solving). A bot wall that
does not clear within 10 s is recorded and the host is dropped. robots.txt for '*' is obeyed, 1.5 s between
pages on one host, at most 3 hosts at once. Discovery: sitemaps, WordPress REST, links in the rendered DOM,
admission-like URLs first. JSON that the pages themselves load (XHR/fetch) is cached too.
Cache: ~/poengkart-private-raw/rendered/<host>/manifest.jsonl + files. A re-run never re-fetches.
"""
import argparse, asyncio, csv, hashlib, html, json, os, re, subprocess, sys, time
import urllib.parse, urllib.robotparser

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import wayback as W
OUT = os.path.expanduser('~/poengkart-private-raw/rendered')
FULL = os.path.expanduser('~/poengkart-private-raw/full')
CRAWLLOG = os.path.expanduser('~/poengkart-private-raw/agents2/work-crawl/crawl.log')
DELAY = 1.5
PRIO = re.compile(W.ADMISSION.pattern + '|' + W.NEWS.pattern + '|faq|nyheter|aktuelt', re.I)
SKIP = re.compile(r'\.(css|js|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|eot|mp4|mov|mp3|zip|xml|'
                  r'docx?|xlsx?|pptx?)(\?|$)|/wp-json/|/feed/?$|/tag/|/author/|/wp-admin|/wp-login|'
                  r'/cart|/kasse|/login|/logg-inn|/comments/|xmlrpc|^mailto:|^tel:|^javascript:', re.I)
BOT = re.compile(r'just a moment|attention required|wordfence|access (limited|denied)|captcha|'
                 r'verifying your request|verifiserer|cf-browser-verification|request blocked|bot detection|'
                 r'checking your browser', re.I)
API_NOISE = re.compile(r'google|facebook|analytics|doubleclick|hotjar|cookie|consent|gtag|clarity|matomo|'
                       r'sentry|tiktok|linkedin|youtube|vimeo|cdn-cgi|fonts\.|recaptcha|cookiebot|usercentrics', re.I)

# group 1: JS-rendered in the first crawl; group 2/3: failed or no url (skipped when plain crawl > 50 pages)
G1 = ['drottningborg.vgs.no', 'kvitsund.vgs.no', 'nordborg.no', 'vgs.nordborg.no', 'gann.no', 'create.no',
      'havbruksakademietnord.no', 'hanord.no', 'vlr.no', 'hedemarken.steinerskolen.no', 'kvn.no']
G2 = ['blakors.no', 'hopvgskole.no', 'ovrebo.vgs.no', 'htg.vgs.no', 'haugesund-toppidrettsgymnas.no',
      'kvt.vgs.no', 'oya.vgs.no', 'ljabruskolen.no', 'seiersborg.vgs.no', 'steinerskolenmoss.no',
      'moss.steinerskolen.no', 'steinerskolenitrondheim.no', 'trondheim.steinerskolen.no', 'bybroen.vgs.no',
      'hm-skole.no', 'steinerskolenpårotvoll.no', 'maritim-vgs.no', 'stib.no',
      'steinerskolen-stavangervgs.no']
G3 = ['hoppensprett.no', 'ttig.no', 'tomb.no', 'jotunheimenvgs.no', 'vlj.no', 'steinerbergen.no', 'opg.no',
      'idrettsskolene.no', 'steinerskolen-skjold-vgt.no', 'oasenvgs.no', 'wang.no']
LIMITED = {'blakors.no', 'idrettsskolene.no', 'wang.no'}


def canon(h):
    h = h.lower().split(':')[0]
    return h[4:] if h.startswith('www.') else h


def norm(u):
    p = urllib.parse.urlsplit(u)
    return canon(p.netloc) + (p.path.rstrip('/') or '/') + ('?' + p.query if p.query else '')


def plain_pages():
    """host -> (pages, status) from the plain crawler: log lines plus manifests on disk."""
    out = {}
    if os.path.exists(CRAWLLOG):
        for l in open(CRAWLLOG):
            try:
                j = json.loads(l)
                out[j['host']] = (j['pages'], j['status'])
            except Exception:
                pass
    return out


def scope():
    hs = W.hosts()
    pp = plain_pages()
    todo, why = [], {}
    for h in G1:
        todo.append(h); why[h] = 'group1'
    for g, name in ((G2, 'group2'), (G3, 'group3')):
        for h in g:
            if h in todo or h not in hs:
                continue
            if h in pp and pp[h][0] > 50:
                why[h] = 'skipped: plain crawler has %d pages' % pp[h][0]
                continue
            todo.append(h); why[h] = name + ('' if h in pp else ' (plain crawl not finished)')
    for h, (n, st) in pp.items():
        if h in hs and n < 10 and h not in todo:
            todo.append(h); why[h] = 'group4: plain crawler %d pages (%s)' % (n, st)
    return todo, why, hs


class Host:
    def __init__(self, host, cap):
        self.host, self.cap = host, cap
        self.dir = os.path.join(OUT, host)
        os.makedirs(self.dir, exist_ok=True)
        self.man = {}
        mp = os.path.join(self.dir, 'manifest.jsonl')
        if os.path.exists(mp):
            for l in open(mp):
                try:
                    r = json.loads(l)
                    if r['kind'] == 'pdf' and r['status'] != 200:
                        continue          # failed PDFs are retried (curl, then the browser's request context)
                    self.man[r['url']] = r
                except Exception:
                    pass
        self.mf = open(mp, 'a')
        self.rp = None
        self.base = None          # working scheme://netloc
        self.stats = {'pages': 0, 'pdfs': 0, 'json': 0, 'blocked': None, 'notes': []}
        self.seen = set(norm(u) for u in self.man)

    def rec(self, url, status, fname, kind):
        r = {'url': url, 'status': status, 'file': fname, 'kind': kind, 'fetched': time.strftime('%F %T')}
        self.man[url] = r
        self.mf.write(json.dumps(r, ensure_ascii=False) + '\n'); self.mf.flush()

    def save(self, url, data, ext):
        name = hashlib.sha1(url.encode()).hexdigest()[:16] + ext
        mode = 'wb' if isinstance(data, bytes) else 'w'
        with open(os.path.join(self.dir, name), mode, **({} if mode == 'wb' else {'encoding': 'utf-8'})) as f:
            f.write(data)
        return name

    def allowed(self, url):
        if self.rp is None:
            return True
        try:
            return self.rp.can_fetch('*', url)
        except Exception:
            return True


def curl(url, out=None, timeout=60):
    cmd = ['curl', '-sL', '--max-time', str(timeout), '-A', 'school-admission-research/1.0', '-w', '%{http_code}']
    if out:
        cmd += ['-o', out]
    r = subprocess.run(cmd + [url], capture_output=True)
    code = r.stdout[-3:].decode() if r.stdout else '0'
    return (int(code) if code.isdigit() else 0), (r.stdout[:-3] if not out else b'')


async def run_host(pw, h, cap, hs):
    S = Host(h, cap)
    browser = await pw.chromium.launch(headless=True, channel='chrome')
    ctx = await browser.new_context(locale='nb-NO', viewport={'width': 1280, 'height': 900})
    await ctx.route('**/*', lambda route: asyncio.ensure_future(
        route.abort() if route.request.resource_type in ('image', 'media', 'font') else route.continue_()))
    page = await ctx.new_page()
    apis = {}                      # url -> body, collected during page loads
    pending = []

    async def on_resp(resp):
        try:
            ct = resp.headers.get('content-type', '')
            if 'json' in ct and resp.request.resource_type in ('xhr', 'fetch') and not API_NOISE.search(resp.url):
                body = await resp.body()
                if 50 < len(body) < 3_000_000:
                    apis[resp.url] = body
        except Exception:
            pass
    page.on('response', lambda r: pending.append(asyncio.ensure_future(on_resp(r))))

    async def render(url, wait=True):
        apis.clear(); pending.clear()
        try:
            resp = await page.goto(url, wait_until='domcontentloaded', timeout=45000)
            try:
                await page.wait_for_load_state('networkidle', timeout=15000)
            except Exception:
                pass
            title = await page.title()
            body = await page.content()
            status = resp.status if resp else 0
            if status in (403, 503) or BOT.search(title) or (len(body) < 6000 and BOT.search(body)):
                for _ in range(5):                       # up to 10 s for a self-clearing interstitial
                    await asyncio.sleep(2)
                    title = await page.title(); body = await page.content()
                    if not BOT.search(title) and not (len(body) < 6000 and BOT.search(body)):
                        status = 200
                        break
                else:
                    return 'blocked', status, body, []
            await asyncio.gather(*pending, return_exceptions=True)
            links = await page.evaluate("Array.from(document.querySelectorAll('a[href]')).map(a=>a.href)")
            return 'ok', status, body, links
        except Exception as e:
            return 'error', 0, str(e)[:200], []

    # 1. which origin works; robots
    first = None
    for sch in ('https://www.', 'https://', 'http://www.', 'http://'):
        root = sch + h + '/'
        k, st, body, links = await render(root)
        if k == 'ok' and st and st < 400:
            S.base = urllib.parse.urlsplit(page.url).scheme + '://' + urllib.parse.urlsplit(page.url).netloc
            first = (root, body, links, dict(apis)); break
        if k == 'blocked':
            S.stats['blocked'] = 'bot wall / HTTP %s at %s' % (st, root); break
        S.stats['notes'].append('%s -> %s %s' % (root, k, st if k != 'error' else body[:80]))
    if first is None:
        await browser.close()
        S.stats['blocked'] = S.stats['blocked'] or 'unreachable: ' + '; '.join(S.stats['notes'])[:300]
        return S
    rt = await ctx.request.get(S.base + '/robots.txt')
    sitemaps = []
    S.rp = urllib.robotparser.RobotFileParser()
    if rt.status == 200:
        txt = (await rt.text())
        S.rp.parse(txt.splitlines())
        sitemaps = re.findall(r'(?im)^sitemap:\s*(\S+)', txt)
    else:
        S.rp.parse([])
    # 2. sitemaps
    urls = []
    todo_sm = sitemaps + [S.base + p for p in ('/sitemap.xml', '/sitemap_index.xml', '/wp-sitemap.xml')]
    done_sm, n_sm = set(), 0
    while todo_sm and len(done_sm) < 40:
        sm = todo_sm.pop(0)
        if sm in done_sm:
            continue
        done_sm.add(sm)
        try:
            r = await ctx.request.get(sm, timeout=30000)
            if r.status != 200:
                continue
            t = await r.text()
        except Exception:
            continue
        locs = re.findall(r'<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)', t)
        for u in locs:
            u = html.unescape(u)
            if re.search(r'sitemap.*\.xml|\.xml(\?|$)', u):
                todo_sm.append(u)
            else:
                urls.append(u); n_sm += 1
        await asyncio.sleep(0.5)
    S.stats['notes'].append('sitemap urls %d' % n_sm)
    # 3. WordPress REST (pages, posts) via the browser's request context
    n_wp = 0
    if S.allowed(S.base + '/wp-json/wp/v2/posts'):
        for kind in ('posts', 'pages'):
            for pg in range(1, 11):
                try:
                    r = await ctx.request.get('%s/wp-json/wp/v2/%s?per_page=100&page=%d&_fields=link,date,title,content'
                                              % (S.base, kind, pg), timeout=30000)
                except Exception:
                    break
                if r.status != 200:
                    break
                body = await r.body()
                try:
                    items = json.loads(body)
                except Exception:
                    break
                if not items:
                    break
                u = '%s/wp-json/wp/v2/%s?page=%d' % (S.base, kind, pg)
                if u not in S.man:
                    S.rec(u, 200, S.save(u, body, '.json'), 'json'); S.stats['json'] += 1
                for it in items:
                    if it.get('link'):
                        urls.append(it['link']); n_wp += 1
                if len(items) < 100:
                    break
                await asyncio.sleep(DELAY)
    S.stats['notes'].append('wp-rest items %d' % n_wp)
    # 4. queue
    hostpat = W.HOST_PATH.get(h)
    queue, qseen = [], set()

    def enqueue(u, front=False):
        u = u.split('#')[0]
        p = urllib.parse.urlsplit(u)
        if p.scheme not in ('http', 'https') or canon(p.netloc) != h:
            return
        if SKIP.search(u) and not u.lower().split('?')[0].endswith('.pdf'):
            return
        if hostpat and not hostpat.search(p.path) and p.path.strip('/'):
            return
        k = norm(u)
        if k in qseen or k in S.seen:
            return
        qseen.add(k)
        queue.append(u)
    enqueue(first[0])
    for u in urls:
        enqueue(u)
    for u in first[2]:
        enqueue(u)
    for r in list(S.man.values()):        # resume: links of pages cached by an earlier run
        if r['kind'] == 'html' and r['status'] == 200 and r['file']:
            try:
                t = open(os.path.join(S.dir, r['file']), encoding='utf-8', errors='replace').read()
                for m in re.finditer(r'href=["\']([^"\'#]+)', t):
                    enqueue(urllib.parse.urljoin(r['url'], html.unescape(m.group(1))))
            except Exception:
                pass
    # the first page: save now
    rootu = first[0]
    if rootu not in S.man:
        S.rec(rootu, 200, S.save(rootu, first[1], '.html'), 'html'); S.stats['pages'] += 1
    for au, ab in first[3].items():
        if au not in S.man:
            S.rec(au, 200, S.save(au, ab, '.json'), 'json'); S.stats['json'] += 1
    fetched_html = sum(1 for r in S.man.values() if r['kind'] == 'html' and r['status'] == 200)
    S.stats['pages'] = fetched_html
    pdfs = sum(1 for r in S.man.values() if r['kind'] == 'pdf' and r['status'] == 200)
    # 5. breadth-first, admission-like first
    while queue and fetched_html < cap:
        queue.sort(key=lambda u: (0 if PRIO.search(urllib.parse.unquote(u)) else 1))
        u = queue.pop(0)
        if u in S.man or not S.allowed(u):
            continue
        S.seen.add(norm(u))
        if urllib.parse.urlsplit(u).path.lower().endswith('.pdf'):
            if pdfs >= 300:
                continue
            fn = hashlib.sha1(u.encode()).hexdigest()[:16] + '.pdf'
            code, _ = await asyncio.get_event_loop().run_in_executor(None, curl, u, os.path.join(S.dir, fn))
            ok = code == 200 and open(os.path.join(S.dir, fn), 'rb').read(5) == b'%PDF-'
            if not ok:
                try:
                    rr = await ctx.request.get(u, timeout=60000)
                    bb = await rr.body() if rr.status == 200 else b''
                    if bb[:5] == b'%PDF-':
                        open(os.path.join(S.dir, fn), 'wb').write(bb); ok = True; code = 200
                    else:
                        code = rr.status
                except Exception:
                    pass
            S.rec(u, 200 if ok else code, fn if ok else None, 'pdf')
            if ok:
                pdfs += 1
            else:
                try: os.remove(os.path.join(S.dir, fn))
                except Exception: pass
            await asyncio.sleep(DELAY)
            continue
        k, st, body, links = await render(u)
        if k == 'blocked':
            S.rec(u, st, None, 'blocked')
            S.stats['blocked'] = 'bot wall at %s (HTTP %s)' % (u, st)
            break
        if k != 'ok' or not st or st >= 400:
            S.rec(u, st, None, 'html')
        else:
            S.rec(u, st, S.save(u, body, '.html'), 'html'); fetched_html += 1
            for au, ab in list(apis.items()):
                if au not in S.man:
                    S.rec(au, 200, S.save(au, ab, '.json'), 'json'); S.stats['json'] += 1
            for l in links:
                enqueue(l)
        await asyncio.sleep(DELAY)
    S.stats['pages'] = fetched_html
    S.stats['pdfs'] = pdfs
    S.stats['queue_left'] = len(queue)
    await browser.close()
    return S


async def crawl_main(hosts, cap, workers):
    from playwright.async_api import async_playwright
    hs = W.hosts()
    sem = asyncio.Semaphore(workers)
    results = {}
    async with async_playwright() as pw:
        async def one(h):
            async with sem:
                t0 = time.time()
                try:
                    S = await run_host(pw, h, cap, hs)
                    st = dict(S.stats)
                except Exception as e:
                    st = {'blocked': 'crashed: %r' % e}
                st.update({'host': h, 'orgnrs': sorted(hs.get(h, [])), 'secs': int(time.time() - t0)})
                results[h] = st
                with open(os.path.join(OUT, 'crawl-stats.jsonl'), 'a') as f:
                    f.write(json.dumps(st, ensure_ascii=False) + '\n')
                print(json.dumps(st, ensure_ascii=False), flush=True)
        await asyncio.gather(*[one(h) for h in hosts])


def cmd_list(a):
    todo, why, hs = scope()
    for h in todo:
        print(h, why[h])
    print('--- skipped')
    for h, w in why.items():
        if h not in todo:
            print(h, w)


def cmd_crawl(a):
    os.makedirs(OUT, exist_ok=True)
    if a.host:
        hosts = a.host
    else:
        hosts = scope()[0]
    asyncio.run(crawl_main(hosts, a.max, a.workers))


# ---------------------------------------------------------------- grep
sys.path.insert(0, HERE)
try:
    import fullcrawl as F
    EXTRA = F.EXTRA
    json_text, next_data_text, pdf_text = F.json_text, F.next_data_text, F.pdf_text
except Exception as e:  # pragma: no cover
    print('fullcrawl import failed', e)
    EXTRA = []


def cmd_grep(a):
    hs = W.hosts()
    rows, seen, scanned, stats = [], set(), [], []
    for h in sorted(os.listdir(OUT)):
        d = os.path.join(OUT, h)
        mp = os.path.join(d, 'manifest.jsonl')
        if not os.path.isfile(mp):
            continue
        recs = {}
        for l in open(mp):
            r = json.loads(l); recs[r['url']] = r
        npg = npdf = nscan = nj = 0
        for r in recs.values():
            if r['status'] != 200 or not r['file']:
                continue
            f = os.path.join(d, r['file'])
            texts = []
            if f.endswith('.pdf'):
                npdf += 1
                t = pdf_text(f)
                if len(t.strip()) < 200:
                    nscan += 1; scanned.append((h, r['url'])); continue
                texts.append(t)
            elif f.endswith('.json'):
                nj += 1; texts.append(json_text(f))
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
        stats.append({'host': h, 'pages': npg, 'json': nj, 'pdfs': npdf, 'scanned_pdfs': nscan})
    with open(a.csv, 'w', newline='') as fh:
        w = csv.writer(fh)
        w.writerow(['host', 'orgnrs', 'kind', 'quote', 'url', 'file'])
        w.writerows(rows)
    json.dump({'stats': stats, 'scanned_pdfs': scanned}, open(os.path.join(OUT, 'grep-stats.json'), 'w'),
              indent=1, ensure_ascii=False)
    print(len(rows), 'hits;', len(scanned), 'scanned PDFs')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['list', 'crawl', 'grep'])
    ap.add_argument('--host', nargs='*')
    ap.add_argument('--max', type=int, default=600)
    ap.add_argument('--workers', type=int, default=3)
    ap.add_argument('--csv', default=os.path.join(HERE, 'rendercrawl-hits.csv'))
    a = ap.parse_args()
    {'list': cmd_list, 'crawl': cmd_crawl, 'grep': cmd_grep}[a.cmd](a)
