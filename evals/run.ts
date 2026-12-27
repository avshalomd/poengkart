/* Puts evals/cases.json to the real model, through the server's own ask().

     npm run eval:radgiver -- [--only D01,R] [--effort medium] [--model claude-…] [--show]

   Each run costs money (a few cents at Haiku's price), so nothing runs it by
   itself. The figures an answer prints must come from what it read: that
   check, and the patterns, need no second model to judge. The answers go to
   evals/results/, for a person to read: a pass is not proof of a good one. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ask, MODEL, type Out } from '../server/chat.ts';
import { type Case, failures } from './run-lib.ts';

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
if (arg('model')) process.env.RADGIVER_MODEL = arg('model');
if (arg('effort')) process.env.RADGIVER_EFFORT = arg('effort');
const only = arg('only')?.split(','), show = process.argv.includes('--show');
const cases: Case[] = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url), 'utf8')).cases
  .filter((c: Case) => !only || only.some(o => c.id.startsWith(o)));

/** What the answer may take its figures from: all but its own words. */
function readBy(messages: any[]): string {
  return JSON.stringify(messages.map(m => m.role === 'assistant' ? m.content.filter((b: any) => b.type !== 'text' && b.type !== 'thinking') : m.content));
}
async function run(c: Case) {
  const context = { lang: 'no' as const, average: null, home: null, wishes: [], ...c.screen };
  let usd = 0, history: any[] = [];
  for (const q of c.before || []) for await (const o of ask({ history, text: q, context, spent: u => { usd += u; } })) {
    if (o.t === 'done') history = [...history, ...o.append];
    else if (o.t === 'error') return { id: c.id, pass: false, fails: [`«${q}» ended with ${JSON.stringify(o)}`], usd, seconds: 0, first: 0, tools: [], ask: c.ask, text: '' };
  }
  const t0 = Date.now(), tools: string[] = [];
  let text = '', first = 0, end: Out | null = null;
  for await (const o of ask({ history, text: c.ask, context, spent: u => { usd += u; } })) {
    if (o.t === 'text') { first ||= Date.now() - t0; text += o.d; }
    else if (o.t === 'step') tools.push(o.name);
    else if (o.t === 'done' || o.t === 'error') end = o;
  }
  const fails = end?.t === 'done' ? failures(c, text, tools, [c.ask, ...(c.before || []), readBy([...history, ...end.append])]) : [`ended with ${JSON.stringify(end)}`];
  return { id: c.id, pass: !fails.length, fails, usd, seconds: (Date.now() - t0) / 1000, first: first / 1000, tools, ask: c.ask, text };
}

const out: Awaited<ReturnType<typeof run>>[] = [], queue = [...cases];
// the first alone: it writes the instructions to the cache the others read
out.push(await run(queue.shift()!));
await Promise.all(Array.from({ length: 4 }, async () => { for (let c; (c = queue.shift());) out.push(await run(c)); }));
out.sort((a, b) => a.id.localeCompare(b.id));
for (const r of out) {
  console.log(`${r.pass ? 'pass' : 'FAIL'}  ${r.id.padEnd(14)} $${r.usd.toFixed(4)} ${r.seconds.toFixed(0).padStart(3)} s  ${r.tools.join(', ')}`);
  for (const f of r.fails) console.log(`      ${f}`);
  if (show) console.log(`\n${r.text}\n`);
}
const sum = out.reduce((a, r) => a + r.usd, 0);
console.log(`\n${out.filter(r => r.pass).length} of ${out.length} passed with ${MODEL()}, effort ${process.env.RADGIVER_EFFORT || 'as set in chat.ts'}. $${sum.toFixed(4)} in all, $${(sum / out.length).toFixed(4)} a question.`);
mkdirSync(new URL('./results/', import.meta.url), { recursive: true });
writeFileSync(new URL(`./results/${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.json`, import.meta.url), JSON.stringify(out, null, 1));
