#!/usr/bin/env python3
"""First-choice applicants per place in March, by school and programme.

    .venv/bin/python3 tools/applicants.py [-v]     # -v lists the rows left out

Some counties publish, days after the 1 March deadline, how many applicants
have each programme as their first choice. This reads the copies in
sources/sokertall/ (one file per county and year), matches every row to a
series of schools.json, and writes data/applicants.csv. A row that does not
match one series clearly is left out and counted, never guessed.

  Oslo       every Vg1 programme, with places
  Rogaland   the programmes the county chose to list (oversubscribed), with places
  Innlandet  every programme, without places. The pupils admitted in August
             stand in for them, which nobody knows in March: these rows can
             measure the effect but not make a forecast (`places_basis`)
"""
import collections
import csv
import difflib
import html
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
SRC = os.path.join(ROOT, 'sources', 'sokertall')
ADMITTED = os.path.join(ROOT, 'sources', 'innlandet', 'innlandet-{}-sokere-og-inntatte-per-skole-og-programomrade.pdf')
DATA = os.path.join(ROOT, 'web', 'public', 'data', 'schools.json')
OUT = os.path.join(ROOT, 'data', 'applicants.csv')
FIELDS = ['fylke', 'year', 'school', 'program', 'level', 'series', 'places', 'places_basis', 'applicants']

# the county's own short form -> the dataset's name, both as key() writes them
ALIAS = {'påbygg': 'påbyggtilgenerellstudiekompetanse',
         'informasjonsteknologiogmedieproduksjon': 'itogmedieproduksjon',
         'informteknogmedieprod': 'itogmedieproduksjon',
         'informteknogmedieprodinformteknsk': 'itogmedieproduksjonsk',
         'helseogoppvekstmstudiekompetanse': 'helseogoppvekstfagskår'}


def key(text):
    return re.sub(r'[^a-zæøå]', '', text.lower())


def program_key(text):
    k = key(text)
    return ALIAS.get(k, k)


def school_key(text):
    return key(re.sub(r'(videreg[åa]ende|vidareg[åa]ande|videreg) (skole|skule)|vgs|skole$', '', text.lower()))


def number(text):
    digits = re.sub(r'\s', '', text)
    return int(digits) if digits.isdigit() else None


def html_tables(path):
    clean = lambda x: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', x))).strip()
    with open(path, encoding='utf-8') as fh:
        page = fh.read()
    return [[[clean(c) for c in re.findall(r'<t[dh].*?</t[dh]>', tr, re.S)] for tr in re.findall(r'<tr.*?</tr>', t, re.S)]
            for t in re.findall(r'<table.*?</table>', page, re.S)]


# ---- one reader per county: (school, level, programme, places or None, applicants)
def oslo(path, year):
    """The first table with figures is Vg1: programme, school, places, applicants."""
    for table in html_tables(path):
        rows = [(r[1], 'Vg1', r[0], number(r[2]), number(r[3])) for r in table
                if len(r) == 4 and number(r[2]) is not None and number(r[3]) is not None]
        if rows:
            return rows
    raise ValueError(f'{path}: no table of places and applicants')


def rogaland(path, year):
    """One table: school, «VG1 programme», places, applicants."""
    rows = []
    for r in html_tables(path)[0][1:]:
        m = re.match(r'(?i)vg(\d)\s+(.*)', r[1])
        if not m or number(r[2]) is None or number(r[3]) is None:
            raise ValueError(f'{path}: unexpected row {r}')
        rows.append((r[0], f'Vg{m[1]}', m[2], number(r[2]), number(r[3])))
    return rows


def _pdf_rows(path, col):
    """(school, level, programme, figure in column `col`) of Innlandet's matrices."""
    import pdfplumber
    out, school, level = [], None, None
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            for table in page.extract_tables():
                for row in table:
                    c = [(x or '').replace('\n', ' ').strip() for x in row]
                    if len(c) < 5:
                        continue
                    if c[0] and not c[0].startswith(('Skole', 'Sum')):
                        school = c[0]
                    level = f'Vg{c[1]}' if c[1].isdigit() else level
                    if c[2] and c[2] != 'Programområde' and number(c[col]) is not None and school:
                        out.append((school, level, c[2], number(c[col])))
    return out


def closest(k, options, cut):
    got = difflib.get_close_matches(k, options, 1, cut)
    return got[0] if got else None


def innlandet(path, year):
    """Applicants from the March matrix, places from the August one's admitted."""
    admitted = collections.defaultdict(dict)
    for school, level, prog, n in _pdf_rows(ADMITTED.format(year), 4):
        admitted[school_key(school), level][program_key(prog)] = n
    schools = sorted({s for s, _ in admitted})
    rows = []
    for school, level, prog, n in _pdf_rows(path, 4):
        group = admitted.get((closest(school_key(school), schools, 0.6), level), {})
        hit = closest(program_key(prog), list(group), 0.88)
        if hit and group[hit] > 0:
            rows.append((school, level, prog, group[hit], n))
    return rows


COUNTIES = {'oslo': ('Oslo', oslo, 'published'), 'rogaland': ('Rogaland', rogaland, 'published'),
            'innlandet': ('Innlandet', innlandet, 'admitted in August')}


# ---- matching
def series_of(data, fylke):
    """{(school key, level): [(programme key, series id, school, programme)]}"""
    out = collections.defaultdict(list)
    for s in data['schools']:
        if s['fylke'] != fylke:
            continue
        seen = collections.Counter()
        for p in s['programs']:
            k = p['program'].lower()
            out[school_key(s['name']), p['level']].append(
                (program_key(k), f'{fylke}|{s["name"]}|{k}|{p["level"]}|{seen[k]}', s['name'], p['program']))
            seen[k] += 1
    return out


def match(row, series, names):
    """(score, the one series a published row belongs to), or None when that is
    unclear. The score is 1 where the names are the same."""
    school, level, prog = row[:3]
    options = series.get((closest(school_key(school), names, 0.75), level), [])
    scored = sorted(((difflib.SequenceMatcher(None, program_key(prog), o[0]).ratio(), i) for i, o in enumerate(options)),
                    reverse=True)
    if not scored or scored[0][0] < 0.8 or (len(scored) > 1 and scored[0][0] - scored[1][0] < 0.03):
        return None
    return scored[0][0], options[scored[0][1]]


def main():
    with open(DATA) as fh:
        data = json.load(fh)
    out = []
    for name in sorted(os.listdir(SRC)):
        m = re.fullmatch(r'([a-z]+)-(\d{4})\.(html|pdf)', name)
        if not m:
            sys.exit(f'{name}: expected <county>-<year>.html or .pdf')
        fylke, read, basis = COUNTIES[m[1]]
        series = series_of(data, fylke)
        names = sorted({s for s, _ in series})
        rows = read(os.path.join(SRC, name), int(m[2]))
        claims = collections.defaultdict(list)
        for r in rows:
            hit = match(r, series, names)
            if hit:
                claims[hit[1][1]].append((hit[0], r, hit[1]))
        # two rows on one series: the one with the series' own name has it, and
        # without exactly one of those neither is safe
        kept = []
        for c in claims.values():
            exact = [x for x in c if x[0] == 1] if len(c) > 1 else c
            if len(exact) == 1:
                kept.append(exact[0][1:])
        out += [dict(fylke=fylke, year=int(m[2]), school=h[2], program=h[3], level=r[1], series=h[1],
                     places=r[3], places_basis=basis, applicants=r[4]) for r, h in kept]
        print(f'{name}: {len(rows)} rows, {len(kept)} matched')
        if '-v' in sys.argv:
            left = {id(r) for r in rows} - {id(r) for r, _ in kept}
            print(*(f'    left out: {r}' for r in rows if id(r) in left), sep='\n')
    with open(OUT, 'w', newline='') as fh:
        w = csv.DictWriter(fh, FIELDS)
        w.writeheader()
        w.writerows(sorted(out, key=lambda r: (r['fylke'], r['year'], r['series'])))
    print(f'{len(out)} rows -> {os.path.relpath(OUT, ROOT)}')


if __name__ == '__main__':
    main()
