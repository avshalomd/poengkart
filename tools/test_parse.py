#!/usr/bin/env python3
"""Regression tests for the parsed dataset.

Every assertion here encodes a defect found by the 2026-08-19 QA audit, which
verified values independently (pdfplumber coordinates + rendered PDF pages).
Run after any parser change:  .venv/bin/python3 tools/test_parse.py
"""

import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = json.load(open(os.path.join(HERE, '..', 'web', 'public', 'data', 'schools.json')))
# Rogaland-specific assertions are scoped to Rogaland so they keep meaning as
# other counties are added; national invariants are checked over everything.
ROGALAND = [s for s in DATA['schools'] if s.get('fylke', 'Rogaland') == 'Rogaland']
SCHOOLS = {s['name']: s for s in ROGALAND}

fails, checks = [], 0


def check(desc, cond, detail=''):
    global checks
    checks += 1
    if not cond:
        fails.append(f'{desc}' + (f' — {detail}' if detail else ''))


# --- unit: the cell classifier (2 Sept 2026 review) ---------------------
# Course-code digits leak into PDF tables as bare integers; a printed decimal
# separator never comes from a code, so a low decimal is a real poenggrense.
sys.path.insert(0, HERE)
import common  # noqa: E402
check('a printed decimal below 8 is a threshold, not noise', common.classify_cell('5,6') == 5.6)
check('a bare integer below 8 is still treated as noise by default', common.classify_cell('5') is None)
check('a bare integer at or above 8 is a threshold', common.classify_cell('36') == 36.0)
# a dropped digit only resolves an implausible figure into a plausible one;
# two plausible figures that differ by a digit are a real disagreement
check('3,9 beside 38,9 is a dropped digit', common.dropped_digit(3.9, 38.9) == 38.9)
check('8,0 beside 38,0 is not', common.dropped_digit(8.0, 38.0) is None)
check('a 0 cell beside 40,0 is a state, not a dropped digit', common.dropped_digit(0, 40.0) is None)


def progs(school_sub, prog_sub=None, level=None):
    out = []
    for name, s in SCHOOLS.items():
        if school_sub.lower() not in name.lower():
            continue
        for p in s['programs']:
            if prog_sub and prog_sub.lower() not in p['program'].lower():
                continue
            if level and p['level'] != level:
                continue
            out.append(p)
    return out


def value(school_sub, prog_exact, year, level=None):
    for p in progs(school_sub, prog_exact, level):
        if p['program'].lower() == prog_exact.lower() and str(year) in p['values']:
            return p['values'][str(year)]
    return None


# --- shape -------------------------------------------------------------
check('Rogaland has 25 schools', len(ROGALAND) == 25, f'got {len(ROGALAND)}')
check('years cover 2018-2026 contiguously',
      set(range(2018, 2027)) <= set(DATA['years'])
      and DATA['years'] == sorted(set(DATA['years'])), str(DATA['years']))
cells = [(s['name'], p, y, v) for s in ROGALAND for p in s['programs']
         for y, v in p['values'].items()]
nat_cells = [(s['name'], p, y, v) for s in DATA['schools'] for p in s['programs']
             for y, v in p['values'].items()]
check('>= 3400 cells', len(cells) >= 3400, f'got {len(cells)}')
n2018 = sum(1 for _, _, y, _ in cells if y == '2018')
check('2018 coverage restored (>= 340 cells)', n2018 >= 340, f'got {n2018}')
# one school (Mo og Øyrane, merged away) has no locatable address in NSR,
# Kartverket addresses or the place-name register
UNLOCATABLE = {'Mo og Øyrane vidaregåande skule'}
ungeocoded = [s['name'] for s in DATA['schools'] if not s.get('lat')]
check('every locatable school is geocoded',
      set(ungeocoded) <= UNLOCATABLE, str(ungeocoded[:5]))
check('at least 99% of schools are on the map',
      len(ungeocoded) <= max(1, len(DATA['schools']) // 100), f'{len(ungeocoded)} missing')

# --- national invariants (hold for every county) -----------------------
check('every school has a county', all(s.get('fylke') for s in DATA['schools']),
      str([s['name'] for s in DATA['schools'] if not s.get('fylke')][:5]))
# Buskerud and Trøndelag genuinely do not state a round; that must be
# declared in the county metadata rather than silently assumed
noted = {c['fylke'] for c in DATA['counties'] if c.get('round') or c.get('round_note')}
check('every county states its intake round or documents that it does not',
      {s['fylke'] for s in DATA['schools']} <= noted,
      str(sorted({s['fylke'] for s in DATA['schools']} - noted)))
check('counties metadata present and counted',
      bool(DATA.get('counties')) and all(c.get('schools') for c in DATA['counties']),
      str(DATA.get('counties')))
check('coordinates inside Norway',
      all(57 < s['lat'] < 72 and 4 < s['lon'] < 32 for s in DATA['schools'] if s.get('lat')),
      str([(s['name'], s.get('lat'), s.get('lon')) for s in DATA['schools']
           if s.get('lat') and not (57 < s['lat'] < 72 and 4 < s['lon'] < 32)][:3]))
nat_statuses = {v for _, _, _, v in nat_cells if isinstance(v, str)}
check('only known statuses nationally', nat_statuses <= {'open', 'F', 'U', 'D'}, str(nat_statuses))
# 0,0 is a real published value in Akershus ("flere med 0,0 i poengsum står
# igjen på venteliste og ikke har fått plass"), so the national floor is 0
nat_absurd = [(s, p['program'], y, v) for s, p, y, v in nat_cells
              if isinstance(v, (int, float)) and not (0 <= v <= 65)]
check('no out-of-range thresholds nationally', not nat_absurd, str(nat_absurd[:3]))
zero_counties = {s['fylke'] for s in DATA['schools'] for p in s['programs']
                 for v in p['values'].values() if v == 0}
# verified against each source: Akershus documents it in a footnote,
# Innlandet/Vestland print a literal 0 in the table, and Nordland prints «0,0»
# in its 2019-21 table with no legend (NORDLAND_ZERO in its extractor)
check('0,0 appears only where the source publishes it',
      zero_counties <= {'Akershus', 'Innlandet', 'Nordland', 'Vestland'}, str(sorted(zero_counties)))
# a figure between 0 and 10 is real: the last one admitted had grades
# missing, and Oslo scores fewer than seven grades as their sum / 16 x 10
# (Inntakskontoret, 5 Oct 2026). It is kept as printed; the model reads it as
# everyone with a full grade record admitted (cell_state in model.py)
_etter = next((p['values'].get('2026') for s in DATA['schools'] if s['name'].startswith('Etterstad')
               for p in s['programs'] if p['program'] == 'Restaurant- og matfag' and p['level'] == 'Vg1'), None)
check('Etterstad Vg1 Restaurant- og matfag 2026 keeps the printed «6,0»', _etter == 6.0, str(_etter))
# Rogaland's 2024-2026 edition prints «3,0» here (p1, Vg2 block), below the
# lowest possible score; the county confirmed on 23 Sept 2026 that there were
# free places (POENG-34), and the extractor's COUNTY_CORRECTIONS applies it
_berg = value('Bergeland', 'Medier og kommunikasjon', 2026, 'Vg2')
check('Bergeland Vg2 Medier og kommunikasjon 2026 is «ingen venteliste», as the county corrected it',
      _berg == 'open', str(_berg))
nat_uncat = sorted({f'{s}: {p["program"]}' for s, p, _, _ in nat_cells if p['category'] == 'annet'})
check('every programme categorised nationally', not nat_uncat, str(nat_uncat[:5]))
check('no duplicate (county, school)',
      len({(s['fylke'], s['name']) for s in DATA['schools']}) == len(DATA['schools']))

# --- gates from the 2 Sept 2026 review: photos vanished after ingest
# twice, and a school with no current figure is the first thing a user sees
import subprocess
try:
    prev = json.loads(subprocess.run(['git', 'show', 'HEAD:web/public/data/schools.json'],
                                     capture_output=True, text=True, check=True, cwd=HERE).stdout)
    # the baseline in today's spelling: a school respelled by
    # common.school_name() is the same school, and must keep what it had
    from common import school_name
    for s in prev['schools']:
        s['name'] = school_name(s['name'])
    had = {(s['fylke'], s['name']) for s in prev['schools'] if s.get('photo')}
    have = {(s['fylke'], s['name']) for s in DATA['schools'] if s.get('photo')}
    lost = sorted(had - have)
    check('no school lost its photo since the last commit', not lost, str(lost[:5]))
    # coordinates and links are keyed by school, not programme; renaming a
    # programme must never move a school's identity (13 Sept 2026)
    _had = {(s['fylke'], s['name'], f) for s in prev['schools'] for f in ('lat', 'url') if s.get(f)}
    # a link that was another school's is taken away on purpose: Berg (closed
    # 2013) wore Heltberg private gymnas's website until 6 Dec 2026
    _had -= {('Oslo', 'Berg videregående skole', 'url')}
    _have = {(s['fylke'], s['name'], f) for s in DATA['schools'] for f in ('lat', 'url') if s.get(f)}
    check('no school lost its coordinates or link since the last commit',
          not (_had - _have), str(sorted(_had - _have)[:5]))
except Exception:   # no git, or first build: the coverage floor still holds
    check('no school lost its photo since the last commit (skipped: no git baseline)', True)
    check('no school lost its coordinates or link since the last commit (skipped)', True)

# Forecasts are keyed by series — lower-case programme name, level, occurrence,
# counted the way web/src/helpers.ts and test_model.py count them — so a renamed
# programme must be refitted, never left pointing at a name that is gone
_MODEL_P = os.path.join(HERE, '..', 'web', 'public', 'data', 'model.json')
if os.path.exists(_MODEL_P):
    _series = {}
    for s in DATA['schools']:
        _occ, _keys = {}, _series.setdefault(f"{s['fylke']}|{s['name']}", set())
        for p in s['programs']:
            k = p['program'].lower()
            o = _occ.get(k, 0)
            _occ[k] = o + 1
            _keys.add(f"{k}|{p['level']}|{o}")
    _orph = sorted((sid, k) for sid, e in json.load(open(_MODEL_P))['schools'].items()
                   for k in (e.get('programs') or {}) if k not in _series.get(sid, set()))
    check('every forecast in model.json belongs to a published series', not _orph, str(_orph[:4]))
else:
    check('every forecast in model.json belongs to a published series (skipped: no model)', True)
with_photo = sum(1 for s in DATA['schools'] if s.get('photo'))
# 75 %, not 80 %, since 22 Dec 2026: Trøndelag's schools moved to new sites and
# 30 photo addresses died with the old ones. 17 were replaced; the other 13
# schools show their location map until someone has looked at a new photo
check('photo coverage >= 75%', with_photo >= 0.75 * len(DATA['schools']), f'{with_photo}/{len(DATA["schools"])}')


def newest_numeric(s):
    ys = sorted({y for p in s['programs'] for y in p['values']})
    return ys and any(isinstance(p['values'].get(ys[-1]), (int, float)) and p['values'][ys[-1]] > 0
                      for p in s['programs'])


# "ingen venteliste" and "0" are states, not poenggrenser, so a school whose
# every programme admitted everyone lands here too. Each of these was looked
# at (2 Sept 2026); a school joining or leaving the list fails until it is
NO_NEWEST_FIGURE = {
    ('Akershus', 'Drømtorp'), ('Akershus', 'Eikeli'),
    ('Innlandet', 'Nord-Gudbrandsdal vgs, avd. Dombås'),
    ('Innlandet', 'Raufoss videregående skole avd Dokka'),
    ('Innlandet', 'Storsteigen videregående skole'),
    # Hedmark's last table with the school (2018): both rows «ledige plasser»
    ('Innlandet', 'Midt-Østerdal videregående skole'),
    # Nordland 2021: the one row prints «0,0» (NORDLAND_ZERO), not a poenggrense
    ('Nordland', 'Nord-Salten videregående skole avd Steigen'),
    ('Rogaland', 'Stavanger Offshore Tekniske skole'),
    # Mære, Røros, Selbu, Verdal and Åfjord left with 2026/27, when each printed
    # a figure (checked against the county's list version of the tables)
    ('Trøndelag', 'Grong videregående skole'), ('Trøndelag', 'Inderøy videregående skole'),
    ('Trøndelag', 'Kyrksæterøra videregående skole'), ('Trøndelag', 'Meråker videregående skole'),
}
without = {(s['fylke'], s['name']) for s in DATA['schools'] if not newest_numeric(s)}
check('the schools with no poenggrense in their newest year are the 12 known ones',
      without == NO_NEWEST_FIGURE,
      f'new: {sorted(without - NO_NEWEST_FIGURE)} gone: {sorted(NO_NEWEST_FIGURE - without)}')

# --- QA D2: two tables on one page were merged under one school --------
check('St. Olav does not carry Sola flyfag', not progs('St. Olav', 'flyfag'))
check('St. Olav does not carry Sola avionikk', not progs('St. Olav', 'avionik'))
check('Katedralskole does not carry Offshore brønnteknikk',
      not progs('Katedralskole', 'brønnteknikk'))
check('Sola keeps its own flyfag', bool(progs('Sola videregående', 'flyfag')))
check('Offshore keeps brønnteknikk', bool(progs('Offshore', 'brønnteknikk')))
check('St. Olav studiespes 2019 = 39.4', value('St. Olav', 'Studiespesialisering', 2019) == 39.4,
      str(value('St. Olav', 'Studiespesialisering', 2019)))
check('St. Olav studiespes 2020 = 43.0', value('St. Olav', 'Studiespesialisering', 2020) == 43.0,
      str(value('St. Olav', 'Studiespesialisering', 2020)))
check('Sola idrettsfag 2019 = 34.7',
      value('Sola videregående', 'Idrettsfag', 2019, 'Vg1') == 34.7,
      str(value('Sola videregående', 'Idrettsfag', 2019, 'Vg1')))

# --- QA D3: Kopervik 2024 lost to a source header typo -----------------
kop2024 = [p for p in progs('Kopervik') if '2024' in p['values']]
check('Kopervik has 2024 data', len(kop2024) >= 10, f'{len(kop2024)} programs')
check('Kopervik Realfag 2024 = 36.7', value('Kopervik', 'Realfag', 2024) == 36.7,
      str(value('Kopervik', 'Realfag', 2024)))
check('Kopervik Idrettsfag Vg1 2024 = open',
      value('Kopervik', 'Idrettsfag', 2024, 'Vg1') == 'open',
      str(value('Kopervik', 'Idrettsfag', 2024, 'Vg1')))

# --- QA D1: 2019-2020 file column collapse -----------------------------
check('Dalane Elenergi 2018 = 34.4', value('Dalane', 'Elenergi', 2018) == 34.4,
      str(value('Dalane', 'Elenergi', 2018)))
check('Dalane Elenergi 2019 = 36.7', value('Dalane', 'Elenergi', 2019) == 36.7,
      str(value('Dalane', 'Elenergi', 2019)))
check('Åkrehamn Elenergi 2019 = 44.4', value('Åkrehamn', 'Elenergi', 2019) == 44.4,
      str(value('Åkrehamn', 'Elenergi', 2019)))
check('Ølen Elektrofag 2019 = 35.6', value('Ølen', 'Elektrofag', 2019) == 35.6,
      str(value('Ølen', 'Elektrofag', 2019)))

# --- QA D4: garbage rows / absurd values -------------------------------
bad_names = [f'{s}: {p["program"]}' for s, p, _, _ in cells
             if re.search(r'\s\d+(?:,\d+)?$', p['program'])]
check('no threshold glued onto a program name', not bad_names, str(bad_names[:3]))
glued = [f'{s}: {p["program"]}' for s, p, _, _ in cells
         if re.search(r'ventelis|fortrinn|fortinn|utgår|ledige|dokumentasjon',
                      p['program'], re.I)]
check('no value token glued into a program name', not glued, str(glued[:3]))
# the noise floor lives in the classifier (bare integers only); a printed
# figure between 0 and 10 and a printed 0,0 are both kept
absurd = [(s, p['program'], y, v) for s, p, y, v in cells
          if isinstance(v, (int, float)) and not (0 <= v <= 65)]
check('no absurd thresholds', not absurd, str(absurd[:3]))
uncat = sorted({f'{s}: {p["program"]}' for s, p, _, _ in cells if p['category'] == 'annet'})
check('every program categorised', not uncat, str(uncat[:5]))

# --- known-good values that must never regress -------------------------
check('Bryne ST 2023 = 38.8', value('Bryne', 'Studiespesialisering', 2023) == 38.8)
check('Bryne ST 2024 = 36.5', value('Bryne', 'Studiespesialisering', 2024) == 36.5)
check('Bryne ST 2025 = 37.7', value('Bryne', 'Studiespesialisering', 2025) == 37.7)
# the 2024-2026 edition (vilbli, 07.09.2026) brings 2026; its 2024 and 2025
# columns reprint the previous edition, so the two figures above also guard
# the merge order (newest file wins)
check('Bryne ST 2026 = 31.0', value('Bryne', 'Studiespesialisering', 2026) == 31.0,
      str(value('Bryne', 'Studiespesialisering', 2026)))
check('Bergeland Helse- og oppvekstfag 2026 = 30.2',
      value('Bergeland', 'Helse- og oppvekstfag', 2026, 'Vg1') == 30.2,
      str(value('Bergeland', 'Helse- og oppvekstfag', 2026, 'Vg1')))
n2026_rog = sum(1 for _, _, y, _ in cells if y == '2026')
check('Rogaland 2026 has >= 380 cells', n2026_rog >= 380, f'got {n2026_rog}')
check('Bergeland ST discontinued in 2019',
      value('Bergeland', 'Studiespesialisering', 2019) == 'U',
      str(value('Bergeland', 'Studiespesialisering', 2019)))
check('Sauda Ambulansefag 2025 = 53.8', value('Sauda', 'Ambulansefag', 2025) == 53.8,
      str(value('Sauda', 'Ambulansefag', 2025)))
# the 2019-2020 edition prints Sola's Vg2 flyfag 2019 as "3,9" where its own
# page 7 and the 2021-22 edition print 38,9: a dropped digit, so the fuller
# figure wins and the year is not doubted (fix round 1, 2 Sept 2026)
check('Sola Flyfag Vg2 2019 = 38.9 (dropped digit resolved)',
      value('Sola videregående', 'Flyfag, Landslinje', 2019, 'Vg2') == 38.9,
      str(value('Sola videregående', 'Flyfag, Landslinje', 2019, 'Vg2')))
check('Sola has no uncertain_years',
      not SCHOOLS['Sola videregående skole'].get('uncertain_years'),
      str(SCHOOLS['Sola videregående skole'].get('uncertain_years')))

# --- semantics ---------------------------------------------------------
statuses = {v for _, _, _, v in cells if isinstance(v, str)}
check('only known statuses', statuses <= {'open', 'F', 'U', 'D'}, str(statuses))
check('documentation status present (IB/toppidrett)',
      any(v == 'D' for _, _, _, v in cells))

# --- national QA audit 2026-08-20: defects that must not come back ------
def county(name):
    return [s for s in DATA['schools'] if s['fylke'] == name]


def ccells(name):
    return [(s['name'], p, y, v) for s in county(name) for p in s['programs']
            for y, v in p['values'].items()]

# Vestland: the parser skipped every page that did not repeat the header,
# losing 68% of the county and four schools outright
vest = {s['name'] for s in county('Vestland')}
check('Vestland keeps header-less continuation pages', len(ccells('Vestland')) > 2500,
      f'{len(ccells("Vestland"))} cells')
for missing in ('Bergen katedralskole', 'Langhaugen', 'Os gymnas', 'Firda'):
    check(f'Vestland includes {missing}', any(missing in n for n in vest))

# Trøndelag: a too-narrow Grep code pattern slid values onto the previous
# column, publishing music/dance/drama under "Kunst, design og arkitektur"
tr_progs = {p['program'] for s in county('Trøndelag') for p in s['programs']}
check('Trøndelag has music/dance/drama', any('Musikk' in p for p in tr_progs), str(sorted(tr_progs)[:6]))
tr_pairs = [(s['name'], p['program']) for s in county('Trøndelag') for p in s['programs']]
check('Trøndelag has no duplicate school+programme', len(tr_pairs) == len(set(tr_pairs)))

# Oslo: the page title bled into the rotated column headers for 2022
oslo_progs = {p['program'] for s in county('Oslo') for p in s['programs']}
check('Oslo programme names are clean',
      not [p for p in oslo_progs if p[:1].islower() or len(p) < 5],
      str([p for p in oslo_progs if p[:1].islower() or len(p) < 5][:4]))
blindern = [p for s in county('Oslo') if 'Blindern' in s['name']
            for p in s['programs'] if p['program'] == 'Studiespesialisering']
check('Oslo 2022 lands on the right series',
      bool(blindern) and blindern[0]['values'].get('2022') == 44.6,
      str(blindern[0]['values'] if blindern else None))

# Innlandet 2024–2026: page 18 ends on «1 Idrettsfag 46,3 44,4 41,9» and the school's
# name, Øvrebyen, is printed at the top of page 19. The row was read under the school
# above it (Hadeland), collided with that school's own Idrettsfag, and Øvrebyen's most
# competitive programme had no 2026 figure (QA 21 Sept 2026).
_idr = {n.split()[0]: v for n, p, y, v in ccells('Innlandet')
        if p['program'] == 'Idrettsfag' and p['level'] == 'Vg1' and y == '2026'}
check('a row printed before its school name across a page break goes to that school',
      _idr.get('Øvrebyen') == 41.9 and _idr.get('Hadeland') == 49.1,
      f"Øvrebyen {_idr.get('Øvrebyen')}, Hadeland {_idr.get('Hadeland')}")

# QA 21 Sept 2026, second round. Buskerud prints several queues in one cell
# («51,3 fotball / 46,5 håndball / …»): one row per queue, not the first figure.
_bus = {(n, p['program']): v for n, p, y, v in ccells('Buskerud') if y == '2025'}
check('a Buskerud cell holding several queues becomes one row per queue',
      _bus.get(('Drammen', 'Idrettsfag, toppidrett, håndball')) == 46.5
      and _bus.get(('Drammen', 'Idrettsfag, toppidrett, fotball')) == 51.3
      and _bus.get(('St. Hallvard', 'Musikk, dans og drama, drama')) == 41.1
      and ('Drammen', 'Idrettsfag, toppidrett') not in _bus,
      str({k: v for k, v in _bus.items() if 'topp' in k[1] or 'drama' in k[1].lower()}))
# QA 7 Oct 2026: a queue printed «Alle» (2026/27: «… / Alle langrenn/svømming***»)
# broke the split, and the cell fell back to its first figure as an unsplit series
_bus26 = {(n, p['program']): v for n, p, y, v in ccells('Buskerud') if y == '2026'}
check('a Buskerud shared cell with an «Alle» queue still splits into its queues',
      _bus26.get(('Drammen', 'Idrettsfag, toppidrett, håndball')) == 47.5
      and _bus26.get(('Drammen', 'Idrettsfag, toppidrett, langrenn/svømming')) == 'open'
      and _bus26.get(('St. Hallvard', 'Musikk, dans og drama, musikk')) == 25.0
      and _bus26.get(('St. Hallvard', 'Musikk, dans og drama, dans')) == 'open'
      and ('Drammen', 'Idrettsfag, toppidrett') not in _bus26
      and ('St. Hallvard', 'Musikk, dans og drama') not in _bus26,
      str({k: v for k, v in _bus26.items() if 'topp' in k[1] or 'dans' in k[1]}))
# 9 Nov 2026: Buskerud footnotes its asterisked cells «Poenggrense er kun
# veiledende» (YSK by interview, MDD and toppidrett up to 50 % by skill). The
# figure was kept and the mark dropped, so Hønefoss YSK read 57,8 as an
# ordinary threshold and got a chance from grade points alone.
_busg = {(n, p['program']): p.get('guide') or {} for n, p, y, v in ccells('Buskerud')}
check('Buskerud\'s footnoted cells carry the county\'s mark, and only those cells do',
      _busg.get(('Hønefoss', 'Helse- og oppvekstfag, YSK 4 år')) == {'2025': 1, '2026': 1}
      and _busg.get(('Drammen', 'Idrettsfag, toppidrett, håndball')) == {'2025': 3, '2026': 3}
      and _busg.get(('St. Hallvard', 'Musikk, dans og drama, dans')) == {'2025': 2, '2026': 2}
      and _busg.get(('Kongsberg', 'Musikk, dans og drama')) == {'2025': 2}     # 2024 is «**» alone: D, no figure to qualify
      and sum('2026' in g for g in _busg.values()) == 11
      and not any(p.get('guide') for s_ in DATA['schools'] if s_['fylke'] != 'Buskerud' for p in s_['programs']),
      str({k: g for k, g in _busg.items() if g}))
# QA 7 Oct 2026: Vestland's 3. inntak cells go through the same renames as the
# 1. inntak ones («Førde vgs, avd Høyanger» is Høyanger), or the school loses them
_hoy = {(p['program'], p['level']): (p.get('values_r3') or {}).get('2026')
        for s in county('Vestland') if s['name'].startswith('Høyanger') for p in s['programs']}
check('Høyanger keeps its 2026 3. inntak cells',
      _hoy.get(('Teknologi- og industrifag', 'Vg1')) == 30.6
      and _hoy.get(('Studiespesialisering', 'Vg1')) == 'open', str(_hoy))
# QA 7 Oct 2026: from 2025/26 Møre og Romsdal's report labels Vg4 toppidrett
# «Vg3»; the Grep code says Vg4, and the Vg3 row keeps its own figure
_mro = {(s['name'].split()[0], p['level'], p['program']): p['values']
        for s in county('Møre og Romsdal') for p in s['programs'] if 'toppidrett' in p['program']}
check('Møre og Romsdal Vg4 toppidrett is not read as Vg3',
      _mro.get(('Molde', 'Vg3', 'Realfag, toppidrett'), {}).get('2026') == 33.8
      and _mro.get(('Molde', 'Vg3', 'Språk/samf.fag/økonomi, toppidrett'), {}).get('2026') == 27.5
      and '2025' in _mro.get(('Ålesund', 'Vg4', 'Realfag, toppidrett'), {}),
      str({k: v for k, v in _mro.items() if k[0] in ('Molde', 'Ålesund')}))
# QA 7 Oct 2026: Møre og Romsdal's dashboard stars an exact 25,0 as well, so
# the extract's 25,0 is «ingen venteliste» like the figures under it
_k25 = {(s['name'].split()[0], p['program']): p['values'].get('2026')
        for s in county('Møre og Romsdal') for p in s['programs'] if p['level'] == 'Vg1'}
check('a Møre og Romsdal figure of exactly 25,0 reads as the dashboard shows it',
      _k25.get(('Kristiansund', 'Elektro og datateknologi')) == 'open'
      and not any(v == 25.0 for v in _k25.values()),
      str({k: v for k, v in _k25.items() if k[0] in ('Kristiansund', 'Spjelkavik')}))
# Rogaland 2024–2026 prints Sola's Vg2 band without its «Vg2» marker: the band's
# colour names it, or its rows fall back to the name guess and split their series
_guessed = sorted({(n, p['program']) for n, p, y, v in ccells('Rogaland')
                   if p['level'] == 'Vg2/Vg3'})
check('no Rogaland row sits at a guessed «Vg2/Vg3» level', not _guessed, str(_guessed[:6]))
check('Sola Dronefag is a Vg2 series',
      any(p['level'] == 'Vg2' and y == '2026' for n, p, y, v in ccells('Rogaland')
          if n.startswith('Sola') and p['program'] == 'Dronefag'))
# Rogaland data-truth pass, 23 Sept 2026 (.claude/qa/2026-09-23-rogaland-data-truth.md)
_rog = {(n, p['program'], p['level'], y): v for n, p, y, v in ccells('Rogaland')}
# Dalane prints its påbygg band's label as two words, «Vg 4»
check('Dalane\'s «Vg 4» påbygg row is a Vg4 series, without the label in its name',
      _rog.get(('Dalane videregående skole', 'Påbygg gen studiekom e/yrkeskomp (PBPBY4YK)', 'Vg4', '2026')) == 33.3
      and not any(p['program'].startswith('Vg ') for n, p, y, v in ccells('Rogaland')))
# the county reissued the 2024-2026 edition on 21 Sept 2026 with one more figure
check('the reissued 2024-2026 edition wins: Øksnevad Naturbruk dyrekunnskap 2026 = 37,1',
      _rog.get(('Øksnevad vidaregåande skole', 'Naturbruk dyrekunnskap SK 3 år', 'Vg1', '2026')) == 37.1)
check('Jåttå\'s «Eletro» typo is published as Elektro og datateknologi',
      not any('Eletro' in p['program'] for n, p, y, v in ccells('Rogaland'))
      and _rog.get(('Jåttå videregående skole', 'Elektro og datateknologi', 'Vg1', '2026')) == 43.1)
check('St. Svithun\'s SSØ toppidrett is one Vg2 series across both spellings',
      not any('samfunnsfag' in p['program'] for n, p, y, v in ccells('Rogaland'))
      and _rog.get(('St. Svithun videregående skole', 'Språk, samfunn og økonomi, toppidrett', 'Vg2', '2026')) == 'D')
# the edition recovered through the Wayback Machine is the only print of these
check('the wayback 2022-2024 edition is read: its 2024-only cells are in',
      _rog.get(('Haugaland videregående skole', 'Bygg og anleggsteknikk, toppidrett', 'Vg1', '2024')) == 21.2
      and _rog.get(('Jåttå videregående skole', 'Barne- og ungdomsarbeider, toppidrett', 'Vg2', '2024')) == 24.4
      and _rog.get(('Sauda vidaregåande skule', 'Industriteknologi, YSK', 'Vg2', '2024')) == 47.1,
      str({k: v for k, v in _rog.items() if k[3] == '2024' and ('toppidrett' in k[1] and k[0].startswith('Haugaland') or 'YSK' in k[1])}))
# a Vg4 påbygg row is vigo's PBPBY4YK--, not the Vg3 code, and its official
# name no longer says «Vg3 påbygging» beside a Vg4 chip
_pb4 = [(s['fylke'], s['name'], p['program'], p.get('grep'), p.get('official'))
        for s in DATA['schools'] for p in s['programs']
        if p.get('category') == 'PB' and p['level'] == 'Vg4']
check('every Vg4 påbygg row carries PBPBY4YK-- and no Vg3 official name',
      _pb4 and all(g == 'PBPBY4YK--' and not (o or '').startswith('Vg3') for *_, g, o in _pb4),
      str([r for r in _pb4 if r[3] != 'PBPBY4YK--' or (r[4] or '').startswith('Vg3')][:3]))
# so is a row whose name says it follows a trade, whatever level the county
# printed: Vestland puts «… etter yrkeskompetanse» at 3 in two editions of three
_pbyk = [(s['fylke'], s['name'], p['level'], p.get('grep'), p.get('official'))
         for s in DATA['schools'] for p in s['programs']
         if p.get('category') == 'PB' and 'yrkeskomp' in p['program'].lower()]
# (Møre og Romsdal's register column gives the year of a two-year YSK track,
# PBPBY4P1--/PBPBY4P2--: still a Vg4 påbygg code, never a Vg3 one)
check('every påbygg row named after yrkeskompetanse carries a Vg4 påbygg code and no Vg3 official name',
      len(_pbyk) >= 25 and all((g or '').startswith('PBPBY4') and not (o or '').startswith('Vg3') for *_, g, o in _pbyk),
      str([r for r in _pbyk if not (r[3] or '').startswith('PBPBY4') or (r[4] or '').startswith('Vg3')][:3]))
# Vestland prints that year at level 4 in 2022/23 only; it is one series at
# Vg3, the level of the county's current table (POENG-37), so Dale's 2022
# figure sits in the same row as its 2021, 2023 and 2026
_vl_yk = {(s['name'], p['level']): p['values'] for s in DATA['schools'] if s['fylke'] == 'Vestland'
          for p in s['programs'] if 'yrkeskomp' in p['program'].lower()}
check('Vestland påbygg after a trade is one series at Vg3',
      not any(lv == 'Vg4' for _, lv in _vl_yk)
      and _vl_yk.get(('Dale vidaregåande skule', 'Vg3'), {}).get('2022') == 44.3
      and _vl_yk.get(('Dale vidaregåande skule', 'Vg3'), {}).get('2021') == 41.1,
      str({k: v for k, v in _vl_yk.items() if k[0].startswith('Dale')}))
_drift = json.load(open(os.path.join(HERE, '..', 'data', 'source-drift.json')))
check('the drift log holds each disagreement once',
      len({json.dumps(d, sort_keys=True) for d in _drift}) == len(_drift))
# Vestland 2023/24 1. inntak: clipped «å» glyphs in the text layer, inside two names
check('a stray glyph in the text layer does not reach a programme name',
      not any('Båarne' in p['program'] for n, p, y, v in ccells('Vestland'))
      and any(v == 31.3 for n, p, y, v in ccells('Vestland')
              if n.startswith('Arna') and p['program'] == 'Helsearbeiderfag' and p['level'] == 'Vg2' and y == '2023'))

# Innlandet: "Intervju" was dropped instead of being read as documentation
check('Innlandet keeps interview-admitted programmes',
      any(v == 'D' for _, _, _, v in ccells('Innlandet')))

# Hordaland's two press releases each print last year's figure beside this
# year's, so they overlap on 2018 — and they were published a year apart, by
# hand, in different house styles. If the parse of either is wrong they will
# disagree. This is the only cross-check in the dataset where two independent
# documents state the same cell.
hord = [(s['name'], p['values'].get('2018'), p['values'].get('2019'))
        for s in county('Vestland') for p in s['programs']
        if p['program'] == 'Studiespesialisering' and '2018' in p['values']]
check('Hordaland press releases give 2017-2019 for the Bergen area',
      len(hord) >= 14, f'{len(hord)} schools carry a 2018 figure')
check('the recovered Hordaland years are plausible thresholds',
      all(20 <= v <= 55 for _, v, _ in hord if isinstance(v, (int, float))),
      str(sorted(v for _, v, _ in hord if isinstance(v, (int, float)))[:4]))
early = {int(y) for s in county('Vestland') for p in s['programs'] for y in p['values']}
# Hordaland's 2016 release and the 2014-15 newspaper reprints (26 Sept 2026)
check('Vestland now reaches back to 2014', min(early) == 2014, str(sorted(early)))

# --- the data-hole sweep of 5 September 2026 -------------------------------
def vprog(school_sub, prog_exact, level='Vg1', fylke='Vestland'):
    for s in county(fylke):
        if school_sub.lower() in s['name'].lower():
            for p in s['programs']:
                if p['program'].lower() == prog_exact.lower() and p['level'] == level:
                    return p
    return None

# Vestland spelt one programme "Sal, service og reiseliv" in two editions and
# "Salg, ..." in the rest, and the app drew it as two broken series
v_progs = {p['program'] for s in county('Vestland') for p in s['programs']}
check('nynorsk «Sal, service og reiseliv» folds into the register spelling',
      'Sal, service og reiseliv' not in v_progs)
check('the landslinje / LAL spellings are one series',
      not [p for p in v_progs if p.endswith(', LAL')], str([p for p in v_progs if p.endswith(', LAL')]))
# Sogn og Fjordane's 1. inntak Vg1 table (2018-19) is in the first-round series
_sog = vprog('Sogndal', 'Bygg- og anleggsteknikk')
check('Sogn og Fjordane 2018-2019 Vg1 figures are in the series',
      _sog is not None and _sog['values'].get('2018') == 22.0 and _sog['values'].get('2019') == 23.8,
      str(_sog and _sog['values']))
# Hordaland's full 3. inntak table (2017-19, Vg1-Vg3) sits beside the series,
# never in it: Vestland's series is 1. inntak
_arna = vprog('Arna', 'Bygg- og anleggsteknikk')
check('Hordaland 3. inntak cells land in values_r3, not values',
      _arna is not None and (_arna.get('values_r3') or {}).get('2017') == 26.8
      and (_arna.get('values_r3') or {}).get('2019') == 32.6 and '2017' not in _arna['values'],
      str(_arna and (_arna['values'], _arna.get('values_r3'))))
_ask = vprog('Askøy', 'Bygg- og anleggsteknikk')
check('Hordaland «Alle» reads as open, a blank as absent',
      _ask is not None and (_ask.get('values_r3') or {}).get('2019') == 'open'
      and (_ask.get('values_r3') or {}).get('2018') == 25.3
      and (_ask.get('values_r3') or {}).get('2017') == 32.5,
      str(_ask and _ask.get('values_r3')))
# 2023 was the one year the series carried the wrong round; the county's own
# 1. inntak file for 2023/24 is in sources/ since 5 Sept 2026
_vc = next(c for c in DATA['counties'] if c['fylke'] == 'Vestland')
check('Vestland has no year on another round than its own', not _vc.get('round_years'),
      str(_vc.get('round_years')))
# A year whose published figures come from another round, or state none,
# inside a county's series is labelled in the app; the label is written from
# the cells the merge published, not from every source read (a superseded
# reprint said nothing about the year a reader sees)
_cy = {c['fylke']: c for c in DATA['counties']}
check('Rogaland 2015 (the school portal, no round stated) is an unstated year',
      '2015' in (_cy['Rogaland'].get('round_years') or {})
      and _cy['Rogaland']['round_years']['2015'] is None,
      str(_cy['Rogaland'].get('round_years')))
# the county's own article of July 2017 (Common Crawl): 57 examples, every one
# a programme the county's later tables carry, so none may open a series
_r17 = [(s['name'], p['program']) for s in county('Rogaland') for p in s['programs'] if '2017' in p['values']]
_r17_lone = [(s['name'], p['program']) for s in county('Rogaland') for p in s['programs']
             if list(p['values']) == ['2017']]
check("Rogaland 2017 is 1. inntak, the county's own, and joins 57 existing series",
      (_cy['Rogaland'].get('round_years') or {}).get('2017') == '1'
      and '2017' not in (_cy['Rogaland'].get('reprint_years') or [])
      and len(_r17) == 57 and not _r17_lone,
      f"{len(_r17)} cells, alone: {_r17_lone}, {_cy['Rogaland'].get('round_years')}")
check('Buskerud 2012-2014 are the one stated round in an unstated county',
      all((_cy['Buskerud'].get('round_years') or {}).get(y) == '1' for y in ('2012', '2013', '2014')),
      str(_cy['Buskerud'].get('round_years')))
check('Reprint years are the years that rest wholly on a copy',
      {'2013', '2016'} <= set(_cy['Oslo'].get('reprint_years') or [])
      and '2014' not in (_cy['Oslo'].get('reprint_years') or [])
      and {'2014', '2015'} <= set(_cy['Vestland'].get('reprint_years') or []),
      f"Oslo {_cy['Oslo'].get('reprint_years')} Vestland {_cy['Vestland'].get('reprint_years')}")
v23 = sum(1 for _, _, y, _ in ccells('Vestland') if y == '2023')
check('Vestland 2023 is the full 1. inntak edition', v23 >= 450, f'{v23} cells')
# the 3. inntak editions add a fourth column on their Vg2/Vg3 pages; the
# parser used to lose every row on them
v22r3 = sum(1 for s in county('Vestland') for p in s['programs'] if '2022' in (p.get('values_r3') or {}))
check('Vestland 2022 3. inntak reads its Vg2/Vg3 pages', v22r3 >= 400, f'{v22r3} cells')
# the county reprinted the 2026/27 3. inntak file on 28 Aug 2026 with one cell
# corrected; the revision is the one read
_lang = vprog('Langhaugen', 'Musikk, dans og drama, musikk')
check('the corrected 2026/27 3. inntak reprint wins over the first print',
      _lang is not None and (_lang.get('values_r3') or {}).get('2026') == 54.6,
      str(_lang and _lang.get('values_r3')))
# Rogaland's editions each print one wrong year header (Hetland, Kopervik);
# the document's modal header now decides, and the hand-kept flag is gone
_het = [p for p in progs('Hetland', 'Studiespesialisering', 'Vg1') if p['program'] == 'Studiespesialisering']
check('Hetland carries an unbroken 2018-2025 series after the header repair',
      _het and all(str(y) in _het[0]['values'] for y in range(2018, 2026))
      and _het[0]['values'].get('2022') == 43.5 and _het[0]['values'].get('2021') == 40.4,
      str(_het and _het[0]['values']))
# the flag that remains (Åkrehamn 2022) is the automatic one: two editions
# really do disagree about that cell by more than a grade point
check('Hetland no longer carries the hand-kept uncertain_years flag',
      not SCHOOLS['Hetland videregående skole'].get('uncertain_years'),
      str(SCHOOLS['Hetland videregående skole'].get('uncertain_years')))
# Oslo's intake office wrote on 10 Nov 2026 that Ullern's forskerlinje no longer
# admits; the 2026 page only stops printing the row, so it kept a 2027/28
# forecast (34,0) that was the school's best chance. The two 14,7 are confirmed.
_ull = [p for s in county('Oslo') if s['name'].startswith('Ullern') for p in s['programs']
        if p['program'] == 'Studiespesialisering, forskerlinje']
check('Ullern forskerlinje: 14,7 in 2024 and 2025, discontinued from 2026',
      len(_ull) == 1 and _ull[0]['values'].get('2024') == 14.7
      and _ull[0]['values'].get('2025') == 14.7 and _ull[0]['values'].get('2026') == 'U',
      str(_ull and _ull[0]['values']))
# Oslo's 2015/16 table survives on a school site; its names lack "skole"
o15 = {s['name'] for s in county('Oslo') for p in s['programs'] if '2015' in p['values']}
check('Oslo 2015 is in the dataset for its 22 municipal schools', len(o15) >= 20, f'{len(o15)} schools')
check('Oslo school names carry the register form',
      not [n for n in (s['name'] for s in county('Oslo')) if n.lower().endswith('videregående')],
      str([n for n in (s['name'] for s in county('Oslo')) if n.lower().endswith('videregående')]))
check('every programme in the dataset has at least one first-round cell',
      not [1 for s in DATA['schools'] for p in s['programs'] if not p['values']])
# enrichment: the register's www hosts for Møre og Romsdal do not resolve
mro_www = [s['name'] for s in county('Møre og Romsdal') if 'www.' in (s.get('url') or '')]
check('Møre og Romsdal school links use the bare domain', not mro_www, str(mro_www[:3]))

# The page's own copy carries headline numbers (meta description, the
# noscript fallback, the alt text for the share card). Those are read by people
# and by link previews, not rendered from the data, so they rot silently when a
# county or a year is added. Assert that *every* copy of each number is right,
# not merely that a right one exists somewhere.
# the head copy lives in HOME_HEAD (web/src/prerender.ts) since stage 3, the
# noscript fallback in the shell partial; the school pages' own heads are
# templated from the data and need no such check
_pre = open(os.path.join(HERE, '..', 'web', 'src', 'prerender.ts'), encoding='utf-8').read()
_shell = open(os.path.join(HERE, '..', 'web', 'src', 'shell.html'), encoding='utf-8').read()
head = (_pre[_pre.index('HOME_HEAD'):_pre.index('};', _pre.index('HOME_HEAD'))]
        + _shell[_shell.index('<noscript>'):_shell.index('</noscript>')])
n_schools, y0, y1 = len(DATA['schools']), DATA['years'][0], DATA['years'][-1]
NORSK = {5: 'fem', 6: 'seks', 7: 'sju', 8: 'åtte', 9: 'ni', 10: 'ti', 11: 'elleve', 12: 'tolv'}
n_fylker = NORSK.get(len(DATA['counties']), str(len(DATA['counties'])))

counts = re.findall(r'(\d{2,4})\s+(?:videregående skoler|skoler|schools)', head)
check('every school count in the page copy matches the dataset',
      counts and all(int(c) == n_schools for c in counts),
      f'found {counts}, dataset has {n_schools}')
spans = re.findall(r'\b(20\d\d)[–-](20\d\d)\b', head)
check('every year span in the page copy matches the dataset',
      spans and all((int(a), int(b)) == (y0, y1) for a, b in spans),
      f'found {spans}, dataset has {y0}-{y1}')
fylker = re.findall(r'\b([a-zæøå]+|\d+)\s+(?:fylker|counties)\b', head)
check('every county count in the page copy matches the dataset',
      fylker and all(f in (n_fylker, str(len(DATA['counties']))) for f in fylker),
      f'found {fylker}, dataset has {n_fylker}')
# the report's share card named 228 schools long after the map had 288
_report = open(os.path.join(HERE, '..', 'web', 'public', 'report.html'), encoding='utf-8').read()
r_alts = re.findall(r'image:alt" content="Map of Norway with (\d+) upper-secondary schools', _report)
check("the report's share-card descriptions count the dataset's schools",
      len(r_alts) == 2 and all(int(c) == n_schools for c in r_alts),
      f'found {r_alts}, dataset has {n_schools}')
# the README quotes the same numbers, and has twice fallen behind the data
readme = open(os.path.join(HERE, '..', 'README.md'), encoding='utf-8').read()
r_schools = re.findall(r'\b(\d+) schools\b', readme)
check('the school count in the README matches the dataset',
      r_schools and all(int(n) == len(DATA['schools']) for n in r_schools),
      f'found {r_schools}, dataset has {len(DATA["schools"])}')
WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven',
         'eight', 'nine', 'ten', 'eleven', 'twelve']
n_c = len(DATA['counties'])
r_counties = (re.findall(r'\b(\d+) counties\b', readme)
              + re.findall(r'\b(' + '|'.join(WORDS) + r') counties\b', readme))
check('the county count in the README matches the dataset',
      all(n in (str(n_c), WORDS[n_c]) for n in r_counties),
      f'found {r_counties}, dataset has {n_c}')

check('the share card has been built',
      os.path.exists(os.path.join(HERE, '..', 'web', 'public', 'og.png')))

# --- taxonomy: the categories are Udir's, not ours ----------------------
# Each of these encodes a defect the keyword classifier had, or an invariant
# that keeps the register-backed one honest. See docs/programme-categories.md.
sys.path.insert(0, HERE)
import taxonomy   # noqa: E402

ALL_PROGS = [(s['name'], p) for s in DATA['schools'] for p in s['programs']]
unresolved = sorted({p['program'] for _, p in ALL_PROGS
                     if taxonomy.resolve(p['program'])[0] is None})
check('every programme name resolves against the Grep register', not unresolved,
      f'{len(unresolved)} unresolved, e.g. {unresolved[:4]} — see the note at '
      f'the top of tools/taxonomy.py')
stray = sorted({p['category'] for _, p in ALL_PROGS} - set(taxonomy.CATEGORIES))
check('every category is one Udir publishes', not stray, str(stray))
missing_en = sorted({p['program'] for _, p in ALL_PROGS if not p.get('program_en')})
check('every programme has an English name', not missing_en, str(missing_en[:4]))

# English must tell apart what the Norwegian tells apart (13 Sept 2026 QA):
# english_program() dropped every appended tail it had no gloss for, so Lier's
# three Elektro og datateknologi Vg1 rows, and Elverum's Studiespesialisering
# beside its forberedende IB, each read as one programme in English
import collections   # noqa: E402
_en_groups = collections.defaultdict(set)
for s in DATA['schools']:
    for p in s['programs']:
        _en_groups[(s['fylke'], s['name'], p['level'], p.get('program_en'))].add(p['program'])
_en_clash = sorted((k[1], k[2], k[3], sorted(v)) for k, v in _en_groups.items() if len(v) > 1)
check('no two programme names at one school and level share an English name', not _en_clash,
      f'{len(_en_clash)} groups, e.g. {_en_clash[:2]}')
_EN = {'Studiespesialisering, forberedende IB': 'Specialization in General Studies, pre-IB',
       'Restaurant- og matfag, toppkokk': 'Restaurant and Food Processing (toppkokk)',
       'Naturbruk med hest': 'Agriculture, Fishing and Forestry, horses',
       'Bygg- og anleggsteknikk, YSK 4 år': 'Building and Construction, 4-year vocational + academic'}
check('an appended tail keeps an English gloss, or its Norwegian words where none exists',
      all(taxonomy.english_program(a) == b for a, b in _EN.items()),
      str({a: taxonomy.english_program(a) for a in _EN}))

# ...and the names themselves are spelt one way (same QA): Bergeland printed
# "SK 3år" beside a lower-case "barne- og ungdomsarbeiderfag, SK 3 år"
TIDY = {'Helse- og oppvekstfag, SK 3år': 'Helse- og oppvekstfag, SK 3 år',
        'barne- og ungdomsarbeiderfag, SK 3 år': 'Barne- og ungdomsarbeiderfag, SK 3 år',
        'Naturbruk dyrekunnskap SK 3år': 'Naturbruk dyrekunnskap SK 3 år',
        'International baccalaureate': 'International Baccalaureate'}
check('tidy_program fixes case and spacing only',
      all(common.tidy_program(a) == b for a, b in TIDY.items()),
      str({a: common.tidy_program(a) for a in TIDY}))
untidy = sorted({p['program'] for _, p in ALL_PROGS if common.tidy_program(p['program']) != p['program']})
check('every published programme name is tidy', not untidy, str(untidy[:4]))
# whatever reads a name through the register (Grep code, category, English)
# must read the tidied spelling exactly as it read the old one
moved = [a for a, b in TIDY.items()
         if taxonomy.resolve(a)[:2] != taxonomy.resolve(b)[:2]
         or taxonomy.english_program(a) != taxonomy.english_program(b)]
check('tidying a name changes neither its Grep code nor its English', not moved, str(moved))

# A saved wish is keyed by the lower-case name, so joining or respelling a
# series pruned every wish saved under the old label (34 of them on 13 Sept
# 2026). The former labels travel with the series as `aliases`.
_fx, _, _ = common.merge_rows([('fixture', [
    {'school': 'X', 'county': 'Rogaland', 'program': 'Hudpleier', 'level': 'Vg2', 'values': {2020: 40.0}},
    {'school': 'X', 'county': 'Rogaland', 'program': 'Helse- og oppvekstfag, SK 3år', 'level': 'Vg1',
     'values': {2020: 38.0}},
    {'school': 'X', 'county': 'Vestland', 'program': common.canon_program('Naturbruk med hest'),
     'level': 'Vg1', 'values': {2020: 30.0}}])])
_fx_al = {r['program']: sorted(r.get('aliases', ())) for recs in _fx.values() for r in recs.values()}
check('a respelt or joined series keeps the label it was read under',
      _fx_al == {'Hudpleie': ['hudpleier'], 'Helse- og oppvekstfag, SK 3 år': ['helse- og oppvekstfag, sk 3år'],
                 'Naturbruk, hest': ['naturbruk med hest']}, str(_fx_al))
_BY_SL = {(s['fylke'], s['name'], p['level'], p['program']): p for s in DATA['schools'] for p in s['programs']}
_KNOWN_AL = [('Vestland', 'Stend vidaregåande skule', 'Vg1', 'Naturbruk, hest', 'naturbruk med hest'),
             ('Oslo', 'Elvebakken videregående skole', 'Vg1',
              'Informasjonsteknologi og medieproduksjon, SK 3 år', 'it og medieproduksjon, sk 3 år'),
             ('Rogaland', 'Bryne vidaregåande skule', 'Vg2', 'Kokk og servitørfag', 'kokk og servitør')]
_lost_al = [k for k in _KNOWN_AL if k[4] not in (_BY_SL.get(k[:4]) or {}).get('aliases', [])]
check('published series carry their former labels in aliases', not _lost_al, str(_lost_al))
# ...and an alias names one series: lower-case, not its own name, not shared
# with or equal to another programme at the same school and level
_al_bad = []
for s in DATA['schools']:
    _names, _owner = {}, {}
    for p in s['programs']:
        _names.setdefault(p['level'], set()).add(p['program'].lower())
    for p in s['programs']:
        al = p.get('aliases')
        if al is None:
            continue
        if not al or len(set(al)) != len(al):
            _al_bad.append((s['name'], p['program'], 'empty or repeated'))
        for a in al:
            if a != a.lower() or a in _names[p['level']] or (p['level'], a) in _owner:
                _al_bad.append((s['name'], p['level'], p['program'], a))
            _owner[(p['level'], a)] = p['program']
check('every alias names exactly one series at its school and level', not _al_bad, str(_al_bad[:4]))

# the four the keyword list got wrong, each for a different reason
def cat_of(sub):
    hits = {p['category'] for _, p in ALL_PROGS if sub.lower() in p['program'].lower()}
    return hits

check('gartnernæring is agriculture, not food',           # 'ernæring' substring
      cat_of('gartnernæring') == {'NA'}, str(cat_of('gartnernæring')))
check('anleggsmaskinmekaniker is industry, not building',
      cat_of('anleggsmaskinmekaniker') == {'TP'}, str(cat_of('anleggsmaskinmekaniker')))
check('smed is crafts, not industry',
      cat_of('smed,') == {'DT'}, str(cat_of('smed,')))
check('energioperatør is electrical, not industry',
      cat_of('energi operatør') == {'EL'}, str(cat_of('energi operatør')))
check('toppidrett inside general studies stays general studies',
      cat_of('studiespesialisering, toppidrett') == {'ST'},
      str(cat_of('studiespesialisering, toppidrett')))
check('the two crafts programmes are separate categories',
      {'FD', 'DT'} <= {p['category'] for _, p in ALL_PROGS})

# the register identity carried on each row: the Grep code and official title
uncoded = sorted({p['program'] for _, p in ALL_PROGS
                  if not p.get('grep') and 'baccalaureate' not in p['program'].lower()})
check('every row except IB carries its Grep code', not uncoded, str(uncoded[:4]))
# A source that publishes its own Kurskode (Møre og Romsdal) outranks the
# name-derived resolution, so its stored code may legitimately differ from
# what resolve() reconstructs — but never about WHICH utdanningsprogram the
# row belongs to: the code's two-letter prefix must still agree with the
# category the name resolves to (via the successor map for pre-2020 areas).
bad_code = []
for n, p in ALL_PROGS:
    if not p.get('grep'):
        continue
    cat, code, _ = taxonomy.resolve(p['program'], p.get('level'))
    if code == p['grep']:
        continue
    stored_cat = taxonomy._category(p['grep'])
    if stored_cat != cat:
        bad_code.append((n, p['program'], p['grep'], f'{stored_cat}!={cat}'))
check('a stored Grep code that differs from resolution still names the same programme',
      not bad_code, str(bad_code[:3]))
noisy_off = [(p['program'], p['official']) for _, p in ALL_PROGS
             if p.get('official') and taxonomy.covers(p['program'], p['official'])]
check('the official title is stored only where it adds a different name', not noisy_off,
      str(noisy_off[:3]))

# The reviewed photo harvest must actually be published: build_dataset
# rewrites schools.json, and a rebuild that skips tools/photos.py silently
# ships the map with 22 photos instead of 150+ (found live, 2026-08-25).
import photos as _photos
_auto = _photos.load_auto()
_unpublished = sorted(
    s['name'] for s in DATA['schools']
    if s['name'] in _auto and _auto[s['name']].get('photo') and not s.get('photo')
    and _photos.OVERRIDES.get(s['name'], {}).get('photo', 1) is not None)
check('every reviewed harvest photo is published (run tools/photos.py after build_dataset)',
      not _unpublished, str(_unpublished[:4]))

# --- «St.Olav» as the sources print it (22 Sept 2026) ---------------------
# Buskerud and Rogaland glue the abbreviation to the name; the schools and the
# register write «St. Olav». The respelling must not cost a school its photo.
_st = {s['name']: s for s in DATA['schools'] if s['name'].startswith('St')}
check('«St.» is followed by a space in every school name, and the three keep their photos',
      not [n for n in _st if re.match(r'St\.\S', n)]
      and all(_st.get(n, {}).get('photo') for n in
              ('St. Hallvard', 'St. Olav videregående skole', 'St. Svithun videregående skole')),
      str(sorted(_st)))

# --- the SQLite export: identity and licence (2 Sept 2026 review) --------
# school identity everywhere else is (fylke, name); the DB keyed on the name
# alone, and the exports said nothing about the licence they ship under
import sqlite3
DBP = os.path.join(HERE, '..', 'data', 'poengkart.db')
if os.path.exists(DBP):
    con = sqlite3.connect(DBP)
    pk = [r[1] for r in con.execute('PRAGMA table_info(schools)') if r[5]]
    check('schools keyed by (fylke, name)', pk == ['fylke', 'name'], str(pk))
    try:
        lic = (con.execute("SELECT value FROM meta WHERE key='licence'").fetchone() or [''])[0]
    except sqlite3.OperationalError:
        lic = ''
    check('exports carry the data licence', 'NLOD' in lic, repr(lic))
    con.close()
else:                # the count of checks must not depend on the build order
    check('schools keyed by (fylke, name) (skipped: no db)', True)
    check('exports carry the data licence (skipped: no db)', True)

# ...and so does data-notes.md, which had fallen two behind
notes = open(os.path.join(HERE, '..', 'docs', 'data-notes.md'), encoding='utf-8').read()
r_checks = re.findall(r'runs (\d+) regression checks', notes)
check('the check count in data-notes.md matches this suite',
      r_checks and all(int(n) == checks + 1 for n in r_checks),
      f'found {r_checks}, suite has {checks + 1}')

print(f'{checks - len(fails)}/{checks} checks passed')
for f in fails:
    print('  FAIL:', f)
sys.exit(1 if fails else 0)
