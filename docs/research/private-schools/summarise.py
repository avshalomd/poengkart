#!/usr/bin/env python3
"""Refresh the summary columns of private-vgs.csv from the research files.

    python3 summarise.py            # rewrite private-vgs.csv, print the tallies
    python3 summarise.py --classes  # also list every figure by class, to review

Reads admission-research.json (one record per school; `published_figures` is
what merge_findings.py confirmed) and udir-elevtall.csv (Udir's pupil counts).
Gives each figure a `figure_class`, so a reader can filter without parsing the
free-text `kind` the researchers wrote:

  cutoff       the points or grade average of the last pupil admitted, observed
  cutoff_or_mean  "snittet for å komme inn": the source does not say which
  mean         a mean (or typical) grade average of those admitted or enrolled
  requirement  a minimum the school's rules set, not an observed result
  applicants   applicants, with or without the places they competed for
  places       places offered or approved
  waitlist     pupils on the waiting list
  pupils       pupils enrolled or offers accepted
  statement    words without a number that say something about the intake
"""
import csv, json, os, re, sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
YEAR = '2025-26'    # newest school year in udir-elevtall.csv

RULES = [   # first match wins, on the researcher's `kind`
    ('statement', r'qualitative|faq|forum|statement|no cutoff|absence'),
    ('places', r'quota|^places'),
    ('requirement', r'requirement|minimum|rule\b|floor|bonus'),
    ('cutoff_or_mean', r'(unclear|threshold).*(mean|average|snitt)|(mean|average|snitt).*(unclear|threshold)'),
    ('cutoff', r'cutoff|lowest|points needed|mean/high/low'),
    ('mean', r'mean|average|snitt|grade'),
    ('waitlist', r'wait|vente'),
    ('applicants', r'applic|søk|oversubscr|growth'),
    ('places', r'place|capacity|plass'),
    ('pupils', r'enrol|pupil|accepted|started|elev|school size|classes'),
]
# where the researcher's label says more than the source does: start of quote -> class
OVERRIDE = {
    # "snittet for søkere ... på førsteinntaket 4,6": the school's answer to
    # "what is the requirement?", but worded as an average
    'Hva er inntakskravet? Dette skoleåret var snittet': 'cutoff_or_mean',
}
POINT = ('cutoff', 'cutoff_or_mean', 'mean')


def figure_class(f):
    for start, name in OVERRIDE.items():
        if str(f.get('quote') or '').startswith(start):
            return name
    kind = re.sub(r'not (a |an )?(admission )?cutoff', '', str(f.get('kind') or '').lower())
    for name, pat in RULES:
        if re.search(pat, kind):
            return name
    return 'other'


def clip(s, n):
    return str(s or '')[:n]


def digest(figs):
    """The point-like figures of a school in one cell: 'year programme: value'."""
    out = []
    for f in figs:
        if f['figure_class'] in POINT:
            year = re.match(r"[^(;,]*", str(f.get('year') or '')).group(0).strip() or 'year unstated'
            out.append(f"{year}, {clip(f.get('programme'), 40)}: {clip(f.get('value'), 70)} [{f['figure_class']}]")
    return ' | '.join(out)


def udir():
    vg1, progs, last = defaultdict(int), defaultdict(set), {}
    for r in csv.DictReader(open(os.path.join(HERE, 'udir-elevtall.csv'))):
        if r['level'] != 'Vg1' or not r['pupils'].isdigit() or int(r['pupils']) == 0:
            continue
        last[r['orgnr']] = max(last.get(r['orgnr'], ''), r['school_year'])
        if r['school_year'] == YEAR:
            vg1[r['orgnr']] += int(r['pupils'])
            progs[r['orgnr']].add(r['programme'].split(' - ')[0])
    return vg1, progs, last


def main():
    path = os.path.join(HERE, 'admission-research.json')
    data = json.load(open(path))
    classes = Counter()
    for s in data:
        for f in s.get('published_figures') or []:
            f['figure_class'] = figure_class(f)
            classes[f['figure_class']] += 1
    json.dump(data, open(path, 'w'), ensure_ascii=False, indent=1)
    by = {s['orgnr']: s for s in data}
    vg1, progs, last = udir()

    cpath = os.path.join(HERE, 'private-vgs.csv')
    rows = list(csv.DictReader(open(cpath)))
    fields = list(rows[0].keys())
    for extra in ('n_point_figures', 'n_applicant_figures', 'udir_vg1_pupils_2025_26',
                  'udir_vg1_programmes_2025_26', 'udir_last_vg1_year'):
        if extra not in fields:
            fields.insert(fields.index('inntaksreglement_url'), extra)
    for r in rows:
        o = r['orgnr']
        r['udir_vg1_pupils_2025_26'] = str(vg1[o]) if o in vg1 else ''
        r['udir_vg1_programmes_2025_26'] = ' '.join(sorted(progs[o]))
        r['udir_last_vg1_year'] = last.get(o, '')
        for k in ('n_point_figures', 'n_applicant_figures'):
            r.setdefault(k, '')
        s = by.get(o)
        if not s:
            continue
        figs = s.get('published_figures') or []
        rule, app = s.get('ranking_rule') or {}, s.get('application') or {}
        r.update({
            'website': s.get('website') or '',
            'vg1_status': s.get('vg1_status') or '',
            'programmes_vg1': ' | '.join(s.get('programmes_vg1') or []),
            'application_channel': clip(app.get('channel'), 120),
            'deadline': clip(app.get('deadline'), 60),
            'ranking_class': s.get('ranking_class') or '',
            'ranking_summary': rule.get('summary') or '',
            'min_points': clip(rule.get('min_points'), 80),
            'admission_figures': digest(figs),
            'n_published_figures': str(len(figs)),
            'n_point_figures': str(sum(f['figure_class'] in POINT for f in figs)),
            'n_applicant_figures': str(sum(f['figure_class'] in ('applicants', 'waitlist') for f in figs)),
            'inntaksreglement_url': s.get('inntaksreglement_url') or '',
            'research_confidence': s.get('confidence') or '',
        })
    w = csv.DictWriter(open(cpath, 'w', newline=''), fieldnames=fields, lineterminator='\n')
    w.writeheader()
    w.writerows(rows)

    scope = [r for r in rows if r['in_scope'] == '1']
    print(len(data), 'schools,', sum(classes.values()), 'figures:', dict(classes.most_common()))
    print('schools with a cutoff or mean:', sum(int(r['n_point_figures'] or 0) > 0 for r in scope),
          '| with applicant or waiting-list figures:', sum(int(r['n_applicant_figures'] or 0) > 0 for r in scope),
          '| with any figure:', sum(int(r['n_published_figures'] or 0) > 0 for r in scope))
    print('ranking_class:', dict(Counter(r['ranking_class'] for r in scope)))
    print('vg1_status:', dict(Counter(r['vg1_status'] for r in scope)))
    if '--classes' in sys.argv:
        for s in data:
            for f in s.get('published_figures') or []:
                print(f"{f['figure_class']:11} {s['name'][:28]:28} {clip(f.get('kind'), 44):44} {clip(f.get('value'), 50)}")


if __name__ == '__main__':
    main()
