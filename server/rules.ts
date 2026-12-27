/* The admission rules themselves (data/regelverk.json, built by
   tools/regelverk.py from Lovdata's free archives): the chapters on admission
   in opplæringslova and opplæringsforskrifta, the general rules on appeals,
   and each county's own regulation. Looking a rule up here costs nothing but
   the tokens of the text, where a web search cost more than the whole answer,
   and Lovdata's own pages do not open for the model. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { slug } from '../web/src/helpers.ts';

type Section = [n: string, title: string, text: string];
interface Law { law: string; fylke?: string; ref: string; from: string; changed?: string; sections: Section[] }

let kept: { fetched: string; laws: Law[] } | null = null;
export function loadRules(dir = join(process.cwd(), 'data')) {
  return kept ??= JSON.parse(readFileSync(join(dir, 'regelverk.json'), 'utf8')) as NonNullable<typeof kept>;
}

/* The texts are in bokmål and nynorsk, the question in either: the words that
   matter here in one spelling. */
const SAME: [RegExp, string][] = [
  [/vidareg/g, 'videreg'], [/skul/g, 'skol'], [/sokj/g, 'sok'], [/omval(?!g)/g, 'omvalg'], [/fravaer|fraver/g, 'fravaer'], [/grunngi(v|r)/g, 'begrunn'],
  [/heim/g, 'hjem'], [/anke/g, 'klage'], [/venteliste/g, 'ventelist'], [/framand/g, 'fremmed'], [/^nekt.*/, 'avslag'],
  [/^mangl.*/, 'mangl'], [/^flytt.*/, 'flytt'],
];
const STOP = new Set(['og', 'i', 'til', 'for', 'av', 'om', 'pa', 'med', 'ved', 'den', 'det', 'de', 'som', 'er', 'en', 'et', 'ein', 'eit', 'kan', 'skal', 'hva', 'regler', 'regel', 'reglar', 'inntak', 'videregaende', 'opplaering', 'elev', 'elever', 'soker', 'sokere', 'sok', 'soke', 'skoleplass', 'plass', 'vg1']);
const tokens = (s: string) => slug(s).split('-').map(w => SAME.reduce((x, [re, to]) => x.replace(re, to), w)).filter(w => w.length > 1);
const stem = (w: string) => w.length > 5 ? w.replace(/(ane|ene|er|ar|en|et|a|e|s)$/, '') : w;
/** «søknadsfrist» finds «fristar», and «frist» finds «fristen». */
const hit = (q: string, w: string) => w.startsWith(q) || (q.length > 5 && w.length > 4 && q.endsWith(stem(w)));

/** The chapters that are about admission itself come before those on grades and appeals in general. */
const admission = (law: string, n: string) => (law === 'Opplæringsforskrifta' && n.startsWith('4-')) || (law === 'Opplæringslova' && n.startsWith('5-'));

const MAX_SECTIONS = 5, MAX_CHARS = 9000;

/** The paragraphs that answer a query best: national law, and the county's own
    regulation when a county is named. */
export function findRules(query: string, fylke?: string) {
  const { laws, fetched } = loadRules();
  const pool = laws.filter(l => !l.fylke || l.fylke === fylke);
  const at = [...query.matchAll(/§+ ?(\d+(?:-\d+)?)/g)].map(m => m[1]);
  const words = [...new Set(tokens(query.replace(/§+ ?\d+(-\d+)?/g, '')).filter(w => !STOP.has(w)).map(stem))];
  const all = pool.flatMap(l => l.sections.map(([n, title, text]) => ({ l, n, title, text, head: tokens(title), body: tokens(text) })));
  const weight = words.map(w => Math.log(1 + all.length / (1 + all.filter(s => s.body.some(x => hit(w, x)) || s.head.some(x => hit(w, x))).length)));
  const scored = all.map(s => ({ ...s, score: words.reduce((sum, w, i) => {
    const h = s.head.some(x => hit(w, x)), b = s.body.filter(x => hit(w, x)).length;
    return sum + weight[i] * ((h ? 3 : 0) + (b ? 1 + Math.log(b) / 3 : 0));
  }, 0) * (s.l.fylke ? 1.2 : admission(s.l.law, s.n) ? 1.5 : 1) + (at.includes(s.n) ? 50 : 0) })).filter(s => s.score > 0).sort((a, b) => b.score - a.score);
  const best: typeof scored = [], rest: typeof scored = [];
  let chars = 0;
  for (const s of scored) {
    // each side has its say: a county's many small paragraphs do not crowd the law out
    const side = best.filter(x => !!x.l.fylke === !!s.l.fylke).length;
    if (best.length < MAX_SECTIONS && side < (fylke ? 3 : MAX_SECTIONS) && s.score > scored[0].score * 0.25 && (!best.length || chars + s.text.length < MAX_CHARS)) { best.push(s); chars += s.text.length; }
    else if (rest.length < 10) rest.push(s);
  }
  const today = new Date().toISOString().slice(0, 10);
  const short = (s: typeof scored[number]) => `${s.l.law} § ${s.n} ${s.title}`.trim();
  return {
    paragraphs: best.map(s => ({ source: short(s), text: s.text, link: `https://lovdata.no/${s.l.ref}/%C2%A7${s.n}`, ...(s.l.from > today ? { in_force_from: s.l.from } : {}), changed: s.l.changed })),
    also: rest.map(short),
    checked_with_lovdata: fetched,
    ...(best.length ? {} : { note: 'Nothing matched. Try other Norwegian words, or say which paragraph.' }),
  };
}
