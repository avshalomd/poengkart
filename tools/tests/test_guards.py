"""What the repository's own files must agree on.

Each case is a fault that shipped and that nothing could see: the code was
right, the file beside it was not. They read whatever is there, so a new
workflow, a new import or a new host is held to them without a line here.
"""
import ast
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
WORKFLOWS = {p.name: yaml.safe_load(p.read_text()) for p in sorted((ROOT / '.github/workflows').glob('*.yml'))}
VERCEL = json.loads((ROOT / 'vercel.json').read_text())


def steps():
    for name, flow in WORKFLOWS.items():
        for job in flow['jobs'].values():
            for step in job.get('steps', []):
                yield name, flow, job, step


# ---- workflows

def test_a_piped_command_that_fails_stops_its_step():
    """`… | tee log` reported tee's success: without `shell: bash` a step runs
    without pipefail, and a broken pipeline went green."""
    loose = [f'{name}: {step["run"].strip().splitlines()[0]}' for name, flow, job, step in steps()
             if re.search(r'(?<!\|)\|(?!\|)', re.sub(r"'[^']*'|\"[^\"]*\"|#.*", '', step.get('run', '')))
             and 'bash' not in (step.get('shell'), *((x.get('defaults', {}).get('run', {}).get('shell')) for x in (flow, job)))]
    assert not loose


def test_a_step_that_did_not_run_is_not_read_as_an_answer():
    """A skipped step's output is null, and null == '0' in Actions: a condition
    that asks for zero asks first whether the step ran."""
    loose = []
    for name, _, _, step in steps():
        for who in re.findall(r"steps\.([\w-]+)\.outputs\.[\w-]+ == '0'", str(step.get('if', ''))):
            if f"steps.{who}.outcome == 'success'" not in step['if']:
                loose.append(f'{name}: {step["if"]}')
    assert not loose


def test_every_schedule_is_kept_alive():
    """GitHub turns a schedule off after sixty quiet days; the daily run turns
    them on again, and only those it names."""
    scheduled = {n for n, f in WORKFLOWS.items() if 'schedule' in (f.get('on') or f.get(True))}   # YAML reads `on` as true
    kept = set()
    for _, _, _, step in steps():
        if '/enable' in step.get('run', ''):
            kept |= set(re.findall(r'[\w-]+\.yml', step['run']))
    assert scheduled == kept


def test_every_script_a_workflow_runs_is_there():
    gone = []
    for name, _, _, step in steps():
        for f in re.findall(r'(?<![\w/$"{}.-])((?:tools|web|data|docs|\.claude)/[\w./-]+\.(?:py|sh|mjs|txt))', step.get('run', '')):
            if not (ROOT / f).exists():
                gone.append(f'{name}: {f}')
    assert not gone


# ---- what the pipeline imports

# used only by a person's own machine, never by CI or a schedule
BY_HAND = {'playwright': 'tools/make_og.py draws the share card with it and falls back to a saved picture'}
PACKAGE = {'PIL': 'pillow', 'bs4': 'beautifulsoup4', 'yaml': 'pyyaml'}


def test_every_import_is_in_requirements():
    """boto3 and openpyxl were on the author's machine and not on the runner's."""
    listed = {re.split(r'[=<>~\[ ]', line)[0].lower() for line in (ROOT / 'tools/requirements.txt').read_text().splitlines()
              if line and not line.startswith('#')}
    files = [p for p in (ROOT / 'tools').rglob('*.py')]
    ours = {p.stem for p in files} | {p.parent.name for p in files}
    missing = defaultdict(set)
    for p in files:
        for node in ast.walk(ast.parse(p.read_text(encoding='utf-8'))):
            names = [a.name for a in node.names] if isinstance(node, ast.Import) else \
                [node.module] if isinstance(node, ast.ImportFrom) and not node.level else []
            for n in (x.split('.')[0] for x in names):
                if n not in sys.stdlib_module_names and n not in ours and n not in BY_HAND and PACKAGE.get(n, n).lower() not in listed:
                    missing[n].add(p.name)
    assert not missing


# ---- hosts

def test_the_map_may_fetch_from_every_host_its_styles_name():
    """The content policy is a list of hosts, and so are the map's styles: one
    that is only in the styles is a map with holes."""
    policy = next(h['value'] for r in VERCEL['headers'] for h in r['headers'] if h['key'] == 'Content-Security-Policy')
    allowed = set(re.search(r'connect-src ([^;]*)', policy)[1].split())
    asked = set()

    def walk(x, key=''):
        if isinstance(x, dict):
            for k, v in x.items():
                walk(v, k)
        elif isinstance(x, list):
            for v in x:
                walk(v, key)
        elif isinstance(x, str) and key != 'attribution' and x.startswith('https://'):
            asked.add(re.match(r'https://[^/]+', x)[0])
    for f in (ROOT / 'web/public/map').glob('*.json'):
        walk(json.loads(f.read_text()))
    assert asked and not asked - allowed


def test_a_bug_report_is_taken_from_every_address_the_site_has():
    """The report form refused the site's own new domain."""
    src = (ROOT / 'api/feedback.js').read_text()
    own = re.compile(re.search(r'const SELF = /(.*)/;', src)[1].replace('\\/', '/'))
    hosts = {h['value'] for r in VERCEL.get('redirects', []) for h in r.get('has', []) if h['type'] == 'host'}
    hosts |= {re.match(r'https://([^/$]+)', r['destination'])[1] for r in VERCEL.get('redirects', []) if r['destination'].startswith('https://')}
    assert hosts and not [h for h in hosts if not own.match(f'https://{h}')]


# ---- the report and what cites it

def test_the_citation_names_the_report_as_it_is():
    report = re.search(r'· v(\d+\.\d+)', (ROOT / 'docs/technical-report.md').read_text())[1]
    cited = re.search(r'^version: "?([\d.]+)"?', (ROOT / 'CITATION.cff').read_text(), re.M)[1]
    assert cited == report


# dated accounts of work done and files on the owner's own machine: these name what was there then
LOGS = {'performance.md', 'roadmap.md', 'feedback-loop.md'}


def test_every_file_the_documents_name_is_there():
    """A file renamed or removed leaves its name behind in the prose."""
    gone = []
    for doc in [ROOT / 'README.md', ROOT / 'CONTEXT.md', *sorted((ROOT / 'docs').glob('*.md'))]:
        if not doc.exists() or doc.name in LOGS:
            continue
        text = doc.read_text()
        for f in set(re.findall(r'`((?:tools|web|api|server|docs|data|\.github|\.claude)/[\w./-]+\.\w{2,4})`', text)):
            if not (ROOT / f).exists():
                gone.append(f'{doc.name}: {f}')
        for f in set(re.findall(r'\]\((?!https?:|#|mailto:)([^)#\s]+)', text)):
            if not (doc.parent / f).exists():
                gone.append(f'{doc.name}: {f}')
    assert not sorted(gone)


def test_every_command_the_documents_give_exists():
    """The README told readers to run npm scripts that were not written yet."""
    scripts = json.loads((ROOT / 'package.json').read_text())['scripts']
    gone = [f'{doc.name}: npm run {c}' for doc in [ROOT / 'README.md', *sorted((ROOT / 'docs').glob('*.md'))]
            for c in re.findall(r'npm run ([\w:-]+)', doc.read_text()) if c not in scripts]
    assert not gone


# ---- schools

# two names that do stand on one point, and why
SAME_POINT = {frozenset({'U. Pihl videregående skole', 'Åsane vidaregåande skule'}):
              'U. Pihl closed after 2016; its pin is the coordinate its Wikipedia article gives (tools/geocode.py)'}


def test_no_school_wears_another_schools_identity():
    """A name matched to the wrong line of the register took its pin, its
    number and its website: Berg stood on Heltberg for a month."""
    schools = json.loads((ROOT / 'web/public/data/schools.json').read_text())['schools']
    shared = []
    for key in ('point', 'orgnr'):
        at = defaultdict(set)
        for s in schools:
            v = (s['lat'], s['lon']) if key == 'point' and s.get('lat') else s.get(key)
            if v:
                at[v].add(s['name'])
        shared += [f'{key} {v}: {sorted(names)}' for v, names in at.items() if len(names) > 1 and not (key == 'point' and frozenset(names) in SAME_POINT)]
    assert not shared


if __name__ == '__main__':
    sys.exit(pytest.main([__file__, '-q']))
