#!/usr/bin/env python3
"""Score the forecasts as they were deployed before a county's figures came.

    .venv/bin/python3 tools/prospective_check.py

The walk-forward in model.py refits today's code on yesterday's data, so a
choice made after seeing the held-out years can still leak into it. The
repository's history cannot be adjusted afterwards: for every county below,
the model.json of the last commit before its 2026 figures entered the dataset
is scored against the figures the dataset holds today (report, Section 7.6).
Needs the full git history (`git fetch --unshallow`), so CI does not run it.
"""
import collections
import json
import os
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from model import CHANCE_GRID, SRC, cell_state, chance  # noqa: E402

YEAR = 2026
# county: the last commit whose dataset had no figure of the county's YEAR
BEFORE = {'Akershus': 'ccbfa41', 'Innlandet': '14a1922', 'Rogaland': '95402f5',
          'Buskerud': '01600b3', 'Trøndelag': '01600b3'}
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')


def git(*args):
    return subprocess.run(['git', '-C', ROOT, *args], capture_output=True, text=True, check=True).stdout


def at(commit, name):
    """A data file as committed; the folder moved in August 2026."""
    have = git('ls-tree', '-r', '--name-only', commit).split('\n')
    path = next(p for p in (f'web/public/data/{name}', f'web/data/{name}') if p in have)
    return json.loads(git('show', f'{commit}:{path}'))


def cells(data):
    """{(school id, programme key): {year: value}}, keyed as model.json is."""
    out = {}
    for s in data['schools']:
        seen = collections.Counter()
        for p in s['programs']:
            k = p['program'].lower()
            out[f'{s["fylke"]}|{s["name"]}', f'{k}|{p["level"]}|{seen[k]}'] = p['values']
            seen[k] += 1
    return out


def score(rows):
    num = [r for r in rows if r['state'] == 'num']
    e = np.array([r['v'] - r['m'] for r in num])
    z = np.abs(e) / np.array([r['s'] for r in num])
    brier = np.mean([(chance(x, r['m'], r['s'], r['pi'], r['zq'])
                      - (1.0 if r['state'] != 'num' else float(x >= r['v']))) ** 2 for r in rows for x in CHANCE_GRID])
    known = [r for r in num if r['last'] is not None]
    rms = lambda k: float(np.sqrt(np.mean([(r['v'] - r[k]) ** 2 for r in known])))
    return (f'thresholds {len(num):4d}  cells {len(rows):4d}  RMSE {np.sqrt(np.mean(e ** 2)):.2f}  '
            f'bias {e.mean():+.2f}  coverage80 {np.mean(z <= 1.2816):.1%}  chance Brier {brier:.3f}  '
            f'| with an earlier figure ({len(known)}): model {rms("m"):.2f}, last figure {rms("last"):.2f}')


def main():
    today, everything = cells(json.load(open(SRC))), []
    for county, commit in BEFORE.items():
        model, then = at(commit, 'model.json'), cells(at(commit, 'schools.json'))
        assert not any(str(YEAR) in v for (sid, _), v in then.items() if sid.startswith(county + '|')), \
            f'{commit} already has {county} {YEAR}'
        rows = []
        for sid, ent in model['schools'].items():
            if not sid.startswith(county + '|') or ent['year'] != YEAR:
                continue
            for key, p in ent.get('programs', {}).items():
                v = today.get((sid, key), {}).get(str(YEAR))
                state = cell_state(v)
                if state is None:           # not offered, or outside the points queue
                    continue
                past = [(int(y), x) for y, x in then[sid, key].items() if cell_state(x) == 'num']
                rows.append(dict(state=state, v=v, m=p['m'], s=p['s'], pi=p['pi'], last=max(past)[1] if past else None,
                                 zq=model['meta'].get('error_quantiles')))
        everything += rows
        print(f'{county:10s} {git("log", "-1", "--format=%cs", commit).strip()} {commit}  {score(rows)}')
    print(f'{"all":29s}{score(everything)}')


if __name__ == '__main__':
    main()
