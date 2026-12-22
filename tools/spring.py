#!/usr/bin/env python3
"""The spring update: move the forecasts by the March applicants per place.

    .venv/bin/python3 tools/spring.py            # measure, then update what can be

The model knows a queue's history and nothing about this year's. In March some
counties publish how many first-choice applicants each programme has
(tools/applicants.py), and that explains part of what the model misses:

    m' = m + b * log((applicants + 1) / (places + 1)),   s' = c * s

with the log clipped to +-CLIP, one slope b and one spread factor c for all
counties. The slope is least squares through an intercept that is thrown away:
the intercept is that year's average miss, which nobody knows in March.

Measured on the held-out years' walk-forward forecasts, with b and c learned
from the other counties only. The fill probability is left alone: Rogaland
lists only oversubscribed programmes and Innlandet's places are the pupils it
admitted, so Oslo is the one county that could teach it.

Forecasts are updated only for the intake the model forecasts now, and only
where the county published its places: Innlandet's stand-in for them does not
exist in March. The result goes to data/spring-forecasts.json, which the
application does not read yet.
"""
import collections
import csv
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from model import (CHANCE_GRID, HIST_BUCKETS, SRC, OUT as MODEL, chance, cluster_bootstrap, is_jump,  # noqa: E402
                   level_group, load_obs, newest_step, spread)

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')
CLIP = 1.2
BASIS = 'published'                 # places known in March


def pressure(row):
    return float(np.clip(math.log((int(row['applicants']) + 1) / (int(row['places']) + 1)), -CLIP, CLIP))


def read(name):
    with open(os.path.join(DATA, name), newline='') as fh:
        return list(csv.DictReader(fh))


def spread_table(meta):
    """model.json's multipliers in the shape model.spread() takes."""
    return dict(hist={i: meta['sigma_forecast'][str(b)] for i, b in enumerate(HIST_BUCKETS)},
                level=meta['sigma_level_multiplier'], group=meta['sigma_group_multiplier'],
                jump=meta['sigma_jump_multiplier'])


def scored_rows(applicants, meta, data):
    """The applicant rows that have a walk-forward forecast and an outcome."""
    figures = collections.defaultdict(list)
    for r in sorted(load_obs(data)[0], key=lambda r: r['year']):
        if r['state'] == 'num':
            figures[r['series']].append((r['year'], r['v']))
    # the backtest file has no occurrence number: skip names it cannot tell apart
    forecast = collections.defaultdict(list)
    for p in read('model-backtest.csv'):
        forecast[int(p['year']), f'{p["fylke"]}|{p["school"]}|{p["program"]}|{p["level"]}'].append(p)
    sig, out = spread_table(meta), []
    for a in applicants:
        year, hits = int(a['year']), forecast.get((int(a['year']), a['series'].rsplit('|', 1)[0]), [])
        if len(hits) != 1:
            continue
        p = hits[0]
        m, past = float(p['forecast']), [x for x in figures[a['series']] if x[0] < year]
        out.append(dict(fylke=a['fylke'], year=year, school=a['school'], basis=a['places_basis'], x=pressure(a),
                        state=p['state'], v=float(p['actual']) if p['state'] == 'num' else None, m=m, pi=float(p['p_fill']),
                        s=spread(sig, int(p['history_years']), m, level_group(f'{p["program"]}|{p["level"]}'),
                                 is_jump(newest_step(past)))))
    return out


def fit(rows):
    """(slope, spread factor) from the rows that got a threshold."""
    num = [r for r in rows if r['state'] == 'num']
    x, e = (np.array([r[k] if k == 'x' else r['v'] - r['m'] for r in num]) for k in ('x', 'e'))
    b = float(np.polyfit(x, e, 1)[0])
    return b, float(min(1.0, np.sqrt(np.mean((e - b * x) ** 2) / np.mean(e ** 2))))


def brier(r, m, s, zq):
    return float(np.mean([(chance(x, m, s, r['pi'], zq) - (1.0 if r['state'] != 'num' else float(x >= r['v']))) ** 2
                          for x in CHANCE_GRID]))


def measure(rows, zq):
    """Score each county with the slope of the others; returns the report."""
    for f in {r['fylke'] for r in rows}:
        b, c = fit([r for r in rows if r['fylke'] != f])
        for r in rows:
            if r['fylke'] == f:
                r['m1'], r['s1'], r['b'] = r['m'] + b * r['x'], r['s'] * c, b
                r['before'], r['after'] = brier(r, r['m'], r['s'], zq), brier(r, r['m1'], r['s1'], zq)
    groups = collections.OrderedDict()
    for r in sorted(rows, key=lambda r: (r['fylke'], r['year'])):
        groups.setdefault(f'{r["fylke"]} {r["year"]}', []).append(r)
    groups['places published'] = [r for r in rows if r['basis'] == BASIS]
    out = {}
    for name, g in groups.items():
        num = [r for r in g if r['state'] == 'num']
        rmse = lambda k: round(float(np.sqrt(np.mean([(r['v'] - r[k]) ** 2 for r in num]))), 2)
        d = np.array([r['after'] - r['before'] for r in g])
        ci = cluster_bootstrap([(r['fylke'], r['school']) for r in g], {'d': lambda w: float(np.sum(w * d) / np.sum(w))})['d']
        cov = np.mean([abs(r['v'] - r['m1']) <= 1.2816 * r['s1'] for r in num])
        out[name] = dict(n=len(g), n_thresholds=len(num), rmse_before=rmse('m'), rmse_after=rmse('m1'),
                         chance_brier_before=round(float(np.mean([r['before'] for r in g])), 4),
                         chance_brier_after=round(float(np.mean([r['after'] for r in g])), 4), ci=ci,
                         coverage80_after=round(float(cov), 3))
    return out


def update(applicants, model, slope, factor):
    """The new (m, s) of every current forecast with applicants and places."""
    out = {}
    for a in applicants:
        fylke, school, key = a['series'].split('|', 2)
        ent = model['schools'].get(f'{fylke}|{school}') or {}
        p = (ent.get('programs') or {}).get(key)
        if p and ent['year'] == int(a['year']) and a['places_basis'] == BASIS and not ent.get('held_out'):
            out.setdefault(f'{fylke}|{school}', {})[key] = dict(
                m=round(p['m'] + slope * pressure(a), 1), s=round(p['s'] * factor, 1),
                applicants=int(a['applicants']), places=int(a['places']))
    return out


def main():
    with open(SRC) as fh:
        data = json.load(fh)
    with open(MODEL) as fh:
        model = json.load(fh)
    applicants = read('applicants.csv')
    rows = scored_rows(applicants, model['meta'], data)
    check = measure(rows, model['meta']['error_quantiles'])
    for name, r in check.items():
        print(f'{name:17s} {r}')
    slope, factor = fit(rows)
    new = update(applicants, model, slope, factor)
    intake = model['meta']['forecast_intake']
    print(f'slope {slope:.2f} points per log unit ({slope * math.log(2):+.1f} for twice the applicants), spread x{factor:.2f}')
    print(f'intake {intake}: {sum(map(len, new.values()))} forecasts updated')
    with open(os.path.join(DATA, 'spring-forecasts.json'), 'w') as fh:
        json.dump(dict(meta=dict(intake=intake, slope=round(slope, 3), spread_factor=round(factor, 3), check=check),
                       schools=new), fh, ensure_ascii=False, indent=1)
        fh.write('\n')


if __name__ == '__main__':
    main()
