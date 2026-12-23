#!/usr/bin/env python3
"""Fit the threshold model and write web/public/data/model.json.

    .venv/bin/python3 tools/model.py            # fit + walk-forward backtest
    .venv/bin/python3 tools/model.py --quick    # fit only (no backtest)

WHAT IS MODELLED
----------------
A threshold is the score of the marginal admitted applicant — it exists only if
the programme filled, and when it exists it is a point on the points scale. Two
questions, two models, sharing a structure:

  level   (Tobit-style, on the cells that have a number)
          y = mu + school + category + programme|level + series + county*year
              + pools + round offset + noise                          (1)

  fill    (logistic, on every cell that competed on points)
          logit P(filled) = nu + school + category + programme|level
              + series + county*year + pools + round-3 shift          (2)

The pools (POOLS) are three interactions between the levels above: a
programme within one county, a category within one school, and a category
within one county from year to year.

Every effect is a random effect (ridge-penalised), so a school or programme
with one year of data borrows its level from the hundreds of similar ones
around it instead of being trusted on its own; county*year is a random walk,
so a county's market level moves smoothly and the newest year is the forecast.
Variance components are estimated by a few steps of the usual normal-normal
EM approximation, and observations are down-weighted with age (half-life
chosen by the backtest) so the forecast follows recent years.

Cells: a number of 10,0 or more enters (1) and counts as filled in (2).
'open' (no waitlist) enters (2) only — it is a state, not a low number. So
does a printed figure between 0 and 10: karakterpoeng start at 10,0 for a
full grade record, so the last one admitted had grades missing (Oslo scores
fewer than seven grades as their sum / 16 x 10) and everyone with a full
record got in. 0,0 counts as
filled in (2) and stays out of (1): it is the bottom of the scale, not a
height on it, which is the same rule the app applies. F, D and U never
competed on points and enter neither.

ROUNDS
------
Counties publish different intake rounds. Within a county the round is fixed,
so it is absorbed by the county level and does not need to be known. The one
exception is Vestland 2023 (3. inntak inside a 1. inntak series); that year
gets a fixed offset per category, measured on Vestland's own 1./3. inntak
pairs (`values_r3`), so the random walk does not learn the dip as a market
event. The pairs are also reported as the measured "round bridge".

CHANCE
------
For an applicant with x points, next year, at one programme:

  P(place) = (1 - pi) + pi * Phi((x - m) / s)                         (3)

pi from (2), m from (1) projected one year ahead, and s NOT the model's own
residual sd but the spread of the walk-forward forecast errors, bucketed by
how many years the series had and scaled by the band the forecast falls in
(a queue cannot outgrow its applicants' scores, so high forecasts miss by
less) — the model's posterior is overconfident and the backtest says by how
much. The reliability of (3) is then checked on the
held-out years and written into the output, so the app can print it.

Output: web/public/data/model.json — per school the mix-adjusted level and per
programme the forecast (m, s, pi) for the county's next publication year;
plus the backtest, calibration and round-bridge tables under "meta".
"""

import hashlib
import json
import math
import os
import random
import sys
import time
import collections
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import scipy.sparse as sp
from scipy.optimize import minimize
from scipy.sparse.linalg import splu

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forecast_year import forecast_intake   # noqa: E402
from common import MIN_POINTS                # noqa: E402
from scipy.special import ndtr, expit


def year_round(county, year):
    """The intake round of a county's published figures for one year.

    `round_years` holds the exceptions to the county's round, and an exception
    can be None (that year's figures state no round), so a missing key and a
    None value mean different things.
    """
    ry = county.get('round_years') or {}
    return ry[str(year)] if str(year) in ry else county.get('round')


HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'web', 'public', 'data', 'schools.json')
OUT = os.path.join(HERE, '..', 'web', 'public', 'data', 'model.json')

# Counties whose sources cannot say "everyone admitted" label every cell
# "filled" by construction. Those labels carry no information about queue
# formation, and worse: 1,790 of them once flattened the Platt recalibration
# for every other county (slope 0.36 with them, 0.43 without). Such a county
# is excluded from the fill fit and its calibration and its published fill
# probability is fixed at 1 (the output loop below): it can only ever fill,
# so its chance rests on the threshold alone. It trains the level model like
# any other. Møre og Romsdal sat here from 2 to 5 September 2026, until the
# county's own dashboard rule supplied a fill state (tools/extractors/mro.py:
# a figure under 25 is published as "ingen venteliste"). Empty since then;
# Telemark sat here for a day before it was held out entirely (HELD_OUT).
FILL_BLIND = set()
# Counties published in the app but kept out of the fits, the backtest, every
# score and the technical report's numbers. Their schools are still forecast,
# from their own figures alone and off the finished fit (class Satellite). Telemark (17 September 2026) gives the lowest points
# among the admitted for every offered programme, also where everyone got
# in (and, the 2026/27 totals suggest, pupils admitted outside the points
# ranking): its low figures are not poenggrenser, cannot be told apart from
# them, and pulled the level fit and the held-out scores (decision of 17 Sept
# 2026). It joins the model when the county says, per programme and year,
# whether everyone was admitted (asked 17.09.2026). Vestfold's workbook (28
# October 2026) is the same kind of figure for Vg1-Vg3, and is held out on
# the same grounds (tools/extractors/vestfold.py). tools/test_docs.py reads
# the list from meta.held_out; web/src/helpers.ts mirrors it.
HELD_OUT = {'Telemark', 'Vestfold'}
# Counties with figures only from years long past, and none published today:
# Agder (2016-17, 2020-21, counsellor decks) and Nordland (2013-15, 2019-21,
# the statistikkhefter). The app shows their history; the model neither
# fits nor forecasts them. A forecast would be for the year after their
# newest (2022), a forecast of the past, and their figures rest on this
# project's reading of offsets the counties never explained (Agder's
# priority tiers, Nordland's 800-point county supplement), which the pooled
# fit should not lean on. tools/test_model.py and web/src/helpers.ts read
# the list from meta.history_only_counties.
HISTORY_ONLY = {'Agder', 'Nordland'}
# Counties whose "ingen venteliste" is a published rule rather than an
# observed queue state — a proxy label. What the proxy is worth is measured
# on every refit (meta.halflife_search.proxy_label_experiment): the fit and
# the Platt slope with the county in and out of the fill fit, the held-out
# fill Brier of the counties whose labels are observed either way, and the
# proxy county's own held-out fill Brier against its base rate.
PROXY_LABELS = {'Møre og Romsdal'}
FORECAST_BANDS = [(0, 25), (25, 30), (30, 35), (35, 40), (40, 45), (45, 99)]  # points; conditional coverage
BOOT = 1000                                       # cluster-bootstrap replicates for the held-out intervals
# County-years that are not what they look like: Vestland 2017-19 is the
# Bergen-area studiespesialisering press releases plus Sogn og Fjordane's Vg1
# table (2018-19), a tenth of the later county; Vestland 2020 is Vg1 only with
# no "ingen venteliste" cells. They stay in every school's
# history and in the series/programme effects, but they do not set where the
# county's random walk starts (decision of 2 Sept 2026, Q34).
# The older years of 26 Sept 2026 add more of the same kind, each a region or
# a programme or two of today's county: Vestland 2014-16 (the same Bergen-area
# releases), Akershus 2012-14 (Røyken alone, a Buskerud school then) and 2015
# (Budstikka's Asker and Bærum studiespesialisering), Oslo 2013 and 2016 (two
# newspapers' excerpts), Rogaland 2012 (Aftenbladet's excerpt), Rogaland 2017
# (the county's own «examples» of programmes with long waiting lists) and
# Trøndelag 2024 (the Trondheim region's table, one of five). Hedmark 2012-18 is not
# among them: it is a whole county's table, every programme at both levels,
# and all 14 of its schools carry on into Innlandet's own years.
# tools/test_model.py fails on any county-year under a third of its county's
# largest year that is missing here.
PARTIAL_YEARS = {('Vestland', 2017), ('Vestland', 2018), ('Vestland', 2019), ('Vestland', 2020),
                 ('Vestland', 2014), ('Vestland', 2015), ('Vestland', 2016),
                 ('Akershus', 2012), ('Akershus', 2013), ('Akershus', 2014), ('Akershus', 2015),
                 ('Oslo', 2013), ('Oslo', 2016), ('Rogaland', 2012), ('Rogaland', 2017),
                 ('Trøndelag', 2024)}
BACKTEST_YEARS = list(range(2020, 2027))
CALIB_YEARS = {2020, 2021, 2022, 2023, 2024}    # tune the error spread here...
EVAL_YEARS = {2025, 2026}                        # ...and report honesty here
HALFLIVES = [1.5, 2.5, 4.0, None]                # years; None = no decay
HIST_BUCKETS = [(0, 0), (1, 1), (2, 3), (4, 99)]  # years of history a series had
EWMA_ALPHA = 0.4                                  # the exponential-smoothing baseline (Muth, 1960)
SINGLE_WEIGHTS = [1.0, 0.5, 0.25, 0.0]            # level-fit weight of a threshold one applicant set; backtest picks
LEVEL_SPREAD = True                               # spread conditioned on the forecast level as well as on history
LEVEL_GROUP_SPREAD = True                         # ...and scaled per level group (Vg1, Vg2+) to its own 80% coverage
JUMP_POINTS = 8.0                                 # a newest step larger than this is an unusual change (the app flags it)
JUMP_SPREAD = True                                # ...and the spread after one is scaled to its own 80% coverage
CATCH_UP_YEARS = 3                                # the two figures catch_up reads must be from the last this many years
CHANCE_GRID = [20, 25, 30, 35, 40, 45, 50, 55]   # applicant points for reliability
# Interactions both fits share strength over, with the sd each one is held at
# (points in the level fit, logits in the fill fit). A programme can be more
# sought after in one county than in the country, a school can be strong in
# one category, and a category can move in one county one year. The sds are
# round numbers set once and not searched over: these groups are thin, and the
# EM step of update_taus, which reads each effect's posterior variance on its
# own, inflates a variance the data say little about. Whether the pools earn
# their place is measured on every refit (meta.halflife_search.fill_model_experiment)
POOLS = dict(county_prog=(1.5, 0.6), school_cat=(1.2, 0.5), county_cat_year=(0.6, 0.3))
POOL_WALK_LEVEL = (2.0, 1.0)                      # sd of county_cat_year's own level, around which it walks
# the app's default scope is Vg1 (roadmap, 14 Sept 2026): the backtest scores
# Vg1 and Vg2 and up apart as well as pooled
LEVEL_GROUPS = ['Vg1', 'Vg2+']


def level_group(prog):
    """'Vg1' or 'Vg2+' for a `prog` key ('programme|level')."""
    return 'Vg1' if prog.rsplit('|', 1)[1] == 'Vg1' else 'Vg2+'


# ----------------------------------------------------------------- observations
def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0


def cell_state(v):
    """How a cell enters the model; see «Cells:» in the module docstring."""
    if is_num(v):
        return 'num' if v >= MIN_POINTS else 'open'
    return 'zero' if v == 0 else 'open' if v == 'open' else None


def load_obs(data):
    """Flatten schools.json into one row per (series, year) that competed on points."""
    cy = {c['fylke']: c for c in data['counties']}
    newest = collections.defaultdict(int)
    rows, pairs, held = [], [], []
    for si, s in enumerate(data['schools']):
        if s['fylke'] in HISTORY_ONLY:
            continue
        occ_seen = {}
        for p in s['programs']:
            k = p['program'].lower()
            occ = occ_seen.get(k, 0)
            occ_seen[k] = occ + 1
            key = f'{k}|{p["level"]}|{occ}'
            sid = f'{s["fylke"]}|{s["name"]}'
            means = p.get('means') or {}           # Gjennomkar: Møre og Romsdal publishes it, nobody else
            for y, v in p['values'].items():
                mean = means.get(y)
                y = int(y)
                newest[s['fylke']] = max(newest[s['fylke']], y)
                state = cell_state(v)
                if state is None:
                    continue
                rnd = year_round(cy[s['fylke']], y)
                (held if s['fylke'] in HELD_OUT else rows).append(dict(school=sid, fylke=s['fylke'], series=f'{sid}|{key}',
                                 prog=f'{k}|{p["level"]}', cat=p['category'], year=y,
                                 state=state, v=float(v) if state == 'num' else None,
                                 round=rnd, r3=int(rnd == '3' and cy[s['fylke']].get('round') != '3'),
                                 partial=int((s['fylke'], y) in PARTIAL_YEARS),
                                 # the threshold IS the admitted mean: one applicant set it
                                 single=int(state == 'num' and mean is not None and abs(mean - float(v)) < 0.05)))
            # the alternate-round pairs, for the round bridge — never a
            # held-out county's: no cell of it may reach a number in the report
            alts = () if s['fylke'] in HELD_OUT else (('values_r1', '1'), ('values_r3', '3'))
            for alt, r_alt in alts:
                for y, va in (p.get(alt) or {}).items():
                    vm = p['values'].get(y)
                    st = cell_state
                    if st(vm) is None or st(va) is None:
                        continue
                    main_round = year_round(cy[s['fylke']], y)
                    if main_round == r_alt:
                        continue            # the same round twice says nothing
                    pairs.append(dict(fylke=s['fylke'], cat=p['category'], year=int(y),
                                      main_round=main_round, alt_round=r_alt,
                                      vm=float(vm) if st(vm) == 'num' else None, main_state=st(vm),
                                      va=float(va) if st(va) == 'num' else None, alt_state=st(va)))
    return rows, pairs, held, dict(newest)


# ----------------------------------------------------------------- round bridge
def round_bridge(pairs):
    """Offsets between rounds, from cells published in two rounds the same year.

    Reported conditional on the queue surviving into the later round (the
    numeric pairs), together with how often it did not: a later round is both
    a lower cutoff and, often, no cutoff at all."""
    out = {}
    for (f, mr, ar), grp in groupby(pairs, lambda q: (q['fylke'], q['main_round'], q['alt_round'])).items():
        # orient every pair as (earlier round, later round)
        later_is_alt = int(ar) > int(mr)
        def early_late(q):
            return (q['vm'], q['main_state'], q['va'], q['alt_state']) if later_is_alt \
                else (q['va'], q['alt_state'], q['vm'], q['main_state'])
        el = [early_late(q) for q in grp]
        # d = later minus earlier, negative when places freed up; only where both
        # rounds still had a queue
        num = [(q, e) for q, e in zip(grp, el) if e[1] == 'num' and e[3] == 'num']
        d = [e[2] - e[0] for _, e in num]
        # the queue that was there in the earlier round and gone in the later one
        had_queue = [e for e in el if e[1] in ('num', 'zero')]
        vanished = [e for e in had_queue if e[3] == 'open']
        by_cat = {}
        for c, g in groupby(num, lambda qe: qe[0]['cat']).items():
            dd = [e[2] - e[0] for _, e in g]
            hq = [e for q, e in zip(grp, el) if q['cat'] == c and e[1] in ('num', 'zero')]
            by_cat[c] = dict(n=len(dd), mean=round(float(np.mean(dd)), 2), n_had_queue=len(hq),
                             share_vanished=round(sum(e[3] == 'open' for e in hq) / max(1, len(hq)), 3))
        out[f'{f}:{min(mr, ar)}->{max(mr, ar)}'] = dict(
            fylke=f, from_round=min(mr, ar), to_round=max(mr, ar),
            n_pairs=len(num), mean=round(float(np.mean(d)), 2), sd=round(float(np.std(d)), 2),
            n_had_queue=len(had_queue), n_vanished=len(vanished),
            share_vanished=round(len(vanished) / max(1, len(had_queue)), 3),
            by_category=by_cat)
    return out


def groupby(items, key):
    g = collections.OrderedDict()
    for it in items:
        g.setdefault(key(it), []).append(it)
    return g


# --------------------------------------------------------------------- fitting
class Design:
    """Sparse one-hot design over named factors, with a quadratic penalty each.

    kinds: 'fixed' (tiny ridge, for identifiability), 'ridge' (random effect,
    variance tau^2), 'rw' (random walk along t within group, innovation variance
    tau^2, plus a weak ridge on the level)."""

    def __init__(self, n):
        self.n = n
        self.factors = []          # name, kind, levels(list), index per obs
        self.cols = []

    def add(self, name, keys, kind, tau=1.0, hold=False, level_sd=100.0):
        """hold=True keeps tau where it is set (update_taus leaves it alone);
        level_sd is a random walk's prior sd around zero."""
        levels = sorted(set(keys), key=lambda k: (str(type(k)), k))
        idx = {k: i for i, k in enumerate(levels)}
        self.factors.append(dict(name=name, kind=kind, levels=levels, tau=tau, hold=hold, level_sd=level_sd,
                                 ix=np.array([idx[k] for k in keys])))

    def add_cov(self, name, values):
        """One continuous column with a free coefficient (tiny ridge)."""
        self.factors.append(dict(name=name, kind='fixed', levels=[0], tau=1.0, hold=True,
                                 ix=np.zeros(self.n, dtype=int), cov=np.asarray(values, dtype=float)))

    def build(self):
        blocks, start = [], 0
        self.slices = {}
        for f in self.factors:
            m = len(f['levels'])
            vals = f['cov'] if 'cov' in f else np.ones(self.n)
            X = sp.csr_matrix((vals, (np.arange(self.n), f['ix'])), shape=(self.n, m))
            blocks.append(X)
            self.slices[f['name']] = slice(start, start + m)
            start += m
        self.X = sp.hstack(blocks).tocsr()
        self.p = start
        return self

    def penalty(self):
        """Block-diagonal precision matrix P such that penalty = 0.5 b'Pb."""
        blocks = []
        for f in self.factors:
            m = len(f['levels'])
            if f['kind'] == 'fixed':
                blocks.append(sp.identity(m) * 1e-6)
            elif f['kind'] == 'ridge':
                blocks.append(sp.identity(m) / f['tau'] ** 2)
            elif f['kind'] == 'rw':
                # levels are (group, t) tuples sorted by group then t
                rows, cols, vals = [], [], []
                r = 0
                for i in range(1, m):
                    g0, t0 = f['levels'][i - 1]
                    g1, t1 = f['levels'][i]
                    if g0 == g1:
                        rows += [r, r]; cols += [i - 1, i]; vals += [-1.0, 1.0]; r += 1
                D = sp.csr_matrix((vals, (rows, cols)), shape=(max(r, 1), m))
                blocks.append((D.T @ D) / f['tau'] ** 2 + sp.identity(m) / f['level_sd'] ** 2)
        return sp.block_diag(blocks).tocsr()

    def coef(self, b, name):
        f = next(f for f in self.factors if f['name'] == name)
        return dict(zip(f['levels'], b[self.slices[name]]))


def _solve(X, h, P, rhs):
    """b of the penalised normal equations (X'HX + P) b = rhs, solved exactly."""
    # symmetric and positive definite, so no pivoting is needed
    return splu((X.T @ sp.diags(h) @ X + P).tocsc(), permc_spec='MMD_AT_PLUS_A', diag_pivot_thresh=0.0,
                options=dict(SymmetricMode=True)).solve(rhs)


def fit_gaussian(design, y, w, offset, iters=3):
    """Penalised least squares with estimated sigma and EM-updated taus.

    Given sigma the effects are a sparse linear solve, and given the effects
    sigma is the weighted residual sd; the two alternate to their joint
    optimum. An iterative optimiser stopped at its default tolerance fixed
    the solution only to about 0.3 % (roadmap, 8 Sept 2026)."""
    X, target = design.X, y - offset
    sigma = 5.0
    for it in range(iters):
        P = design.penalty()
        tol = 1e-7 if it == iters - 1 else 1e-3        # the last pass is the answer
        for _ in range(50):
            b = _solve(X, w / sigma ** 2, P, X.T @ (w * target) / sigma ** 2)
            r = target - X @ b
            new = min(max(math.sqrt(float(np.sum(w * r * r) / np.sum(w))), 0.5), 30.0)
            done, sigma = abs(new - sigma) < tol * sigma, new
            if done:
                break
        update_taus(design, b, w / sigma ** 2)
    return b, sigma


def fit_logit(design, y, w, offset, iters=3):
    """Penalised logistic regression by Newton's method, with EM-updated taus."""
    X = design.X
    b = np.zeros(design.p)

    def nll(bb, P):
        eta = X @ bb + offset
        return float(-np.sum(w * (y * eta - np.logaddexp(0, eta))) + 0.5 * bb @ (P @ bb))

    for it in range(iters):
        P = design.penalty()
        cur = nll(b, P)
        tol = 1e-7 if it == iters - 1 else 1e-2
        for _ in range(50):
            pi = expit(X @ b + offset)
            grad = X.T @ (w * (y - pi)) - P @ b
            step = _solve(X, np.maximum(w * pi * (1 - pi), 1e-10), P, grad)
            t = 1.0                     # halve a step that overshoots
            while t > 1e-4 and nll(b + t * step, P) > cur + 1e-9:
                t /= 2
            b = b + t * step
            cur = nll(b, P)
            if float(np.max(np.abs(t * step))) < tol:
                break
        pi = expit(X @ b + offset)
        update_taus(design, b, w * pi * (1 - pi))
    return b


def update_taus(design, b, h):
    """EM-style variance components: tau^2 = mean(effect^2 + approx posterior var)."""
    for f in design.factors:
        if f['kind'] == 'fixed' or f['hold']:
            continue
        m = len(f['levels'])
        sl = design.slices[f['name']]
        eff = b[sl]
        info = np.bincount(f['ix'], weights=h, minlength=m)
        post_var = 1.0 / (info + 1.0 / f['tau'] ** 2)
        if f['kind'] == 'ridge':
            f['tau'] = max(0.3, math.sqrt(float(np.mean(eff ** 2 + post_var))))
        else:   # rw: innovations between consecutive years of the same group
            d = [(eff[i] - eff[i - 1]) ** 2 + post_var[i] + post_var[i - 1]
                 for i in range(1, m) if f['levels'][i][0] == f['levels'][i - 1][0]]
            f['tau'] = max(0.3, math.sqrt(float(np.mean(d)))) if d else f['tau']


# ------------------------------------------------------------------ the model
def pool_key(name, school, fylke, prog, cat):
    """The group one cell belongs to in an interaction of POOLS (the walk's year apart)."""
    return {'county_prog': f'{fylke}|{prog}', 'school_cat': f'{school}|{cat}',
            'county_cat_year': f'{fylke}|{cat}|{level_group(prog)}'}[name]


class Model:
    def __init__(self, rows, bridge, halflife, newest, couple=False, fill_blind=None, single_w=1.0, pools=True):
        self.rows = rows
        self.pools = pools              # the interactions of POOLS in both fits
        self.fill_blind = FILL_BLIND if fill_blind is None else fill_blind
        self.halflife = halflife
        self.single_w = single_w        # level-fit weight of a cell one applicant set (SINGLE_WEIGHTS)
        self.newest = newest            # per county, newest year in THIS fit
        # couple=True: the hurdle gets the level model's school effect as a
        # covariate, so "in demand" is one trait read two ways — a school with
        # high thresholds is also one whose programmes fill. A plug-in stand-in
        # for a correlated random-effects prior; chosen by the backtest.
        self.couple = couple
        # Vestland 2023 offset (3. inntak in a 1. inntak series), per category,
        # from the measured bridge; falls back to the county mean
        v = bridge.get('Vestland:1->3') or {}
        self.r3_off = {c: g['mean'] for c, g in (v.get('by_category') or {}).items()}
        self.r3_mean = v.get('mean', -3.0)

    def weights(self, rows, single=True):
        age = (np.ones(len(rows)) if self.halflife is None else
               np.array([0.5 ** ((self.newest[r['fylke']] - r['year']) / self.halflife) for r in rows]))
        if not single or self.single_w == 1.0:
            return age
        # a threshold that equals the admitted mean is one applicant's score,
        # not a market price: it enters the level fit at `single_w`
        return age * np.where(np.array([r.get('single', 0) for r in rows]) > 0, self.single_w, 1.0)

    def offsets(self, rows):
        return np.array([self.r3_off.get(r['cat'], self.r3_mean) if r['r3'] else 0.0 for r in rows])

    def design(self, rows, hurdle, alpha=None):
        d = Design(len(rows))
        d.add('mu', [0] * len(rows), 'fixed')
        d.add('school', [r['school'] for r in rows], 'ridge', 4.0)
        d.add('cat', [r['cat'] for r in rows], 'fixed')
        d.add('prog', [r['prog'] for r in rows], 'ridge', 3.0)
        d.add('series', [r['series'] for r in rows], 'ridge', 3.0)
        # a partial county-year is one pooled level outside every walk: its
        # rows still train the other effects without moving the county. The
        # pool is the county's own, so one county's excerpts never set the
        # level another's are read against (one pool for all while Vestland
        # was the only county with any)
        # (a group of its own: the walk links levels that share a group)
        d.add('cy', [(f'_partial:{r["fylke"]}', 0) if r['partial'] else (r['fylke'], r['year'])
                     for r in rows], 'rw', 1.0)
        if self.pools:
            for name in POOLS:
                keys = [pool_key(name, r['school'], r['fylke'], r['prog'], r['cat']) for r in rows]
                walk = name == 'county_cat_year'
                d.add(name, [(k, r['year']) for k, r in zip(keys, rows)] if walk else keys,
                      'rw' if walk else 'ridge', POOLS[name][hurdle], hold=True,
                      level_sd=POOL_WALK_LEVEL[hurdle])
        if hurdle:
            d.add('r3', [r['r3'] for r in rows], 'fixed')
            if alpha is not None:
                d.add_cov('alpha', [alpha.get(r['school'], 0.0) for r in rows])
        return d.build()

    def fit(self):
        lv = [r for r in self.rows if r['state'] == 'num']
        self.dl = self.design(lv, False)
        self.bl, self.sigma = fit_gaussian(self.dl, np.array([r['v'] for r in lv]),
                                           self.weights(lv), self.offsets(lv))
        hz = [r for r in self.rows if r['fylke'] not in self.fill_blind]   # num + zero + open, labels informative
        alpha = self.dl.coef(self.bl, 'school') if self.couple else None
        self.dh = self.design(hz, True, alpha)
        self.bh = fit_logit(self.dh, np.array([float(r['state'] != 'open') for r in hz]),
                            self.weights(hz, single=False), np.zeros(len(hz)))
        self.n_level, self.n_fill = len(lv), len(hz)
        return self

    def _effects(self, d, b):
        return {f['name']: d.coef(b, f['name']) for f in d.factors}

    def predict(self, school, fylke, prog, cat, series, year):
        """(m, pi) for one series in `year`; effects unseen in the fit are 0."""
        el, eh = self._effects_cached()
        def g(e, name, key):
            return e[name].get(key, 0.0)
        def cy(e, f, y, pooled=False):
            # random-walk forecast: the newest fitted year of that county.
            # When a county has only partial years so far (Vestland in the
            # 2020 and 2021 folds) the pooled partial level is all there is
            # for the LEVEL: those cells are real thresholds. Their fill
            # labels are not information (Vestland 2020 has no "ingen
            # venteliste" cell by construction), so the fill walk stays at 0
            # rather than predicting that everything fills.
            ys = [yy for (ff, yy) in e['cy'] if ff == f and yy <= y]
            if ys:
                return e['cy'][(f, max(ys))]
            return e['cy'].get((f'_partial:{f}', 0), 0.0) if pooled else 0.0
        m = (g(el, 'mu', 0) + g(el, 'school', school) + g(el, 'cat', cat) + g(el, 'prog', prog)
             + g(el, 'series', series) + cy(el, fylke, year, pooled=True))
        eta = (g(eh, 'mu', 0) + g(eh, 'r3', 0) + g(eh, 'school', school) + g(eh, 'cat', cat)
               + g(eh, 'prog', prog) + g(eh, 'series', series) + cy(eh, fylke, year))
        if self.pools:
            for name in POOLS:
                k = pool_key(name, school, fylke, prog, cat)
                m += g(el, name, k)
                eta += g(eh, name, k)
        if self.couple:
            eta += g(eh, 'alpha', 0) * g(el, 'school', school)
        return m, float(expit(eta))

    def _effects_cached(self):
        if not hasattr(self, '_ec'):
            self._ec = (self._effects(self.dl, self.bl), self._effects(self.dh, self.bh))
            # a category's walk in a county is read at its newest fitted year,
            # which is the forecast for every year after it
            for e in self._ec if self.pools else ():
                walk = e['county_cat_year']
                e['county_cat_year'] = {k: walk[(k, y)] for k, y in sorted(walk)}
        return self._ec

    def school_effects(self):
        """Mix-adjusted school level with an approximate standard error."""
        el, _ = self._effects_cached()
        f = next(f for f in self.dl.factors if f['name'] == 'school')
        w = self.weights([r for r in self.rows if r['state'] == 'num'])
        info = np.bincount(f['ix'], weights=w / self.sigma ** 2, minlength=len(f['levels']))
        se = np.sqrt(1.0 / (info + 1.0 / f['tau'] ** 2))
        n = np.bincount(f['ix'], minlength=len(f['levels']))
        return {lv: dict(alpha=float(el['school'][lv]), se=float(se[i]), n=int(n[i]))
                for i, lv in enumerate(f['levels'])}


class Satellite:
    """A held-out county's own forecast, with the shipped model frozen.

    A county in HELD_OUT publishes figures that are not comparable with the
    panel's poenggrenser, so its cells never enter the fits the technical
    report describes, the backtest or any score. Its schools are still on the
    map, and a family there asks the same question. So the shipped model's
    intercept and its category and programme effects are carried over as a
    fixed offset, and only the county's own school, series and county-year
    effects are fitted, on its own cells, with the shipped model's variance
    components. Nothing here can move another county's forecast: the base fit
    is already finished, and the satellite writes into no part of it.

    The forecast spread is the shipped model's, by history bucket, and the
    fill probability is pinned at 1 (the county has no fill state), so the
    chance rests on the threshold alone — as it did for Møre og Romsdal
    under FILL_BLIND. The walk-forward never sees these cells, so this
    forecast carries no measured coverage; the app says so, and the report
    does not quote it.
    """

    def __init__(self, base, rows, halflife):
        self.base, self.halflife = base, halflife
        self.rows = [r for r in rows if r['state'] == 'num']
        self.fylke = self.rows[0]['fylke'] if self.rows else None
        self.newest = max((r['year'] for r in self.rows), default=0)
        self.hist = collections.Counter(r['series'] for r in self.rows)

    def fit(self):
        el, _ = self.base._effects_cached()
        tau = {f['name']: f['tau'] for f in self.base.dl.factors if f['kind'] != 'fixed'}
        rows = self.rows
        # everything the panel already knows about this row, held fixed
        self.offset = lambda r: (el['mu'].get(0, 0.0) + el['cat'].get(r['cat'], 0.0)
                                 + el['prog'].get(r['prog'], 0.0))
        d = Design(len(rows))
        d.add('school', [r['school'] for r in rows], 'ridge', tau['school'])
        d.add('series', [r['series'] for r in rows], 'ridge', tau['series'])
        d.add('cy', [(r['fylke'], r['year']) for r in rows], 'rw', tau['cy'])
        self.d = d.build()
        w = (np.ones(len(rows)) if self.halflife is None else
             np.array([0.5 ** ((self.newest - r['year']) / self.halflife) for r in rows]))
        # iters=1: the panel's variance components shrink the county's own
        # effects, rather than three years of its cells re-estimating them
        self.b, _ = fit_gaussian(self.d, np.array([r['v'] for r in rows]), w,
                                 np.array([self.offset(r) for r in rows]), iters=1)
        self.e = {f['name']: self.d.coef(self.b, f['name']) for f in self.d.factors}
        return self

    def predict(self, r, year):
        """(m, pi) for one of the county's series in `year`; pi is pinned."""
        cyk = [(f, y) for (f, y) in self.e['cy'] if f == r['fylke'] and y <= year]
        m = (self.offset(r) + self.e['school'].get(r['school'], 0.0)
             + self.e['series'].get(r['series'], 0.0)
             + (self.e['cy'][max(cyk, key=lambda k: k[1])] if cyk else 0.0))
        return m, 1.0


def hist_bucket(h):
    for i, (lo, hi) in enumerate(HIST_BUCKETS):
        if lo <= h <= hi:
            return i
    return len(HIST_BUCKETS) - 1


def chance(x, m, s, pi, zq=None):
    """P(place) for x points: no queue, or a queue whose cutoff lands below x.

    zq is the quantile table of standardised walk-forward errors (v - m) / s.
    With it, P(cutoff <= x) is the empirical share of forecast errors at or
    below (x - m) / s — the tails as they actually were, which a bell curve
    understates on the low side. Without it, Gaussian."""
    z = (x - m) / s
    if zq is None:
        return (1 - pi) + pi * float(ndtr(z))
    return (1 - pi) + pi * float(ecdf(z, zq))


ZQ_GRID = np.linspace(0, 1, 41)          # 41 quantiles: 0, 2.5, 5, ... 100 %


def ecdf(z, zq):
    """Linear interpolation of the quantile table, clamped just inside (0, 1)."""
    return float(np.clip(np.interp(z, zq, ZQ_GRID), 0.005, 0.995))


def band_of(m):
    """The forecast band (FORECAST_BANDS label) a forecast level falls in."""
    for lo, hi in FORECAST_BANDS:
        if lo <= m < hi:
            return f'{lo}-{hi}' if hi < 99 else f'{lo}+'
    lo, hi = FORECAST_BANDS[0] if m < FORECAST_BANDS[0][0] else FORECAST_BANDS[-1]
    return f'{lo}-{hi}' if hi < 99 else f'{lo}+'


def spread(sig, h, m, lg=None, jump=None, ahead=1):
    """Forecast spread s for a series with h years of history forecast at m:
    the history bucket's walk-forward RMSE (floored, calibrate_sigma) times
    the level multiplier of the band m falls in, times the multiplier of the
    series' level group lg, times the jump factor when the series' newest
    step was larger than JUMP_POINTS (each 1 where not conditioned), times
    the factor for a forecast `ahead` years past the county's newest figure."""
    return (sig['hist'][hist_bucket(h)] * (sig['level'].get(band_of(m), 1.0) if sig.get('level') else 1.0)
            * (sig.get('group') or {}).get(lg, 1.0)
            * (sig.get('jump') or {}).get(jump_key(jump), 1.0)
            * ahead_factor(sig, ahead))


def ahead_factor(sig, ahead):
    """How much wider a forecast `ahead` years past the county's newest figure
    is than one a year ahead. Two years ahead is measured (calibrate_ahead);
    further out, the county-year level is a random walk whose variance grows
    by the same step each year, so the measured excess is added once per year.
    Unmeasured (a --quick fit), the random walk's own sqrt(ahead)."""
    if ahead <= 1:
        return 1.0
    f2 = (sig.get('ahead') or {}).get(2)
    if f2 is None:
        return math.sqrt(ahead)
    return math.sqrt(1 + (ahead - 1) * (f2 ** 2 - 1))


def newest_step(vals):
    """The change between a series' two newest published figures: vals is its
    [(year, points)] in year order. None with fewer than two."""
    return vals[-1][1] - vals[-2][1] if len(vals) >= 2 else None


def jump_key(jump):
    """The key of sig['jump'] for a series: 'jump' after a newest step larger
    than JUMP_POINTS, 'steady' otherwise, None when that is not known."""
    return None if jump is None else 'jump' if jump else 'steady'


def is_jump(step):
    return step is not None and abs(step) > JUMP_POINTS


def recent_gap(m, past, T):
    """How far a forecast m for year T lies below BOTH of the series' two
    newest figures; 0 when it does not, or when the older of the two is more
    than CATCH_UP_YEARS back. past is the series' [(year, points)] in year order."""
    if len(past) < 2 or past[-2][0] < T - CATCH_UP_YEARS:
        return 0.0
    return max(0.0, min(past[-1][1], past[-2][1]) - m)


def catch_up(m, past, T, k):
    """The forecast, moved the share k of the way up to the lower of the
    series' two newest figures where it lies below both.

    The level is shrunk towards the school's, the programme's and the county's
    means and weighs older years, so a series that has moved up is forecast
    back towards where it was. One figure above the forecast is mostly noise
    and does fall back; two in a row are partly a new level. The application
    said 79 % to an applicant half a point below both figures of such a
    series, and 58 % got in (the QA round of 22 Dec 2026)."""
    return m + k * recent_gap(m, past, T)


def calibrate_catch_up(preds):
    """The share k of catch_up, by least squares through the origin on the
    calibration years: the forecast's error against its gap below the two
    newest figures. Between 0 (leave the forecast) and 1 (raise it to them).
    None without enough such forecasts."""
    g = [(recent_gap(p['m'], p['past'], p['T']), p['v'] - p['m']) for p in preds
         if p['state'] == 'num' and p['T'] in CALIB_YEARS]
    g = np.array([(x, e) for x, e in g if x > 0])
    return float(np.clip(g[:, 0] @ g[:, 1] / (g[:, 0] @ g[:, 0]), 0.0, 1.0)) if len(g) >= 30 else None


def with_catch_up(preds, k):
    """The walk-forward's forecasts as deployed: catch_up applied to each.
    m_raw keeps the fit's own forecast."""
    return [dict(p, m_raw=p['m'], m=catch_up(p['m'], p['past'], p['T'], k)) for p in preds]


def catch_up_experiment(raw, floor_sigma, boot=BOOT):
    """catch_up with and without, each side with its own spread, error table
    and fill recalibration, as it would be deployed.

    Per span of years and size of the gap: the level error, the chance Brier
    and what the reader is told half a point below both newest figures
    against the share who got in there. The share fitted on each test year
    alone says whether it is one year's accident."""
    k = calibrate_catch_up(raw)
    sides = {}
    for name, kk in (('without', 0.0), ('with', k)):
        preds = with_catch_up(raw, kk)
        sig = calibrate_sigma(preds, floor_sigma)
        zq, fc = error_quantiles(preds, sig), calibrate_fill(preds)
        for p in preds:
            p['pi'] = 1.0 if p['fylke'] in FILL_BLIND else recal_pred(p, fc)
            p['s'] = spread(sig, p['hist'], p['m'], p['lg'], p['jump'])
            got = lambda x: 1.0 if p['state'] == 'open' else float(x >= p['v'])
            if p['state'] == 'zero':
                continue
            p['brier'] = float(np.mean([(chance(x, p['m'], p['s'], p['pi'], zq) - got(x)) ** 2 for x in CHANCE_GRID]))
            p['gap'] = recent_gap(p['m_raw'], p['past'], p['T'])
            if p['gap'] > 0:
                x = min(p['past'][-1][1], p['past'][-2][1]) - 0.5
                p['said'], p['got'] = chance(x, p['m'], p['s'], p['pi'], zq), got(x)
        sides[name] = [p for p in preds if p['state'] != 'zero']
    out = dict(k=round(k, 3), years_back=CATCH_UP_YEARS)
    by_year = {}
    for T in BACKTEST_YEARS:
        g = np.array([(p['gap'], p['v'] - p['m_raw']) for p in sides['without']
                      if p['T'] == T and p['state'] == 'num' and p['gap'] > 0])
        if len(g):
            by_year[str(T)] = dict(n=len(g), k=round(float(g[:, 0] @ g[:, 1] / (g[:, 0] @ g[:, 0])), 2))
    out['k_by_year'] = by_year
    keeps = dict(all=lambda p: True, gap_0_3=lambda p: 0 < p['gap'] < 3, gap_3=lambda p: p['gap'] >= 3)
    for span, years in (('calibration_years', CALIB_YEARS), ('eval_years', EVAL_YEARS)):
        out[span] = {}
        for kn, keep in keeps.items():
            a, b = ([p for p in sides[n] if p['T'] in years and keep(p)] for n in ('without', 'with'))
            r = dict(n=len(a), n_queue=sum(p['state'] == 'num' for p in a))
            for n, g in (('without', a), ('with', b)):
                e = np.array([p['v'] - p['m'] for p in g if p['state'] == 'num'])
                s = np.array([p['s'] for p in g if p['state'] == 'num'])
                r[n] = dict(rmse=round(float(np.sqrt(np.mean(e * e))), 2), bias=round(float(e.mean()), 2),
                            coverage80=round(float(np.mean(np.abs(e) <= 1.2816 * s)), 3),
                            chance_brier=round(float(np.mean([p['brier'] for p in g])), 4))
                if kn != 'all':
                    r[n]['said'] = round(float(np.mean([p['said'] for p in g])), 3)
                    r['got'] = round(float(np.mean([p['got'] for p in g])), 3)
            d = np.array([q['brier'] - p['brier'] for p, q in zip(a, b)])
            r['ci_brier_with_minus_without'] = cluster_bootstrap(
                [(p['school'], p['T']) for p in a], {'d': lambda w: _wmean(w, d)}, B=boot)['d']
            out[span][kn] = r
    return out


def error_quantiles(preds, sig):
    z = [(p['v'] - p['m']) / spread(sig, p['hist'], p['m'], p.get('lg'), p.get('jump'))
         for p in preds if p['state'] == 'num' and p['T'] in CALIB_YEARS]
    return [round(float(q), 3) for q in np.quantile(z, ZQ_GRID)]


# -------------------------------------------------------------------- backtest
def _fold(job):
    """One year of walk_forward: (forecasts, sigma of the fit, line to print)."""
    T, rows, bridge, halflife, couple, fill_blind, single_w, gap, pools = job
    train = [r for r in rows if r['year'] < T - gap]
    # Vestland 2023 was published from 3. inntak inside a 1. inntak series;
    # no earlier year can teach a forecast what that does to the figures,
    # and the final fit handles it with a fixed offset. Scoring those cells
    # would grade the model on an event it is told about, not one it missed.
    test = [r for r in rows if r['year'] == T and not r['r3']]
    if not test:
        return None
    newest = collections.defaultdict(int)
    for r in train:
        newest[r['fylke']] = max(newest[r['fylke']], r['year'])
    m = Model(train, bridge, halflife, newest, couple, fill_blind, single_w, pools).fit()
    preds = []
    hist = collections.Counter(r['series'] for r in train if r['state'] == 'num')
    # two series-only baselines: last year's figure, and an exponentially
    # weighted mean of the series' own past figures (Muth, 1960) — the
    # smoothing that persistence and the programme mean are the ends of
    last, ew, past = {}, {}, collections.defaultdict(list)
    last_cell = {}                             # the newest cell of any state, for recal
    for r in sorted(train, key=lambda r: r['year']):
        last_cell[r['series']] = (r['state'], r['v'])
        if r['state'] == 'num':
            last[r['series']] = r['v']
            past[r['series']].append((r['year'], r['v']))
            ew[r['series']] = (r['v'] if r['series'] not in ew
                               else EWMA_ALPHA * r['v'] + (1 - EWMA_ALPHA) * ew[r['series']])
    pmean = collections.defaultdict(list)      # programme-county mean, baseline
    for r in train:
        if r['state'] == 'num':
            pmean[(r['fylke'], r['prog'])].append(r['v'])
    pm = {k: float(np.mean(v)) for k, v in pmean.items()}
    for r in test:
        mm, pi = m.predict(r['school'], r['fylke'], r['prog'], r['cat'], r['series'], T)
        preds.append(dict(T=T, series=r['series'], state=r['state'], v=r['v'], m=mm, pi=pi,
                          hist=hist.get(r['series'], 0), last=last.get(r['series']), ew=ew.get(r['series']),
                          pm=pm.get((r['fylke'], r['prog'])), cat=r['cat'], fylke=r['fylke'],
                          school=r['school'], lg=level_group(r['prog']), last_cell=last_cell.get(r['series']),
                          past=list(past[r['series']]), jump=is_jump(newest_step(past[r['series']]))))
    return preds, m.sigma, f'  backtest {T}: train {len(train)} test {len(test)}  sigma {m.sigma:.2f}'


def walk_forward(rows, bridge, halflife, newest_all, couple=False, fill_blind=None, single_w=1.0, gap=0, pools=True):
    """Fit on years < T - gap, predict year T, for every T in BACKTEST_YEARS:
    gap=0 is the forecast a year ahead, gap=1 two years ahead (the year
    before T is withheld, as for a county that has not published it yet)."""
    jobs = [(T, rows, bridge, halflife, couple, fill_blind, single_w, gap, pools) for T in BACKTEST_YEARS]
    preds, fit_sigmas = [], {}
    # the years are independent fits; the newest is the largest, so it starts first
    with ProcessPoolExecutor() as ex:
        done = dict(zip(BACKTEST_YEARS[::-1], ex.map(_fold, jobs[::-1])))
    for T in BACKTEST_YEARS:
        if done[T] is None:
            continue
        fold_preds, fit_sigmas[T], line = done[T]
        preds += fold_preds
        print(line)
    return preds, fit_sigmas


def satellite_backtest(rows, held_rows, bridge, halflife, couple, single_w, sig):
    """Walk the satellite forward on a held-out county's own years.

    The county is outside the panel, so the walk-forward of the report never
    scores it and its forecasts shipped with the panel's spread — a number
    measured on other counties' cells. This repeats the same fold for the
    county alone: fit the panel on the other counties' years < T, freeze it,
    fit the satellite on the county's years < T, predict its year T. Nothing
    here touches the shipped fits; the folds are thrown away and only the
    error scale is kept, per county:

      rmse      the spread the county's own forecasts should carry
      cov_own   how often that spread's 80% interval would have covered
      cov_panel how often the panel's borrowed spread did (the reason to stop)
    """
    out = {}
    for f in sorted({r['fylke'] for r in held_rows}):
        mine = [r for r in held_rows if r['fylke'] == f]
        preds = []
        for T in BACKTEST_YEARS:
            train = [r for r in rows if r['year'] < T]
            htrain = [r for r in mine if r['year'] < T]
            test = [r for r in mine if r['year'] == T and r['state'] == 'num']
            if not train or not test or not [r for r in htrain if r['state'] == 'num']:
                continue
            newest = collections.defaultdict(int)
            for r in train:
                newest[r['fylke']] = max(newest[r['fylke']], r['year'])
            m = Model(train, bridge, halflife, newest, couple, None, single_w).fit()
            st = Satellite(m, htrain, halflife).fit()
            hist = collections.Counter(r['series'] for r in htrain if r['state'] == 'num')
            past = collections.defaultdict(list)
            for r in sorted(htrain, key=lambda r: r['year']):
                if r['state'] == 'num':
                    past[r['series']].append((r['year'], r['v']))
            for r in test:
                mm, _ = st.predict(r, T)
                preds.append(dict(T=T, series=r['series'], v=r['v'], m=mm, hist=hist.get(r['series'], 0),
                                  lg=level_group(r['prog']), jump=is_jump(newest_step(past[r['series']]))))
            print(f'  satellite backtest {f} {T}: train {len(htrain)} test {len(test)}')
        if not preds:
            continue
        e = np.array([p['v'] - p['m'] for p in preds])
        rmse = float(np.sqrt(np.mean(e * e)))
        panel = np.array([spread(sig, p['hist'], p['m'], p['lg'], p['jump']) for p in preds])
        out[f] = dict(n=len(preds), years=sorted({p['T'] for p in preds}),
                      rmse=round(rmse, 2), mae=round(float(np.mean(np.abs(e))), 2),
                      bias=round(float(np.mean(e)), 2),
                      rmse_persistence=None, sigma=round(rmse, 1),
                      coverage80=round(float(np.mean(np.abs(e) <= 1.2816 * round(rmse, 1))), 3),
                      coverage80_panel_spread=round(float(np.mean(np.abs(e) <= 1.2816 * panel)), 3))
        # persistence on the same cells, so the number has something to beat
        last = {}
        for r in sorted(mine, key=lambda r: r['year']):
            if r['state'] == 'num':
                last[(r['series'], r['year'])] = r['v']
        pe = [p['v'] - last[(p['series'], p['T'] - 1)] for p in preds
              if (p['series'], p['T'] - 1) in last]
        if pe:
            out[f]['rmse_persistence'] = round(float(np.sqrt(np.mean(np.array(pe) ** 2))), 2)
            out[f]['n_persistence'] = len(pe)
        print(f'satellite backtest {f}: n {out[f]["n"]} rmse {out[f]["rmse"]} '
              f'(persistence {out[f]["rmse_persistence"]}), coverage of the panel spread '
              f'{out[f]["coverage80_panel_spread"]:.0%}, of its own {out[f]["coverage80"]:.0%}')
    return out


def _wrmse(w, e):
    return math.sqrt(float(np.sum(w * e * e) / np.sum(w)))


def _wmean(w, x):
    return float(np.sum(w * x) / np.sum(w))


def cluster_bootstrap(cluster_keys, stats, B=BOOT, seed=20260905):
    """95% percentile intervals of each statistic under a cluster bootstrap.

    Cells in one school-year are not independent forecasts (a county-year
    innovation moves all of them), so clusters are resampled whole and each
    statistic is evaluated with the resulting per-cell weights. `stats` maps a
    name to f(weights)."""
    rng = np.random.default_rng(seed)
    keys = {k: i for i, k in enumerate(sorted(set(cluster_keys)))}
    c = np.array([keys[k] for k in cluster_keys])
    K = len(keys)
    vals = {k: [] for k in stats}
    for _ in range(B):
        w = np.bincount(rng.integers(0, K, K), minlength=K)[c].astype(float)
        for k, f in stats.items():
            vals[k].append(f(w))
    return {k: [round(float(v), 4) for v in np.percentile(vals[k], [2.5, 97.5])] for k in stats}


def chance_cells(preds, sig, zq, centre='m', fill='pi'):
    """Each forecast's squared error of the chance, averaged over CHANCE_GRID,
    with the forecast centred on p[centre] and p[fill] as fill probability."""
    out = []
    for p in preds:
        s = spread(sig, p['hist'], p['m'], p.get('lg'), p.get('jump'))
        out.append(np.mean([(chance(x, p[centre], s, p[fill], zq)
                             - (1.0 if p['state'] != 'num' else float(x >= p['v']))) ** 2 for x in CHANCE_GRID]))
    return np.array(out)


def ewma_check(preds, sig, zq, boot=BOOT):
    """Does the hierarchy beat the series' own smoothed history, and how sure is that?

    The chance is scored with the forecast centred on the EWMA instead of on
    the model, same spread, error quantiles and fill probability, on the cells
    that have an EWMA. The intervals resample whole county-years: everything
    in a county shares that year's movement, so school-years (the clusters of
    `ci`) are not independent of one another and their intervals are narrower
    than they should be."""
    g = [p for p in preds if p.get('ew') is not None]
    out = dict(clusters='county-year', n_clusters=len({(p['fylke'], p['T']) for p in g}))
    for name, lo, hi in (('all', 1, 99), ('1', 1, 1), ('2-3', 2, 3), ('4+', 4, 99)):
        gh = [p for p in g if lo <= p['hist'] <= hi]
        num = [p for p in gh if p['state'] == 'num']
        cm, ce = chance_cells(gh, sig, zq), chance_cells(gh, sig, zq, centre='ew')
        em, ee = (np.array([p['v'] - p[k] for p in num]) for k in ('m', 'ew'))
        key = lambda a: [(p['fylke'], p['T']) for p in a]
        out[name] = dict(
            n_cells=len(gh), n=len(num), chance_brier=round(float(cm.mean()), 4), chance_brier_ewma=round(float(ce.mean()), 4),
            ci_chance=cluster_bootstrap(key(gh), {'d': lambda w: _wmean(w, cm) - _wmean(w, ce)}, boot)['d'],
            rmse=round(float(np.sqrt(np.mean(em ** 2))), 2), rmse_ewma=round(float(np.sqrt(np.mean(ee ** 2))), 2),
            ci_rmse=cluster_bootstrap(key(num), {'d': lambda w: _wrmse(w, em) - _wrmse(w, ee)}, boot)['d'])
    return out


def fill_model_experiment(with_pools, without, boot=BOOT):
    """What the pools and the last-state terms are worth, together and apart.

    `with_pools` and `without` are (raw walk-forward forecasts, floor sigma).
    Each variant is scored as it would be deployed, with its own spread, error
    quantiles and recalibration. In the calibration years the recalibration
    leaves out the year it is scored on, so its extra coefficients buy nothing
    there by themselves. Intervals are against the variant with neither, over
    whole county-years."""
    out, cells = {}, {}
    for name, (preds, floor), last_state in (
            ('neither', without, False), ('last_state', without, True),
            ('pools', with_pools, False), ('both', with_pools, True)):
        sig = calibrate_sigma(preds, floor)
        zq = error_quantiles(preds, sig)
        fcs = {T: calibrate_fill([p for p in preds if p['T'] != T], last_state=last_state)
               for T in sorted(CALIB_YEARS)}
        fc = calibrate_fill(preds, last_state=last_state)
        out[name] = {}
        for period, years in (('calibration_years', CALIB_YEARS), ('eval_years', EVAL_YEARS)):
            g = [dict(p, pi=recal_pred(p, fcs.get(p['T'], fc))) for p in preds if p['T'] in years]
            c = chance_cells(g, sig, zq)
            ref = cells.setdefault(period, c)
            e = np.array([p['v'] - p['m'] for p in g if p['state'] == 'num'])
            y = np.array([float(p['state'] != 'open') for p in g])
            v1 = np.array([p['lg'] == 'Vg1' for p in g])
            row = dict(n_cells=len(g), rmse=round(float(np.sqrt(np.mean(e ** 2))), 3), chance_brier=round(float(c.mean()), 4),
                       chance_brier_vg1=round(float(c[v1].mean()), 4),
                       fill_brier=round(float(np.mean((y - np.array([p['pi'] for p in g])) ** 2)), 4))
            if name != 'neither':
                row['ci_chance'] = cluster_bootstrap([(p['fylke'], p['T']) for p in g],
                                                     {'d': lambda w: _wmean(w, c - ref)}, boot)['d']
            out[name][period] = row
    out['winner'] = min(('neither', 'last_state', 'pools', 'both'),
                        key=lambda k: out[k]['calibration_years']['chance_brier'])
    return out


def summarise(preds, sig, zq=None, boot=0):
    """Error spread by history bucket, baselines, hurdle scores, chance
    reliability; with `boot` > 0, cluster-bootstrap intervals over
    school-years for the headline comparisons."""
    out, ci = {}, {}
    num = [p for p in preds if p['state'] == 'num']
    S = lambda p: spread(sig, p['hist'], p['m'], p.get('lg'), p.get('jump'))
    cl = lambda g: [(p['school'], p['T']) for p in g]
    arr = lambda g, f: np.array([f(p) for p in g], dtype=float)
    # level forecast error, model vs baselines, by bucket
    buckets = []
    for i, (lo, hi) in enumerate(HIST_BUCKETS):
        g = [p for p in num if hist_bucket(p['hist']) == i]
        if not g:
            continue
        h = f'{lo}' if lo == hi else f'{lo}-{hi}' if hi < 99 else f'{lo}+'
        e = arr(g, lambda p: p['v'] - p['m'])
        row = dict(history=h, n=len(g), rmse=round(float(np.sqrt(np.mean(e ** 2))), 2),
                   mae=round(float(np.mean(np.abs(e))), 2),
                   bias=round(float(np.mean(e)), 2), sd=round(float(np.std(e)), 2),
                   within3=round(float(np.mean(np.abs(e) <= 3)), 3))
        gl = [p for p in g if p['last'] is not None]
        if gl:
            el, em = arr(gl, lambda p: p['v'] - p['last']), arr(gl, lambda p: p['v'] - p['m'])
            row['rmse_last_year'] = round(float(np.sqrt(np.mean(el ** 2))), 2)
            row['mae_last_year'] = round(float(np.mean(np.abs(el))), 2)
            row['within3_last_year'] = round(float(np.mean(np.abs(el) <= 3)), 3)
            if boot:
                st = {'rmse': lambda w: _wrmse(w, em) - _wrmse(w, el),
                      'mae': lambda w: _wmean(w, np.abs(em)) - _wmean(w, np.abs(el)),
                      'within3': lambda w: _wmean(w, (np.abs(em) <= 3) * 1.0) - _wmean(w, (np.abs(el) <= 3) * 1.0)}
                r = cluster_bootstrap(cl(gl), st, boot)
                ci[f'level {h}: model minus persistence, rmse'] = r['rmse']
                ci[f'level {h}: model minus persistence, mae'] = r['mae']
                ci[f'level {h}: model minus persistence, within3'] = r['within3']
        ge = [p for p in g if p.get('ew') is not None]
        if ge:
            ee, eme = arr(ge, lambda p: p['v'] - p['ew']), arr(ge, lambda p: p['v'] - p['m'])
            row['rmse_ewma'] = round(float(np.sqrt(np.mean(ee ** 2))), 2)
            row['mae_ewma'] = round(float(np.mean(np.abs(ee))), 2)
            row['within3_ewma'] = round(float(np.mean(np.abs(ee) <= 3)), 3)
            if boot:
                ci[f'level {h}: model minus ewma, rmse'] = cluster_bootstrap(
                    cl(ge), {'d': lambda w: _wrmse(w, eme) - _wrmse(w, ee)}, boot)['d']
        gp = [p for p in g if p['pm'] is not None]
        if gp:
            ep, emp = arr(gp, lambda p: p['v'] - p['pm']), arr(gp, lambda p: p['v'] - p['m'])
            row['rmse_prog_mean'] = round(float(np.sqrt(np.mean(ep ** 2))), 2)
            # the baseline exists only where the programme was seen before in
            # that county; the model on the same cells is the fair comparison
            row['n_prog_mean'] = len(gp)
            row['rmse_model_on_prog_mean_cells'] = round(float(np.sqrt(np.mean(emp ** 2))), 2)
            if boot:
                ci[f'level {h}: model minus programme-county mean, rmse'] = cluster_bootstrap(
                    cl(gp), {'d': lambda w: _wrmse(w, emp) - _wrmse(w, ep)}, boot)['d']
        buckets.append(row)
    out['level'] = buckets
    e = arr(num, lambda p: p['v'] - p['m'])
    out['level_all'] = dict(n=len(num), rmse=round(float(np.sqrt(np.mean(e ** 2))), 2),
                            mae=round(float(np.mean(np.abs(e))), 2),
                            bias=round(float(np.mean(e)), 2),
                            within3=round(float(np.mean(np.abs(e) <= 3)), 3))
    # interval coverage with the calibrated spread: the Gaussian band the
    # application draws, and the empirical-quantile band the chance implies
    z = arr(num, lambda p: (p['v'] - p['m']) / S(p))
    cov80 = (np.abs(z) <= 1.2816) * 1.0
    out['coverage80'] = round(float(np.mean(cov80)), 3)
    out['interval_width80'] = round(float(np.mean(arr(num, lambda p: 2 * 1.2816 * S(p)))), 1)
    from scipy.stats import norm as _norm
    gauss = {str(c): round(float(np.mean(np.abs(z) <= _norm.ppf(0.5 + c / 200))), 3) for c in (50, 80, 90, 95)}
    out['coverage'] = dict(gaussian=gauss)
    if zq:
        pit = np.interp(z, zq, ZQ_GRID)
        out['coverage']['empirical'] = {str(c): round(float(np.mean((pit >= 0.5 - c / 200) & (pit <= 0.5 + c / 200))), 3)
                                        for c in (50, 80, 90, 95)}
        out['pit_histogram'] = [int(v) for v in np.histogram(pit, bins=10, range=(0, 1))[0]]
    by_band = []
    for lo, hi in FORECAST_BANDS:
        g = [p for p in num if lo <= p['m'] < hi]
        if not g:
            continue
        eg = arr(g, lambda p: p['v'] - p['m'])
        by_band.append(dict(band=f'{lo}-{hi}' if hi < 99 else f'{lo}+', n=len(g),
                            coverage80=round(float(np.mean(np.abs(eg / arr(g, S)) <= 1.2816)), 3),
                            rmse=round(float(np.sqrt(np.mean(eg ** 2))), 2),
                            bias=round(float(np.mean(eg)), 2),
                            s_mean=round(float(np.mean(arr(g, S))), 2)))
    out['coverage80_by_forecast'] = by_band
    out['coverage80_by_fylke'] = [dict(fylke=f, n=len(g),
                                       coverage80=round(float(np.mean(np.abs(arr(g, lambda p: (p['v'] - p['m']) / S(p))) <= 1.2816)), 3))
                                  for f, g in sorted(groupby(num, lambda p: p['fylke']).items())]
    if boot:
        ci['coverage80'] = cluster_bootstrap(cl(num), {'c': lambda w: _wmean(w, cov80)}, boot)['c']
        ci['level all: rmse'] = cluster_bootstrap(cl(num), {'r': lambda w: _wrmse(w, e)}, boot)['r']
    # hurdle: scored only where the labels carry information. A county whose
    # source cannot say "ingen venteliste" is filled by construction, and its
    # deployed fill probability is 1 (see FILL_BLIND), so it is neither fitted
    # nor scored here
    fp = [p for p in preds if p['fylke'] not in FILL_BLIND]
    y = arr(fp, lambda p: float(p['state'] != 'open'))
    pi = arr(fp, lambda p: p['pi'])
    base = float(np.mean(y))
    out['fill'] = dict(n=len(fp), n_excluded=len(preds) - len(fp),
                       brier=round(float(np.mean((y - pi) ** 2)), 4),
                       brier_base_rate=round(float(np.mean((y - base) ** 2)), 4),
                       base_rate=round(base, 3))
    # hurdle reliability: does "will fill" happen as often as said
    out['fill']['reliability'] = reliability(pi, y)
    if boot:
        fb = (y - pi) ** 2
        ci['fill: model minus base rate, brier'] = cluster_bootstrap(
            cl(fp), {'d': lambda w: _wmean(w, fb) - _wmean(w, (y - _wmean(w, y)) ** 2)}, boot)['d']
    # chance reliability over a grid of applicant scores. Every cell yields
    # one pair per grid point, so a per-cell mean is the pooled mean and the
    # bootstrap can resample cells. Three forecasts are scored on the cells
    # where a prior figure exists: the model; the step rule "last year's figure
    # is the cutoff" (no spread, no fill probability); and a probabilistic
    # persistence that centres the model's own spread, error distribution and
    # fill probability on last year's figure - the fair test of the level model
    pg, pe, oo = [], [], []
    cell_m, cell_step, cell_prob, has_last = [], [], [], []
    for p in preds:
        s = S(p)
        bm, bs, bp = [], [], []
        for x in CHANCE_GRID:
            got = 1.0 if p['state'] in ('open', 'zero') else float(x >= p['v'])
            g_ = chance(x, p['m'], s, p['pi'])
            e_ = chance(x, p['m'], s, p['pi'], zq) if zq else g_
            pg.append(g_); pe.append(e_); oo.append(got)
            bm.append((e_ - got) ** 2)
            if p['last'] is not None:
                bs.append((float(x >= p['last']) - got) ** 2)
                bp.append((chance(x, p['last'], s, p['pi'], zq) - got) ** 2)
        cell_m.append(np.mean(bm))
        has_last.append(p['last'] is not None)
        cell_step.append(np.mean(bs) if bs else np.nan)
        cell_prob.append(np.mean(bp) if bp else np.nan)
    pg, pe, oo = np.array(pg), np.array(pe), np.array(oo)
    out['chance_gaussian'] = dict(brier=round(float(np.mean((pg - oo) ** 2)), 4),
                                  reliability=reliability(pg, oo))
    out['chance'] = dict(brier=round(float(np.mean((pe - oo) ** 2)), 4), reliability=reliability(pe, oo))
    out['chance']['n_pairs'] = int(len(oo))
    out['chance']['n_cells'] = len(preds)
    cell_m, cell_step, cell_prob, has_last = (np.array(cell_m), np.array(cell_step),
                                              np.array(cell_prob), np.array(has_last))
    if has_last.any():
        hl = has_last
        out['chance']['brier_last_year_rule'] = round(float(np.mean(cell_step[hl])), 4)
        out['chance']['brier_persistence_prob'] = round(float(np.mean(cell_prob[hl])), 4)
        out['chance']['brier_model_common'] = round(float(np.mean(cell_m[hl])), 4)
        out['chance']['n_last_year_rule'] = int(hl.sum() * len(CHANCE_GRID))
    # the same headline scores for each level group: Vg1 is what the app shows
    # by default, and the pooled numbers are half Vg2 and up
    by_level = []
    for lg in LEVEL_GROUPS:
        ix = np.array([p['lg'] == lg for p in preds])
        g = [p for p in preds if p['lg'] == lg]
        gn = [p for p in g if p['state'] == 'num']
        if not gn:
            continue
        eg = arr(gn, lambda p: p['v'] - p['m'])
        cg = (np.abs(eg / arr(gn, S)) <= 1.2816) * 1.0
        gf = [p for p in g if p['fylke'] not in FILL_BLIND]
        yf, pf = arr(gf, lambda p: float(p['state'] != 'open')), arr(gf, lambda p: p['pi'])
        row = dict(level=lg, n=len(gn), n_cells=len(g),
                   rmse=round(float(np.sqrt(np.mean(eg ** 2))), 2), mae=round(float(np.mean(np.abs(eg))), 2),
                   bias=round(float(np.mean(eg)), 2), within3=round(float(np.mean(np.abs(eg) <= 3)), 3),
                   coverage80=round(float(np.mean(cg)), 3),
                   interval_width80=round(float(np.mean(arr(gn, lambda p: 2 * 1.2816 * S(p)))), 1),
                   chance_brier=round(float(np.mean(cell_m[ix])), 4),
                   fill_n=len(gf), fill_brier=round(float(np.mean((yf - pf) ** 2)), 4),
                   fill_brier_base_rate=round(float(np.mean((yf - yf.mean()) ** 2)), 4))
        if boot:
            row['ci'] = dict(rmse=cluster_bootstrap(cl(gn), {'r': lambda w: _wrmse(w, eg)}, boot)['r'],
                             coverage80=cluster_bootstrap(cl(gn), {'c': lambda w: _wmean(w, cg)}, boot)['c'],
                             chance_brier=cluster_bootstrap(cl(g), {'b': lambda w: _wmean(w, cell_m[ix])}, boot)['b'])
        by_level.append(row)
    out['by_level'] = by_level
    if boot:
        ci['chance: brier'] = cluster_bootstrap(cl(preds), {'b': lambda w: _wmean(w, cell_m)}, boot)['b']
        if has_last.any():
            gl = [p for p, h in zip(preds, has_last) if h]
            cm, cs, cp = cell_m[has_last], cell_step[has_last], cell_prob[has_last]
            r = cluster_bootstrap(cl(gl), {'step': lambda w: _wmean(w, cm) - _wmean(w, cs),
                                           'prob': lambda w: _wmean(w, cm) - _wmean(w, cp)}, boot)
            ci['chance: model minus step persistence, brier'] = r['step']
            ci['chance: model minus probabilistic persistence, brier'] = r['prob']
        out['ci'] = dict(clusters='school-year', n_clusters=len(set(cl(preds))), replicates=boot,
                         intervals=ci)
    return out


def reliability(pred, obs):
    pred, obs = np.asarray(pred, dtype=float), np.asarray(obs, dtype=float)
    bins = np.clip((pred * 10).astype(int), 0, 9)
    rel = []
    for b in range(10):
        mask = bins == b
        if mask.sum():
            rel.append(dict(bin=f'{b * 10}-{b * 10 + 10}', n=int(mask.sum()),
                            predicted=round(float(pred[mask].mean()), 3),
                            observed=round(float(obs[mask].mean()), 3)))
    return rel


def _logit(p):
    return math.log(max(p, 1e-6) / max(1 - p, 1e-6))


def last_state_terms(m, last_cell):
    """What the recalibration reads beside the fitted probability, for a series
    with an earlier cell (state, points): the forecast level, whether everyone
    was admitted the last time, and the points it ended on if not."""
    state, v = last_cell
    return [(m - 33) / 8, float(state == 'open'), (v - 32) / 8 if state == 'num' else 0.0]


def calibrate_fill(preds, fill_blind=None, last_state=True):
    """Recalibrate the fill probability on the walk-forward's calibration years.

    The hurdle's series effects make it sure of itself (a programme that filled
    four years running gets p = 0.97), but queues vanish more often than that —
    in the held-out years programmes given 0.97 filled 0.82 of the time. Platt
    scaling, logit p' = a + b logit p, pulls the extremes in. The hurdle also
    only knows whether a queue formed, not how long it was: a programme that
    ended just above 25 points is nearer to having no queue than one that ended
    at 45. So a series with an earlier cell gets three more terms
    (last_state_terms), under 'last'; one with none keeps a and b alone, since
    it has no last state to read (the review of 22 Dec 2026)."""
    blind = FILL_BLIND if fill_blind is None else fill_blind
    g = [p for p in preds if p['T'] in CALIB_YEARS and p['fylke'] not in blind]

    def fit(g, terms):
        y = np.array([float(p['state'] != 'open') for p in g])
        X = np.array([[1.0, _logit(p['pi'])] + terms(p) for p in g])

        def nll(c):
            eta = X @ c
            return (float(np.sum(np.logaddexp(0, eta) - y * eta)), X.T @ (expit(eta) - y))
        x0 = np.zeros(X.shape[1])
        x0[1] = 1.0
        res = minimize(nll, x0, jac=True, method='BFGS', options=dict(gtol=1e-6))
        return [round(float(v), 4) for v in res.x]
    a, b = fit(g, lambda p: [])
    out = dict(a=a, b=b)
    seen = [p for p in g if p.get('last_cell')]
    if last_state and seen:
        out['last'] = dict(zip(('a', 'b', 'm', 'open', 'points'),
                               fit(seen, lambda p: last_state_terms(p['m'], p['last_cell']))))
    return out


def recal(pi, fc, m=None, last_cell=None):
    """The deployed fill probability: `pi` recalibrated by calibrate_fill's fit."""
    c = fc.get('last')
    if c is None or last_cell is None:
        return float(expit(fc['a'] + fc['b'] * _logit(pi)))
    t = last_state_terms(m, last_cell)
    return float(expit(c['a'] + c['b'] * _logit(pi) + c['m'] * t[0] + c['open'] * t[1] + c['points'] * t[2]))


def recal_pred(p, fc):
    """`recal` for one walk-forward forecast."""
    return recal(p['pi'], fc, p['m'], p.get('last_cell'))


def calibrate_sigma(preds, floor_sigma, level=LEVEL_SPREAD, group=LEVEL_GROUP_SPREAD, jump=JUMP_SPREAD):
    """Spread of forecast errors from the calibration years: a history-bucket
    RMSE times a forecast-band multiplier, fitted by two rounds of
    backfitting (each factor is the RMSE of the errors standardised by the
    other). A queue cannot outgrow its applicants' scores, so errors shrink
    where the forecast is high; the multiplier, constrained to fall with the
    level, lets the interval follow."""
    g = [p for p in preds if p['state'] == 'num' and p['T'] in CALIB_YEARS]
    e = np.array([p['v'] - p['m'] for p in g])
    hb = np.array([hist_bucket(p['hist']) for p in g])
    bands = [f'{lo}-{hi}' if hi < 99 else f'{lo}+' for lo, hi in FORECAST_BANDS]
    fb = np.array([band_of(p['m']) for p in g])
    mult = {b: 1.0 for b in bands}
    for _ in range(2 if level else 1):
        sig = {}
        for i in range(len(HIST_BUCKETS)):
            z = e[hb == i] / np.array([mult[b] for b in fb[hb == i]])
            sig[i] = float(np.sqrt(np.mean(np.square(z)))) if len(z) >= 30 else None
        # fill gaps from neighbours, never below the floor — which is the
        # residual sd of the newest fit that saw no evaluation year, so the
        # held-out years cannot narrow or widen their own intervals
        vals = [v for v in sig.values() if v]
        for i in sig:
            if sig[i] is None:
                sig[i] = max(vals) if vals else floor_sigma
            sig[i] = max(sig[i], floor_sigma)
        if not level:
            break
        msz, n = [], []
        for b in bands:
            z = e[fb == b] / np.array([sig[i] for i in hb[fb == b]])
            msz.append(float(np.mean(np.square(z))) if len(z) >= 30 else 1.0)   # a sparse band stays at 1
            n.append(len(z))
        # the mechanism is a ceiling, so the multiplier may only fall with the
        # level: pool adjacent violators (weighted by cells) rather than let
        # six free numbers chase the calibration years' noise; then clip to
        # the range a spread can plausibly be rescaled by
        for b, v in zip(bands, _pava_decreasing(msz, n)):
            mult[b] = float(np.clip(np.sqrt(v), 0.5, 1.5))
    out = dict(hist=sig, level=mult if level else {}, floor=floor_sigma)
    if group:
        # the history and band factors are pooled over levels, and the
        # backtest found them too wide for Vg1 and too narrow for Vg2 and up
        # (report v1.17, Table 4c). Each level group's factor is the one that
        # makes its own calibration-year 80% band cover 80%: a quantile, not
        # an RMSE, because the errors are heavier-tailed than a bell curve and
        # the band is what the application draws
        lg = np.array([p.get('lg') for p in g])
        out['group'] = {}
        for grp in LEVEL_GROUPS:
            z = np.array([abs(p['v'] - p['m']) / spread(out, p['hist'], p['m']) for p in g if p.get('lg') == grp])
            if len(z) >= 30 and (lg == grp).sum():
                out['group'][grp] = float(np.clip(np.quantile(z, 0.8) / 1.2816, 0.5, 1.5))
    if jump:
        # a series whose newest step was larger than JUMP_POINTS misses by
        # more: the walk-forward covered 67% of Vg1 outcomes after one where
        # the band claimed 80% (the check of 26 Sept 2026). The same quantile
        # rule as the level group's, once for the cells after a jump and once
        # for the rest, so the pooled band keeps covering 80%
        out['jump'] = {}
        for k in ('steady', 'jump'):
            z = np.array([abs(p['v'] - p['m']) / spread(out, p['hist'], p['m'], p.get('lg'))
                          for p in g if jump_key(p.get('jump')) == k])
            if len(z) >= 30:
                out['jump'][k] = float(np.clip(np.quantile(z, 0.8) / 1.2816, 0.5, 1.5))
    return out


def calibrate_ahead(preds2, sig):
    """The spread factor for a forecast two years past the county's newest
    figure, from a walk-forward with the year before each test year withheld
    (walk_forward gap=1): the same quantile rule as the level-group and jump
    factors, so the calibration years' 80% band covers 80% of the two-year
    errors. Never below 1: a longer horizon cannot know more."""
    z = np.array([abs(p['v'] - p['m']) / spread(sig, p['hist'], p['m'], p.get('lg'), p.get('jump'))
                  for p in preds2 if p['state'] == 'num' and p['T'] in CALIB_YEARS])
    return float(np.clip(np.quantile(z, 0.8) / 1.2816, 1.0, 2.0)) if len(z) >= 30 else None


def rising_series_check(preds, sig):
    """Does the forecast over-predict drops where a series has been climbing?

    The first-visitor walkthroughs of 26 Sept 2026 stopped trusting the chance
    on Vg1 areas that rose four years running and are forecast 4 or more
    points below their last figure (Persbråten ST 48,1, forecast 40,9). The
    walk-forward has made that forecast before: every Vg1 cell, any year,
    with at least three earlier figures whose newest (up to four) never fell,
    forecast at least 4 points under the newest. Scored against persistence
    and the EWMA on the same cells, with the cluster bootstrap of the bias.
    Then the question a trend term would answer: the model's error regressed
    on the forecast's gap below the last figure, the slope fitted on the
    calibration years and applied to the held-out years' Vg1 cells."""
    def rising(p):
        t = [v for _, v in p['past'][-4:]]
        return len(t) >= 3 and all(b >= a for a, b in zip(t, t[1:]))
    vg1 = [p for p in preds if p['state'] == 'num' and p['lg'] == 'Vg1' and len(p['past']) >= 3]
    sub = [p for p in vg1 if rising(p) and p['m'] <= p['past'][-1][1] - 4]
    out = {}
    for name, g in (('flagged', sub), ('all_rising', [p for p in vg1 if rising(p)])):
        e = np.array([p['v'] - p['m'] for p in g])
        el = np.array([p['v'] - p['past'][-1][1] for p in g])
        z = np.abs(e) / np.array([spread(sig, p['hist'], p['m'], p['lg'], p['jump']) for p in g])
        ee = np.array([p['v'] - p['ew'] for p in g])
        out[name] = dict(n=len(g), bias=round(float(e.mean()), 2), rmse=round(float(np.sqrt(np.mean(e * e))), 2),
                         rmse_last_year=round(float(np.sqrt(np.mean(el * el))), 2),
                         rmse_ewma=round(float(np.sqrt(np.mean(ee * ee))), 2),
                         share_below_last=round(float(np.mean(el < 0)), 3),
                         coverage80=round(float(np.mean(z <= 1.2816)), 3),
                         ci_bias=cluster_bootstrap([(p['school'], p['T']) for p in g],
                                                   {'d': lambda w: _wmean(w, e)})['d'])
    gap = lambda p: p['past'][-1][1] - p['m']
    cal = [p for p in vg1 if p['T'] in CALIB_YEARS]
    x, y = np.array([gap(p) for p in cal]), np.array([p['v'] - p['m'] for p in cal])
    beta = float(x @ y / (x @ x))
    ev = [p for p in vg1 if p['T'] in EVAL_YEARS]
    e0 = np.array([p['v'] - p['m'] for p in ev])
    e1 = e0 - beta * np.array([gap(p) for p in ev])
    out['trend_term'] = dict(beta=round(beta, 3), n_eval=len(ev),
                             rmse_eval=round(float(np.sqrt(np.mean(e0 * e0))), 3),
                             rmse_eval_with=round(float(np.sqrt(np.mean(e1 * e1))), 3))
    return out


WISH_POINTS = list(range(28, 50, 2))      # applicant points a wish list is drawn at
WISH_DRAWS = 40000
WISH_SEED = 20261109


def wish_list_check(preds, sig, zq):
    """How far does «minst én plass» overstate, treating wishes as independent?

    The app prints 1 − Π(1 − pᵢ) for a list of wishes. A hard year hits
    several wishes at once and two programme areas at one school go together,
    so the truth is lower; the walk-forward says by how much. Lists are drawn
    from its own Vg1 forecasts, every wish in one county and intake and the
    same applicant points for each: three or five wishes anywhere in the
    county, or three at one school. A wish came true when the published
    threshold was at or under those points, or the area had no queue. Lists
    stated under 15% or over 98.5% are left out (the app caps at 95%, and
    nobody plans around the others). `single` is the same wishes one by one,
    which shows whether a gap is the dependence or the forecast; `low` is the
    lists the app states under 50%, where it also warns that no wish is likely.
    Measured only: a one-factor copula fitted on the calibration years closed
    the gap there and scored worse held out (9 Nov 2026, Appendix D v1.33)."""
    def ch(p, x):
        return chance(x, p['m'], spread(sig, p['hist'], p['m'], p['lg'], p['jump']), p['pi'], zq)
    out = {}
    for period, yrs in (('calibration', CALIB_YEARS), ('held_out', EVAL_YEARS)):
        out[period] = {}
        for name, by_school, k in (('county_3', False, 3), ('county_5', False, 5), ('school_3', True, 3)):
            groups = {}
            for p in preds:
                if p['T'] in yrs and p['lg'] == 'Vg1' and p['state'] in ('num', 'open', 'zero'):
                    groups.setdefault((p['T'], p['fylke']) + ((p['school'],) if by_school else ()), []).append(p)
            keys = sorted(g for g in groups if len(groups[g]) >= k)
            rng, rows = random.Random(WISH_SEED), []
            for _ in range(WISH_DRAWS if keys else 0):
                wishes = rng.sample(groups[rng.choice(keys)], k)
                x = rng.choice(WISH_POINTS)
                ps = [ch(p, x) for p in wishes]
                got = [p['state'] != 'num' or x >= p['v'] for p in wishes]
                stated = 1 - float(np.prod([1 - q for q in ps]))
                if 0.15 < stated < 0.985:
                    rows.append((stated, any(got), float(np.mean(ps)), float(np.mean(got))))
            r = np.array(rows, float).reshape(-1, 4)
            low = r[r[:, 0] < 0.5]
            pair = lambda a: dict(n=len(a), stated=round(float(a[:, 0].mean()), 3), observed=round(float(a[:, 1].mean()), 3)) if len(a) else dict(n=0)
            out[period][name] = dict(pair(r), low=pair(low),
                                     single=dict(stated=round(float(r[:, 2].mean()), 3), observed=round(float(r[:, 3].mean()), 3)) if len(r) else {})
    return out


def _pava_decreasing(vals, wts):
    """Weighted isotonic (non-increasing) fit by pooling adjacent violators."""
    out = []
    for v, w in zip(vals, wts):
        out.append([float(v), float(max(w, 1e-9)), 1])
        while len(out) > 1 and out[-2][0] < out[-1][0]:
            v2, w2, c2 = out.pop()
            v1, w1, c1 = out.pop()
            out.append([(v1 * w1 + v2 * w2) / (w1 + w2), w1 + w2, c1 + c2])
    return [v for v, _, c in out for _ in range(c)]


# ------------------------------------------------------- raw school means
def school_mean_decomposition(model, min_cells=5):
    """Where a raw school mean comes from. Every fitted cell is the sum of the
    level model's components, so a school's raw mean of its fitted cells is
    the sum of the components' school means, and var(raw mean) splits into
    cov(component mean, raw mean) shares: the school's own demand (alpha),
    its programme mix (utdanningsprogram + programme-area effects, the
    latter also within the county), the
    county-year level and round the county publishes, the series effects, and
    the rest (intercept, offsets, residual). Also the within-county rank
    displacement between the raw mean and alpha, the only ranking alpha
    licenses (it is a deviation from the county level)."""
    lv = [r for r in model.rows if r['state'] == 'num']
    d, b = model.dl, model.bl
    part = {f['name']: b[d.slices[f['name']]][f['ix']] for f in d.factors}
    y = np.array([r['v'] for r in lv])
    # the pools go with the component they refine
    comp = dict(alpha=part['school'], mix=part['cat'] + part['prog'] + part['county_prog'],
                county_year=part['cy'] + part['county_cat_year'],
                series=part['series'] + part['school_cat'])
    comp['other'] = y - sum(comp.values())
    by_school = collections.defaultdict(list)
    for i, r in enumerate(lv):
        by_school[r['school']].append(i)
    keys = [k for k, ix in by_school.items() if len(ix) >= min_cells]
    raw = np.array([y[by_school[k]].mean() for k in keys])
    means = {c: np.array([v[by_school[k]].mean() for k in keys]) for c, v in comp.items()}
    var = float(raw.var())
    share = lambda x, r: float(np.cov(x, r, bias=True)[0, 1] / r.var())
    out = dict(n_schools=len(keys), min_cells=min_cells, sd_raw=round(math.sqrt(var), 2),
               share={c: round(share(m, raw), 3) for c, m in means.items()})
    moves, by_fylke = [], {}
    for f, idx in groupby(list(range(len(keys))), lambda i: keys[i].split('|')[0]).items():
        idx = np.array(idx)
        if len(idx) < 5:
            continue
        r, a = raw[idx], means['alpha'][idx]
        rk = lambda v: np.argsort(np.argsort(-v))
        mv = np.abs(rk(r) - rk(a))
        moves.extend(mv.tolist())
        by_fylke[f] = dict(n=len(idx), share_alpha=round(share(a, r), 3),
                           share_mix=round(share(means['mix'][idx], r), 3),
                           rank_move_mean=round(float(mv.mean()), 1), rank_move_max=int(mv.max()))
    out['within_county'] = dict(n_schools=len(moves), rank_move_mean=round(float(np.mean(moves)), 1),
                                rank_move_max=int(max(moves)), by_fylke=by_fylke)
    return out


# ------------------------------------------------------------------------ main
def main():
    quick = '--quick' in sys.argv
    t0 = time.time()
    data = json.load(open(SRC))
    rows, pairs, held_rows, newest = load_obs(data)
    print(f'{len(rows)} cells competed on points ({sum(r["state"] == "num" for r in rows)} numeric, '
          f'{sum(r["state"] == "open" for r in rows)} open, {sum(r["state"] == "zero" for r in rows)} zero); '
          f'{len(pairs)} alternate-round pairs')
    # the report's scale-setting fact: how much the same series moves between
    # consecutive published years — pinned here so the docs can quote it
    by_series = collections.defaultdict(dict)
    for r in rows:
        if r['state'] == 'num':
            by_series[r['series']][r['year']] = r['v']
    diffs = [ys[y + 1] - ys[y] for ys in by_series.values() for y in ys if y + 1 in ys]
    year_pairs = dict(n=len(diffs), sd=round(float(np.std(diffs)), 2),
                      within3=round(float(np.mean(np.abs(diffs) <= 3)), 3))
    print(f'year-to-year: {year_pairs["n"]} adjacent pairs, sd {year_pairs["sd"]}, '
          f'{year_pairs["within3"]:.0%} within ±3')
    bridge = round_bridge(pairs)
    for k, b in bridge.items():
        print(f'  bridge {k}: {b["mean"]:+.2f} ± {b["sd"]:.2f} on {b["n_pairs"]} pairs; '
              f'queue vanished in {b["share_vanished"]:.0%} of {b["n_had_queue"]} that had one')

    # ---- choose the half-life and calibrate the spread by walk-forward
    best, preds_best, sig_best = None, None, None
    if not quick:
        hl_search, preds_by_hl = {}, {}
        for hl in HALFLIVES:
            print(f'half-life {hl}:')
            preds, fit_sigmas = walk_forward(rows, bridge, hl, newest)
            preds_by_hl[str(hl)] = preds
            # select on level RMSE over the calibration years only
            e = [p['v'] - p['m'] for p in preds if p['state'] == 'num' and p['T'] in CALIB_YEARS]
            rmse = float(np.sqrt(np.mean(np.square(e))))
            hl_search[str(hl)] = round(rmse, 3)
            print(f'  -> calibration-years RMSE {rmse:.3f}')
            if best is None or rmse < best[1]:
                best, preds_best, sigmas_best = (hl, rmse), preds, fit_sigmas
        halflife = best[0]
        # how sure is the half-life verdict? paired cluster bootstrap of the
        # calibration-year RMSE difference, no decay against the winner
        def paired(pa, pb, years):
            ka = {(p['series'], p['T']): p for p in pa if p['state'] == 'num' and p['T'] in years}
            g = [(ka[k], p) for p in pb if (k := (p['series'], p['T'])) in ka]
            return g
        g = paired(preds_by_hl['None'], preds_best, CALIB_YEARS)
        ea = np.array([a['v'] - a['m'] for a, _ in g]); eb = np.array([b['v'] - b['m'] for _, b in g])
        hl_search['ci_none_minus_best'] = cluster_bootstrap(
            [(b['school'], b['T']) for _, b in g], {'d': lambda w: _wrmse(w, ea) - _wrmse(w, eb)})['d']
        print(f'  no decay minus half-life {halflife}: {float(np.sqrt(np.mean(ea**2)) - np.sqrt(np.mean(eb**2))):+.4f} '
              f'RMSE, 95% CI {hl_search["ci_none_minus_best"]}')
        # ---- how much should a threshold one applicant set count? A cell
        # whose Nedrekar equals its Gjennomkar (Møre og Romsdal supplies both)
        # is one applicant's score; SINGLE_WEIGHTS are tried at the chosen
        # half-life and judged like it, on the calibration-year RMSE
        n_single = sum(r['single'] for r in rows)
        sw_search, preds_by_sw = {}, {'1.0': (preds_best, sigmas_best)}
        for sw in SINGLE_WEIGHTS:
            if sw != 1.0:
                print(f'single-applicant weight {sw}:')
                preds_by_sw[str(sw)] = walk_forward(rows, bridge, halflife, newest, single_w=sw)
            e = [p['v'] - p['m'] for p in preds_by_sw[str(sw)][0] if p['state'] == 'num' and p['T'] in CALIB_YEARS]
            sw_search[str(sw)] = round(float(np.sqrt(np.mean(np.square(e)))), 4)
        single_w = min(SINGLE_WEIGHTS, key=lambda sw: sw_search[str(sw)])
        g = paired(preds_by_sw['1.0'][0], preds_by_sw[str(single_w)][0], CALIB_YEARS)
        ea = np.array([a['v'] - a['m'] for a, _ in g]); eb = np.array([b['v'] - b['m'] for _, b in g])
        ci_sw = cluster_bootstrap([(b['school'], b['T']) for _, b in g],
                                  {'d': lambda w: _wrmse(w, ea) - _wrmse(w, eb)})['d']
        hl_search['single_weight_search'] = dict(n_cells=n_single, rmse=sw_search, chosen=single_w,
                                                 ci_full_minus_chosen=ci_sw)
        preds_best, sigmas_best = preds_by_sw[str(single_w)]
        print(f'  single-applicant cells {n_single}; calibration RMSE by weight {sw_search}; '
              f'chosen {single_w}, full weight minus chosen {ci_sw}')
        # ---- couple the hurdle to the level's school effect? decided by the
        # fill log-loss on the calibration years, after the same recalibration,
        # on the counties whose labels carry information
        def fill_ll_cells(preds):
            fc = calibrate_fill(preds)
            g = [p for p in preds if p['T'] in CALIB_YEARS and p['fylke'] not in FILL_BLIND]
            y = np.array([float(p['state'] != 'open') for p in g])
            q = np.clip([recal_pred(p, fc) for p in g], 1e-6, 1 - 1e-6)
            return g, -(y * np.log(q) + (1 - y) * np.log(1 - q))
        print('coupled hurdle:')
        preds_c, sigmas_c = walk_forward(rows, bridge, halflife, newest, couple=True, single_w=single_w)
        g0, l0 = fill_ll_cells(preds_best)
        g1, l1 = fill_ll_cells(preds_c)
        ll0, ll1 = float(np.mean(l0)), float(np.mean(l1))
        print(f'  fill log-loss, calibration years: independent {ll0:.4f}  coupled {ll1:.4f}')
        couple = ll1 < ll0
        hl_search['coupled_fill_logloss'] = dict(independent=round(ll0, 4), coupled=round(ll1, 4))
        k1 = {(p['series'], p['T']): l for p, l in zip(g1, l1)}
        pairs_ll = [(l, k1[(p['series'], p['T'])], p) for p, l in zip(g0, l0) if (p['series'], p['T']) in k1]
        la = np.array([a for a, _, _ in pairs_ll]); lb = np.array([b for _, b, _ in pairs_ll])
        hl_search['coupled_fill_logloss']['ci_coupled_minus_independent'] = cluster_bootstrap(
            [(p['school'], p['T']) for _, _, p in pairs_ll], {'d': lambda w: _wmean(w, lb) - _wmean(w, la)})['d']
        print(f'  coupled minus independent: {ll1 - ll0:+.4f}, 95% CI {hl_search["coupled_fill_logloss"]["ci_coupled_minus_independent"]}')
        # the held-out check nobody adjudicates on: the same comparison on 2025-26
        def fill_brier(preds, fc, keep=lambda f: f not in FILL_BLIND):
            """Held-out fill Brier of the recalibrated π on the cells whose
            county `keep` admits; with the base-rate Brier and the count."""
            g = [p for p in preds if p['T'] in EVAL_YEARS and keep(p['fylke'])]
            y = np.array([float(p['state'] != 'open') for p in g])
            q = np.array([recal_pred(p, fc) for p in g])
            return (round(float(np.mean((y - q) ** 2)), 4), len(g),
                    round(float(np.mean((y - y.mean()) ** 2)), 4))
        hl_search['coupled_fill_logloss']['heldout_brier'] = dict(
            independent=fill_brier(preds_best, calibrate_fill(preds_best))[0],
            coupled=fill_brier(preds_c, calibrate_fill(preds_c))[0])
        if couple:
            preds_best, sigmas_best = preds_c, sigmas_c
        # ---- what a county's proxy fill labels are worth (PROXY_LABELS):
        # refit with the county outside the fill fit — π forced to 1, as it
        # was deployed before the rule — and compare the Platt slope, the
        # held-out fill Brier of the counties whose labels are observed, and
        # the proxy county's own held-out fill Brier against its base rate.
        # Measured here so the report cannot quote a stale build of it
        print('proxy-labelled county held out of the fill fit:')
        preds_x, _ = walk_forward(rows, bridge, halflife, newest, couple=couple, fill_blind=PROXY_LABELS,
                                  single_w=single_w)
        fc_x, fc_0 = calibrate_fill(preds_x, fill_blind=PROXY_LABELS), calibrate_fill(preds_best)
        observed = lambda f: f not in PROXY_LABELS
        b_with, n7, _ = fill_brier(preds_best, fc_0, observed)
        b_without, _, _ = fill_brier(preds_x, fc_x, observed)
        b_proxy, n_proxy, b_proxy_base = fill_brier(preds_best, fc_0, lambda f: f in PROXY_LABELS)
        hl_search['proxy_label_experiment'] = dict(
            counties=sorted(PROXY_LABELS), platt_b_with=fc_0['b'], platt_b_without=fc_x['b'],
            heldout_brier_observed_with=b_with, heldout_brier_observed_without=b_without, n_observed=n7,
            heldout_brier_proxy=b_proxy, heldout_brier_proxy_base_rate=b_proxy_base, n_proxy=n_proxy)
        print(f'  Platt slope with {fc_0["b"]:.3f}, without {fc_x["b"]:.3f}; held-out fill Brier on the '
              f'{n7} observed-label cells {b_with} with, {b_without} without; on the {n_proxy} '
              f'proxy-labelled cells {b_proxy} vs base rate {b_proxy_base}')
        # ---- the pools and the last-state terms of the recalibration: scored
        # with and without on every refit, on the calibration years
        print('without the pools:')
        preds_np, sigmas_np = walk_forward(rows, bridge, halflife, newest, couple=couple, single_w=single_w, pools=False)
        hl_search['fill_model_experiment'] = fx = fill_model_experiment(
            (preds_best, sigmas_best[min(EVAL_YEARS)]), (preds_np, sigmas_np[min(EVAL_YEARS)]))
        for k, v in fx.items():
            print(f'  {k}: {v}')
        # ---- a forecast below both of the series' two newest figures is moved
        # part of the way up to them. Fitted on the walk-forward's own raw
        # forecasts, after every choice above; the spread, the error table and
        # the fill recalibration below are measured on the corrected ones
        hl_search['catch_up_experiment'] = cx = catch_up_experiment(preds_best, sigmas_best[min(EVAL_YEARS)])
        k_up = calibrate_catch_up(preds_best) or 0.0
        preds_best = with_catch_up(preds_best, k_up)
        print(f'catch-up share {k_up:.3f}: {cx}')
    else:
        halflife, couple, hl_search = 4.0, False, {}
        k_up = 0.0
        single_w, n_single = 1.0, sum(r['single'] for r in rows)

    # ---- final fit on everything
    model = Model(rows, bridge, halflife, newest, couple, single_w=single_w).fit()
    print(f'final fit: sigma {model.sigma:.2f}, half-life {halflife}, '
          f'taus ' + ', '.join(f'{f["name"]}={f["tau"]:.2f}' for f in model.dl.factors if f['kind'] != 'fixed'))
    floor_sigma = sigmas_best[min(EVAL_YEARS)] if preds_best else model.sigma
    sig = (calibrate_sigma(preds_best, floor_sigma) if preds_best
           else dict(hist={i: model.sigma * 1.25 for i in range(len(HIST_BUCKETS))}, level={}, floor=model.sigma))
    print('forecast spread by history bucket:', {HIST_BUCKETS[i]: round(v, 2) for i, v in sig['hist'].items()},
          'level multiplier:', {b: round(v, 2) for b, v in sig['level'].items()},
          'level-group multiplier:', {g: round(v, 3) for g, v in (sig.get('group') or {}).items()},
          'jump multiplier:', {k: round(v, 3) for k, v in (sig.get('jump') or {}).items()})

    # ---- two years ahead. Every county is forecast for the same intake
    # (tools/forecast_year.py), so one that has not published the intake just
    # held (Trøndelag until December) is forecast two years past its newest
    # figure. The walk-forward with the year before each test year withheld
    # measures how much wider that forecast has to be
    if preds_best:
        print('two years ahead:')
        preds2, _ = walk_forward(rows, bridge, halflife, newest, couple=couple, single_w=single_w, gap=1)
        preds2 = with_catch_up(preds2, k_up)
        f2 = calibrate_ahead(preds2, sig)
        if f2 is not None:
            sig['ahead'] = {2: f2}
        def cover(preds, sg, ahead):
            z = [abs(p['v'] - p['m']) / spread(sg, p['hist'], p['m'], p.get('lg'), p.get('jump'), ahead)
                 for p in preds if p['state'] == 'num' and p['T'] in EVAL_YEARS]
            return dict(n=len(z), coverage80=round(float(np.mean(np.array(z) <= 1.2816)), 3))
        e2 = np.array([p['v'] - p['m'] for p in preds2 if p['state'] == 'num' and p['T'] in EVAL_YEARS])
        e1 = np.array([p['v'] - p['m'] for p in preds_best if p['state'] == 'num' and p['T'] in EVAL_YEARS])
        hl_search['ahead_experiment'] = dict(
            factor=round(f2, 3) if f2 is not None else None,
            rmse_one_year=round(float(np.sqrt(np.mean(e1 ** 2))), 2),
            rmse_two_years=round(float(np.sqrt(np.mean(e2 ** 2))), 2),
            two_years_with_one_year_spread=cover(preds2, sig, 1),
            two_years_with_factor=cover(preds2, sig, 2))
        print('  two years ahead, held-out:', hl_search['ahead_experiment'])

    # the one intake every county is forecast for (tools/forecast_year.py);
    # a county that already published it (never, while the switch comes
    # before the counties publish) is forecast for the one after
    TARGET = forecast_intake()
    print(f'forecast intake {TARGET} (school year {TARGET}/{(TARGET + 1) % 100:02d})')

    # ---- the held-out counties' own forecasts, off the finished fit
    sats = {}
    for f in sorted(HELD_OUT):
        hr = [r for r in held_rows if r['fylke'] == f]
        if hr:
            sats[f] = Satellite(model, hr, halflife).fit()
            print(f'satellite fit {f}: {len(sats[f].rows)} cells, '
                  f'{len(sats[f].e["school"])} schools, newest {sats[f].newest}')
    # ...and what that forecast is worth, measured on the county's own years.
    # It shipped with the panel's spread for a day; the QA sweep of 17 Sept
    # 2026 measured that borrowed number covering 69% where it claimed 80%
    held_bt = ({} if quick or not sats else
               satellite_backtest(rows, held_rows, bridge, halflife, couple, single_w, sig))
    held_sigma = {f: v['sigma'] for f, v in held_bt.items()}

    meta = dict(built=time.strftime('%Y-%m-%d'), halflife=halflife, coupled=couple, fill_blind=sorted(FILL_BLIND),
                held_out=sorted(HELD_OUT),
                history_only_counties=sorted(HISTORY_ONLY),
                held_out_cells={f: len(st.rows) for f, st in sats.items()},
                held_out_sigma=held_sigma, held_out_backtest=held_bt,
                sigma_model=round(model.sigma, 3), sigma_floor=round(floor_sigma, 3),
                sigma_forecast={str(HIST_BUCKETS[i]): round(v, 2) for i, v in sig['hist'].items()},
                sigma_level_multiplier={b: round(v, 3) for b, v in sig['level'].items()},
                sigma_group_multiplier={g: round(v, 3) for g, v in (sig.get('group') or {}).items()},
                sigma_jump_multiplier={k: round(v, 3) for k, v in (sig.get('jump') or {}).items()},
                sigma_ahead_multiplier={str(k): round(v, 3) for k, v in (sig.get('ahead') or {}).items()},
                jump_points=JUMP_POINTS, catch_up=round(k_up, 3), catch_up_years=CATCH_UP_YEARS,
                forecast_bands=FORECAST_BANDS, single_weight=single_w, n_single=n_single, ewma_alpha=EWMA_ALPHA,
                hist_buckets=HIST_BUCKETS, n_level=model.n_level, n_fill=model.n_fill,
                taus={f['name']: round(f['tau'], 3) for f in model.dl.factors if f['kind'] != 'fixed'},
                taus_fill={f['name']: round(f['tau'], 3) for f in model.dh.factors if f['kind'] != 'fixed'},
                round_bridge=bridge, year_pairs=year_pairs,
                forecast_intake=TARGET,
                target_year={f: max(TARGET, y + 1) for f, y in newest.items()},
                forecast_ahead={f: max(TARGET, y + 1) - y for f, y in newest.items()},
                chance_bands=dict(likely=0.70, possible=0.35),
                partial_years=sorted([list(x) for x in PARTIAL_YEARS]))
    zq = error_quantiles(preds_best, sig) if preds_best else None
    meta['error_quantiles'] = zq
    fc = calibrate_fill(preds_best) if preds_best else dict(a=0.0, b=1.0)
    meta['fill_calibration'] = fc
    print(f'fill recalibration: logit p\' = {fc["a"]:+.3f} + {fc["b"]:.3f} logit p')
    if preds_best:
        # the scored fill probability is the deployed one: recalibrated, and 1
        # for a county whose source cannot say "ingen venteliste"
        for p in preds_best:
            p['pi_raw'], p['pi'] = p['pi'], (1.0 if p['fylke'] in FILL_BLIND else recal_pred(p, fc))
    if preds_best:
        meta['backtest_calibration_years'] = summarise([p for p in preds_best if p['T'] in CALIB_YEARS], sig, zq)
        meta['backtest_eval_years'] = summarise([p for p in preds_best if p['T'] in EVAL_YEARS], sig, zq, boot=BOOT)
        # ---- what conditioning the spread on the level buys, on the held-out
        # years: the same forecasts under the history-only spread
        sig_h = calibrate_sigma(preds_best, floor_sigma, level=False)
        ev_h = summarise([p for p in preds_best if p['T'] in EVAL_YEARS], sig_h, error_quantiles(preds_best, sig_h))
        pick = lambda e: dict(coverage80=e['coverage80'], interval_width80=e['interval_width80'],
                              chance_brier=e['chance']['brier'],
                              coverage80_by_forecast={b['band']: b['coverage80'] for b in e['coverage80_by_forecast']})
        hl_search['level_spread_experiment'] = dict(history_only=pick(ev_h), with_level=pick(meta['backtest_eval_years']))
        print('level-conditioned spread, held-out:', hl_search['level_spread_experiment'])
        # ---- and what the per-level-group factor buys, on the held-out years:
        # the same forecasts with the spread pooled over Vg1 and Vg2 and up
        sig_p = calibrate_sigma(preds_best, floor_sigma, group=False)
        ev_p = summarise([p for p in preds_best if p['T'] in EVAL_YEARS], sig_p, error_quantiles(preds_best, sig_p))
        pick_g = lambda e: dict(coverage80=e['coverage80'], interval_width80=e['interval_width80'],
                                chance_brier=e['chance']['brier'],
                                by_level={b['level']: dict(coverage80=b['coverage80'], interval_width80=b['interval_width80'],
                                                           chance_brier=b['chance_brier']) for b in e['by_level']})
        hl_search['level_group_spread_experiment'] = dict(pooled=pick_g(ev_p), per_group=pick_g(meta['backtest_eval_years']))
        print('per-level-group spread, held-out:', hl_search['level_group_spread_experiment'])
        # ---- and what the jump factor buys, on the held-out years: the same
        # forecasts without it, scored on all cells and on the two kinds apart
        sig_j = calibrate_sigma(preds_best, floor_sigma, jump=False)
        ev_j = summarise([p for p in preds_best if p['T'] in EVAL_YEARS], sig_j, error_quantiles(preds_best, sig_j))
        def jump_cover(sg):
            by = {}
            for k in ('steady', 'jump'):
                for lg in LEVEL_GROUPS + [None]:
                    g = [p for p in preds_best if p['T'] in EVAL_YEARS and p['state'] == 'num'
                         and jump_key(p['jump']) == k and lg in (None, p['lg'])]
                    z = [abs(p['v'] - p['m']) / spread(sg, p['hist'], p['m'], p['lg'], p['jump']) for p in g]
                    by[f'{k}|{lg or "all"}'] = dict(n=len(z), coverage80=round(float(np.mean(np.array(z) <= 1.2816)), 3))
            return by
        pick_j = lambda e, sg: dict(coverage80=e['coverage80'], interval_width80=e['interval_width80'],
                                    chance_brier=e['chance']['brier'], by_jump=jump_cover(sg))
        hl_search['jump_spread_experiment'] = dict(threshold=JUMP_POINTS, without=pick_j(ev_j, sig_j),
                                                   with_jump=pick_j(meta['backtest_eval_years'], sig))
        print('jump-conditioned spread, held-out:', hl_search['jump_spread_experiment'])
        hl_search['rising_series_check'] = rising_series_check(preds_best, sig)
        print('steadily rising series:', hl_search['rising_series_check'])
        hl_search['wish_list_check'] = wish_list_check(preds_best, sig, zq)
        print('wish lists, stated against observed:', hl_search['wish_list_check'])
        # ---- pooled fit versus a Vg1-only fit, judged on Vg1 cells. The
        # school effect and the county×year walk are shared across levels, and
        # Vg2 and up is about half the numeric evidence where it is published:
        # does it help the Vg1 forecast or pull it? The Vg1-only walk-forward
        # gets its own spread and fill recalibration, so each side is scored
        # as it would be deployed; decided on the calibration-year RMSE, like
        # the half-life and the single-applicant weight
        print('Vg1-only fit:')
        rows_v1 = [r for r in rows if level_group(r['prog']) == 'Vg1']
        preds_v1, sigmas_v1 = walk_forward(rows_v1, bridge, halflife, newest, couple=couple, single_w=single_w)
        preds_v1 = with_catch_up(preds_v1, calibrate_catch_up(preds_v1) or 0.0)
        sig_v1 = calibrate_sigma(preds_v1, sigmas_v1[min(EVAL_YEARS)])
        fc_v1 = calibrate_fill(preds_v1)
        for p in preds_v1:
            p['pi_raw'], p['pi'] = p['pi'], (1.0 if p['fylke'] in FILL_BLIND else recal_pred(p, fc_v1))
        zq_v1 = error_quantiles(preds_v1, sig_v1)
        pooled_v1 = [p for p in preds_best if p['lg'] == 'Vg1']
        def score(preds, sg, zq_, years):
            e = summarise([p for p in preds if p['T'] in years], sg, zq_)
            return dict(n=e['level_all']['n'], rmse=e['level_all']['rmse'], mae=e['level_all']['mae'],
                        bias=e['level_all']['bias'], coverage80=e['coverage80'],
                        interval_width80=e['interval_width80'], chance_brier=e['chance']['brier'],
                        fill_brier=e['fill']['brier'])
        vx = {}
        for name, years in (('calibration_years', CALIB_YEARS), ('eval_years', EVAL_YEARS)):
            g = paired(pooled_v1, preds_v1, years)
            ea = np.array([a['v'] - a['m'] for a, _ in g]); eb = np.array([b['v'] - b['m'] for _, b in g])
            vx[name] = dict(pooled=score(pooled_v1, sig, zq, years), vg1_only=score(preds_v1, sig_v1, zq_v1, years),
                            n_paired=len(g),
                            ci_vg1_only_minus_pooled_rmse=cluster_bootstrap(
                                [(b['school'], b['T']) for _, b in g], {'d': lambda w: _wrmse(w, eb) - _wrmse(w, ea)})['d'])
        vx['winner'] = ('vg1_only' if vx['calibration_years']['vg1_only']['rmse'] < vx['calibration_years']['pooled']['rmse']
                        else 'pooled')
        vx['sigma_forecast_vg1_only'] = {str(HIST_BUCKETS[i]): round(v, 2) for i, v in sig_v1['hist'].items()}
        hl_search['vg1_only_experiment'] = vx
        for name in ('calibration_years', 'eval_years'):
            print(f'  {name}: pooled {vx[name]["pooled"]}\n  {"":{len(name)}}  vg1-only {vx[name]["vg1_only"]}; '
                  f'vg1-only minus pooled RMSE 95% CI {vx[name]["ci_vg1_only_minus_pooled_rmse"]}')
        print(f'  winner on the calibration years: {vx["winner"]}')
        meta['ewma_check'] = ewma_check([p for p in preds_best if p['T'] in EVAL_YEARS], sig, zq)
        print('against the series\' own smoothed history, held-out:', meta['ewma_check'])
        meta['halflife_search'] = hl_search
        # every walk-forward forecast, for anyone who wants to check the claims
        import csv
        bt = os.path.join(HERE, '..', 'data', 'model-backtest.csv')
        with open(bt, 'w', newline='') as fh:
            w = csv.writer(fh)
            w.writerow(['year', 'fylke', 'school', 'program', 'level', 'category', 'state', 'actual',
                        'forecast', 'p_fill', 'p_fill_raw', 'history_years', 'last_year_value', 'ewma'])
            for p in preds_best:
                _, sch, prog, lvl, _occ = p['series'].split('|')
                w.writerow([p['T'], p['fylke'], sch, prog, lvl, p['cat'], p['state'],
                            p['v'] if p['v'] is not None else '', round(p['m'], 2), round(p['pi'], 3),
                            round(p.get('pi_raw', p['pi']), 3), p['hist'],
                            p['last'] if p['last'] is not None else '',
                            round(p['ew'], 2) if p.get('ew') is not None else ''])
        print(f'walk-forward forecasts -> {bt}')

    # ---- per-school, per-series forecasts
    se = model.school_effects()
    hist = collections.Counter(r['series'] for r in rows if r['state'] == 'num')
    last_year = {}
    for r in rows + held_rows:
        last_year[r['series']] = max(last_year.get(r['series'], 0), r['year'])
    out_schools = {}
    ranks = sorted(se.items(), key=lambda kv: -kv[1]['alpha'])
    rank_of = {k: i + 1 for i, (k, _) in enumerate(ranks)}
    cy = {c['fylke']: c for c in data['counties']}
    held_by_series = {r['series']: r for r in held_rows}
    # every series' published figures in year order, for its newest step
    past, last_cell = collections.defaultdict(list), {}
    for r in sorted(rows + held_rows, key=lambda r: r['year']):
        last_cell[r['series']] = (r['state'], r['v'])
        if r['state'] == 'num':
            past[r['series']].append((r['year'], r['v']))
    for s in data['schools']:
        if s['fylke'] in HISTORY_ONLY:
            continue
        sid = f'{s["fylke"]}|{s["name"]}'
        T = max(TARGET, newest[s['fylke']] + 1)
        ahead = T - newest[s['fylke']]
        ent = dict(year=T, round=cy[s['fylke']].get('round'))
        # a held-out county is forecast from its own figures alone, and the
        # entry says so: the app labels the forecast, the report skips it
        sat = sats.get(s['fylke'])
        if sat:
            ent['held_out'] = True
        if sid in se:
            ent.update(alpha=round(se[sid]['alpha'], 2), alpha_se=round(se[sid]['se'], 2),
                       alpha_n=se[sid]['n'], alpha_rank=rank_of[sid])
        progs = {}
        occ_seen = {}
        for p in s['programs']:
            k = p['program'].lower()
            occ = occ_seen.get(k, 0)
            occ_seen[k] = occ + 1
            key = f'{k}|{p["level"]}|{occ}'
            series = f'{sid}|{key}'
            # forecast only series still alive: seen in the county's newest
            # year or the one before (the app's own staleness rule)
            if series not in last_year or last_year[series] < newest[s['fylke']] - 1:
                continue
            # ...and not discontinued: a series whose newest cell is "utgått"
            # has nothing to forecast, whatever the year before said
            if p['values'][max(p['values'], key=int)] == 'U':
                continue
            if sat:
                r = held_by_series.get(series)
                if r is None:
                    continue
                m, pi_out = sat.predict(r, T)
                h = sat.hist.get(series, 0)
            else:
                m, pi = model.predict(sid, s['fylke'], f'{k}|{p["level"]}', p['category'], series, T)
                m = catch_up(m, past[series], T, k_up)
                h = hist.get(series, 0)
                # a county with no "ingen venteliste" state can only ever fill:
                # its chance rests on the threshold alone
                pi_out = 1.0 if s['fylke'] in FILL_BLIND else round(recal(pi, fc, m, last_cell.get(series)), 3)
            # a satellite forecast carries the county's own measured error,
            # never narrower than the panel's spread for that history
            step = newest_step(past[series])
            s_out = spread(sig, h, m, level_group(f'{k}|{p["level"]}'), is_jump(step), ahead)
            if sat:
                s_out = max(s_out, held_sigma.get(s['fylke'], 0.0) * ahead_factor(sig, ahead))
            progs[key] = dict(m=round(m, 1), s=round(s_out, 1), pi=pi_out, h=h)
            # the app flags the step ("Uvanlig endring") and says why the
            # spread is wider: the change between the two newest figures
            if is_jump(step):
                progs[key]['j'] = round(step, 1)
        if progs:
            ent['programs'] = progs
        out_schools[sid] = ent

    # cells the fitted model finds least plausible: the parser-QA hand-off.
    # The 2026-08 audit found its worst damage by brute-force re-extraction;
    # a large standardised residual finds the same class of damage for free.
    lv = [r for r in rows if r['state'] == 'num']
    fitted = model.dl.X @ model.bl + model.offsets(lv)
    z = (np.array([r['v'] for r in lv]) - fitted) / model.sigma
    order = np.argsort(-np.abs(z))[:25]
    meta['outliers'] = [dict(school=lv[i]['school'].split('|')[1], fylke=lv[i]['fylke'],
                             program=lv[i]['series'].split('|')[2], level=lv[i]['series'].split('|')[3],
                             year=lv[i]['year'], value=lv[i]['v'], fitted=round(float(fitted[i]), 1),
                             z=round(float(z[i]), 1)) for i in order]
    n3 = [i for i in range(len(z)) if abs(z[i]) > 3]
    meta['outliers_z3'] = dict(n=len(n3), n_level=len(z),
                               by_fylke=dict(sorted(collections.Counter(lv[i]['fylke'] for i in n3).items())))
    print('least plausible cells (|z| > 3):', len(n3), 'of', len(z))
    meta['school_means'] = school_mean_decomposition(model)
    sm = meta['school_means']
    print(f'raw school means ({sm["n_schools"]} schools): shares', sm['share'],
          f'; within-county rank move {sm["within_county"]["rank_move_mean"]} (max {sm["within_county"]["rank_move_max"]})')
    for o in meta['outliers'][:8]:
        print(f'   z={o["z"]:+.1f}  {o["fylke"]} {o["school"]} · {o["program"]} {o["year"]}: {o["value"]} (fitted {o["fitted"]})')

    # what this fit was made from: the dataset and the code that fits it
    meta['inputs'] = {os.path.basename(f): hashlib.sha256(open(f, 'rb').read()).hexdigest()
                      for f in (SRC, os.path.abspath(__file__))}
    out = dict(meta=meta, schools=out_schools)
    # `built` is the day the model last changed: a refit of the same dataset
    # with the same code keeps that day, even where another machine's
    # floating point moves the last digits (the fit's resolution, test_docs.py),
    # and so does a refit that reproduces the shipped model value for value;
    # rebuilding on a later day (the live watch runs the pipeline on every
    # capture) leaves the report's reproducibility statement as it is
    try:
        prev = json.load(open(OUT)) if os.path.exists(OUT) else {}
    except ValueError:
        prev = {}
    pm = prev.get('meta', {})
    if pm.get('built') and (pm.get('inputs') == meta['inputs'] or
                            dict(prev, meta=dict(pm, built=meta['built'], inputs=meta['inputs'])) == json.loads(json.dumps(out))):
        meta['built'] = pm['built']
    json.dump(out, open(OUT, 'w'), ensure_ascii=False, separators=(',', ':'))
    n_pred = sum(len(e.get('programs', {})) for e in out_schools.values())
    print(f'\n{n_pred} programme forecasts for {sum(1 for e in out_schools.values() if e.get("programs"))} schools '
          f'-> {OUT} ({os.path.getsize(OUT) // 1024} KB, {time.time() - t0:.0f}s)')
    if preds_best:
        ev = meta['backtest_eval_years']
        print(f'held-out {sorted(EVAL_YEARS)}: level RMSE {ev["level_all"]["rmse"]} '
              f'(within 3: {ev["level_all"]["within3"]:.0%}), 80% coverage {ev["coverage80"]:.0%}, '
              f'chance Brier {ev["chance"]["brier"]} (gaussian {ev["chance_gaussian"]["brier"]}) '
              f'vs last-year rule {ev["chance"].get("brier_last_year_rule")}; '
              f'fill Brier {ev["fill"]["brier"]} vs base {ev["fill"]["brier_base_rate"]} '
              f'(n {ev["fill"]["n"]}, {ev["fill"]["n_excluded"]} fill-blind cells excluded)')
        print('    probabilistic persistence Brier', ev['chance'].get('brier_persistence_prob'))
        for b in ev['by_level']:
            print('    by level', b)
        print('    coverage by forecast band:', [(b['band'], b['coverage80']) for b in ev['coverage80_by_forecast']])
        for k, v in ev.get('ci', {}).get('intervals', {}).items():
            print(f'    CI {k}: {v}')
        for r in ev['fill']['reliability']:
            print('    fill reliability', r)
        for b in ev['level']:
            print('   ', b)
        for r in ev['chance']['reliability']:
            print('    reliability', r)


if __name__ == '__main__':
    main()
