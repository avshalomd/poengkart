#!/usr/bin/env python3
"""Check the wave-2 agents' findings against their sources, then merge them.

    python3 merge_findings.py verify   # fetch every cited source once, look for the quote
    python3 merge_findings.py merge    # append the confirmed figures to admission-research.json
                                       # and refresh the summary columns in private-vgs.csv

Agents' outputs: ~/poengkart-private-raw/agents2/out-*.json ({"schools": [{orgnr,
new_figures: [{year, programme, kind, value, quote, source, ambiguity}], ...}]}).
A figure is merged only when its quote was found in the fetched source (`verify`
writes verify-report.csv). Search-snippet figures and sources a script cannot
open are kept apart in unverified-findings.json for a person to read.
"""
import csv, glob, hashlib, html, json, os, re, subprocess, sys, time, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.expanduser('~/poengkart-private-raw')
CACHE = os.path.join(RAW, 'verify')
UA = 'school-admission-research/1.0'
REPORT = os.path.join(RAW, 'verify', 'verify-report.csv')
sys.path.insert(0, HERE)


def findings():
    for path in sorted(glob.glob(os.path.join(RAW, 'agents2', 'out-*.json'))):
        agent = os.path.basename(path)[4:-5]
        try:
            data = json.load(open(path))
        except Exception as e:
            print('unreadable', path, e)
            continue
        for s in data.get('schools', []) if isinstance(data, dict) else []:
            for f in s.get('new_figures') or []:
                if isinstance(f, dict):
                    yield agent, str(s.get('orgnr')), s.get('name', ''), f


def squash(t):
    t = unicodedata.normalize('NFKC', html.unescape(t)).lower()
    t = t.replace('­', '').replace('–', '-').replace('—', '-').replace('’', "'")
    # hyphens go too: PDF line breaks split words ("første-\ninntaket")
    return re.sub(r'[^0-9a-zæøåäöé,.%]+', '', t)


NB_TEXT = {}


def nb_text(url):
    """OCR text of an open nb.no newspaper page (the site itself is a JS app):
    the blocks the newspaper search kept in agents2/work-news/stage3*.json."""
    if not NB_TEXT:
        for f in glob.glob(os.path.join(RAW, 'agents2', 'work-news', 'stage3*.json')):
            for hits in json.load(open(f)).values():
                for e in hits:
                    NB_TEXT.setdefault(e['url'], []).append(e['text'])
    return ' '.join(NB_TEXT.get(url, []))


def deocr(t):
    """Undo the scanner's line-break echo: 'ven venteliste - teliste venteliste'."""
    return re.sub(r'(\w+) (\w+) - (\w+) \2', lambda m: m.group(2) if m.group(1) + m.group(3) == m.group(2) else m.group(0), t)


RENDERED = {}


def rendered_text(url):
    """Text of a page or PDF that only the headless-browser crawl could open
    (rendercrawl.py keeps one manifest.jsonl per host)."""
    if not RENDERED:
        for m in glob.glob(os.path.join(RAW, 'rendered', '*', 'manifest.jsonl')):
            for line in open(m):
                r = json.loads(line)
                if r.get('file'):
                    RENDERED[r['url']] = os.path.join(os.path.dirname(m), r['file'])
    f = RENDERED.get(url)
    for cand in ([f + '.txt', f] if f else []):
        if os.path.exists(cand) and not cand.endswith('.pdf'):
            t = open(cand, encoding='utf-8', errors='replace').read()
            return html.unescape(re.sub(r'<[^>]+>', ' ', re.sub(r'(?is)<(script|style)\b.*?</\1>', ' ', t)))
    return ''


# Read by a person in the fetched source, where the script cannot match the
# quote: (orgnr, start of quote) -> what was seen
READ = {
    ('974117738', 'Per 24. mai har vi følgende søkere'):
        'two-column page: the list VG1 159, VG2 78, VG3 71, Påbygg 35 stands beside another article',
}


WAYBACK = None


def wayback_text(url):
    """A Wayback snapshot from the copy wayback.py made (no network). A PDF with
    no text layer is read from the text macOS's own recognition gave it
    (<file>.ocr.txt beside the snapshot)."""
    global WAYBACK
    m = re.match(r'https?://web\.archive\.org/web/(\d{14})[a-z_]*/(.+)$', url)
    if not m:
        return ''
    root = os.path.join(RAW, 'wayback')
    if WAYBACK is None:
        WAYBACK = {}
        mp = os.path.join(root, 'manifest.jsonl')
        for line in open(mp) if os.path.exists(mp) else []:
            r = json.loads(line)
            if r.get('file'):
                WAYBACK[(r['ts'], r['url'])] = (r['file'], r['kind'])
    hit = WAYBACK.get(m.groups())
    if not hit:
        return ''
    import wayback
    path = os.path.join(root, hit[0])
    text = wayback.text_of(path, hit[1])
    if hit[1] == 'pdf' and len(text.strip()) < 200 and os.path.exists(path + '.ocr.txt'):
        text = open(path + '.ocr.txt', encoding='utf-8').read()
    return text


SAVED = None


def saved_text(url):
    """A source a later sweep already saved: `sweep*/<direction>/sources.jsonl`
    maps each cited URL to the text file it was read from, so verifying never
    fetches it again (brreg.no asks for 10 s between requests)."""
    global SAVED
    if SAVED is None:
        SAVED = {}
        for mp in glob.glob(os.path.join(RAW, 'sweep*', '*', 'sources.jsonl')):
            for line in open(mp, encoding='utf-8'):
                try:
                    r = json.loads(line)
                except ValueError:
                    continue
                if r.get('url') and r.get('file') and os.path.exists(r['file']):
                    SAVED.setdefault(r['url'], r['file'])
    f = SAVED.get(url)
    return open(f, encoding='utf-8', errors='replace').read() if f else ''


def source_text(url):
    """Plain text of a source, fetched once. '' when it cannot be opened."""
    t = saved_text(url)
    if t.strip():
        return deocr(t) if 'nb.no/items/' in url else t
    if 'nb.no/items/' in url:
        return deocr(nb_text(url))
    if 'web.archive.org/web/' in url:
        t = wayback_text(url)
        if t.strip():
            return t
    t = fetched_text(url)
    return t if t.strip() else rendered_text(url)


def fetched_text(url):
    os.makedirs(CACHE, exist_ok=True)
    key = os.path.join(CACHE, hashlib.sha1(url.encode()).hexdigest())
    if os.path.exists(key + '.txt'):
        return open(key + '.txt', encoding='utf-8').read()
    if os.environ.get('VERIFY_OFFLINE'):
        return ''   # only what is already on disk
    body = subprocess.run(['curl', '-sL', '-m', '60', '-A', UA, '-w', '\n%{http_code}', url],
                          capture_output=True).stdout
    code = body.rsplit(b'\n', 1)[-1].decode('ascii', 'replace')
    body = body.rsplit(b'\n', 1)[0]
    text = ''
    if code.startswith('2') and body:
        if body[:5] == b'%PDF-':
            open(key + '.pdf', 'wb').write(body)
            text = subprocess.run(['pdftotext', '-layout', key + '.pdf', '-'],
                                  capture_output=True).stdout.decode('utf-8', 'replace')
        else:
            t = body.decode('utf-8', 'replace')
            if t.count('�') > 5:
                t = body.decode('latin-1')
            t = re.sub(r'(?is)<(script|style)\b.*?</\1>', lambda m: m.group(0) if 'application/json' in m.group(0)[:200] or '__NEXT_DATA__' in m.group(0)[:200] else ' ', t)
            text = html.unescape(re.sub(r'<[^>]+>', ' ', t))
            text = text.replace('\\u00e5', 'å').replace('\\u00f8', 'ø').replace('\\u00e6', 'æ')
    open(key + '.txt', 'w', encoding='utf-8').write(text)
    time.sleep(1.5)
    return text


def quote_found(quote, text):
    """True when the quote, or each of its ' ... '-separated parts, is in the text."""
    hay = squash(text)
    parts = [p for p in re.split(r'\s*(?:\.\.\.|…|\[\.\.\.\])\s*', deocr(quote or '')) if len(squash(p)) >= 12]
    return bool(parts) and all(squash(p).rstrip('.') in hay for p in parts)


def url_of(f):
    m = re.search(r'https?://\S+', str(f.get('source') or ''))
    return m.group(0).rstrip(').,;') if m else ''


def cmd_verify():
    os.makedirs(CACHE, exist_ok=True)
    rows = []
    for agent, orgnr, name, f in findings():
        url, kind = url_of(f), str(f.get('kind') or '')
        if 'snippet' in kind.lower():
            status = 'snippet-only'
        elif not url:
            status = 'no-url'
        else:
            text = source_text(url)
            status = 'unfetchable' if not text.strip() else ('found' if quote_found(str(f.get('quote') or ''), text) else 'quote-not-found')
            if status == 'quote-not-found' and any(o == orgnr and str(f.get('quote')).startswith(q) for o, q in READ):
                status = 'found'    # read by a person, see READ
        rows.append([status, agent, orgnr, name, f.get('year'), f.get('programme'), kind,
                     f.get('value'), f.get('quote'), url])
    w = csv.writer(open(REPORT, 'w', newline=''))
    w.writerow(['status', 'agent', 'orgnr', 'name', 'year', 'programme', 'kind', 'value', 'quote', 'source'])
    w.writerows(rows)
    from collections import Counter
    print(Counter(r[0] for r in rows))
    print('report:', REPORT)


# Confirmed in the source but not this school's figure: (orgnr, start of quote) -> why
HOLD = {
    ('974192020', 'Heltberg Private Gymnas Drammen'):
        'the Drammen school of that name, not Heltberg in Oslo; no unit for it among the 111',
}


def numbers(v):
    return tuple(sorted(set(re.findall(r'\d+(?:[.,]\d+)?', str(v)))))


def same_figure(a, b):
    """The same number for the same year and programme, whoever reported it."""
    return (numbers(a.get('value')) == numbers(b.get('value')) != ()
            and str(a.get('year'))[:4] == str(b.get('year'))[:4]
            and squash(str(a.get('programme'))) == squash(str(b.get('programme'))))


def cmd_merge():
    status = {}
    for r in csv.DictReader(open(REPORT)):
        status[(r['orgnr'], r['quote'], r['source'])] = r['status']
    path = os.path.join(HERE, 'admission-research.json')
    data = json.load(open(path))
    by = {s['orgnr']: s for s in data}
    added, repeats, held = 0, 0, []
    for agent, orgnr, name, f in findings():
        st = status.get((orgnr, str(f.get('quote')), url_of(f)), 'unchecked')
        rec = {'year': f.get('year'), 'programme': f.get('programme'), 'kind': f.get('kind'),
               'value': f.get('value'), 'quote': f.get('quote'), 'source': f.get('source')}
        if f.get('ambiguity'):
            rec['ambiguity'] = f['ambiguity']
        why = next((w for (o, q), w in HOLD.items() if o == orgnr and str(rec['quote']).startswith(q)), None)
        if st != 'found' or orgnr not in by or why:
            held.append(dict(rec, orgnr=orgnr, name=name, agent=agent, status=why or st))
            continue
        have = by[orgnr].setdefault('published_figures', [])
        if any(squash(str(h.get('quote'))) == squash(str(rec['quote'])) and str(h.get('value')) == str(rec['value'])
               for h in have):
            continue
        twin = next((h for h in have if same_figure(h, rec)), None)
        if twin:    # one figure, a second source: keep the first, note the other
            if rec['source'] != twin.get('source') and rec['source'] not in twin.setdefault('also_reported', []):
                twin['also_reported'].append(rec['source'])
                repeats += 1
            if not twin.get('also_reported'):
                twin.pop('also_reported', None)
            continue
        have.append(rec)
        added += 1
    json.dump(data, open(path, 'w'), ensure_ascii=False, indent=1)
    json.dump(held, open(os.path.join(RAW, 'unverified-findings.json'), 'w'), ensure_ascii=False, indent=1)
    # summary columns
    cpath = os.path.join(HERE, 'private-vgs.csv')
    rows = list(csv.DictReader(open(cpath)))
    for r in rows:
        s = by.get(r['orgnr'])
        if s:
            r['n_published_figures'] = str(len(s.get('published_figures') or []))
    w = csv.DictWriter(open(cpath, 'w', newline=''), fieldnames=list(rows[0].keys()), lineterminator='\n')
    w.writeheader()
    w.writerows(rows)
    print(added, 'figures merged;', repeats, 'second sources noted;', len(held), 'held back in unverified-findings.json')


if __name__ == '__main__':
    {'verify': cmd_verify, 'merge': cmd_merge}[sys.argv[1]]()
