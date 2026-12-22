"""The March applicants: matching (tools/applicants.py) and the update (tools/spring.py)."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import applicants as A   # noqa: E402
import spring   # noqa: E402

DATA = {'schools': [{'fylke': 'Oslo', 'name': 'Kuben videregående skole', 'programs': [
    {'program': 'Studiespesialisering', 'level': 'Vg1'},
    {'program': 'Musikk, dans og drama, dans', 'level': 'Vg1'},
    {'program': 'Musikk, dans og drama, drama', 'level': 'Vg1'}]}]}


def _match(school, level, program):
    series = A.series_of(DATA, 'Oslo')
    hit = A.match((school, level, program), series, sorted({s for s, _ in series}))
    return hit and hit[1][1]


def test_a_row_is_matched_only_where_one_series_fits():
    assert _match('Kuben vgs', 'Vg1', 'Studiespesialisering') == 'Oslo|Kuben videregående skole|studiespesialisering|Vg1|0'
    assert _match('Kuben vgs', 'Vg1', 'Musikk, dans og drama') is None      # dans or drama?
    assert _match('Kuben vgs', 'Vg2', 'Studiespesialisering') is None
    assert _match('Foss vgs', 'Vg1', 'Studiespesialisering') is None


def _row(**kw):
    return dict(dict(series='Oslo|Foss|studiespesialisering|Vg1|0', year='2027', places='60', applicants='121',
                     places_basis='published'), **kw)


def test_only_this_intake_and_published_places_are_updated():
    model = {'schools': {'Oslo|Foss': {'year': 2027, 'programs': {'studiespesialisering|Vg1|0': dict(m=40.0, s=5.0, pi=0.9)}}}}
    new = spring.update([_row()], model, 4.0, 0.9)['Oslo|Foss']['studiespesialisering|Vg1|0']
    assert new['m'] == 42.8 and new['s'] == 4.5                             # twice the applicants
    assert spring.update([_row(year='2026')], model, 4.0, 0.9) == {}
    assert spring.update([_row(places_basis='admitted in August')], model, 4.0, 0.9) == {}
