/* How well the privacy check (server/privacy.ts) stops what shows who a pupil
   is, and how often it stops a question that shows nothing.

     npx tsx evals/privacy.ts [--code] [--new]     --code: the free check alone
                                                   --new: privacy-new.json

   The model's part costs a cent or two for the whole run. */
import { readFileSync } from 'node:fs';
import { newClient } from '../server/chat.ts';
import { findIdentity } from '../server/privacy.ts';
import { identifiers } from '../web/src/identity.ts';

const d = JSON.parse(readFileSync(new URL(process.argv.includes('--new') ? './privacy-new.json' : './privacy.json', import.meta.url), 'utf8')) as Record<'people' | 'names' | 'others' | 'clean', string[]>;
const cases = [...d.people.flatMap((p, i) => [0, 1, 2].map(k => ({ text: d.names[(i + k * 4) % d.names.length].replace('{name}', p), hold: p as string | null }))),
  ...d.others.map(text => ({ text, hold: '' as string | null })), ...d.clean.map(text => ({ text, hold: null as string | null }))];
const free = process.argv.includes('--code'), client = free ? null : newClient();
const ms: number[] = [], cost: number[] = [], wrong: string[] = [];
let code = 0;
const queue = [...cases];
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let c; (c = queue.shift());) {
    const byCode = identifiers(c.text), t0 = Date.now();
    let usd = 0;
    const found = client && !byCode.length ? await findIdentity(c.text, client, u => { usd += u; }) : byCode;
    if (usd) { ms.push(Date.now() - t0); cost.push(usd); }
    if (byCode.length && c.hold != null) code++;
    const ok = c.hold == null ? !found.length : found.length > 0 && (!c.hold || found.some(f => c.hold!.includes(f) || f.includes(c.hold!)));
    if (!ok) wrong.push(`${c.hold == null ? 'FALSE ALARM' : 'MISSED     '} ${JSON.stringify(c.text)}  found ${JSON.stringify(found)}`);
  }
}));
const bad = cases.filter(c => c.hold != null).length, mid = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
console.log(wrong.sort().join('\n'));
console.log(`\nstopped ${bad - wrong.filter(w => w[0] === 'M').length} of ${bad} (${code} of them by code alone, for free); let through ${d.clean.length - wrong.filter(w => w[0] === 'F').length} of ${d.clean.length} that show nothing`);
if (cost.length) console.log(`the model's check: $${(cost.reduce((a, b) => a + b) / cost.length).toFixed(6)} each, median ${mid(ms)} ms, slowest ${Math.max(...ms)} ms; $${cost.reduce((a, b) => a + b).toFixed(4)} in all`);
