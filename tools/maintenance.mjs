// The weekly maintenance checks (.github/workflows/maintenance.yml). Each one
// measures a kind of wear that no pull request's tests look at, and says what it
// found as markdown. Nothing here changes the code: routines/maintenance.md says
// what is done with the findings.
//
//   node tools/maintenance.mjs unused                 code nothing uses (knip, vulture)
//   node tools/maintenance.mjs docs                   files the docs name that are not there
//   node tools/maintenance.mjs weight [--write]       what a visit downloads, against tools/maintenance-weight.json (needs a build)
//   node tools/maintenance.mjs ci                     how long a pull request waits for its tests (needs GH_TOKEN)
//   node tools/maintenance.mjs fuzz  <report.json>…   the random reader's failures
//   node tools/maintenance.mjs flaky <report.json>…   tests that passed and failed on the same code
//
// With MAINTENANCE_OUT=<folder> the finding is also written to <folder>/<check>.md;
// no finding, no file. Exit 1 only when a check could not be made.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'web/dist');
const WEIGHT = path.join(ROOT, 'tools/maintenance-weight.json');
const KNIP = 'knip@6.59.0';

// vulture goes by names alone. What it is wrong about, or what is kept on
// purpose: the addresses a county's figures came from are its provenance
const PY_KEPT = ['log_message', 'SOURCE_*', 'VAR'];
// names the docs use on purpose: the one-file page the app was until August 2026,
// the site's own /data/ addresses, and a folder that is kept off GitHub
const DOCS_KEPT = ['web/index.html', 'data/model.json', 'data/schools.json', 'docs/private/'];
// a figure may grow this much before it is a finding: data refreshes move them
const GROWTH = 0.03;
// a pull request's slowest job, in minutes, above which it is a finding
const CI_MINUTES = 6;

const read = f => JSON.parse(readFileSync(f, 'utf8'));
const clip = (s, n) => s.length > n ? s.slice(0, n) + '…' : s;
// oxlint-disable-next-line no-control-regex -- the colours a terminal is sent
const plain = s => s.replace(/\u001b\[[0-9;]*m/g, '');
const median = xs => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

function unused() {
  const k = spawnSync('npx', ['-y', KNIP, '--reporter', 'json', '--no-exit-code'], { cwd: ROOT, encoding: 'utf8' });
  if (k.status) throw new Error('knip: ' + k.stderr);
  const out = [];
  for (const i of JSON.parse(k.stdout.slice(k.stdout.indexOf('{'))).issues) {
    if (i.files.length) out.push(`- \`${i.file}\`: no other file uses it`);
    for (const [kind, what] of [['exports', 'export'], ['types', 'type'], ['dependencies', 'dependency'], ['devDependencies', 'dev dependency'], ['unlisted', 'dependency missing from package.json'], ['unresolved', 'import that leads nowhere']]) {
      for (const x of i[kind]) out.push(`- \`${i.file}${x.line ? ':' + x.line : ''}\` ${x.name}: ${kind === 'unlisted' || kind === 'unresolved' ? what : 'unused ' + what}`);
    }
  }
  const v = spawnSync('vulture', ['tools', '--min-confidence', '60', '--ignore-names', PY_KEPT.join(',')], { cwd: ROOT, encoding: 'utf8' });
  if (v.error || ![0, 3].includes(v.status)) throw new Error('vulture: ' + (v.error || v.stderr));
  for (const l of v.stdout.trim().split('\n').filter(Boolean)) {
    const m = /^(.+?:\d+): (.+) \(\d+% confidence\)$/.exec(l);
    out.push(m ? `- \`${m[1]}\` ${m[2]}` : `- ${l}`);
  }
  return out.length && { title: `Code nothing uses (${out.length})`, body: out.join('\n') };
}

function docs() {
  const files = ['README.md', 'CONTEXT.md', 'sources/README.md',
    ...['docs', 'docs/adr', 'routines'].flatMap(d => readdirSync(path.join(ROOT, d)).filter(f => f.endsWith('.md')).map(f => `${d}/${f}`))];
  const out = [];
  for (const f of files) {
    readFileSync(path.join(ROOT, f), 'utf8').split('\n').forEach((line, n) => {
      // a path written as code, in a folder this repository has
      for (const [, p] of line.matchAll(/`((?:web|server|tools|docs|data|api|sources|routines|evals|\.github)\/[\w./\-[\]]+?)(?::\d+)?`/g)) {
        if (!/^(web\/dist|server\/dist)\b/.test(p) && !DOCS_KEPT.includes(p) && !existsSync(path.join(ROOT, p))) out.push(`- \`${f}:${n + 1}\` names \`${p}\``);
      }
    });
  }
  return out.length && { title: `Docs that name files that are not there (${out.length})`, body: out.join('\n') };
}

/** KB after brotli, which is what a reader's phone downloads. Hashed names
 *  change with every build, so the files are counted by kind. */
function weigh() {
  const kb = f => brotliCompressSync(readFileSync(path.join(DIST, f))).length / 1024;
  const sum = fs => Math.round(fs.reduce((a, f) => a + kb(f), 0) * 10) / 10;
  const assets = readdirSync(path.join(DIST, 'assets')).map(f => 'assets/' + f);
  const js = assets.filter(f => f.endsWith('.js'));
  return {
    'home page HTML': sum(['index.html']),
    'app script': sum(js.filter(f => !f.includes('radgiver'))),
    'Rådgiver script': sum(js.filter(f => f.includes('radgiver'))),
    'stylesheets, all pages': sum(assets.filter(f => f.endsWith('.css'))),
    'core.json': sum(['data/core.json']),
    'schools.json': sum(['data/schools.json']),
    'model.json': sum(['data/model.json']),
  };
}
function weight() {
  const now = weigh();
  if (process.argv.includes('--write')) { writeFileSync(WEIGHT, JSON.stringify(now, null, 2) + '\n'); return null; }
  const then = read(WEIGHT), rows = Object.keys(now).map(k => ({ k, was: then[k], is: now[k] }));
  console.log(rows.map(r => `${r.k}: ${r.was} -> ${r.is} KB`).join('\n'));
  const grew = rows.filter(r => r.was === undefined || r.is > r.was * (1 + GROWTH) + 0.5);
  return grew.length && { title: `Pages that got heavier (${grew.length})`, body: 'KB after brotli, against `tools/maintenance-weight.json`:\n\n' + grew.map(r => `- ${r.k}: ${r.was ?? 'not measured'} to ${r.is} KB`).join('\n') };
}

function ci() {
  const api = p => JSON.parse(execFileSync('gh', ['api', p], { encoding: 'utf8', maxBuffer: 64 << 20 }));
  const repo = 'repos/' + (process.env.GITHUB_REPOSITORY || 'avshalomd/poengkart');
  const runs = api(`${repo}/actions/workflows/test.yml/runs?status=success&per_page=10`).workflow_runs;
  const jobs = {}, steps = {};
  const secs = x => (Date.parse(x.completed_at) - Date.parse(x.started_at)) / 1000;
  for (const r of runs) {
    for (const j of api(`${repo}/actions/runs/${r.id}/jobs?per_page=100`).jobs) {
      if (j.conclusion !== 'success') continue;
      (jobs[j.name] ??= []).push(secs(j));
      for (const s of j.steps) (steps[`${j.name}: ${s.name}`] ??= []).push(secs(s));
    }
  }
  const rank = o => Object.entries(o).map(([k, v]) => [k, median(v)]).sort((a, b) => b[1] - a[1]);
  const [slowest] = rank(jobs);
  if (!slowest) throw new Error('no green test run to measure');
  const min = s => (s / 60).toFixed(1) + ' min';
  console.log(`slowest job: ${slowest[0]}, ${min(slowest[1])} (median of ${runs.length} green runs)`);
  return slowest[1] > CI_MINUTES * 60 && {
    title: `A pull request waits ${min(slowest[1])} for its tests`,
    body: `The median of the last ${runs.length} green runs. The goal is under ${CI_MINUTES} minutes. The slowest steps:\n\n` + rank(steps).slice(0, 6).map(([k, s]) => `- ${k}: ${min(s)}`).join('\n'),
  };
}

/** Every test in Playwright's JSON reports: {name, runs: [passed?], error}. */
function results(files) {
  const all = new Map();
  let none = 0;
  for (const f of files) {
    const report = read(f);
    // a report with no test in it is a run that never started
    if (!report.suites.length) { none++; continue; }
    const walk = (s, above) => {
      const here = s.title && s.title !== s.file ? [...above, s.title] : above;
      for (const spec of s.specs || []) for (const t of spec.tests) {
        const name = `${t.projectName} › ${spec.file}:${spec.line} › ${[...here, spec.title].join(' › ')}`;
        const x = all.get(name) || { name, runs: [], error: '' };
        for (const r of t.results) {
          if (r.status === 'skipped') continue;
          x.runs.push(r.status === 'passed');
          x.error ||= plain(r.error?.message || '');
        }
        all.set(name, x);
      }
      for (const c of s.suites || []) walk(c, here);
    };
    for (const s of report.suites) walk(s, []);
  }
  if (!files.length || none) throw new Error(`${none} of ${files.length} test reports hold no test`);
  return [...all.values()].filter(x => x.runs.length);
}

function fuzz() {
  const all = results(process.argv.slice(3)), bad = all.filter(x => x.runs.includes(false));
  // many seeds meet the same fault: one entry each, by what was found
  const kinds = new Map();
  for (const x of bad) {
    const got = /Received: (.*)/.exec(x.error)?.[1] || x.error.split('\n')[0];
    const key = got.replace(/\d+/g, '#').slice(0, 45);
    kinds.set(key, [...(kinds.get(key) || []), { ...x, got }]);
  }
  console.log(`${all.length} random readers, ${bad.length} found something, ${kinds.size} kinds`);
  return bad.length && {
    title: `The random reader found something (${kinds.size})`,
    body: [...kinds.values()].map(([x, ...more]) => {
      const [project, , seed] = x.name.split(' › ');
      const n = seed.replace('seed ', '');
      return `**${clip(x.got, 300)}**\n\nAlso from ${more.length} other seeds. Replay: \`FUZZ_SEED=${n} FUZZ_RUNS=1 npx playwright test -c playwright.fuzz.config.ts --project=${project}\`\n\n\`\`\`\n${clip(x.error.split('\n\nexpect(')[0], 1500)}\n\`\`\``;
    }).join('\n\n'),
  };
}

function flaky() {
  const all = results(process.argv.slice(3));
  const some = all.filter(x => x.runs.includes(false)).sort((a, b) => b.runs.filter(r => !r).length - a.runs.filter(r => !r).length);
  console.log(`${all.length} tests, ${all.reduce((a, x) => a + x.runs.length, 0)} runs, ${some.length} failed at least once`);
  return some.length && {
    title: `Tests that do not always pass (${some.length})`,
    body: some.map(x => `- \`${x.name}\`: failed ${x.runs.filter(r => !r).length} of ${x.runs.length}${x.runs.includes(true) ? '' : ' (broken, not flaky)'}\n  ${clip(x.error.split('\n').filter(l => l.trim()).slice(0, 4).join(' ').replace(/\s+/g, ' ').replace(/`/g, "'"), 300)}`).join('\n'),
  };
}

const CHECKS = { unused, docs, weight, ci, fuzz, flaky };
const which = process.argv[2];
if (!Object.hasOwn(CHECKS, which)) { console.error(`usage: node tools/maintenance.mjs <${Object.keys(CHECKS).join('|')}>`); process.exit(1); }
const found = CHECKS[which]();
console.log(found ? `\n## ${found.title}\n\n${found.body}` : `${which}: nothing to report`);
if (found && process.env.MAINTENANCE_OUT) {
  mkdirSync(process.env.MAINTENANCE_OUT, { recursive: true });
  writeFileSync(path.join(process.env.MAINTENANCE_OUT, which + '.md'), `## ${found.title}\n\n${found.body}\n`);
}
