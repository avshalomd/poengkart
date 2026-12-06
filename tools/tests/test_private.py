"""The private schools' info pages (tools/private_schools.py -> web/public/data/private.json)."""
import json
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from private_schools import link    # noqa: E402
from taxonomy import CATEGORIES     # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
SCHOOLS = json.load(open(os.path.join(ROOT, 'web', 'public', 'data', 'private.json')))['schools']


def test_link_is_the_address_without_the_researchers_note():
    assert link('https://kvs.no/ (kvslyngdal.no redirects here)') == 'https://kvs.no/'
    assert link('https://ntg.no/inntaksreglement/ + https://ntg.no/idrett/x/') == 'https://ntg.no/inntaksreglement/'
    assert link('https://a.no/b.pdf (also https://a.no/c)') == 'https://a.no/b.pdf'
    assert link('www.skole.no') == 'www.skole.no'
    assert link('unknown') == '' and link(None) == ''


def test_every_link_opens_an_address():
    # 36 links once carried the note after the address and opened nothing
    for s in SCHOOLS:
        for u in (s.get('url'), s['priv'].get('rules_url')):
            assert not u or re.fullmatch(r'(https?://)?[^\s()]+', u), (s['name'], u)


def test_programmes_carry_the_apps_categories():
    # Udir's «ME» is the app's «MK»: seven schools fell out of the programme filter
    for s in SCHOOLS:
        for p in s['priv'].get('programmes', []):
            assert p['category'] in CATEGORIES, (s['name'], p)


def test_applicant_counts_are_vg1_or_one_programme():
    # a whole-school count beside them read as a sum the rows did not add up to
    for s in SCHOOLS:
        for f in s['priv'].get('figures', []):
            assert f['scope'] in ('vg1', 'programme'), (s['name'], f)


def test_rolling_intake_follows_a_dated_deadline():
    from private_schools import rolling
    assert rolling('1 March; rolling intake while places remain')
    assert not rolling('1 March (internal pupils 1 February)')
    assert not rolling('rolling intake')            # no date to follow
    assert all(s['priv'].get('deadline') for s in SCHOOLS if s['priv'].get('rolling'))


def test_fee_is_the_newest_year_lowest_to_highest():
    from private_schools import fee
    rec = lambda **k: {'kind': 'tuition', 'per': 'year', 'scope': 'all', 'quote': '', 'source': 'https://skole.no/priser', **k}
    f = fee([rec(amount=15000, school_year='2026/27'), rec(amount=16000, school_year='2027/28'),
             rec(amount=19000, school_year='2027/28', page='https://skole.no/priser-2027')])
    assert (f['min'], f['max'], f['per'], f['year']) == (16000, 19000, 'year', '2027/28')
    # the months are said only where the school's own words give them
    f = fee([rec(amount=1550, per='month', months=10, quote='Kr. 1 550 pr. mnd i 10 måneder')])
    assert f['months'] == 10 and 'year' not in f
    assert 'months' not in fee([rec(amount=1700, per='month', months=11, quote='1700,- pr måned')])
    assert fee([rec(amount=31260), dict(kind='extra', quote='', source='x')])['extra']


def test_a_school_is_free_only_where_it_says_so_of_the_whole_school():
    from private_schools import fee
    none = lambda scope: dict(kind='none', scope=scope, quote='', source='https://skole.no/om')
    assert fee([none('all')]) == {'none': True, 'source': 'https://skole.no/om'}
    assert fee([none('Påbygging')]) is None            # «no fee for påbygg» says nothing of Vg1
    assert fee([dict(kind='boarding', amount=7000, per='month', quote='', source='x')]) is None
    # Vg1 free for a named year and only Vg2 priced: nothing the sheet can say of Vg1
    assert fee([none('Vg1'), dict(kind='tuition', amount=15000, per='year', scope='Vg2', quote='', source='x')]) is None
    assert fee([none('Vg1'), dict(kind='tuition', amount=15000, per='year', scope='all', quote='', source='x')])['min'] == 15000


def test_every_fee_is_a_price_or_a_no_fee_statement_with_its_page():
    fees = [s['priv']['fee'] for s in SCHOOLS if s['priv'].get('fee')]
    assert len(fees) >= 70
    span = {'year': (3000, 60000), 'month': (500, 5000), 'semester': (3000, 30000)}
    for f in fees:
        assert re.fullmatch(r'https?://\S+', f['source']) and '/wp-json/' not in f['source'], f
        if f.get('none'):
            assert set(f) == {'none', 'source'}, f
            continue
        lo, hi = span[f['per']]
        assert lo <= f['min'] <= f['max'] <= hi, f
        assert re.fullmatch(r'20\d\d/\d\d', f.get('year', '2026/27')), f


def test_every_recorded_fee_carries_the_quote_it_was_read_from():
    recs = json.load(open(os.path.join(ROOT, 'docs', 'research', 'private-schools', 'fees.json')))
    digits = lambda t: re.sub(r'\D', '', str(t))
    for r in recs:
        assert len(r['quote']) >= 12 and r['source'].startswith('http'), r
        if r['kind'] in ('tuition', 'boarding'):
            assert digits(r['amount']) in digits(r['quote']), r


def test_the_published_research_holds_no_contact_details():
    """The public repo carries no contact lists and no officials' names
    (CLAUDE.md); the full research stays outside it."""
    folder = os.path.join(ROOT, 'docs', 'research', 'private-schools')
    for name in ('admission-research.json', 'private-vgs.csv', 'fees.json'):
        text = open(os.path.join(folder, name)).read()
        assert 'admissions_contact' not in text, name
        assert not re.search(r'[A-Za-z0-9._-]+@[A-Za-z0-9-]+\.[a-z]{2,}', text), name
        assert not re.search(r'[Rr]ektor,? [A-ZÆØÅ][a-zæøå]+ [A-ZÆØÅ][a-zæøå]+', text), name


def test_boarding_is_lowest_to_highest_in_the_schools_unit():
    from private_schools import board
    rec = lambda **k: {'kind': 'boarding', 'per': 'month', 'school_year': '2026/27', 'quote': '', 'source': 'https://skole.no/internat', **k}
    b = board([rec(amount=8700), rec(amount=7200), {'kind': 'tuition', 'amount': 2000, 'per': 'month', 'quote': '', 'source': 'x'}])
    assert (b['min'], b['max'], b['per'], b['year']) == (7200, 8700, 'month', '2026/27')
    assert board([rec(amount=7600, base=True)])['from'] and 'from' not in board([rec(amount=7600)])
    assert board([rec(amount=4332), {'kind': 'meals', 'amount': 4400, 'per': 'month', 'quote': '', 'source': 'x'}])['meals'] == 4400
    assert board([{'kind': 'tuition', 'amount': 2000, 'per': 'month', 'quote': '', 'source': 'x'}]) is None
    boards = [s['priv']['board'] for s in SCHOOLS if s['priv'].get('board')]
    assert len(boards) >= 12
    for b in boards:
        lo, hi = {'month': (3000, 15000), 'year': (30000, 150000)}[b['per']]
        assert lo <= b['min'] <= b['max'] <= hi and b['source'].startswith('http'), b


def test_a_school_goes_by_its_own_name_and_keeps_the_registers():
    by = {s['orgnr']: s for s in SCHOOLS}
    assert by['974139790']['name'] == 'Val videregående skole' and by['974139790']['nsr_name'].startswith('Val Skoler AS')
    assert not [s['name'] for s in SCHOOLS if re.search(r'^Stiftelsen |\bAS\b', s['name'])]
    # the register's title-cased abbreviations are written as the schools write them
    assert by['913404793']['name'] == 'Norheim VGS' and by['989280767']['name'] == 'KVS-Bygland'
    assert by['825308512']['name'] == 'Wang Toppidrett Romerike'
    assert not [s['name'] for s in SCHOOLS if re.search(r'\bVgs\b|Kvs-', s['name'] + ' ' + s.get('photo_credit', ''))]


def test_an_address_does_not_repeat_the_schools_name():
    # «Skoleskipet Gann Tømmerodden 1», not a street that bears the school's name («Drottningborg 20»)
    assert not [s['address'] for s in SCHOOLS if s['address'].startswith(s['name'] + ' ')]
    assert all(re.match(r'\S', s['address']) for s in SCHOOLS)
