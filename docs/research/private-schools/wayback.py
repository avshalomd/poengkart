#!/usr/bin/env python3
"""Wayback Machine harvest for the private-school research (stdlib only).

Three steps, each re-runnable from its cache (nothing is fetched twice):

    python3 wayback.py index  --out ~/poengkart-private-raw/wayback
    python3 wayback.py fetch  --out ~/poengkart-private-raw/wayback [--all-html]
    python3 wayback.py grep   --out ~/poengkart-private-raw/wayback --csv wayback-hits.csv

index  one CDX listing per school host (every archived 200 URL, distinct content).
fetch  downloads snapshots of admission-like URLs (faq, opptak, inntak, søk, nyhet ...):
       per URL at most one distinct version per half-year; PDFs the newest per year.
grep   prints every passage where a grade-like or points-like number stands near
       snitt / poeng / søkere / venteliste, with the snapshot URL as the source.

The hits are candidates for a person or an agent to read; no figure goes into
admission-research.json without its quote being read in the snapshot.
"""
import argparse, csv, hashlib, html, json, os, re, subprocess, sys, time
import urllib.error, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
UA = 'school-admission-research/1.0 (python-urllib)'
CDX = 'http://web.archive.org/cdx/search/cdx'
DELAY = 1.5

# tier A: pages that state admission rules and figures; one version per year
ADMISSION = re.compile(
    r'faq|sp(o|ø)rsm|opptak|inntak|s(o|ø)knad|/s(o|ø)k(e|-|/|$)|venteliste|poeng|karakter|'
    r'snitt|reglement|elevplass|ledige?-plass|for-s(o|ø)kere|ny-elev|bli-elev|'
    r'(a|å|aa)rsmelding|(a|å|aa)rsrapport', re.I)
# tier B: dated posts, which do not change; the first capture only
NEWS = re.compile(r'nyhe|aktuelt|artik|blogg|news|/20[12]\d/', re.I)
# hosts of larger organisations: only paths that name the school
HOST_PATH = {h: re.compile(r'skole|skule|vgs|videreg|vidareg', re.I)
             for h in ('blakors.no', 'signo.no', 'aglo.no', 'kvs.no', 'idrettsskolene.no')}
SKIP = re.compile(r'\.(css|js|png|jpe?g|gif|svg|ico|woff2?|ttf|mp4|mp3|zip|xml|json)(\?|$)|'
                  r'/wp-json/|/feed/?$|/tag/|/page/\d+|[?&](replytocom|share|utm_)', re.I)

# passages worth reading: a number next to an admission word
NUM = r'(?<![\d.,])(?:[2-6][,.]\d{1,2}|[2-6]\d(?:[,.]\d{1,2})?)(?![\d])'
WORD = (r'(?:poenggrens\w*|karakterpoeng\w*|inntakspoeng\w*|konkurransepoeng\w*|karaktersnitt\w*|'
        r'snitt\w*|gjennomsnitt\w*|poengsum\w*|poeng|lavest\w*|nedre grense|sist\w* inn\w*|'
        r'for å komme inn|kom inn|kome inn|venteliste\w*)')
NEAR = re.compile(r'(?:%s[^.!?\n]{0,90}?%s|%s[^.!?\n]{0,90}?%s)' % (WORD, NUM, NUM, WORD), re.I)
COUNTS = re.compile(r'(?<!\d)\d{2,4}\s+(?:søk[ej]ar\w*|søkere|søknad\w*)[^.\n]{0,80}|'
                    r'(?:søk[ej]ar\w*|søkere|søknad\w*)[^.\n]{0,60}?(?<!\d)\d{2,4}(?!\d)[^.\n]{0,40}', re.I)


def hosts():
    """host -> orgnrs, from the research file's websites and NSR's url column."""
    rows = {r['orgnr']: r for r in csv.DictReader(open(os.path.join(HERE, 'private-vgs.csv')))
            if r['in_scope'] == '1'}
    out = {}
    for s in json.load(open(os.path.join(HERE, 'admission-research.json'))):
        text = ' '.join([str(s.get('website') or ''), rows.get(s['orgnr'], {}).get('url', '')])
        for m in re.finditer(r'(?<![@\w.-])((?:[\w-]+\.)+(?:no|com|org))(?![\w@-])', text, re.I | re.U):
            if '@' in text[max(0, m.start() - 1):m.end() + 1]:
                continue
            h = m.group(1).lower()
            h = h[4:] if h.startswith('www.') else h
            if h in ('utdanning.no', 'facebook.com', 'steinerskolen.no'):
                continue
            out.setdefault(h, set()).add(s['orgnr'])
    return out


def get(url, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=90) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            wait = 60 if e.code in (429, 503) else 10
        except Exception:
            wait = 15
        time.sleep(wait * (i + 1))
    return None


def cmd_index(a):
    os.makedirs(os.path.join(a.out, 'cdx'), exist_ok=True)
    hs = hosts()
    for n, h in enumerate(sorted(hs), 1):
        path = os.path.join(a.out, 'cdx', h + '.json')
        if os.path.exists(path):
            continue
        q = urllib.parse.urlencode({
            'url': h.encode('idna').decode() if not h.isascii() else h, 'matchType': 'domain',
            'output': 'json', 'filter': 'statuscode:200', 'collapse': 'digest',
            'fl': 'timestamp,original,mimetype,digest,length', 'limit': '200000'})
        raw = get(CDX + '?' + q)
        rows = []
        if raw:
            try:
                rows = json.loads(raw)[1:]
            except Exception:
                rows = None
        if rows is None or raw is None:
            print(f'{n}/{len(hs)} {h}: FAILED', flush=True)
        else:
            json.dump(rows, open(path, 'w'))
            print(f'{n}/{len(hs)} {h}: {len(rows)} captures', flush=True)
        time.sleep(DELAY)
    json.dump({h: sorted(o) for h, o in hs.items()}, open(os.path.join(a.out, 'hosts.json'), 'w'), indent=1)


def norm(u):
    p = urllib.parse.urlsplit(u)
    host = p.netloc.lower().split(':')[0]
    host = host[4:] if host.startswith('www.') else host
    return host + (p.path.rstrip('/') or '/') + ('?' + p.query if p.query else '')


def select(rows, all_html, host):
    """(timestamp, original, kind) to fetch from one host's listing.

    The school's own host only (no other subdomains), no query strings.
    Admission pages and the front page: each distinct version, at most one per year. News posts and,
    with --all-html, every other page: the first capture. PDFs: the newest per year.
    """
    picked, seen = [], set()
    for ts, orig, mime, digest, _len in sorted(rows):
        p = urllib.parse.urlsplit(orig)
        h = p.netloc.lower().split(':')[0]
        if (h[4:] if h.startswith('www.') else h) != host or p.query or SKIP.search(orig):
            continue
        pdf = mime == 'application/pdf' or p.path.lower().endswith('.pdf')
        if not pdf and 'html' not in mime:
            continue
        key = norm(orig)
        path = urllib.parse.unquote(key)
        if host in HOST_PATH and not HOST_PATH[host].search(path) and '/' in key.rstrip('/'):
            continue
        if pdf or ADMISSION.search(path) or '/' not in key.rstrip('/'):
            period = ts[:4]
        elif all_html or NEWS.search(path):
            period = ''
        else:
            continue
        if (key, period) in seen:
            continue
        seen.add((key, period))
        picked.append((ts, orig, 'pdf' if pdf else 'html'))
    return picked


def cmd_fetch(a):
    man_path = os.path.join(a.out, 'manifest.jsonl')
    done = set()
    if os.path.exists(man_path):
        done = {(m['ts'], m['url']) for m in map(json.loads, open(man_path))}
    man = open(man_path, 'a')
    todo = []
    for f in sorted(os.listdir(os.path.join(a.out, 'cdx'))):
        h = f[:-5]
        if a.host and h not in a.host:
            continue
        if a.shard and int(hashlib.sha1(h.encode()).hexdigest(), 16) % a.shard[1] != a.shard[0]:
            continue
        for ts, orig, kind in select(json.load(open(os.path.join(a.out, 'cdx', f))), a.all_html, h):
            if (ts, orig) not in done:
                todo.append((h, ts, orig, kind))
    if a.plan:
        from collections import Counter
        c = Counter(h for h, *_ in todo)
        for h, n in c.most_common():
            print(n, h)
        print(len(todo), 'snapshots to fetch, about', round(len(todo) * (DELAY + 1) / 3600, 1), 'hours')
        return
    for n, (h, ts, orig, kind) in enumerate(todo, 1):
        d = os.path.join(a.out, 'snap', h)
        os.makedirs(d, exist_ok=True)
        name = ts + '_' + hashlib.sha1(orig.encode()).hexdigest()[:12] + ('.pdf' if kind == 'pdf' else '.html')
        body = get(f'http://web.archive.org/web/{ts}id_/{orig}')
        ok = body is not None
        if ok and kind == 'pdf' and len(body) > 1_000_000:
            # large PDFs are kept as text only (disk); the manifest URL re-fetches the original
            tmp = os.path.join(d, name + '.tmp')
            open(tmp, 'wb').write(body)
            txt = subprocess.run(['pdftotext', '-layout', tmp, '-'], capture_output=True).stdout
            os.remove(tmp)
            name += '.txt'
            open(os.path.join(d, name), 'wb').write(txt)
        elif ok:
            open(os.path.join(d, name), 'wb').write(body)
        man.write(json.dumps({'host': h, 'ts': ts, 'url': orig, 'kind': kind,
                              'file': os.path.join('snap', h, name) if ok else None}) + '\n')
        man.flush()
        if n % 50 == 0:
            print(f'{n}/{len(todo)}', flush=True)
        time.sleep(DELAY)


def text_of(path, kind):
    if kind == 'pdf' and path.endswith('.txt'):
        return open(path, encoding='utf-8', errors='replace').read()
    if kind == 'pdf':
        try:
            return subprocess.run(['pdftotext', '-layout', path, '-'], capture_output=True,
                                  timeout=120).stdout.decode('utf-8', 'replace')
        except Exception:
            return ''
    raw = open(path, 'rb').read()
    t = raw.decode('utf-8', 'replace')
    if 'Ã¸' in t or 'Ã¥' in t:
        t = raw.decode('utf-8', 'replace').encode('latin-1', 'replace').decode('utf-8', 'replace')
    elif '�' in t:
        t = raw.decode('latin-1')
    t = re.sub(r'(?is)<(script|style|noscript|svg)\b.*?</\1>', ' ', t)
    t = re.sub(r'(?i)<(br|/p|/div|/li|/h\d|/tr|/td)\b[^>]*>', '\n', t)
    t = html.unescape(re.sub(r'<[^>]+>', ' ', t))
    return re.sub(r'[ \t\xa0]+', ' ', t)


def cmd_grep(a):
    hs = json.load(open(os.path.join(a.out, 'hosts.json')))
    seen, rows = set(), []
    for m in map(json.loads, open(os.path.join(a.out, 'manifest.jsonl'))):
        if not m['file']:
            continue
        t = text_of(os.path.join(a.out, m['file']), m['kind'])
        if m['kind'] == 'pdf' and len(t.strip()) < 200:
            rows.append([m['host'], ';'.join(hs.get(m['host'], [])), m['ts'][:8], 'pdf-no-text',
                         '', m['url'], f"http://web.archive.org/web/{m['ts']}/{m['url']}"])
            continue
        for kind, rx in (('points', NEAR), ('applicants', COUNTS)):
            for hit in rx.finditer(t):
                lo, hi = max(0, hit.start() - 160), min(len(t), hit.end() + 160)
                quote = re.sub(r'\s+', ' ', t[lo:hi]).strip()
                key = (m['host'], kind, re.sub(r'\W+', '', hit.group(0).lower()))
                if key in seen:
                    continue
                seen.add(key)
                rows.append([m['host'], ';'.join(hs.get(m['host'], [])), m['ts'][:8], kind, quote,
                             m['url'], f"http://web.archive.org/web/{m['ts']}/{m['url']}"])
    w = csv.writer(open(a.csv, 'w', newline=''))
    w.writerow(['host', 'orgnrs', 'first_seen', 'kind', 'quote', 'url', 'snapshot'])
    w.writerows(rows)
    print(len(rows), 'hits written to', a.csv)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['index', 'fetch', 'grep', 'hosts'])
    ap.add_argument('--out', default=os.path.expanduser('~/poengkart-private-raw/wayback'))
    ap.add_argument('--csv', default='wayback-hits.csv')
    ap.add_argument('--host', nargs='*')
    ap.add_argument('--all-html', action='store_true')
    ap.add_argument('--shard', type=lambda v: tuple(int(x) for x in v.split('/')),
                    help='fetch: i/n, take only hosts whose hash falls in shard i of n')
    ap.add_argument('--plan', action='store_true', help='fetch: only count what would be fetched')
    a = ap.parse_args()
    if a.cmd == 'hosts':
        for h, o in sorted(hosts().items()):
            print(h, len(o))
    else:
        {'index': cmd_index, 'fetch': cmd_fetch, 'grep': cmd_grep}[a.cmd](a)
