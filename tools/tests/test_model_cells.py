"""How a threshold cell enters the model (tools/model.py, load_obs)."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import numpy as np   # noqa: E402

import model as M   # noqa: E402
from model import load_obs   # noqa: E402


def _states(values):
    data = {'counties': [{'fylke': 'Oslo', 'round': '1'}],
            'schools': [{'fylke': 'Oslo', 'name': 'Etterstad videregående skole',
                         'programs': [{'program': 'Restaurant- og matfag', 'level': 'Vg1',
                                       'category': 'RM', 'values': values}]}]}
    rows, _, _, _ = load_obs(data)
    return {r['year']: (r['state'], r['v']) for r in rows}


def test_below_ten_is_everyone_with_a_full_record_admitted():
    # Oslo scores an applicant with fewer than seven grades as sum / 16 x 10
    # (Inntakskontoret, 5 Oct 2026): a printed 6,0 means the last one admitted
    # had grades missing, so it fills like «ingen venteliste», not as a level
    st = _states({'2024': 38.2, '2025': 'open', '2026': 6.0, '2023': 9.9, '2022': 10.0, '2021': 0.0})
    assert st[2026] == ('open', None)
    assert st[2023] == ('open', None)
    assert st[2025] == ('open', None)
    assert st[2024] == ('num', 38.2)
    assert st[2022] == ('num', 10.0)
    assert st[2021] == ('zero', None)


def test_the_fits_reach_their_optimum():
    """The sparse solves return the penalised optimum: the gradient is zero there."""
    rng = np.random.default_rng(1)
    n = 400
    group = [f'g{i}' for i in rng.integers(0, 12, n)]
    year = [('c', int(y)) for y in rng.integers(2015, 2025, n)]
    y = 30 + rng.normal(0, 4, n)
    filled = (rng.random(n) < 0.7) * 1.0
    w = rng.uniform(0.3, 1, n)

    def design():
        d = M.Design(n)
        d.add('mu', [0] * n, 'fixed')
        d.add('group', group, 'ridge', 2.0, hold=True)
        d.add('year', year, 'rw', 0.8, hold=True)
        return d.build()
    d = design()
    b, sigma = M.fit_gaussian(d, y, w, np.zeros(n))
    r = y - d.X @ b
    assert np.abs(d.X.T @ (w * r) / sigma ** 2 - d.penalty() @ b).max() < 1e-4
    assert abs(sigma ** 2 - np.sum(w * r * r) / np.sum(w)) < 1e-4
    d = design()
    b = M.fit_logit(d, filled, w, np.zeros(n))
    assert np.abs(d.X.T @ (w * (filled - 1 / (1 + np.exp(-d.X @ b)))) - d.penalty() @ b).max() < 1e-6


def test_recalibration_reads_the_last_state_only_where_there_is_one():
    fc = dict(a=0.2, b=0.6, last=dict(a=0.3, b=0.55, m=0.15, open=-0.2, points=0.45))
    unseen = M.recal(0.8, fc, 30.0, None)
    assert unseen == M.recal(0.8, dict(a=0.2, b=0.6))
    short, long_, opened = (M.recal(0.8, fc, 30.0, c) for c in (('num', 24.0), ('num', 45.0), ('open', None)))
    assert short < long_ and opened < M.recal(0.8, fc, 30.0, ('num', 32.0))


def test_a_forecast_below_both_recent_figures_moves_part_of_the_way_up():
    k = 0.4
    assert M.catch_up(40.0, [(2024, 41.0), (2025, 48.0), (2026, 45.0)], 2027, k) == 42.0     # to the lower of the two
    assert M.catch_up(40.0, [(2025, 39.0), (2026, 48.0)], 2027, k) == 40.0                   # one high year is not a level
    assert M.catch_up(50.0, [(2025, 41.0), (2026, 42.0)], 2027, k) == 50.0                   # never down
    assert M.catch_up(40.0, [(2022, 48.0), (2026, 48.0)], 2027, k) == 40.0                   # the older one is too old
    assert M.catch_up(40.0, [(2026, 48.0)], 2027, k) == 40.0


def test_the_catch_up_share_is_fitted_on_the_calibration_years_only():
    def p(T, v):
        return dict(T=T, state='num', v=v, m=40.0, past=[(T - 2, 45.0), (T - 1, 50.0)])
    fit = [p(T, 42.0) for T in (2020, 2021, 2022) for _ in range(10)]
    assert abs(M.calibrate_catch_up(fit + [p(2025, 60.0)] * 50) - 0.4) < 1e-9
    assert M.calibrate_catch_up(fit[:5]) is None
    assert M.with_catch_up(fit[:1], 0.4)[0]['m'] == 42.0
