#!/usr/bin/env python3
"""Build web/public/data/private.json: the private schools' info cards.

    .venv/bin/python3 tools/private_schools.py

A private school runs its own intake and publishes no poenggrense, so it is
not in schools.json, not in the model and has no figure on the map. This file
carries what a family can still use: where the school is, what it offers,
how one applies and how applicants are ranked, and the applicant counts that
were published with a year.

Inputs (docs/research/private-schools/, see its README):
  private-vgs.csv           NSR's register rows and the research summary
  admission-research.json   per school: application, ranking rule, sourced figures
  udir-elevtall.csv         Udir's pupils per school, level and programme
and tools/private-photos.json, the reviewed photos (tools/private_photos.py).
Only schools that still take Vg1 pupils, in the counties schools.json covers.
"""
import csv, json, os, re, sys
from collections import defaultdict
from urllib.parse import urlparse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from taxonomy import SUCCESSOR_BY_PROGRAM

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RESEARCH = os.path.join(ROOT, 'docs', 'research', 'private-schools')
OUT = os.path.join(ROOT, 'web', 'public', 'data', 'private.json')
PUPIL_YEAR = '2025-26'      # newest school year in udir-elevtall.csv
FIGURES_FROM = 2022         # older applicant counts stay in the research file
# Register units left out, with the reason (research notes, 5 Dec 2026)
EXCLUDE = {
    '930029017': "Oasen skole Strømme: no pupils in Udir's counts 2020-26; the school is the other Oasen unit",
    '982196574': "Steinerskolen Rotvoll: no pupils in Udir's counts 2020-26 and no live website",
}
# A count's programme as the researcher wrote it -> the utdanningsprogram's code
PROGRAMME_CODES = {'studiespesialisering': 'ST', 'naturbruk': 'NA', 'helse- og oppvekstfag': 'HS',
                   'el': 'EL', 'tp': 'TP'}
MONTHS = {'january': 1, 'february': 2, 'march': 3, 'april': 4, 'may': 5, 'june': 6}


def channel(text):
    """How one applies: 'school' (its own form), 'vigo', 'both', or None."""
    t = (text or '').lower()
    if not t or t.startswith('unknown'):
        return None
    if re.search(r'not (in |via )?vigo|ikke søke via vigo|own form only', t):
        return 'school'
    if t.startswith('both') or (t.startswith('own') and 'vigo' in t):
        return 'both'
    if t.startswith('vigo'):
        return 'vigo'
    return 'school' if t.startswith('own') else None


def ranking(rule):
    """What decides between applicants when there are more than places, read
    from the rule the researcher wrote down from the school's inntaksreglement.
    (The research file's own `ranking_class` label contradicts that rule for
    40 of the 87 schools - Skoleskipet Gann is labelled need-based and ranks
    on karakterpoeng - so the card does not use it.)

      grades           karakterpoeng or a grade average, after any priority groups
      grades+sport     grades and the school's assessment of the applicant's sport
      grades+audition  grades, and an audition on the music, dance and drama lines
      need             a school for pupils with a documented need: no grade ranking
      assessment       the school's own overall assessment
      priority         priority groups and a draw; grades do not rank
      None             the school has published no rule
    """
    m, summary = (rule.get('method') or '').lower(), (rule.get('summary') or '').lower()
    if not m:
        return None
    if re.search(r'special[- ]needs school|special school|pupils with special needs|hearing-impaired applicants only', summary):
        return 'need'
    if m.startswith('unknown'):
        return None
    if 'sport' in m:
        return 'grades+sport'
    if re.search(r'audition|prøvespill', m):
        return 'grades+audition'
    if (re.search(r'karakterpoeng|grade average|grade points|karaktersnitt|inntakspoeng|snittkarakter|grades \(|then grades|grades used to rank', m)
            and not re.search(r'not used|no karakterpoeng|not grades|no grade|not grade-based|only as the', m)):
        return 'grades'
    if re.search(r'need|special|learning difficult|helsepedagog', m):
        return 'need'
    if re.search(r'holistic|individual assessment', m):
        return 'assessment'
    if re.search(r'priority|lottery', m):
        return 'priority'
    return None


def deadline(text):
    """The main deadline as 'MM-DD', when the note opens with a date."""
    m = re.match(r'(?:vigo )?(\d{1,2}) (january|february|march|april|may|june)\b', (text or '').lower())
    return f'{MONTHS[m.group(2)]:02d}-{int(m.group(1)):02d}' if m else None


def rolling(text):
    """True when the rule takes applicants as they come once the dated
    deadline has passed («1 March; rolling intake while places remain»)."""
    return bool(deadline(text) and re.search(r'rolling|løpende|continuous', str(text or ''), re.I))


def school_year(text):
    """'2025/26' from the researcher's year note; None when it names no year."""
    t = str(text or '')
    m = re.match(r'\s*(20\d\d)\s*[/-]\s*(\d\d(?:\d\d)?)\b', t)
    if m:
        return f'{m.group(1)}/{m.group(2)[-2:]}'
    m = re.match(r'\s*(20\d\d)\b', t)       # a lone year is the autumn the intake was for
    if m:
        y = int(m.group(1))
        return f'{y}/{str(y + 1)[-2:]}'
    return None


def scope(text):
    """What the count covers: ('vg1', None), ('school', None) or ('programme', its name)."""
    t = re.sub(r'\s*\(.*', '', str(text or '')).strip()
    low = t.lower()
    if re.fullmatch(r'vg1( all( programmes)?)?|all vg1', low):
        return 'vg1', None
    if re.fullmatch(r'all|all levels|whole school|all vg1-vg3|school-wide', low) or low.startswith('whole school'):
        return 'school', None
    m = re.fullmatch(r'vg1 ([a-zæøå, -]+)', low)
    if m and ';' not in low and ' / ' not in low:
        return 'programme', t[4:5].upper() + t[5:]
    return None, None


def counts(value):
    """(applicants, places) from the researcher's value, or None when it is not
    one plain count: a figure that needs interpreting stays off the card."""
    v = re.sub(r'\s*\(.*', '', str(value or '')).strip().lower()
    m = re.fullmatch(r'(\d{1,4})(?: (?:applicants|applications))?(?:(?: for| /|,) (\d{1,4})(?: places)?)?', v)
    if not m:
        return None
    return int(m.group(1)), int(m.group(2)) if m.group(2) else None


def source_name(url):
    host = urlparse(url).netloc.lower()
    return re.sub(r'^www\.', '', host)


def figures(rec, own_host):
    """One applicant count per school year and scope, newest year first."""
    best = {}
    for f in rec.get('published_figures') or []:
        if f.get('figure_class') != 'applicants':
            continue
        year, (kind, prog), n = school_year(f.get('year')), scope(f.get('programme')), counts(f.get('value'))
        url = (re.search(r'https?://\S+', str(f.get('source') or '')) or [''])[0].rstrip(').,;') if f.get('source') else ''
        if not year or int(year[:4]) < FIGURES_FROM or not kind or not n or not url:
            continue
        if str(n[0]) not in re.sub(r'[ .]', '', str(f.get('quote') or '')):
            continue        # the count must stand in the quoted source text
        row = {'year': year, 'scope': kind, 'applicants': n[0], 'source': url, 'source_name': source_name(url)}
        if prog:
            row['programme'] = prog
            if prog.lower() in PROGRAMME_CODES:
                row['category'] = PROGRAMME_CODES[prog.lower()]
        if n[1]:
            row['places'] = n[1]
        key = (year, kind, (prog or '').lower())
        # two sources for one year: the one with places, then the school's own
        rank = (bool(n[1]), source_name(url) == own_host)
        if key not in best or rank > best[key][0]:
            best[key] = (rank, row)
    # Vg1 and its programmes only. A whole-school count (applicants to all
    # three years) beside them read as a sum they did not add up to, and a
    # pupil in 10. trinn applies to Vg1.
    rows = [r for _, r in best.values() if r['scope'] != 'school']
    order = {'vg1': 0, 'programme': 2}
    return sorted(rows,
                  key=lambda r: (-int(r['year'][:4]), order[r['scope']], r.get('programme', '')))


def fee(recs):
    """The school fee (skolepenger) a sheet shows, from the verified findings of
    docs/research/private-schools/fees.py: the newest school year the school
    prices, lowest to highest across its programmes, in the unit the school
    states it in. A school is free only where it says so of the whole school;
    «no fee for påbygg» is not that. Boarding prices stay in the research file."""
    src = lambda r: r.get('page') or r['source']
    tuition = [r for r in recs if r['kind'] == 'tuition']
    # a school that says Vg1 is free and prices only Vg2 and Vg3 has no figure
    # for the pupil the sheet is read by: its later years' prices are not shown
    if any(r['kind'] == 'none' and r.get('scope') == 'Vg1' for r in recs):
        tuition = [r for r in tuition if not re.match(r'Vg[23]', r.get('scope') or '')]
        if not tuition:
            return None
    if not tuition:
        free = [r for r in recs if r['kind'] == 'none' and r.get('scope') == 'all']
        return {'none': True, 'source': src(free[0])} if free else None
    newest = max(r.get('school_year') or '' for r in tuition)
    rows = [r for r in tuition if (r.get('school_year') or '') == newest]
    per = max({r['per'] for r in rows}, key=lambda u: sum(r['per'] == u for r in rows))
    rows = sorted((r for r in rows if r['per'] == per), key=lambda r: r['amount'])
    out = {'min': rows[0]['amount'], 'max': rows[-1]['amount'], 'per': per, 'source': src(rows[0])}
    if newest:
        out['year'] = newest
    # «i 10 måneder»: only where every row's own quote says how many months are paid
    said = {int(m.group(1)) if (m := re.search(r'\b(\d{1,2})\s*(?:mnd|måneder|månader)', r['quote'])) else None for r in rows}
    if per == 'month' and len(said) == 1 and None not in said:
        out['months'] = said.pop()
    # a sports school whose price has a second part that varies with the sport
    if any(r['kind'] == 'extra' for r in recs):
        out['extra'] = True
    return out


def board(recs):
    """What boarding (internat) costs, for the newest school year the school
    prices it: lowest to highest across its rooms, in the school's own unit."""
    rows = [r for r in recs if r['kind'] == 'boarding']
    if not rows:
        return None
    newest = max(r.get('school_year') or '' for r in rows)
    rows = [r for r in rows if (r.get('school_year') or '') == newest]
    per = max({r['per'] for r in rows}, key=lambda u: sum(r['per'] == u for r in rows))
    rows = sorted((r for r in rows if r['per'] == per), key=lambda r: r['amount'])
    out = {'min': rows[0]['amount'], 'max': rows[-1]['amount'], 'per': per, 'source': rows[0].get('page') or rows[0]['source']}
    if newest:
        out['year'] = newest
    if len(rows) == 1 and rows[0].get('base'):      # a base price with supplements on top
        out['from'] = True
    meals = [r['amount'] for r in recs if r['kind'] == 'meals' and r['per'] == per]
    if meals:                                       # the room is priced apart from the food
        out['meals'] = meals[0]
    return out


# The name a school uses itself, where the register's is its company's
# (decided 6 Dec 2026; nsr_name keeps the register's). Each is the name on the
# school's own home page.
OWN_NAME = {
    '974139790': 'Val videregående skole',                  # Val Skoler AS avd Vgs
    '974117797': 'Kristelig Gymnasium',                     # Kristelig gymnasium AS videregående skole
    '974117371': 'Maritim videregående skole Sørlandet',    # Stiftelsen Maritim videregående skole Sørlandet
    '888361332': 'Telemark Toppidrett Gymnas',              # Stiftelsen Telemark Toppidrett gymnas
    '973465139': 'Ljabruskolen',                            # Stiftelsen ljabruskolen - steinerskole for Elever Med Spesielle Behov
    '971816317': 'Wang Toppidrett Oslo',                    # Wang videregående Skole/ Wang Toppidrett
    # the chains' campuses, as their own pages head them (added 6 Dec 2026)
    '825308512': 'Wang Toppidrett Romerike',                # Wang Romerike AS
    '913391470': 'Wang Toppidrett Hamar',                   # Wang Hamar AS
    '995354071': 'Wang Toppidrett Tønsberg',                # Wang Tønsberg AS
    '982759846': 'Akademiet VGS Kristiansand',              # Akademiet Kristiansand AS
    '985500568': 'Akademiet VGS Drammen',                   # Akademiet Drammen AS
    '887664102': 'Akademiet VGS Oslo',                      # Akademiet Oslo AS
    '987546603': 'Akademiet VGS Sandnes',                   # Akademiet Sandnes AS
    '988938424': 'Akademiet VGS Ypsilon',                   # Akademiet Ypsilon videregående skole AS
}


def shown_name(orgnr, registered):
    """The name on the sheet: the school's own where OWN_NAME has one, else the
    register's without the company form («Drottningborg Vgs AS», «Oslo By
    steinerskole Sti» for a stiftelse). The register title-cases the
    abbreviations the schools write in capitals: «Norheim VGS», «KVS-Bygland»."""
    n = OWN_NAME.get(orgnr) or re.sub(r'\s+(AS|Sti)$', '', registered)
    return re.sub(r'\bVgs\b', 'VGS', n).replace('Kvs-', 'KVS-')


def link(text):
    """The address alone: the researcher's notes follow it in brackets
    («https://kvs.no/ (kvslyngdal.no redirects here)»), and a link that
    carried them opened nothing."""
    t = str(text or '').strip()
    m = re.match(r'https?://[^\s()]+', t)
    if m:
        return m.group(0).rstrip('.,;')
    return t if re.fullmatch(r'[\w.-]+\.[a-z]{2,}(/\S*)?', t) else ''


def programmes():
    """orgnr -> the school's programmes this year with pupils per level."""
    out = defaultdict(dict)
    for r in csv.DictReader(open(os.path.join(RESEARCH, 'udir-elevtall.csv'))):
        if r['school_year'] != PUPIL_YEAR or not r['pupils'].isdigit() or int(r['pupils']) == 0:
            continue
        code, _, name = r['programme'].partition(' - ')
        name = re.sub(r'\s+vg[1-4]$', '', name.strip(), flags=re.I)
        # the app's category for the code: Udir's «ME» is the app's «MK»
        cat = SUCCESSOR_BY_PROGRAM.get(code[:2]) or code[:2]
        p = out[r['orgnr']].setdefault((r['level'], code), {
            'code': code, 'category': cat, 'name': name, 'level': r['level'], 'pupils': 0})
        p['pupils'] += int(r['pupils'])
    return {o: sorted(ps.values(), key=lambda p: (p['level'], -p['pupils'], p['name'])) for o, ps in out.items()}


def lookup(address, fylkesnummer):
    """The address register's point for "Street 1, 0123, PLACE", in the
    school's own county. NSR writes some streets its own way («St. Olavsgate
    4-6», «Skoleskipet Gann Tømmerodden 1»), so the street is also tried
    without its leading words and, last, with «gate» as its own word."""
    sys.path.insert(0, HERE)
    from geocode import get
    from urllib.parse import urlencode
    parts = [p.strip() for p in address.split(',') if p.strip()]
    m = re.match(r'^(.*?)\s+(\d+)', parts[0])
    postnr = next((p for p in parts if re.fullmatch(r'\d{4}', p)), None)
    if not m or not postnr:
        return None
    words, number = m.group(1).split(), m.group(2)
    tries = [{'adressenavn': ' '.join(words[i:]), 'nummer': number, 'postnummer': postnr} for i in range(len(words))]
    # «St. Olavsgate» is «St. Olavs gate» in the register
    apart = re.sub(r'(?<=s)(gate|gata|vei|veg|plass)$', r' \1', m.group(1))
    if apart != m.group(1):
        tries.append({'adressenavn': apart, 'nummer': number, 'postnummer': postnr})
    for params in tries:
        hits = get('https://ws.geonorge.no/adresser/v1/sok?' + urlencode(dict(params, treffPerSide=20))).get('adresser', [])
        hits = [h for h in hits if str(h.get('kommunenummer', '')).startswith(fylkesnummer)
                and str(h.get('nummer')) == number]
        if hits:
            p = hits[0]['representasjonspunkt']
            return p['lat'], p['lon'], hits[0]['adressetekst']
    return None


def position(r, fylkesnummer):
    """NSR's coordinate; where it is 0,0 (five schools), the address register's
    point for the school's address, kept in geocode-cache.json so a rebuild
    asks nobody."""
    lat, lon = float(r['lat'] or 0), float(r['lon'] or 0)
    if lat and lon:
        return lat, lon
    path = os.path.join(RESEARCH, 'geocode-cache.json')
    cache = json.load(open(path)) if os.path.exists(path) else {}
    if r['orgnr'] not in cache:
        hit = lookup(r['address'], fylkesnummer)
        if not hit:
            return None
        cache[r['orgnr']] = {'address': r['address'], 'matched': hit[2], 'lat': round(hit[0], 5), 'lon': round(hit[1], 5)}
        json.dump(cache, open(path, 'w'), ensure_ascii=False, indent=1, sort_keys=True)
    return cache[r['orgnr']]['lat'], cache[r['orgnr']]['lon']


def main():
    public = json.load(open(os.path.join(ROOT, 'web', 'public', 'data', 'schools.json')))
    fylkesnummer = {s['fylke']: s['fylkesnummer'] for s in public['schools']}
    research = {s['orgnr']: s for s in json.load(open(os.path.join(RESEARCH, 'admission-research.json')))}
    offered = programmes()
    fees = {}
    for f in json.load(open(os.path.join(RESEARCH, 'fees.json'))):
        fees.setdefault(f['orgnr'], []).append(f)
    photos_path = os.path.join(HERE, 'private-photos.json')
    photos = json.load(open(photos_path)) if os.path.exists(photos_path) else {}
    schools = []
    for r in csv.DictReader(open(os.path.join(RESEARCH, 'private-vgs.csv'))):
        if r['in_scope'] != '1' or r['vg1_status'] != 'active' or r['county'] not in fylkesnummer:
            continue
        if r['orgnr'] in EXCLUDE:
            continue
        pos = position(r, fylkesnummer[r['county']])
        if not pos:
            print('no position, left out:', r['name'])
            continue
        rec = research.get(r['orgnr'], {})
        app = rec.get('application') or {}
        url = link(rec.get('website') or r['url'])
        own_host = source_name(url if '//' in url else 'https://' + url)
        rules = rec.get('inntaksreglement_url') or ''
        # one school's only published rules are its grunnskole's: not a link for a Vg1 applicant
        rules = '' if 'grunnskole only' in rules else link(rules)
        priv = {
            'ranking': ranking(rec.get('ranking_rule') or {}),
            'channel': channel(app.get('channel')),
            'deadline': deadline(app.get('deadline')),
            'rolling': rolling(app.get('deadline')),
            'rules_url': rules if rules.startswith('http') else None,
            'pupil_year': PUPIL_YEAR,
            'programmes': offered.get(r['orgnr'], []),
            'figures': figures(rec, own_host),
            'fee': fee(fees.get(r['orgnr'], [])),
            'board': board(fees.get(r['orgnr'], [])),
        }
        schools.append({
            'name': shown_name(r['orgnr'], r['name']), 'fylke': r['county'], 'fylkesnummer': fylkesnummer[r['county']],
            'kommune': r['kommune'], 'orgnr': r['orgnr'], 'url': url,
            # the register now and then opens an address with the school's name
            'address': re.sub(r'^' + re.escape(re.sub(r'\s+(AS|Sti)$', '', r['name'])) + r'[\s,]+', '', r['address']),
            'lat': pos[0], 'lon': pos[1],
            'round': None, 'programs': [], 'nsr_name': r['name'],
            'priv': {k: v for k, v in priv.items() if v not in (None, [])},
        })
        ph = photos.get(r['orgnr'])
        if ph:      # the fields a public school's photo has in schools.json
            # a school's own photo is credited to the name the sheet shows
            bare = re.sub(r'\s+(AS|Sti)$', '', r['name'])
            own = lambda t: t.replace(r['name'], schools[-1]['name']).replace(bare, schools[-1]['name']) if t else t
            schools[-1].update({k: v for k, v in {
                'photo': ph['photo'], 'photo_source': ph.get('source'), 'photo_page': ph.get('page'),
                'photo_credit': own(ph.get('credit')), 'photo_license': own(ph.get('license')),
                'photo_position': ph.get('position')}.items() if v})
    schools.sort(key=lambda s: (s['fylke'], s['name']))
    json.dump({'schools': schools, 'pupil_year': PUPIL_YEAR}, open(OUT, 'w'), ensure_ascii=False, separators=(',', ':'))
    n = len(schools)
    has = lambda k: sum(k in s['priv'] for s in schools)
    print(f'{n} private schools -> {os.path.relpath(OUT, ROOT)} ({os.path.getsize(OUT) // 1024} kB)')
    print(f"programmes {has('programmes')}, ranking {has('ranking')}, channel {has('channel')}, "
          f"deadline {has('deadline')}, rules link {has('rules_url')}, photo {sum('photo' in s for s in schools)}, applicant figures {has('figures')}, school fee {has('fee')}, boarding {has('board')} "
          f"({sum(len(s['priv'].get('figures', [])) for s in schools)} rows)")


if __name__ == '__main__':
    main()
