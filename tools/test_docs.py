"""The documentation quotes the model; the model changes on every refresh.

These checks pin every meta-derived number quoted in docs/model.md and
docs/technical-report.md to the shipped
web/public/data/model.json, so a refit can no longer leave the prose describing a
model that is not the one deployed. Comparisons carry a tolerance of half a
unit in the last displayed digit, so a value that sits exactly on a rounding
boundary (3.45 shown as 3.4 or 3.5) never fails on the coin flip, and fitted
figures one more unit plus the fit's resolution (FIT_REL below). Numbers the
docs state as one-off measurements of the sources (year-to-year sd, the
the institutional figures of Section 2) are not re-derivable from meta and
are not checked here. Panel counts come from
schools.json, the two test-suite sizes from running the suites, and the
rest from meta and the backtest file.
"""
import csv
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODEL = json.loads((ROOT / 'web/public/data/model.json').read_text())
META = MODEL['meta']
# a held-out county's forecasts come from the satellite fit off the finished
# model (meta.held_out), so they are counted apart from the model's own
_OWN = [v for v in MODEL['schools'].values() if not v.get('held_out')]
N_FORECASTS = sum(len(v.get('programs') or {}) for v in _OWN)
N_FORECASTS_H0 = sum(pr['h'] == 0 for v in _OWN for pr in (v.get('programs') or {}).values())
N_HELD_FORECASTS = sum(len(v.get('programs') or {}) for v in MODEL['schools'].values() if v.get('held_out'))
N_HELD_SCHOOLS = sum(1 for v in MODEL['schools'].values() if v.get('held_out'))
# what the satellite fit is worth, measured on each held-out county's own years
_hb = (META.get('held_out_backtest') or {}).get('Telemark')
_hv = (META.get('held_out_backtest') or {}).get('Vestfold')

failures = []
checked = 0

# --write: re-pin the numbers in place. Every refit moves ~60 of these, and
# retyping them by hand is both slow and a fresh chance to transcribe one
# wrongly. The rewrite uses THE SAME patterns as the checks — a group is only
# ever replaced inside a sentence that still matches, so reworded prose still
# fails loudly and gets updated by a person. Formatting follows the old text:
# same number of decimals, same thousands separator.
WRITE = '--write' in sys.argv
RAW = {}          # doc -> current raw text, mutated by rewrites
ANCHOR = {}       # id(searched text) -> where that text begins in the raw doc.
                  # Without it, a check scoped to an appendix would rewrite the
                  # FIRST match in the file — table C1\'s rows landing on table
                  # 5, which shares the same row shape. That happened.


def _flex(pattern):
    """The check patterns match whitespace-collapsed text; the files have real
    newlines. Turn every literal space OUTSIDE a character class into \s+."""
    out, depth, i = [], 0, 0
    while i < len(pattern):
        c = pattern[i]
        if c == '\\' and i + 1 < len(pattern):
            out.append(pattern[i:i + 2]); i += 2; continue
        if c == '[':
            depth += 1
        elif c == ']':
            depth = max(0, depth - 1)
        out.append('\\s+' if c == ' ' and depth == 0 else c)
        i += 1
    return ''.join(out)


def _fmt(old, value):
    """Format `value` the way `old` was written: decimals and separators."""
    sep = ',' if (',' in old and not re.match(r'^\d+,\d$', old)) else (' ' if ' ' in old else '')
    if sep == ',' and re.match(r'^\d+,\d{1,2}$', old):
        sep = ''                       # "7,4" was a decimal, not thousands
    frac = len(old.split('.')[1]) if '.' in old else 0
    txt = f'{float(value):,.{frac}f}'
    if sep == ' ':
        txt = txt.replace(',', ' ')
    elif sep == '':
        txt = txt.replace(',', '')
    return txt


def rewrite(doc, name, pattern, expected, anchor=None):
    raw = RAW[doc]
    # the checks read normalised text (typographic minus and spaces folded to
    # ASCII); search the same way here, on a copy of equal length, so that a
    # signed figure is found and rewritten in place, keeping its typography
    nraw = norm(raw)
    base = nraw.index(anchor) if anchor and anchor in nraw else 0
    m = re.search(_flex(pattern), nraw[base:])
    if not m:
        return False
    out, last = [], len(raw)
    for gi in range(m.lastindex or 0, 0, -1):
        s0, e0 = m.span(gi)[0] + base, m.span(gi)[1] + base   # slice -> file
        old, value = raw[s0:e0], float(expected[gi - 1])
        txt = _fmt(norm(old).lstrip('+'), abs(value) if old[:1] in '+-−' else value)
        if old[:1] in '+-−':                    # the group carried its sign: keep the convention
            minus = '−' if '−' in raw[max(0, s0 - 40):e0] else '-'       # the typography of its own sentence
            txt = ('+' if value > 0 else minus if value else old[0]) + txt
        if old.endswith('.') and not txt.endswith('.'):   # a sentence-final figure: keep its full stop
            txt += '.'
        out.append(raw[e0:last])
        out.append(txt)
        last = s0
    out.append(raw[:last])
    RAW[doc] = ''.join(reversed(out))
    return True

# tolerance = half a unit in the last displayed digit, plus float slack
D1, D2, D3, PCT, N = 0.0500001, 0.0050001, 0.0005001, 0.5000001, 0.0000001
# Until v1.38 the fit was resolved to about 0.3 % (three EM passes of L-BFGS-B at
# scipy's default tolerance on a flat ridge), so a refit on another machine (the live
# watch's Linux runner against a Mac) moves the last displayed digit and the
# bucket counts at bin edges (Appendix D; 8 and 28 Sept 2026). Every
# non-integer figure therefore gets one more displayed unit plus 0.5 % of its
# value; counts stay exact (they come from schools.json, the backtest's cell
# set and the suites), except those the fit decides (reliability bins, |z|
# outliers), which get fit_count().
FIT_REL = 0.005


def fit_count(n):
    """the tolerance of a count the fit decides (forecasts in a probability
    bin, cells beyond a z threshold): a few cells sit on every edge"""
    return max(2, FIT_REL * n) + N


def fit_share(n, base=D2 * 10):
    """the tolerance, in percentage points, of a share over n cells the fit
    decides (a band's coverage, a reliability bin's outcome): in a small bin
    one cell changing sides moves the share by 100/n, far past the displayed
    digit. 9 Nov 2026: a refit on the Mac moved the 45-and-above band's
    history-only coverage from 95.6% to 94.1% (one of 68 cells) and the fill
    table's 10–20% bin from 14.1% to 12.7% (64 cells to 63). Large bins keep
    the display tolerance, so --write still re-pins them to the digit."""
    return base if n >= 200 else 100.0 / n + base


def slack(tl, want):
    # --write re-pins to the displayed digit. With the check's own tolerance it
    # rewrote only the figures a refit had pushed past it, so the ones it left
    # stayed as an older refit printed them, and one document quoted three
    # editions of a number (9 Nov 2026: 80% coverage read 80.5 in the abstract,
    # 80.4 in the introduction and 80.2 in Table 4c, all inside the tolerance).
    if WRITE:
        return tl if tl <= PCT else N
    return tl if tl <= N else 2 * tl + FIT_REL * abs(want)


def norm(text):
    return (text.replace('\u202f', ' ').replace('\u00a0', ' ')
            .replace('−', '-'))


def flatten(text):
    return re.sub(r'\s+', ' ', norm(text))


def num(s):
    # "1,138" and "5 433" are thousands; "7,4" is a Norwegian decimal
    s = re.sub(r'(\d),(?=\d{3}\b)', r'\1', s.replace(' ', ''))
    return float(s.replace(',', '.').rstrip('.'))


def year_span(years):
    """'2015, 2017–2026' — the way Table 1b writes a county's year coverage."""
    ys = sorted(years)
    runs, a, b = [], ys[0], ys[0]
    for y in ys[1:]:
        if y == b + 1:
            b = y
        else:
            runs.append((a, b)); a = b = y
    runs.append((a, b))
    return ', '.join(str(x) if x == y else f'{x}–{y}' for x, y in runs)


def check(doc, name, pattern, expected, text, tol):
    global checked
    checked += 1
    m = re.search(pattern, text)
    if not m:
        failures.append(f'{doc}: {name}: pattern not found — the sentence was reworded; update the check')
        return
    got = [num(g) for g in m.groups()]
    tols = tol if isinstance(tol, (list, tuple)) else [tol] * len(got)
    bad = [(g, w) for g, w, tl in zip(got, expected, tols) if abs(g - float(w)) > slack(tl, float(w))]
    if bad:
        if WRITE and rewrite(doc, name, pattern, expected, ANCHOR.get(id(text))):
            print(f'  re-pinned {doc}: {name}')
            return
        failures.append(f'{doc}: {name}: doc says {got}, model.json says {[float(e) for e in expected]}')


ev = META['backtest_eval_years']
BAND_N = {r['band']: r['n'] for r in ev['coverage80_by_forecast']}   # held-out cells per forecast band
lvl = {r['history']: r for r in ev['level']}
sig = META['sigma_forecast']
sig_by = {'0': sig['(0, 0)'], '1': sig['(1, 1)'], '2-3': sig['(2, 3)'], '4+': sig['(4, 99)']}
rel_chance = ev['chance']['reliability']
rel_fill = ev['fill']['reliability']
rb_a = META['round_bridge']['Akershus:1->2']
rb_v = META['round_bridge']['Vestland:1->3']
cal = META['fill_calibration']
TAUS = [META['taus'][k] for k in ('school', 'prog', 'series', 'cy')]
TAUS_F = [META['taus_fill'][k] for k in ('school', 'prog', 'series', 'cy')]
SIGMAS = [sig_by[b] for b in ('0', '1', '2-3', '4+')]

# MAE and interval width come from the backtest file, not meta
rows = [r for r in csv.DictReader(open(ROOT / 'data/model-backtest.csv'))
        if int(r['year']) >= 2025 and r['state'] == 'num' and r['actual'] and r['forecast']]
def bucket(h):
    h = int(h)
    return '0' if h == 0 else '1' if h == 1 else '2-3' if h <= 3 else '4+'
mae_model, mae_ly = {}, {}
for b in sig_by:
    e = [float(r['actual']) - float(r['forecast']) for r in rows if bucket(r['history_years']) == b]
    mae_model[b] = sum(abs(x) for x in e) / len(e)
    ly = [float(r['actual']) - float(r['last_year_value'])
          for r in rows if bucket(r['history_years']) == b and r['last_year_value']]
    if ly:
        mae_ly[b] = sum(abs(x) for x in ly) / len(ly)
all_err = [float(r['actual']) - float(r['forecast']) for r in rows]
mae_all = sum(abs(x) for x in all_err) / len(all_err)
mean_width = sum(2 * 1.28 * sig_by[bucket(r['history_years'])] for r in rows) / len(rows)
by_year = {}
for r in rows:
    by_year.setdefault(r['year'], []).append(float(r['actual']) - float(r['forecast']))
year_row = {y: [len(e), (sum(x * x for x in e) / len(e)) ** 0.5, sum(abs(x) for x in e) / len(e)]
            for y, e in by_year.items()}

# panel counts come from schools.json, the dataset the model was fitted on:
# the counties the model holds out (meta.held_out; Telemark since 17 Sept
# 2026) are published in the app but are not part of the report's panel
HELD_OUT = set(META.get('held_out') or [])
DATA = json.loads((ROOT / 'web/public/data/schools.json').read_text())
# the held-out counties' own figures, for the few sentences of Section 4.4 that
# describe them (they are the only place in the report those numbers appear)
_HELD_VALS = [v for s in DATA['schools'] if s['fylke'] in HELD_OUT
              for p in s['programs'] for v in p['values'].values()
              if isinstance(v, (int, float)) and not isinstance(v, bool)]
N_HELD_CELLS = sum(META.get('held_out_cells', {}).values())
HELD_MIN = min(_HELD_VALS) if _HELD_VALS else 0
# the counties with history only (meta.history_only_counties: Agder and
# Nordland, figures up to 2021) are in no fit either; Section 4.4 describes
# them with their own counts
HISTORY = set(META.get('history_only_counties') or [])
HIST_CELLS = {f: sum(len(p['values']) for s in DATA['schools'] if s['fylke'] == f
                     for p in s['programs']) for f in sorted(HISTORY)}
HIST_SCHOOLS = {f: sum(1 for s in DATA['schools'] if s['fylke'] == f) for f in sorted(HISTORY)}
# the panel's county-years that rest on a copy of the county's figures
# (counties[].reprint_years), quoted among the limitations
N_REPRINT_YEARS = sum(len(c.get('reprint_years') or []) for c in DATA['counties']
                      if c['fylke'] not in HELD_OUT | HISTORY)
DATA['schools'] = [s for s in DATA['schools'] if s['fylke'] not in HELD_OUT | HISTORY]
N_SCHOOLS = len(DATA['schools'])
N_ROWS = n_cells = n_competed = n_series_num = n_series_one = N_GREP = N_SERIES_U = 0
BY_FYLKE = {}
YEARS = {}
for s in DATA['schools']:
    c = BY_FYLKE.setdefault(s['fylke'], {'cells': 0, 'num': 0, 'open': 0, 'zero': 0, 'F': 0, 'D': 0, 'U': 0})
    YEARS.setdefault(s['fylke'], set()).update(int(y) for p in s['programs'] for y in p['values'])
    for p in s['programs']:
        N_ROWS += 1
        N_GREP += bool(p.get('grep'))
        vals = list(p['values'].values())
        if vals and p['values'][max(p['values'], key=int)] == 'U':
            N_SERIES_U += 1
        for v in vals:
            c['cells'] += 1
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                c['zero' if v == 0 else 'num'] += 1
            else:
                c[v] += 1
        n_cells += len(vals)
        nums = [v for v in vals if isinstance(v, (int, float)) and not isinstance(v, bool)]
        n_competed += len(nums) + sum(1 for v in vals if v == 'open')
        pos = [v for v in nums if v > 0]          # a poenggrense, not the 0 state
        if pos:
            n_series_num += 1
            n_series_one += len(pos) == 1

# the reliability table's shape, quoted in the prose around it
mass_hi = 100 * sum(r['n'] for r in rel_chance if r['bin'] in ('80-90', '90-100')) / sum(r['n'] for r in rel_chance)
max_gap = 100 * max(abs(r['observed'] - r['predicted']) for r in rel_chance)
fill_5060 = next(r['observed'] for r in rel_fill if r['bin'] == '50-60') * 100


def _count(script, pattern):
    """How many checks a test script runs; the report quotes the counts."""
    out = subprocess.run([sys.executable, str(ROOT / 'tools' / script)],
                         capture_output=True, text=True).stdout
    m = re.search(pattern, out)
    return int(m.group(1)) if m else -1


def rel(rows, b):
    """A reliability row by its bin label, never by list position."""
    return next(r for r in rows if r['bin'] == b)


GAP = {r['bin']: 100 * (r['predicted'] - r['observed']) for r in rel_chance}   # + = optimistic
max_gap_lo30 = max(GAP[b] for b in ('0-10', '10-20', '20-30'))                      # optimism in the lowest bins
min_gap_lo30 = min(GAP[b] for b in ('0-10', '10-20', '20-30'))                      # caution in the lowest bins
GAP_TOP = max(GAP, key=lambda b: abs(GAP[b]))                                        # the decile with the largest gap
TOP_LO, TOP_HI = GAP_TOP.split('-')
max_absgap_below_top = max(abs(GAP[b]) for b in GAP if int(b.split('-')[0]) < int(TOP_LO))

# the raw (pre-Platt) fill probability is not in meta; its top bin comes from
# the backtest file, calibration years and held-out years separately
_bt = list(csv.DictReader(open(ROOT / 'data/model-backtest.csv')))
FILL_BLIND = set(META.get('fill_blind') or [])   # counties pinned at π = 1 and outside every fill score


def raw_top(years):
    t = [r for r in _bt if int(r['year']) in years and r['p_fill_raw'] and float(r['p_fill_raw']) >= 0.9
         and r['fylke'] not in FILL_BLIND]
    return [sum(float(r['p_fill_raw']) for r in t) / len(t), 100 * sum(r['state'] != 'open' for r in t) / len(t)]


RAW_CAL, RAW_EVAL = raw_top(range(2020, 2025)), raw_top({2025, 2026})

N_PARSE = _count('test_parse.py', r'(\d+)/\d+ checks passed')
N_MODEL = _count('test_model.py', r'(\d+) checks, \d+ failed')


def reliability_row(r):
    """expected (observed %, n) and the display convention of the tables"""
    obs = r['observed'] * 100
    return obs, r['n'], fit_share(r['n'], D2 * 10 if obs < 10 or obs > 95 else PCT)


def level_row(h):
    r = lvl[h]
    exp = [r['n'], r['rmse']]
    if 'rmse_last_year' in r:
        exp += [r['rmse_last_year'], r['rmse_prog_mean'], r['within3'] * 100]
    else:
        exp += [r['rmse_prog_mean'], r['within3'] * 100]
    return r, exp


BRIDGE_TOL = [N, D1, D1, PCT, N]
BRIDGE_A = [rb_a['n_pairs'], rb_a['mean'], rb_a['sd'], rb_a['share_vanished'] * 100, rb_a['n_had_queue']]
BRIDGE_V = [rb_v['n_pairs'], rb_v['mean'], rb_v['sd'], rb_v['share_vanished'] * 100, rb_v['n_had_queue']]

# ---------------------------------------------------------------- model.md
doc = 'docs/model.md'
raw = norm((ROOT / doc).read_text())
RAW[doc] = (ROOT / doc).read_text()
flat = flatten(raw)
_g0 = META['halflife_search']['level_group_spread_experiment']['pooled']['by_level']
check(doc, 'group factor', r'\(`meta\.sigma_group_multiplier`\): ×([\d.]+) for Vg1 and ×([\d.]+) for Vg2 and up\. Without it the pooled spread covered ([\d.]+)% of held-out Vg1 outcomes and ([\d.]+)% of the rest',
      [META['sigma_group_multiplier']['Vg1'], META['sigma_group_multiplier']['Vg2+'],
       _g0['Vg1']['coverage80'] * 100, _g0['Vg2+']['coverage80'] * 100], flat, [D3, D3, D2 * 10, D2 * 10])
# ---- v1.19: the jump factor and the steadily-rising check
_J = META['halflife_search']['jump_spread_experiment']
_RS = META['halflife_search']['rising_series_check']
check(doc, 'jump factor', r'\(`meta\.sigma_jump_multiplier`\): ×([\d.]+) after a jump and ×([\d.]+) otherwise\. Without it the spread covered ([\d.]+)% of held-out outcomes after a jump and ([\d.]+)% of the rest; with it, ([\d.]+)% and ([\d.]+)%',
      [META['sigma_jump_multiplier']['jump'], META['sigma_jump_multiplier']['steady']]
      + [100 * _J[a]['by_jump'][k]['coverage80'] for a in ('without', 'with_jump') for k in ('jump|all', 'steady|all')],
      flat, [D3, D3] + [D2 * 10] * 4)
# ---- v1.22: one forecast intake for every county, two years ahead where a
# county lags (tools/forecast_year.py)
_AX = META['halflife_search']['ahead_experiment']
_ax = [_AX['factor'], _AX['rmse_two_years'], _AX['rmse_one_year'],
       100 * _AX['two_years_with_factor']['coverage80'], 100 * _AX['two_years_with_one_year_spread']['coverage80']]
check(doc, 'ahead factor', r'\(`meta\.sigma_ahead_multiplier`\), ×([\d.]+)\. Two years ahead the held-out RMSE is ([\d.]+) against ([\d.]+) a year ahead, and the band covers ([\d.]+)% of those outcomes with the factor and ([\d.]+)% without',
      _ax, flat, [D3, D2, D2, D2 * 10, D2 * 10])
check(doc, 'rising series', r'the backtest has been there (\d+) times: the published figure came in below the last one ([\d.]+)% of the time, the model\'s RMSE was ([\d.]+) against ([\d.]+) for persistence and ([\d.]+) for the EWMA, and its mean error \(outcome minus forecast\) was ([-\d.]+) points \(95% CI \[([-\d.]+), ([-\d.]+)\]\)',
      [_RS['flagged']['n'], 100 * _RS['flagged']['share_below_last'], _RS['flagged']['rmse'], _RS['flagged']['rmse_last_year'],
       _RS['flagged']['rmse_ewma'], _RS['flagged']['bias']] + _RS['flagged']['ci_bias'], flat, [N, D2 * 10] + [D2] * 6)
check(doc, 'trend term', r'slope ([\d.]+) fitted on 2020–2024\) takes the held-out Vg1 RMSE from ([\d.]+) to ([\d.]+)',
      [_RS['trend_term']['beta'], _RS['trend_term']['rmse_eval'], _RS['trend_term']['rmse_eval_with']], flat, D3)
# ---- v1.39: the forecast below both recent figures (catch_up in tools/model.py)
_CU = META['halflife_search']['catch_up_experiment']
_ce, _cc = _CU['eval_years'], _CU['calibration_years']
check(doc, 'catch-up', r'the share `meta\.catch_up` = ([\d.]+) of the way up .*? both figures: RMSE from ([\d.]+) to ([\d.]+), and half a point below both figures the stated chance from ([\d.]+)% to ([\d.]+)%, where ([\d.]+)% got in',
      [META['catch_up'], _ce['gap_3']['without']['rmse'], _ce['gap_3']['with']['rmse'], 100 * _ce['gap_3']['without']['said'],
       100 * _ce['gap_3']['with']['said'], 100 * _ce['gap_3']['got']], flat, [D3, D2, D2] + [fit_share(_ce['gap_3']['n'])] * 3)
# ---- v1.33: the wish list's dependence, measured (wish_list_check in tools/model.py)
_WL = META['halflife_search']['wish_list_check']
_wl = lambda period, part=None: [100 * (_WL[period][k][part] if part else _WL[period][k])[f]
                                 for k in ('county_3', 'county_5', 'school_3') for f in ('stated', 'observed')]
WISH_MAIN = r'three wishes in one county were stated at ([\d.]+)% and came true ([\d.]+)% of the time, five wishes at ([\d.]+)% against ([\d.]+)%, and three wishes at one school at ([\d.]+)% against ([\d.]+)%'
check(doc, 'wish lists, calibration years', WISH_MAIN, _wl('calibration'), flat, D2 * 10)
check(doc, 'wish lists under 50%', r'came true far less often: ([\d.]+)% against ([\d.]+)%, ([\d.]+)% against ([\d.]+)% and ([\d.]+)% against ([\d.]+)%',
      _wl('calibration', 'low'), flat, D2 * 10)
check(doc, 'sigma table', r'\| 0 years \| ([\d.]+) \| \| 1 year \| ([\d.]+) \| \| 2–3 years \| ([\d.]+) \| \| 4\+ years \| ([\d.]+) \|',
      SIGMAS, flat, D1)
# model.md quotes the same satellite measurement as section 4.4
if _hb:
    check(doc, 'satellite backtest (model.md)',
          r'Over ([\d,]+) cells in 2025–2026 that is an RMSE of ([\d.]+) against ([\d.]+) for persistence',
          [_hb['n'], _hb['rmse'], _hb['rmse_persistence']], flat, [N, D2, D2])
    check(doc, 'satellite spread (model.md)',
          r"every Telemark forecast carries ([\d.]+) as its spread — the model's own buckets, ([\d.]+) to ([\d.]+), covered (\d+)%",
          [_hb['sigma'], min(META['sigma_forecast'].values()), max(META['sigma_forecast'].values()),
           _hb['coverage80_panel_spread'] * 100], flat, [D1, D1, D1, PCT])
if _hv:
    check(doc, 'satellite Vestfold (model.md)',
          r'over ([\d,]+) cells in 2025–2026 an RMSE of ([\d.]+) against ([\d.]+) for persistence, and every Vestfold forecast carries ([\d.]+) as its spread \(the model\'s own buckets covered (\d+)% there\)',
          [_hv['n'], _hv['rmse'], _hv['rmse_persistence'], _hv['sigma'], _hv['coverage80_panel_spread'] * 100],
          flat, [N, D2, D2, D1, PCT])
MULT = META['sigma_level_multiplier']
LS = META['halflife_search']['level_spread_experiment']
SW = META['halflife_search']['single_weight_search']
check(doc, 'level multipliers', r'×([\d.]+) below 25 points, ×([\d.]+) from 25 to 40, ×([\d.]+) from 40 to 45, ×([\d.]+) at 45 and above',
      [MULT['0-25'], MULT['25-30'], MULT['40-45'], MULT['45+']], flat, D2)
# the prose quotes one figure for 25-40: the monotone fit must have pooled those bands
checked += 1
if not (MULT['25-30'] == MULT['30-35'] == MULT['35-40']):
    failures.append(f'{doc}: level multipliers: the 25–40 bands are no longer pooled ({MULT}); reword the prose and Table 3b')
check(doc, 'level spread held-out', r"top band's 80% coverage from ([\d.]+)% to ([\d.]+)% and the bottom band's from ([\d.]+)% to ([\d.]+)%",
      [LS['history_only']['coverage80_by_forecast']['45+'] * 100, LS['with_level']['coverage80_by_forecast']['45+'] * 100,
       LS['history_only']['coverage80_by_forecast']['0-25'] * 100, LS['with_level']['coverage80_by_forecast']['0-25'] * 100], flat,
      [fit_share(BAND_N['45+'])] * 2 + [fit_share(BAND_N['0-25'])] * 2)
check(doc, 'single weight', r'and kept (\d+) — (\d+) cells cannot move it', [SW['chosen'], SW['n_cells']], flat, N)
check(doc, 'ewma prose', r"RMSE ([\d.]+) with two or three years of history and ([\d.]+) with four or more, against the model's ([\d.]+) and ([\d.]+)",
      [lvl['2-3']['rmse_ewma'], lvl['4+']['rmse_ewma'], lvl['2-3']['rmse'], lvl['4+']['rmse']], flat, D1)
check(doc, 'taus level', r'school ([\d.]+), programme ([\d.]+), series ([\d.]+), county×year innovations ([\d.]+), residual ([\d.]+)',
      TAUS + [META['sigma_model']], flat, D1)
check(doc, 'taus fill', r'for fill: school ([\d.]+), programme ([\d.]+), series ([\d.]+)', TAUS_F[:3], flat, D1)
for h, label in (('0', '0 years'), ('1', '1 year'), ('2-3', '2–3 years'), ('4+', r'4\+ years')):
    r, exp = level_row(h)
    pat = rf'\| {label} \| (\d+) \| ([\d.]+) \|'
    pat += r' ([\d.]+) \| ([\d.]+) \| (\d+)%' if 'rmse_last_year' in r else r' — \| ([\d.]+) \| (\d+)%'
    check(doc, f'level eval {h}', pat, exp, flat, [N] + [D1] * (len(exp) - 2) + [PCT])
check(doc, 'coverage', r'contained the published figure (\d+)% of the time', [ev['coverage']['gaussian']['80'] * 100], flat, PCT)
check(doc, 'platt', r'logit π′ = (-?[\d.]+) \+ ([\d.]+) logit π', [cal['a'], cal['b']], flat, D3)
_fx = META['halflife_search']['fill_model_experiment']
check(doc, 'fill model experiment', r"Brier score from ([\d.]+) to ([\d.]+) on the calibration years and from ([\d.]+) to ([\d.]+) on the held-out years",
      [_fx[k][p]['chance_brier'] for p in ('calibration_years', 'eval_years') for k in ('neither', 'both')], flat, 0.00005001)
check(doc, 'ewma chance', r"the same construction scores ([\d.]+) against the model's ([\d.]+)",
      [META['ewma_check']['all'][k] for k in ('chance_brier_ewma', 'chance_brier')], flat, 0.00005001)
check(doc, 'fill brier', r'[Hh]eld-out Brier ([\d.]+) against ([\d.]+) for the base rate',
      [ev['fill']['brier'], ev['fill']['brier_base_rate']], flat, D3)
check(doc, 'chance brier', r'Brier ([\d.]+), against ([\d.]+) for the rule',
      [ev['chance']['brier_model_common'], ev['chance']['brier_last_year_rule']], flat, D3)
check(doc, 'chance brier all pairs', r"over all pairs the model's Brier is ([\d.]+)",
      [ev['chance']['brier']], flat, D3)
check(doc, 'chance brier persistence', r'that scores ([\d.]+), so most of the gain',
      [ev['chance']['brier_persistence_prob']], flat, D3)
sm = META['school_means']
check(doc, 'school means', r"over the (\d+) schools whose α rests on five or more fitted cells: the school's own effect explains (\d+)% of the variance between schools, the programme mix (\d+)%, the county's level that year \([^)]*\) (\d+)%, and the series interactions (\d+)%\. Ranked within their own county by α instead of by raw mean, schools move ([\d.]+) places on average and at most (\d+)",
      [sm['n_schools'], sm['share']['alpha'] * 100, sm['share']['mix'] * 100, sm['share']['county_year'] * 100, sm['share']['series'] * 100,
       sm['within_county']['rank_move_mean'], sm['within_county']['rank_move_max']], flat, [N, PCT, PCT, PCT, PCT, D1, N])
check(doc, 'coupling interval', r'puts the difference at \[(-[\d.]+), ([+-][\d.]+)\]',
      META['halflife_search']['coupled_fill_logloss']['ci_coupled_minus_independent'], flat, D3)
check(doc, 'year pairs', r'standard deviation of ([\d.]+) points from one year to the next \((\d[\d ]+) consecutive-year pairs',
      [META['year_pairs']['sd'], META['year_pairs']['n']], flat, [D1, N])
for r in rel_chance:
    lo, hi = r['bin'].split('-')
    obs, n, tol = reliability_row(r)
    check(doc, f'chance reliability {r["bin"]}', rf'\| {lo}–{hi}% \| ([\d.]+)% \| ([\d ]+) \|', [obs, n], flat, [tol, fit_count(n)])
oz = META['outliers_z3']
OZ_TOP = max(oz['by_fylke'], key=oz['by_fylke'].get)
check(doc, 'outliers', rf'\|z\| ≥ 3: (\d+) of ([\d ]+) cells, (\d+) of them in {OZ_TOP}',
      [oz['n'], META['n_level'], oz['by_fylke'][OZ_TOP]], flat,
      [fit_count(oz['n']), N, fit_count(oz['by_fylke'][OZ_TOP])])
WORDS = {2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten'}
_v22 = sum(1 for o in META['outliers'] if o['fylke'] == 'Vestland' and o['year'] == 2022)
checked += 1
if f'{WORDS.get(_v22, _v22)} of the top twenty-five are Vestland 2022' not in flat:
    failures.append(f'{doc}: outliers: {_v22} of the top 25 are Vestland 2022; the sentence says otherwise')
px = META['halflife_search']['proxy_label_experiment']
check(doc, 'proxy experiment', r"held-out Brier goes from ([\d.]+) to ([\d.]+) and the Platt slope from ([\d.]+) to ([\d.]+); on the county's own (\d+) held-out cells the proxy-labelled hurdle scores ([\d.]+) against ([\d.]+)",
      [px['heldout_brier_observed_with'], px['heldout_brier_observed_without'], px['platt_b_with'], px['platt_b_without'],
       px['n_proxy'], px['heldout_brier_proxy'], px['heldout_brier_proxy_base_rate']], flat, [D3, D3, D3, D3, N, D3, D3])
check(doc, 'series', r'([\d ]+) of the ([\d ]+) series have exactly one year', [n_series_one, n_series_num], flat, N)
check(doc, 'level cells', r'\*\*Level\*\* \(on the ([\d ]+) cells that carry a number\)', [META['n_level']], flat, N)
check(doc, 'fill cells', r'\*\*Fill\*\* \(on the ([\d ]+) cells that competed on points', [META['n_fill']], flat, N)
check(doc, 'held-out n', r'held-out 2025–26\*\* \(([\d ]+) cells that got a number\)', [ev['level_all']['n']], flat, N)
hs = META['halflife_search']
check(doc, 'halflife margin', r'4 years won by ([\d.]+) RMSE over no decay', [hs['None'] - hs['4.0']], flat, D3)
check(doc, 'coupling', r'on the current panel it reads ([\d.]+) coupled against ([\d.]+)',
      [hs['coupled_fill_logloss']['coupled'], hs['coupled_fill_logloss']['independent']], flat, D3)
check(doc, 'residual sd', r'The residual sd is ([\d.]+) points', [META['sigma_model']], flat, D1)
check(doc, 'sigma floor', r'saw no held-out year \(([\d.]+)\)', [META['sigma_floor']], flat, D1)
check(doc, 'raw fill held-out', r'gave ([\d.]+) filled ([\d.]+) of the time in the held-out years',
      [RAW_EVAL[0], RAW_EVAL[1] / 100], flat, D2)
check(doc, 'calibration prose', rf'Below {TOP_LO}% the forecast is within ([\d.]+) points of the outcome in every bin; in the three lowest, predicted minus observed runs from (-?[\d.]+) to ([-+]?[\d.]+) points — a (\d+)% chance was really (\d+)%',
      [max_absgap_below_top, min_gap_lo30, max_gap_lo30, 100 * rel(rel_chance, '10-20')['predicted'], 100 * rel(rel_chance, '10-20')['observed']],
      flat, [D1, D1, D1, PCT, PCT])
check(doc, 'calibration prose top gap', rf'from {TOP_LO}% up it is cautious — a stated (\d+)% came true (\d+)% of the time',
      [100 * rel(rel_chance, GAP_TOP)['predicted'], 100 * rel(rel_chance, GAP_TOP)['observed']], flat, PCT)
check(doc, 'round bridge A', r'\| Akershus, 1\. → 2\. inntak \| (\d+) \| (-[\d.]+) \(sd ([\d.]+)\) \| (\d+)% of ([\d ]+) \|',
      BRIDGE_A, flat, BRIDGE_TOL)
check(doc, 'round bridge V', r'\| Vestland, 1\. → 3\. inntak \| (\d+) \| (-[\d.]+) \(sd ([\d.]+)\) \| (\d+)% of ([\d ]+) \|',
      BRIDGE_V, flat, BRIDGE_TOL)

# ------------------------------------------------------ technical-report.md
doc = 'docs/technical-report.md'
raw = norm((ROOT / doc).read_text())
RAW[doc] = (ROOT / doc).read_text()
flat = flatten(raw)
appendix_c = flatten(raw.split('## Appendix C')[1])
ANCHOR[id(appendix_c)] = '## Appendix C'
CI = ev['ci']['intervals']
ch = ev['chance']
def pct2(x): return [100 * v for v in x]
check(doc, 'n_level', r'([\d,]+) carry a numeric threshold', [META['n_level']], flat, N)
check(doc, 'n_fill', r'([\d,]+) competed on points and inform the fill model', [META['n_fill']], flat, N)
_mro = BY_FYLKE['Møre og Romsdal']
_share = lambda c: 100 * c['open'] / (c['num'] + c['open'] + c['zero'])
check(doc, 'mro open cells', r"Møre og Romsdal's ([\d,]+) \"ingen venteliste\" cells are of a different kind", [_mro['open']], flat, N)
check(doc, 'mro open share', r"share it produces, (\d+)% of the county's cells, sits between Vestland's (\d+)% and Innlandet's (\d+)%",
      [_share(_mro), _share(BY_FYLKE['Vestland']), _share(BY_FYLKE['Innlandet'])], flat, PCT)
check(doc, 'appendix D removed cells', r'The rule removes ([\d,]+) cells from the level model', [_mro['open']], flat, N)
check(doc, 'cells', r'Among the ([\d,]+) cells, ([\d,]+) competed on points', [n_cells, n_competed], flat, N)
check(doc, 'series', r'Of the ([\d,]+) school×programme series that ever carry a numeric threshold, ([\d,]+) have exactly one observed year',
      [n_series_num, n_series_one], flat, N)
check(doc, 'related work series', r'([\d,]+) of the ([\d,]+) series with any numeric threshold have a single observation',
      [n_series_one, n_series_num], flat, N)
check(doc, 'abstract panel', r'([\d,]+) schools, ([\d,]+) programme rows, ([\d,]+) observations', [N_SCHOOLS, N_ROWS, n_cells], flat, N)
check(doc, 'intro panel', r'([\d,]+) schools, ([\d,]+) programme rows, ([\d,]+) cell-level', [N_SCHOOLS, N_ROWS, n_cells], flat, N)
h4 = lvl['4+']
check(doc, 'abstract rmse', r'\(([\d.]+) vs ([\d.]+) and ([\d.]+) points on series with four or more observed years', [h4['rmse'], h4['rmse_last_year'], h4['rmse_ewma']], flat, D2)
check(doc, 'abstract coverage', r'nominal 80% intervals cover ([\d.]+)% \[([\d.]+), ([\d.]+)\] of outcomes',
      pct2([ev['coverage']['gaussian']['80']] + CI['coverage80']), flat, D2 * 10)
check(doc, 'abstract calibration gap', r'calibrated to within ([\d.]+) points in every decile', [max_gap], flat, D1)
check(doc, 'abstract brier', r'probabilistic persistence rule \(Brier ([\d.]+) vs ([\d.]+) and ([\d.]+)\)',
      [ch['brier_model_common'], ch['brier_last_year_rule'], ch['brier_persistence_prob']], flat, D3)
check(doc, 'intro bullet', r'\(([\d.]+) vs ([\d.]+) and ([\d.]+) points in the deepest stratum\), covers ([\d.]+)% of outcomes with nominal 80% intervals, and produces calibrated probabilities that beat both a deterministic and a probabilistic persistence rule \(Brier ([\d.]+) vs ([\d.]+) and ([\d.]+)\)',
      [h4['rmse'], h4['rmse_last_year'], h4['rmse_prog_mean'], ev['coverage']['gaussian']['80'] * 100,
       ch['brier_model_common'], ch['brier_last_year_rule'], ch['brier_persistence_prob']], flat, [D2, D2, D2, D2 * 10, D3, D3, D3])
check(doc, 'parser checks (4.1)', r'A suite of (\d+) regression checks locks known failure modes', [N_PARSE], flat, N)
check(doc, 'grep rows', r'([\d,]+) of ([\d,]+) rows carry a register code', [N_GREP, N_ROWS], flat, N)
# Table 1b: the panel by county, straight from schools.json
for fylke, c in sorted(BY_FYLKE.items()):
    check(doc, f'table 1b {fylke}', rf'\| {fylke} \| [^|]* \| [^|]* \| ([\d,]+) \| ([\d,]+) \| ([\d,]+) \| (\d+) \| (\d+) \| (\d+) \| (\d+) \|',
          [c['cells'], c['num'], c['open'], c['zero'], c['F'], c['D'], c['U']], flat, N)
    # the Years cell is prose, not a number: Oslo's 2015 table was missing from
    # it from v1.8 until the QA sweep of 17 Sept 2026, because nothing read it
    checked += 1
    _m = re.search(rf'\| {fylke} \| ([^|]*) \|', flat)
    _want = year_span(YEARS[fylke])
    if not _m or _m.group(1).strip() != _want:
        failures.append(f'{doc}: table 1b {fylke}: years column says '
                        f'{_m.group(1).strip() if _m else "nothing"}, the panel holds {_want}')
check(doc, '5.2 cells', r'fitted on the ([\d,]+) cells with a numeric threshold; the fill component on the ([\d,]+) cells that competed on points',
      [META['n_level'], META['n_fill']], flat, N)
check(doc, 'sigma prose', r'forecast ([\d.]+) points loose; four observed years buy the spread down to ([\d.]+)\.', [sig_by['0'], sig_by['4+']], flat, D1)
check(doc, 'raw fill top bin', r'cells the raw model gave a mean \$\\pi\$ of ([\d.]+) \(the ≥ 0\.9 bin\) filled (\d+)% of the time, and in the held-out years cells given a mean ([\d.]+) filled (\d+)%',
      RAW_CAL + RAW_EVAL, flat, [D2, PCT, D2, PCT])
check(doc, 'fill brier (6.3)', r'Held-out Brier for the fill event: ([\d.]+) against ([\d.]+) for the base-rate forecaster \(base rate ([\d.]+); difference (-[\d.]+), cluster-bootstrap 95% interval \[(-[\d.]+), (-[\d.]+)\]',
      [ev['fill']['brier'], ev['fill']['brier_base_rate'], ev['fill']['base_rate'],
       ev['fill']['brier'] - ev['fill']['brier_base_rate']] + CI['fill: model minus base rate, brier'], flat, D3)
check(doc, 'fill mid bins', r'\((\d+)% observed in the 50–60% bin, (\d+)% in the 60–70% bin, but (\d+)% in the 70–80% bin\)',
      [fill_5060, 100 * rel(rel_fill, '60-70')['observed'], 100 * rel(rel_fill, '70-80')['observed']], flat, PCT)
check(doc, 'bootstrap design', r'school×year \((\d+) clusters, ([\d,]+) resamples\)', [ev['ci']['n_clusters'], ev['ci']['replicates']], flat, N)
check(doc, 'table 4 caption', r'2025–2026 \(([\d,]+) cells with a published number\)', [ev['level_all']['n']], flat, N)
check(doc, 'table 4 caption 0-year', r"only (\d+) of the (\d+) 0-year cells \(the model's RMSE on those (\d+) is ([\d.]+)\)",
      [lvl['0']['n_prog_mean'], lvl['0']['n'], lvl['0']['n_prog_mean'], lvl['0']['rmse_model_on_prog_mean_cells']],
      flat, [N, N, N, D2])
for h, label in (('0', '0 years'), ('1', '1 year'), ('2-3', '2–3 years'), ('4+', r'4\+ years')):
    r = lvl[h]
    B = r'\*{0,2}'
    if 'rmse_last_year' in r:
        pat = rf'\| {label} \| ([\d,]+) \| \*\*([\d.]+)\*\* \| ([\d.]+) \| ([\d.]+) \| ([\d.]+) \| \*\*([\d.]+)\*\* \| ([\d.]+) \| ([-+][\d.]+) \| {B}(\d+)%{B} \| {B}(\d+)%{B} \|'
        exp = [r['n'], r['rmse'], r['rmse_last_year'], r['rmse_ewma'], r['rmse_prog_mean'], r['mae'], r['mae_last_year'], r['bias'],
               r['within3'] * 100, r['within3_last_year'] * 100]
        n_pct = 2
    else:
        pat = rf'\| {label} \| ([\d,]+) \| \*\*([\d.]+)\*\* \| — \| — \| ([\d.]+) \| \*\*([\d.]+)\*\* \| — \| ([-+][\d.]+) \| {B}(\d+)%{B} \| — \|'
        exp = [r['n'], r['rmse'], r['rmse_prog_mean'], r['mae'], r['bias'], r['within3'] * 100]
        n_pct = 1
    check(doc, f'table 4 {h}', pat, exp, flat, [N] + [D2] * (len(exp) - 1 - n_pct) + [PCT] * n_pct)
d = lambda h: lvl[h]['rmse'] - lvl[h]['rmse_last_year']
check(doc, 'table 4 intervals',
      r'is (-[\d.]+) points \[(-[\d.]+), (-[\d.]+)\] with one year of history, (-[\d.]+) \[(-[\d.]+), (-[\d.]+)\] with two or three, and (-[\d.]+) \[(-[\d.]+), (-[\d.]+)\] with four or more; against the programme–county mean the intervals are \[(-[\d.]+), (-[\d.]+)\], \[(-[\d.]+), (-[\d.]+)\] and \[(-[\d.]+), (-[\d.]+)\]',
      [d('1')] + CI['level 1: model minus persistence, rmse'] + [d('2-3')] + CI['level 2-3: model minus persistence, rmse']
      + [d('4+')] + CI['level 4+: model minus persistence, rmse'] + CI['level 1: model minus programme-county mean, rmse']
      + CI['level 2-3: model minus programme-county mean, rmse'] + CI['level 4+: model minus programme-county mean, rmse'], flat, D2)
# the sentence says the interval stays below zero: an upper bound that turns
# positive again no longer matches, and the text has to be reworded
check(doc, '0-year interval', r'the difference, (-[\d.]+) points on those (\d+), has an interval \[(-[\d.]+), (-[\d.]+)\] that stays below zero',
      [lvl['0']['rmse_model_on_prog_mean_cells'] - lvl['0']['rmse_prog_mean'], lvl['0']['n_prog_mean']]
      + CI['level 0: model minus programme-county mean, rmse'], flat, [D2, N, D2, D2])
check(doc, 'deepest stratum ±3', r'deepest stratum \((\d+)% vs (\d+)%\), a difference whose interval \[(-[\d.]+), \+([\d.]+)\]',
      [h4['within3_last_year'] * 100, h4['within3'] * 100] + CI['level 4+: model minus persistence, within3'], flat, [PCT, PCT, D2, D2])
check(doc, 'bias prose', r'forecast ([\d.]+) points too high on average and one-year series ([\d.]+) too high',
      [-lvl['0']['bias'], -lvl['1']['bias']], flat, D1)
check(doc, 'overall', r'Overall: RMSE ([\d.]+) \[([\d.]+), ([\d.]+)\], MAE ([\d.]+), bias (-[\d.]+), (\d+)% of forecasts within ±3',
      [ev['level_all']['rmse']] + CI['level all: rmse'] + [ev['level_all']['mae'], ev['level_all']['bias'], ev['level_all']['within3'] * 100],
      flat, [D2, D2, D2, D2, D2, PCT])
check(doc, 'year pairs', r'standard deviation of ([\d.]+) points between consecutive published years \(([\d,]+) pairs; (\d+)% of moves',
      [META['year_pairs']['sd'], META['year_pairs']['n'], META['year_pairs']['within3'] * 100], flat, [D1, N, PCT])
cov_g, cov_e = ev['coverage']['gaussian'], ev['coverage']['empirical']
check(doc, 'coverage+width', r'contained the published figure \*\*([\d.]+)%\*\* of the time on held-out cells \(n = ([\d,]+); cluster-bootstrap interval \[([\d.]+), ([\d.]+)\]\), at a mean width of ([\d.]+) points',
      [cov_g['80'] * 100, ev['level_all']['n']] + pct2(CI['coverage80']) + [ev['interval_width80']], flat, [D2 * 10, N, D2 * 10, D2 * 10, D1])
check(doc, 'coverage gaussian levels', r'Gaussian intervals covered ([\d.]+), ([\d.]+) and ([\d.]+)%', pct2([cov_g['50'], cov_g['90'], cov_g['95']]), flat, D2 * 10)
check(doc, 'coverage empirical', r'central 80% band covered ([\d.]+)% \(50/90/95: ([\d.]+), ([\d.]+), ([\d.]+)%\)',
      pct2([cov_e['80'], cov_e['50'], cov_e['90'], cov_e['95']]), flat, D2 * 10)
BAND_LABEL = {'0-25': 'below 25', '25-30': '25–30', '30-35': '30–35', '35-40': '35–40', '40-45': '40–45', '45+': '45 and above'}
for r in ev['coverage80_by_forecast']:
    check(doc, f'table 4b band {r["band"]}', rf'\| {BAND_LABEL[r["band"]]} \| (\d+) \| ([\d.]+)% \| ([\d.]+) \| ([\d.]+) \|',
          [r['n'], r['coverage80'] * 100, r['rmse'], r['s_mean']], flat, [fit_count(r['n']), fit_share(r['n']), D2, D2])
cov_f = {r['fylke']: r for r in ev['coverage80_by_fylke']}
for f, r in cov_f.items():
    check(doc, f'table 4b {f}', rf'\| {f} \| (\d+) \| ([\d.]+)% \|', [r['n'], r['coverage80'] * 100], flat, [N, D2 * 10])
lo_f, hi_f = min(cov_f.values(), key=lambda r: r['coverage80']), max(cov_f.values(), key=lambda r: r['coverage80'])
check(doc, 'coverage by county prose', rf'coverage runs from (\d+)% in {lo_f["fylke"]} to (\d+)% in {hi_f["fylke"]}',
      [lo_f['coverage80'] * 100, hi_f['coverage80'] * 100], flat, PCT)
check(doc, 'coverage MRO prose', r'Møre og Romsdal, forecast from proxy-labelled cells, sits at (\d+)%', [cov_f['Møre og Romsdal']['coverage80'] * 100], flat, PCT)
check(doc, 'interval half-width', r'roughly ±([\d.]+) points is what an honest 80% claim costs', [ev['interval_width80'] / 2], flat, D1)
# ---- v1.7: level-conditioned spread, single-applicant weight, EWMA baseline
check(doc, 'table 3b', r'\| below 25 \| ([\d.]+) \| \| 25–40 \| ([\d.]+) \| \| 40–45 \| ([\d.]+) \| \| 45 and above \| ([\d.]+) \|',
      [MULT['0-25'], MULT['25-30'], MULT['40-45'], MULT['45+']], flat, D2)
check(doc, 'table 3b prose', r'gets a band (\d+)% narrower than its history alone would give, one below 25 a band (\d+)% wider',
      [(1 - MULT['45+']) * 100, (MULT['0-25'] - 1) * 100], flat, PCT)
H_, W_ = LS['history_only'], LS['with_level']
cb = lambda e, b: e['coverage80_by_forecast'][b] * 100
check(doc, 'level spread bands', r'covered ([\d.]+)% above 45 points and ([\d.]+)% below 25\. The level multiplier of Table 3b, fitted on the calibration years only, moves those two bands to ([\d.]+)% and ([\d.]+)% on the held-out years',
      [cb(H_, '45+'), cb(H_, '0-25'), cb(W_, '45+'), cb(W_, '0-25')], flat, [fit_share(BAND_N['45+']), fit_share(BAND_N['0-25'])] * 2)
mid = ('25-30', '30-35', '35-40')
check(doc, 'level spread middle bands', r'\(([\d.]+)–([\d.]+)% against ([\d.]+)–([\d.]+)% before\)',
      [min(cb(W_, b) for b in mid), max(cb(W_, b) for b in mid), min(cb(H_, b) for b in mid), max(cb(H_, b) for b in mid)], flat, D2 * 10)
check(doc, 'level spread unchanged', r'unchanged \(([\d.]+)%, ([\d.]+) points, ([\d.]+) against ([\d.]+)\)',
      [W_['coverage80'] * 100, W_['interval_width80'], W_['chance_brier'], H_['chance_brier']], flat, [D2 * 10, D1, 0.00005001, 0.00005001])
check(doc, 'level spread 40-45', r'The 40–45 band, at ([\d.]+)%', [cb(W_, '40-45')], flat, D2 * 10)
check(doc, '7.5 level spread', r"top band's coverage falls from ([\d.]+)% to ([\d.]+)% and the bottom band's rises from ([\d.]+)% to ([\d.]+)%",
      [cb(H_, '45+'), cb(W_, '45+'), cb(H_, '0-25'), cb(W_, '0-25')], flat, [fit_share(BAND_N['45+'])] * 2 + [fit_share(BAND_N['0-25'])] * 2)
check(doc, 'appendix D level spread', r"the top band's held-out coverage from ([\d.]+)% to ([\d.]+)%", [cb(H_, '45+'), cb(W_, '45+')], flat, fit_share(BAND_N['45+']))
check(doc, 'single weight search', r'for the (\d+) such cells the calibration-year RMSE was \{([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)\}',
      [SW['n_cells']] + [SW['rmse'][k] for k in ('1.0', '0.5', '0.25', '0.0')], flat, [N] + [D3] * 4)
check(doc, 'single weight chosen', r'among \{1, ½, ¼, 0\}; it chose (\d+) \(Section 7\.5\)', [SW['chosen']], flat, N)
check(doc, 'single weight flagged', r'flagged in (\d+) Møre og Romsdal cells', [META['n_single']], flat, N)
check(doc, 'ewma prose', r"RMSE ([\d.]+) against persistence's ([\d.]+) with two or three years of history, and ([\d.]+) against ([\d.]+) with four or more",
      [lvl['2-3']['rmse_ewma'], lvl['2-3']['rmse_last_year'], lvl['4+']['rmse_ewma'], lvl['4+']['rmse_last_year']], flat, D2)
check(doc, 'ewma intervals', r'by less — (-[\d.]+) points \[(-[\d.]+), ([-+][\d.]+)\] and (-[\d.]+) \[(-[\d.]+), (-[\d.]+)\]',
      [lvl['2-3']['rmse'] - lvl['2-3']['rmse_ewma']] + CI['level 2-3: model minus ewma, rmse']
      + [lvl['4+']['rmse'] - lvl['4+']['rmse_ewma']] + CI['level 4+: model minus ewma, rmse'], flat, D2)
check(doc, 'ewma one year', r'smoothing is persistence, and the model beats it by ([\d.]+) points', [lvl['1']['rmse_ewma'] - lvl['1']['rmse']], flat, D2)
check(doc, 'limitations coverage range', r'Table 4b, from (\d+)% to (\d+)%', [lo_f['coverage80'] * 100, hi_f['coverage80'] * 100], flat, PCT)
check(doc, 'cold start Buskerud', r"Buskerud's intervals cover (\d+)% instead of 80%", [cov_f['Buskerud']['coverage80'] * 100], flat, PCT)
check(doc, 'chance brier all', r'over all ([\d,]+) score–cell pairs \(([\d,]+) cells\),[^:]*: Brier score \*\*([\d.]+)\*\* \[([\d.]+), ([\d.]+)\]',
      [ch['n_pairs'], ch['n_cells'], ch['brier']] + CI['chance: brier'], flat, [N, N, D3, D3, D3])
check(doc, 'chance brier common', r"([\d,]+) of those pairs; on that common subset the model scores \*\*([\d.]+)\*\* against the step rule's \*\*([\d.]+)\*\* \(difference \[(-[\d.]+), (-[\d.]+)\]\) and the probabilistic persistence forecast's \*\*([\d.]+)\*\* \(difference (-[\d.]+) \[(-[\d.]+), (-[\d.]+)\]\)",
      [ch['n_last_year_rule'], ch['brier_model_common'], ch['brier_last_year_rule']] + CI['chance: model minus step persistence, brier']
      + [ch['brier_persistence_prob'], ch['brier_model_common'] - ch['brier_persistence_prob']] + CI['chance: model minus probabilistic persistence, brier'],
      flat, [N] + [D3] * 8)
# the prose names the decile with the largest gap and says it is cautious;
# which decile that is moves with the data (70–80% to 28 Sept 2026, then 60–70%)
check(doc, '7.4 calibration gap', rf'largest gap between prediction and outcome in any decile is ([\d.]+) points, in the {TOP_LO}–{TOP_HI}% bin, where the forecast is cautious', [max_gap], flat, D1)
checked += 1
if GAP[GAP_TOP] >= 0:
    failures.append(f'{doc}: 7.4 says the largest decile gap is cautious; in {GAP_TOP} it is now optimistic ({GAP[GAP_TOP]:+.1f})')
check(doc, 'table 5 prose top gap', r'where the forecast is cautious: a stated (\d+)% was realised at (\d+)%, so',
      [100 * rel(rel_chance, GAP_TOP)['predicted'], 100 * rel(rel_chance, GAP_TOP)['observed']], flat, PCT)
check(doc, 'table 5 prose below the top gap', rf'Below {TOP_LO}% the forecast is within ([\d.]+) points of the outcome in every bin\. In the three lowest bins predicted minus observed runs from (-?[\d.]+) to ([-+]?[\d.]+) points — a stated (\d+)% was realised at (\d+)%',
      [max_absgap_below_top, min_gap_lo30, max_gap_lo30, 100 * rel(rel_chance, '10-20')['predicted'], 100 * rel(rel_chance, '10-20')['observed']], flat, [D1, D1, D1, PCT, PCT])
check(doc, 'limitations calibration', rf'within (\d+) points of the outcome below 30% and cautious by up to (\d+) points in the {TOP_LO}–{TOP_HI}% bin',
      [max(max_gap_lo30, -min_gap_lo30), -GAP[GAP_TOP]], flat, PCT)
for r in rel_chance:
    lo, hi = r['bin'].split('-')
    obs, n, tol = reliability_row(r)
    check(doc, f'table 5 {r["bin"]}', rf'\| {lo}–{hi}% \| ([\d.]+)% \| ([\d,]+) \|', [obs, n], flat, [tol, fit_count(n)])
check(doc, 'figure 2 mass', r'\((\d+)% of score–cell pairs land above 80%\)', [mass_hi], flat, PCT)
hs = META['halflife_search']
check(doc, 'halflife', r'RMSE was \{([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)\}', [hs['1.5'], hs['2.5'], hs['4.0'], hs['None']], flat, D3)
check(doc, 'halflife interval', r'by ([\d.]+) points over no decay \[([+-][\d.]+), \+([\d.]+)\]',
      [hs['None'] - hs['4.0']] + hs['ci_none_minus_best'], flat, D3)
cp = hs['coupled_fill_logloss']
check(doc, 'coupling', r'moved calibration-year fill log-loss from ([\d.]+) to ([\d.]+) \(difference \[(-[\d.]+), ([+-][\d.]+)\]\)',
      [cp['independent'], cp['coupled']] + cp['ci_coupled_minus_independent'], flat, D3)
check(doc, 'coupling held-out', r'the same fill Brier \(([\d.]+) against ([\d.]+)\)', [cp['heldout_brier']['coupled'], cp['heldout_brier']['independent']], flat, D3)
px = hs['proxy_label_experiment']
check(doc, 'proxy experiment', r'moves the Platt slope from ([\d.]+) to ([\d.]+) and the held-out fill Brier on the seven counties whose labels are observed from ([\d.]+) to ([\d.]+)',
      [px['platt_b_with'], px['platt_b_without'], px['heldout_brier_observed_with'], px['heldout_brier_observed_without']], flat, D3)
checked += 1
# the verdict follows the sign: with the labels the Brier is lower (they sharpen
# it) or higher (they cost it); either way the difference must stay a trifle
_px_verdict = ('they sharpen it slightly' if px['heldout_brier_observed_with'] <= px['heldout_brier_observed_without']
               else 'they cost it a trifle')
if _px_verdict not in flat or abs(px['heldout_brier_observed_with'] - px['heldout_brier_observed_without']) > 0.005:
    failures.append(f'{doc}: 7.5 proxy labels: expected «{_px_verdict}» and a difference under 0.005')
check(doc, 'proxy experiment own cells', r"On the county's own (\d+) held-out cells the proxy-labelled hurdle scores ([\d.]+) against ([\d.]+) for its base rate",
      [px['n_proxy'], px['heldout_brier_proxy'], px['heldout_brier_proxy_base_rate']], flat, [N, D3, D3])
check(doc, 'limitation proxy brier', r"held-out fill Brier \(([\d.]+) against ([\d.]+) for the county's base rate",
      [px['heldout_brier_proxy'], px['heldout_brier_proxy_base_rate']], flat, D3)
check(doc, 'sigma floor', r'floored at the residual sd of the newest fit that saw no evaluation year \(([\d.]+) points', [META['sigma_floor']], flat, D1)
check(doc, 'residual sd (6.1)', r'the residual standard deviation is ([\d.]+) points', [META['sigma_model']], flat, D1)
check(doc, 'sigma table', r'\| 0 years \| ([\d.]+) \| \| 1 year \| ([\d.]+) \| \| 2–3 years \| ([\d.]+) \| \| 4\+ years \| ([\d.]+) \|', SIGMAS, flat, D1)
check(doc, 'taus table', r'\| School \| ([\d.]+) \| ([\d.]+) \| \| Programme area \(within level\) \| ([\d.]+) \| ([\d.]+) \| \| Series \(school×programme\) \| ([\d.]+) \| ([\d.]+) \| \| County–year innovation \| ([\d.]+) \| ([\d.]+) \| \| Residual \| ([\d.]+) \| — \|',
      [TAUS[0], TAUS_F[0], TAUS[1], TAUS_F[1], TAUS[2], TAUS_F[2], TAUS[3], TAUS_F[3], META['sigma_model']], flat, D1)
_LS = cal['last']
check(doc, 'last-state map (eq 5b)', r"logit\} \\pi' \\;=\\; (-?[\d.]+) \+ ([\d.]+) \\operatorname\{logit\} \\pi \+ ([\d.]+)\\, \\tfrac\{m - 33\}\{8\} - ([\d.]+)\\, o \+ ([\d.]+)\\, \\ell",
      [_LS['a'], _LS['b'], _LS['m'], -_LS['open'], _LS['points']], flat, D3)
_FX = hs['fill_model_experiment']
_fc, _fe = ({k: _FX[k][p] for k in ('neither', 'last_state', 'pools', 'both')} for p in ('calibration_years', 'eval_years'))
D4 = 0.00005001
check(doc, '7.5 fill model experiment', r'from ([\d.]+) with neither to ([\d.]+) with both \[(-[\d.]+), (-[\d.]+)\]; the interactions alone gave ([\d.]+) and the last-state terms alone ([\d.]+)\. Held out it went from ([\d.]+) to ([\d.]+) \[(-[\d.]+), (-[\d.]+)\], the RMSE from ([\d.]+) to ([\d.]+) and the fill Brier from ([\d.]+) to ([\d.]+)',
      [_fc['neither']['chance_brier'], _fc['both']['chance_brier'], *_fc['both']['ci_chance'], _fc['pools']['chance_brier'],
       _fc['last_state']['chance_brier'], _fe['neither']['chance_brier'], _fe['both']['chance_brier'], *_fe['both']['ci_chance'],
       _fe['neither']['rmse'], _fe['both']['rmse'], _fe['neither']['fill_brier'], _fe['both']['fill_brier']],
      flat, [D4] * 10 + [D3] * 2 + [D4] * 2)
checked += 1
if _FX['winner'] != 'both':
    failures.append(f'{doc}: 7.5 says the interactions and the last-state terms are kept; on the calibration years {_FX["winner"]} wins')
_EW = META['ewma_check']
for label, key in (('1 year', '1'), ('2–3 years', '2-3'), (r'4\+ years', '4+'), ('All', 'all')):
    r = _EW[key]
    check(doc, f'table 4d {key}', rf'\| {label} \| ([\d,]+) \| ([\d.]+) \| ([\d.]+) \| \[(-[\d.]+), ([-+][\d.]+)\] \| ([\d.]+) \| ([\d.]+) \| \[(-[\d.]+), ([-+][\d.]+)\] \|',
          [r['n_cells'], r['rmse'], r['rmse_ewma'], *r['ci_rmse'], r['chance_brier'], r['chance_brier_ewma'], *r['ci_chance']],
          flat, [N] + [D2] * 4 + [D4] * 4)
check(doc, 'county-year clusters', r'resamples the (\d+) held-out county-years instead', [_EW['n_clusters']], flat, N)
check(doc, 'platt (eq 5)', r"\\pi' \\;=\\; (-?[\d.]+) \\;\+\\; ([\d.]+)", [cal['a'], cal['b']], flat, D3)
# 8.1: the round bridge, now with a standard error of the mean
check(doc, 'round bridge A', r'\| Akershus, 1\. → 2\. inntak \| [^|]+ \| (\d+) \| (-[\d.]+) \(se ([\d.]+), sd ([\d.]+)\) \| (\d+)% of (\d+) \|',
      [rb_a['n_pairs'], rb_a['mean'], rb_a['sd'] / rb_a['n_pairs'] ** 0.5, rb_a['sd'], rb_a['share_vanished'] * 100, rb_a['n_had_queue']],
      flat, [N, D1, D1, D1, PCT, N])
check(doc, 'round bridge V', r'\| Vestland, 1\. → 3\. inntak \| [^|]+ \| (\d+) \| (-[\d.]+) \(se ([\d.]+), sd ([\d.]+)\) \| (\d+)% of ([\d,]+) \|',
      [rb_v['n_pairs'], rb_v['mean'], rb_v['sd'] / rb_v['n_pairs'] ** 0.5, rb_v['sd'], rb_v['share_vanished'] * 100, rb_v['n_had_queue']],
      flat, [N, D1, D1, D1, PCT, N])
# 8.2: the decomposition of raw school means
sm = META['school_means']
check(doc, 'school means decomposition',
      r"Over the (\d+) schools whose \$\\alpha_s\$ rests on five or more fitted cells \(between-school sd of the raw mean ([\d.]+) points\), the school's own effect accounts for (\d+)% of the variance, the programme mix \([^)]*\) for (\d+)%, the county-year level — [^—]* — for (\d+)%, the series interactions for (\d+)%",
      [sm['n_schools'], sm['sd_raw'], sm['share']['alpha'] * 100, sm['share']['mix'] * 100, sm['share']['county_year'] * 100, sm['share']['series'] * 100],
      flat, [N, D1, PCT, PCT, PCT, PCT])
wc = sm['within_county']
check(doc, 'school means ranks', r'schools move ([\d.]+) places on average and at most (\d+); in Møre og Romsdal, where mix explains (\d+)% and the school effect (\d+)%, the average move is ([\d.]+) places, in Oslo ([\d.]+)',
      [wc['rank_move_mean'], wc['rank_move_max'], wc['by_fylke']['Møre og Romsdal']['share_mix'] * 100, wc['by_fylke']['Møre og Romsdal']['share_alpha'] * 100,
       wc['by_fylke']['Møre og Romsdal']['rank_move_mean'], wc['by_fylke']['Oslo']['rank_move_mean']], flat, [D1, N, PCT, PCT, D1, D1])
check(doc, 'outliers', rf'> 3\$: (\d+) of ([\d,]+), (\d+) of them in {OZ_TOP}', [oz['n'], oz['n_level'], oz['by_fylke'][OZ_TOP]], flat,
      [fit_count(oz['n']), N, fit_count(oz['by_fylke'][OZ_TOP])])
check(doc, 'forecast count', r'shipped model carries ([\d,]+) programme forecasts, of which (\d+) are for series with no observed year', [N_FORECASTS, N_FORECASTS_H0], flat, N)
check(doc, 'discontinued series', r'\(discontinued; (\d+) series\)', [N_SERIES_U], flat, N)
check(doc, 'held-out forecasts', r"a separate fit on each county's own figures supplies (\d+) forecasts for their (\d+) schools",
      [N_HELD_FORECASTS, N_HELD_SCHOOLS], flat, N)
_HC = META.get('held_out_cells', {})
check(doc, 'held-out panel Telemark (4.4)', r'\(Vg1, 2024–2026, eleven schools, ([\d,]+) cells\)', [_HC.get('Telemark', 0)], flat, N)
check(doc, 'held-out panel Vestfold (4.4)', r'\(Vg1–Vg3, 2024–2026, ten schools, ([\d,]+) cells\)', [_HC.get('Vestfold', 0)], flat, N)
if HISTORY:
    check(doc, 'history-only counties (4.4)',
          r'2016–2017 figures \((\d+) schools, ([\d,]+) cells in all\), and Nordland printed every programme area in its yearly statistics booklet in 2013–2015 and 2019–2021 \((\d+) schools, ([\d,]+) cells\)',
          [HIST_SCHOOLS['Agder'], HIST_CELLS['Agder'], HIST_SCHOOLS['Nordland'], HIST_CELLS['Nordland']], flat, N)
check(doc, 'copied county-years (10)', r'(\d+) county-years in the panel rest on a newspaper', [N_REPRINT_YEARS], flat, N)
check(doc, 'held-out lowest figure (4.4)', r'the lowest grade points among those admitted, down to ([\d.]+)',
      [HELD_MIN], flat, D1)
# the satellite's own measurement (meta.held_out_backtest): the report quotes
# it as the reason its forecasts stopped carrying the panel's spread
if _hb:
    check(doc, 'satellite backtest (4.4)',
          r'For Telemark, over ([\d,]+) cells in 2025 and 2026 that gives an RMSE of ([\d.]+) points against ([\d.]+) for persistence',
          [_hb['n'], _hb['rmse'], _hb['rmse_persistence']], flat, [N, D2, D2])
    check(doc, 'satellite borrowed coverage (4.4)',
          r"panel's spread covered (\d+)% of those outcomes where it claimed 80%",
          [_hb['coverage80_panel_spread'] * 100], flat, PCT)
if _hv:
    check(doc, 'satellite backtest Vestfold (4.4)',
          r"For Vestfold the same walk over ([\d,]+) cells gives an RMSE of ([\d.]+) points against ([\d.]+) for persistence, and a spread of ([\d.]+); there the panel's spread covered (\d+)%",
          [_hv['n'], _hv['rmse'], _hv['rmse_persistence'], _hv['sigma'], _hv['coverage80_panel_spread'] * 100],
          flat, [N, D2, D2, D1, PCT])
# Appendix D quotes Table 4's own 1-year RMSE as the "after" of the v1.10
# experiment; a refit moves the table and would leave the history behind
check(doc, 'version history 1-year rmse', r'series with one year of history rose from ([\d.]+)', [lvl['1']['rmse']], flat, D2)
check(doc, 'zero-history forecasts exported', r'Those (\d+) forecasts are in the exported files', [N_FORECASTS_H0], flat, N)
check(doc, 'short test window', r'Two held-out years \(([\d,]+) cells with a number, ([\d,]+) that competed\)', [ev['level_all']['n'], ev['fill']['n']], flat, N)
for y in sorted(year_row):
    check(doc, f'table B1 {y}', rf'\| {y} \| ([\d,]+) \| ([\d.]+) \| ([\d.]+) \|', year_row[y], flat, [N, D2, D2])
check(doc, 'table C1 caption', r"\(([\d,]+) cells that competed on points, all eight counties, Møre og Romsdal's (\d+) proxy-labelled cells included; base rate ([\d.]+)\)\. Held-out Brier ([\d.]+) against ([\d.]+) for the base-rate forecaster",
      [ev['fill']['n'], px['n_proxy'], ev['fill']['base_rate'], ev['fill']['brier'], ev['fill']['brier_base_rate']], appendix_c, [N, N, D3, D3, D3])
for r in rel_fill:
    lo, hi = r['bin'].split('-')
    obs, n, tol = reliability_row(r)
    check(doc, f'table C1 {r["bin"]}', rf'\| {lo}–{hi}% \| ([\d.]+)% \| ([\d,]+) \|', [obs, n], appendix_c, [tol, fit_count(n)])
# ---- v1.17: Vg1 and Vg2 and up scored apart, and the Vg1-only fit
BL = {b['level']: b for b in ev['by_level']}
BLC = {b['level']: b for b in META['backtest_calibration_years']['by_level']}
V1, V2 = BL['Vg1'], BL['Vg2+']
check(doc, 'by level rmse', r'\(RMSE ([\d.]+) \[([\d.]+), ([\d.]+)\] against ([\d.]+) \[([\d.]+), ([\d.]+)\] for Vg2 and up\)',
      [V1['rmse']] + V1['ci']['rmse'] + [V2['rmse']] + V2['ci']['rmse'], flat, D2)
check(doc, 'by level coverage', r'covered \*\*([\d.]+)%\*\* \[([\d.]+), ([\d.]+)\] of Vg1 outcomes and ([\d.]+)% \[([\d.]+), ([\d.]+)\] of the rest',
      pct2([V1['coverage80']] + V1['ci']['coverage80'] + [V2['coverage80']] + V2['ci']['coverage80']), flat, D2 * 10)
check(doc, 'by level calibration years', r'on the calibration years \(([\d.]+)% and ([\d.]+)% there by',
      pct2([BLC['Vg1']['coverage80'], BLC['Vg2+']['coverage80']]), flat, D2 * 10)
# ---- v1.18: the per-level-group factor of the spread
GS = META['halflife_search']['level_group_spread_experiment']
G0, G1 = GS['pooled']['by_level'], GS['per_group']['by_level']
check(doc, 'group factor values', r'It is ×([\d.]+) for Vg1 and ×([\d.]+) for Vg2 and up',
      [META['sigma_group_multiplier']['Vg1'], META['sigma_group_multiplier']['Vg2+']], flat, D3)
check(doc, 'group spread before', r'held-out coverage ([\d.]+)% and ([\d.]+)%, the same split',
      pct2([G0['Vg1']['coverage80'], G0['Vg2+']['coverage80']]), flat, D2 * 10)
check(doc, 'group spread vg1 width', r'the Vg1 band is ([\d.]+) points wide instead of ([\d.]+)',
      [G1['Vg1']['interval_width80'], G0['Vg1']['interval_width80']], flat, D1)
check(doc, '7.5 group spread', r'moves held-out coverage from ([\d.]+)% to ([\d.]+)% on Vg1 and from ([\d.]+)% to ([\d.]+)% on Vg2 and up, and the Vg1 band from ([\d.]+) to ([\d.]+) points',
      pct2([G0['Vg1']['coverage80'], G1['Vg1']['coverage80'], G0['Vg2+']['coverage80'], G1['Vg2+']['coverage80']])
      + [G0['Vg1']['interval_width80'], G1['Vg1']['interval_width80']], flat, [D2 * 10] * 4 + [D1, D1])
check(doc, '7.5 group spread brier', r'Brier score goes from ([\d.]+) to ([\d.]+), because the empirical',
      [GS['pooled']['chance_brier'], GS['per_group']['chance_brier']], flat, 0.00005001)
check(doc, 'appendix D group spread', r'interval goes from ([\d.]+)% to ([\d.]+)% on Vg1 and from ([\d.]+)% to ([\d.]+)% on Vg2 and up, and ([\d.]+)% to ([\d.]+)% overall',
      pct2([G0['Vg1']['coverage80'], G1['Vg1']['coverage80'], G0['Vg2+']['coverage80'], G1['Vg2+']['coverage80'],
            GS['pooled']['coverage80'], GS['per_group']['coverage80']]), flat, D2 * 10)
_jc = lambda a, k: 100 * _J[a]['by_jump'][k]['coverage80']
check(doc, '6.1 jump factor', r'without a factor of its own it covered ([\d.]+)% of held-out outcomes after such a step, and ([\d.]+)% of the rest\. .* ×([\d.]+) after a jump and ×([\d.]+) otherwise \(`meta\.sigma_jump_multiplier`\)\. Held out, the two cover ([\d.]+)% and ([\d.]+)%',
      [_jc('without', 'jump|all'), _jc('without', 'steady|all'), META['sigma_jump_multiplier']['jump'],
       META['sigma_jump_multiplier']['steady'], _jc('with_jump', 'jump|all'), _jc('with_jump', 'steady|all')],
      flat, [D2 * 10] * 2 + [D3] * 2 + [D2 * 10] * 2)
check(doc, '6.1 ahead factor', r'test year: ×([\d.]+) \(`meta\.sigma_ahead_multiplier`\)\. Held out, the two-year forecasts miss by an RMSE of ([\d.]+) points against ([\d.]+) a year ahead, and their 80% band covers ([\d.]+)% with the factor and ([\d.]+)% without it',
      _ax, flat, [D3, D2, D2, D2 * 10, D2 * 10])
check(doc, 'appendix D ahead factor', r'with the spread widened ×([\d.]+) as measured', [_AX['factor']], flat, D3)
check(doc, '7.5 jump factor', r'moves held-out coverage after such a step from ([\d.]+)% to ([\d.]+)%, and on the rest from ([\d.]+)% to ([\d.]+)%; the admission probability\'s Brier score goes from ([\d.]+) to ([\d.]+)',
      [_jc('without', 'jump|all'), _jc('with_jump', 'jump|all'), _jc('without', 'steady|all'), _jc('with_jump', 'steady|all'),
       _J['without']['chance_brier'], _J['with_jump']['chance_brier']], flat, [D2 * 10] * 4 + [0.00005001] * 2)
check(doc, '6.4 catch-up share', r'\\qquad k = ([\d.]+)\. .*? positive in all seven, between ([\d.]+) and ([\d.]+)',
      [META['catch_up'], min(y['k'] for y in _CU['k_by_year'].values()), max(y['k'] for y in _CU['k_by_year'].values())], flat, [D3, D2, D2])
checked += 1
if len(_CU['k_by_year']) != 7 or META['catch_up_years'] != 3:
    failures.append(f'{doc}: 6.4 says seven test years and three years back; model.json does not')
_cg = _ce['gap_3']
check(doc, '7.5 catch-up', r'touches (\d+) of the ([\d,]+) held-out cells .*? the (\d+) forecasts 3 or more points below both figures missed by an RMSE of ([\d.]+) points without it and ([\d.]+) with it, and their chance Brier went from ([\d.]+) to ([\d.]+) \[(-[\d.]+), (-[\d.]+)\]; over all held-out cells it went from ([\d.]+) to ([\d.]+) \[(-[\d.]+), (-[\d.]+)\]\. In the calibration years the overall Brier went from ([\d.]+) to ([\d.]+) \[(-[\d.]+), (-[\d.]+)\]',
      [_ce['gap_0_3']['n'] + _cg['n'], _ce['all']['n'], _cg['n'], _cg['without']['rmse'], _cg['with']['rmse'],
       _cg['without']['chance_brier'], _cg['with']['chance_brier']] + _cg['ci_brier_with_minus_without']
      + [_ce['all']['without']['chance_brier'], _ce['all']['with']['chance_brier']] + _ce['all']['ci_brier_with_minus_without']
      + [_cc['all']['without']['chance_brier'], _cc['all']['with']['chance_brier']] + _cc['all']['ci_brier_with_minus_without'],
      flat, [fit_count(_ce['gap_0_3']['n'] + _cg['n']), N, fit_count(_cg['n']), D2, D2] + [0.00005001] * 12)
check(doc, '7.5 catch-up, stated', r'figures of those (\d+) series, the stated chance was ([\d.]+)% without the correction and ([\d.]+)% with it, and ([\d.]+)% got in',
      [_cg['n'], 100 * _cg['without']['said'], 100 * _cg['with']['said'], 100 * _cg['got']], flat,
      [fit_count(_cg['n'])] + [fit_share(_cg['n'])] * 3)
check(doc, '7.5 rising series', r'has made (\d+) such Vg1 forecasts .* came in below the last one ([\d.]+)% of the time; the model\'s RMSE there was ([\d.]+) against ([\d.]+) for persistence, and its mean error, outcome minus forecast, was ([-\d.]+) points \[([-\d.]+), ([-\d.]+)\]',
      [_RS['flagged']['n'], 100 * _RS['flagged']['share_below_last'], _RS['flagged']['rmse'], _RS['flagged']['rmse_last_year'],
       _RS['flagged']['bias']] + _RS['flagged']['ci_bias'], flat, [N, D2 * 10] + [D2] * 5)
check(doc, '7.5 trend term', r'with the slope \(([\d.]+)\) fitted on the calibration years, takes the held-out Vg1 RMSE from ([\d.]+) to ([\d.]+)',
      [_RS['trend_term']['beta'], _RS['trend_term']['rmse_eval'], _RS['trend_term']['rmse_eval_with']], flat, D3)
check(doc, 'wish lists, calibration years', WISH_MAIN, _wl('calibration'), flat, D2 * 10)
_ws = lambda period: [100 * _WL[period][k]['single'][f] for k in ('county_3', 'school_3') for f in ('stated', 'observed')]
check(doc, 'wish lists, single wishes', r'one by one were stated at ([\d.]+)% and came true ([\d.]+)% of the time in one county, ([\d.]+)% against ([\d.]+)% at one school',
      _ws('calibration'), flat, D2 * 10)
check(doc, 'wish lists under 50%', r'stated under 50%: ([\d.]+)% against ([\d.]+)%, ([\d.]+)% against ([\d.]+)% and ([\d.]+)% against ([\d.]+)%\. In the held-out',
      _wl('calibration', 'low'), flat, D2 * 10)
check(doc, 'wish lists, held out', r'ran cautious \(([\d.]+)% stated, ([\d.]+)% observed\), which hides the gap on the average list \(([\d.]+)% stated, ([\d.]+)% observed\) but not under 50% \(([\d.]+)% against ([\d.]+)%, ([\d.]+)% against ([\d.]+)% and ([\d.]+)% against ([\d.]+)%\)',
      _ws('held_out')[:2] + _wl('held_out')[:2] + _wl('held_out', 'low'), flat, D2 * 10)
check(doc, 'appendix D jump factor', r'held-out coverage after such a step goes from ([\d.]+)% to ([\d.]+)%\. Section 7\.5',
      [_jc('without', 'jump|all'), _jc('with_jump', 'jump|all')], flat, D2 * 10)
for lab, r in (('Vg1', V1), ('Vg2 and up', V2)):
    check(doc, f'table 4c {lab}', rf'\| {lab} \| ([\d,]+) \| ([\d.]+) \| ([\d.]+)% \| ([\d.]+) \| ([\d.]+) \| ([\d.]+) \(([\d.]+)\) \|',
          [r['n'], r['rmse'], r['coverage80'] * 100, r['interval_width80'], r['chance_brier'], r['fill_brier'], r['fill_brier_base_rate']],
          flat, [N, D2, D2 * 10, D1, D3, D3, D3])
check(doc, 'table 4c all', r'\| All \| ([\d,]+) \| ([\d.]+) \| ([\d.]+)% \| ([\d.]+) \| ([\d.]+) \| ([\d.]+) \(([\d.]+)\) \|',
      [ev['level_all']['n'], ev['level_all']['rmse'], ev['coverage80'] * 100, ev['interval_width80'], ch['brier'],
       ev['fill']['brier'], ev['fill']['brier_base_rate']], flat, [N, D2, D2 * 10, D1, D3, D3, D3])
check(doc, 'abstract by level', r'\(([\d.]+)% on Vg1, the application\'s default level, and ([\d.]+)% on Vg2 and up\)',
      pct2([V1['coverage80'], V2['coverage80']]), flat, D2 * 10)
VX = META['halflife_search']['vg1_only_experiment']
VC, VE = VX['calibration_years'], VX['eval_years']
check(doc, 'vg1-only calibration', r'calibration-year RMSE is ([\d.]+) pooled against ([\d.]+) Vg1-only \(Vg1-only minus pooled \[([-+][\d.]+), ([-+][\d.]+)\]\)',
      [VC['pooled']['rmse'], VC['vg1_only']['rmse']] + VC['ci_vg1_only_minus_pooled_rmse'], flat, [D2, D2, D3, D3])
check(doc, 'vg1-only held out', r'on the held-out years ([\d.]+) against ([\d.]+) \(\[(-[\d.]+), ([-+][\d.]+)\]\)',
      [VE['pooled']['rmse'], VE['vg1_only']['rmse']] + VE['ci_vg1_only_minus_pooled_rmse'], flat, [D2, D2, D3, D3])
check(doc, 'vg1-only coverage', r'cover ([\d.]+)% held out against the pooled fit\'s ([\d.]+)%',
      pct2([VE['vg1_only']['coverage80'], VE['pooled']['coverage80']]), flat, D2 * 10)
checked += 1
if (VX['winner'] == 'pooled') != ('the pooled fit is kept' in flat):
    failures.append(f'{doc}: vg1-only verdict: the backtest chose {VX["winner"]}, the prose says otherwise')
check(doc, 'validation counts', r'comprises (\d+) parser regression checks and ([\d,]+) model invariants', [N_PARSE, N_MODEL], flat, N)
# the tag the reproducibility statement names must hold the code this report
# describes. report-v1.11 was cut one commit before the satellite fit it
# documents, so a reader checking the tag out got a different model (17 Sept
# 2026). Skipped where the tag is absent: CI checks out without tags.
_tag = re.search(r'the version this report describes is tagged `([^`]+)`', flat)
checked += 1
if not _tag:
    failures.append(f'{doc}: reproducibility statement: no tag named')
elif subprocess.run(['git', 'rev-parse', '--verify', '--quiet', _tag.group(1) + '^{commit}'],
                    cwd=ROOT, capture_output=True).returncode == 0:
    tagged = subprocess.run(['git', 'show', f'{_tag.group(1)}:tools/model.py'],
                            cwd=ROOT, capture_output=True, text=True).stdout
    for symbol in sorted(set(re.findall(r'`(\w+)` in `tools/model\.py`', flat))):
        if f'class {symbol}' not in tagged and f'def {symbol}' not in tagged:
            failures.append(f'{doc}: reproducibility statement: {_tag.group(1)} has no {symbol} '
                            f'in tools/model.py, but this report describes one')
checked += 1
if f"from the build of {META['built']}" not in flat:
    failures.append(f'{doc}: reproducibility statement: the build date is not {META["built"]}')

if WRITE:
    for doc, txt in RAW.items():
        (ROOT / doc).write_text(txt)
    print('docs re-pinned; run again without --write to verify')
if failures:
    print(f'{checked} checks, {len(failures)} FAILED:')
    for f in failures:
        print(' -', f)
    sys.exit(1)
print(f'{checked} checks passed — the docs describe the shipped model')
