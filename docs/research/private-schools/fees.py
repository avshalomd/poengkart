#!/usr/bin/env python3
"""School fees (skolepenger) of the private schools, from the crawl already on disk.

    python3 fees.py scan     # passages about fees, per school -> ~/poengkart-private-raw/fees/
    python3 fees.py verify   # every reader's finding must stand in its page: -> fees.json here

`scan` reads only what fullcrawl.py and rendercrawl.py fetched (no network). A
passage is text around a fee word that also carries an amount. A person or a
model then reads the passages and writes fees/found-*.json; `verify` keeps a
finding only when its quote and its amount stand in the cached page it names.
"""
import glob, hashlib, html, json, os, re, sys, unicodedata
from urllib.parse import urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.expanduser('~/poengkart-private-raw')
OUT = os.path.join(RAW, 'fees')
PRIVATE = os.path.join(HERE, '..', '..', '..', 'web', 'public', 'data', 'private.json')

WORD = re.compile(r'skolepeng|skulepeng|elevbetaling|foreldrebetaling|skoleavgift|skolekontingent|tuition|school fees?\b|eigenandel|egenandel', re.I)
# a school that charges nothing says so without an amount
NOFEE = re.compile(r'ingen (?:skolepeng|skulepeng|foreldrebetaling|elevbetaling)|ikk[ej]e? (?:skolepeng|skulepeng)|gratis å gå|kostnadsfri(?:tt)? skolegang|skoleplass[^.]{0,40}kostnadsfri|opplæringen er gratis|skoler? gratis|koster det ikke mer|price\W{1,6}0\b', re.I)
# the fallback for a school none of those words find: any page that prices something
WIDE = re.compile(r'elevpeng|kostnad|\bpris(?:er|ar|liste)?\b|betaling|gratis|kostar|koster', re.I)
AMOUNT = re.compile(r'(?:kr\.?|nok)\s?\d[\d  .]{2,9}\d|\d[\d  .]{2,9}\d\s?(?:,-|kr\b|kroner|nok)|\d{1,3}[  .]\d{3},-', re.I)


def canon(host):
    return re.sub(r'^www\.', '', (host or '').lower())


def page_text(path):
    if path.endswith('.pdf'):
        path += '.txt'
    if not os.path.exists(path):
        return ''
    t = open(path, encoding='utf-8', errors='replace').read()
    if path.endswith('.json') or t.lstrip()[:1] in '[{':
        t = re.sub(r'\\u([0-9a-fA-F]{4})', lambda m: chr(int(m.group(1), 16)), t).replace('\\/', '/').replace('\\n', ' ').replace('\\"', '"')
        t = re.sub(r'<[^>]+>', ' ', t)
    if path.endswith(('.html', '.xml')):
        t = re.sub(r'(?is)<(script|style|nav|footer)\b.*?</\1>', ' ', t)
        t = re.sub(r'<[^>]+>', ' ', t)
    return re.sub(r'\s+', ' ', html.unescape(t))


def pages(host):
    """(url, file path, fetched) of every cached page of a host, both crawls."""
    for base, sub in (('full', ''), ('rendered', '')):
        m = os.path.join(RAW, base, host, 'manifest.jsonl')
        if not os.path.exists(m):
            continue
        for line in open(m):
            try:
                r = json.loads(line)
            except ValueError:
                continue
            if r.get('file') and str(r.get('status')) == '200':
                yield r.get('final') or r['url'], os.path.join(RAW, base, host, r['file']), str(r.get('fetched'))[:10]


def school_hosts():
    """orgnr -> hosts crawled for it (crawl.json names the schools of a host)."""
    by = {}
    for c in glob.glob(os.path.join(RAW, 'full', '*', 'crawl.json')):
        d = json.load(open(c))
        for o in d.get('orgnrs') or []:
            by.setdefault(str(o), set()).add(d['host'])
    return by


def squash(t):
    t = unicodedata.normalize('NFKC', html.unescape(t or '')).lower()
    return re.sub(r'[^0-9a-zæøåäöé]+', '', t)


def cmd_scan():
    os.makedirs(OUT, exist_ok=True)
    schools = json.load(open(PRIVATE))['schools']
    hosts = school_hosts()
    # a chain's site holds many schools: a page under another school's path is not this school's
    prefix = {s['orgnr']: urlsplit(s['url'] if '//' in s['url'] else 'https://' + s['url']) for s in schools if s.get('url')}
    paths = {}
    for o, u in prefix.items():
        if len(u.path.strip('/')) > 0:
            paths.setdefault(canon(u.netloc), {})[o] = u.path.rstrip('/').lower()
    cache, word, out, stats = {}, {}, [], []
    for s in schools:
        o = str(s['orgnr'])
        hs = set(hosts.get(o, set()))
        if o in prefix:
            hs.add(canon(prefix[o].netloc))
        found, seen = [], set()
        for h in sorted(hs):
            if h not in cache:
                cache[h] = [(u, f, d, page_text(f)) for u, f, d in pages(h)
                            if f.endswith(('.html', '.pdf', '.json'))]
                word[h] = WORD if any(WORD.search(t) and AMOUNT.search(t) for _, _, _, t in cache[h]) else WIDE
                cache[h] = [(u, f, d, t) for u, f, d, t in cache[h] if word[h].search(t) or NOFEE.search(t)]
            others = [p for oo, p in paths.get(h, {}).items() if oo != o]
            mine = paths.get(h, {}).get(o)
            for u, f, d, t in cache[h]:
                up = urlsplit(u).path.lower()
                if any(up.startswith(p + '/') or up == p for p in others) and not (mine and up.startswith(mine)):
                    continue
                own = bool(mine and up.startswith(mine))
                for m in list(word[h].finditer(t)) + list(NOFEE.finditer(t)):
                    a, b = max(0, m.start() - 350), min(len(t), m.end() + 550)
                    seg = t[a:b]
                    if not AMOUNT.search(seg) and not NOFEE.search(seg):
                        continue
                    key = squash(seg)[:160]
                    if key in seen:
                        continue
                    seen.add(key)
                    years = re.findall(r'20(2[3-7])\s?[/-–]\s?(?:20)?(2[4-8])', seg)
                    score = (4 * bool(NOFEE.search(seg)) + 3 * own + 2 * bool(re.search(r'skolepeng|skulepeng|pris|okonomi|kostnad|betaling|fee', up))
                             + 2 * bool(years) + (max(int(y[0]) for y in years) - 23 if years else 0))
                    found.append({'score': score, 'url': u, 'fetched': d, 'own_page': own, 'text': seg.strip()})
        found.sort(key=lambda x: -x['score'])
        # one page says the same thing many times over: two passages a page, twelve a school
        kept, per = [], {}
        for x in found:
            if per.get(x['url'], 0) < 2 and len(kept) < 12:
                per[x['url']] = per.get(x['url'], 0) + 1
                kept.append(x)
        out.append({'orgnr': o, 'name': s['name'], 'url': s.get('url'), 'hosts': sorted(hs), 'passages': kept})
        stats.append((len(kept), s['name']))
    json.dump(out, open(os.path.join(OUT, 'candidates.json'), 'w'), ensure_ascii=False, indent=1)
    none = [n for k, n in stats if not k]
    print(len(out), 'schools;', sum(1 for k, _ in stats if k), 'with passages;', len(none), 'without:')
    for n in none:
        print('  ', n)


# Readers' findings the review set aside: (orgnr, amount) -> why
DROP = {
    ('971815817', 33145): 'the loan Lånekassen gives for school fees, not the school\'s fee (the price table has it)',
    ('873600152', 32160): 'one sport\'s total; the price page states the school fee for every pupil',
    ('873600152', 31170): 'one sport\'s total; the price page states the school fee for every pupil',
}


# A boarding price the page gives as a base price with supplements on top:
# the sheet says «fra» (from)
BASE_PRICE = {('974117711', 7600)}


def year_label(y):
    """«2026/2027», «2026-27», «26/27» -> «2026/27», the app's form."""
    m = re.match(r'\s*(?:20)?(\d\d)\s*[/-–]\s*(?:20)?(\d\d)\s*$', str(y or ''))
    return f'20{m.group(1)}/{m.group(2)}' if m else None


def human_page(url, path, q):
    """A WordPress listing is not a page a reader can open: the address of the
    page in it that carries the quote."""
    if '/wp-json/' not in url:
        return url
    try:
        items = json.load(open(path, encoding='utf-8', errors='replace'))
    except ValueError:
        return None
    for it in items if isinstance(items, list) else []:
        body = ' '.join(str((it.get(k) or {}).get('rendered') or '') for k in ('title', 'content'))
        if q in squash(re.sub(r'<[^>]+>', ' ', body)):
            return it.get('link')
    return None


def cmd_verify():
    """Keep a finding only when its quote and its amount stand in the cached page."""
    cand = {c['orgnr']: c for c in json.load(open(os.path.join(OUT, 'candidates.json')))}
    text_of = {}
    for c in cand.values():
        for h in c['hosts']:
            for u, f, d in pages(h):
                text_of.setdefault(u, (f, d))
    good, bad = [], []
    for path in sorted(glob.glob(os.path.join(OUT, 'found-*.json'))):
        for f in json.load(open(path)):
            o, u = str(f.get('orgnr')), f.get('source') or ''
            if (o, f.get('amount')) in DROP:
                bad.append(dict(f, why='set aside: ' + DROP[(o, f.get('amount'))]))
                continue
            if u not in text_of:
                bad.append(dict(f, why='source not in the cache'))
                continue
            t, d = squash(page_text(text_of[u][0])), text_of[u][1]
            q, n = squash(f.get('quote')), re.sub(r'\D', '', str(f.get('amount') or ''))
            if len(q) < 12 or q not in t:
                bad.append(dict(f, why='quote not in the page'))
            elif f.get('amount') and n not in re.sub(r'\D', '', f.get('quote') or ''):
                bad.append(dict(f, why='amount not in the quote'))
            elif not f.get('amount') and f.get('kind') not in ('none', 'extra'):
                bad.append(dict(f, why='no amount'))
            else:
                page = human_page(u, text_of[u][0], q)
                rec = {k: f[k] for k in ('orgnr', 'name', 'kind', 'amount', 'per', 'months', 'scope', 'includes', 'quote', 'source') if f.get(k) is not None}
                rec.update(orgnr=o, school_year=year_label(f.get('school_year')), fetched=d)
                if page and page != u:
                    rec['page'] = page
                if (o, f.get('amount')) in BASE_PRICE:
                    rec['base'] = True
                good.append(rec)
    good.sort(key=lambda g: (g['name'], g['kind'], g.get('amount') or 0))
    json.dump(good, open(os.path.join(HERE, 'fees.json'), 'w'), ensure_ascii=False, indent=1)
    json.dump(bad, open(os.path.join(OUT, 'rejected.json'), 'w'), ensure_ascii=False, indent=1)
    print(len(good), 'kept ->', os.path.join(HERE, 'fees.json'), ';', len(bad), 'rejected -> fees/rejected.json')
    for b in bad:
        print('   rejected:', b['name'], b.get('amount'), '|', b['why'])
    print(len({g['orgnr'] for g in good if g['kind'] in ('tuition', 'none')}), 'schools with a fee or a no-fee statement')
    print(sum(1 for g in good if '/wp-json/' in g['source'] and 'page' not in g), 'WordPress findings without a page address')


if __name__ == '__main__':
    {'scan': cmd_scan, 'verify': cmd_verify}[sys.argv[1]]()
