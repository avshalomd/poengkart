/* What is written about the figures and the forecast, for the counsellor who
   asks how it works or how far to trust it: the technical report (/report)
   and the plainer docs/model.md, cut into passages of a screen or less. A
   search by words finds the right ones, as in rules.ts; the whole report
   would cost 40,000 tokens to read. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Passage { from: string; head: string; text: string; words: string[]; title: string[] }
const LONG = 1800, KEPT = 3;
const DOCS = [['technical report', 'technical-report.md'], ['about the forecast', 'model.md']];
const STOP = new Set('the a an of and or in on for to is are was how what why which does do with by from at it its as be that this than model forecast forecasts poengkart report'.split(' '));
const words = (s: string) => (s.toLowerCase().match(/[a-zæøå]{3,}|\d{4}/g) || []).map(w => w.replace(/(ies|ing|ed|es|s|e|y)$/, '')).filter(w => w.length > 2);

/** A document by its headings, and a long section by its paragraphs. */
export function passages(from: string, md: string): Passage[] {
  const out: Passage[] = [];
  let above = '';
  for (const part of md.split(/^(?=#{2,4} )/m).slice(1)) {
    const [, level, title] = /^(#+) (.*)/.exec(part)!, body = part.slice(part.indexOf('\n') + 1).trim();
    if (level === '##') above = title;
    if (/^(References|Appendix D|Reproducibility|Files)/.test(above) || !body) continue;
    const head = level === '##' ? title : `${above}: ${title}`;
    let text = '';
    const put = () => { if (text.trim()) out.push({ from, head, text: text.trim(), words: words(text), title: words(head) }); text = ''; };
    for (const p of body.split(/\n\s*\n/)) {
      if (text && text.length + p.length > LONG) put();
      text += `${p.replace(/(?<!\|)\n(?!\s*[|-])/g, ' ')}\n\n`;
    }
    put();
  }
  return out;
}
let kept: Passage[] | null = null;
export const loadReport = (dir = join(process.cwd(), 'docs')) => kept ??= DOCS.flatMap(([name, file]) => passages(name, readFileSync(join(dir, file), 'utf8')));

/** What every answer needs, whatever it was asked with: what the forecast is, and how good. */
const BASIS = ['The question', 'Abstract'];
/** What came of the chances: «0–10%: 5.3%; …», from the table in docs/model.md. */
const outcomes = (all: Passage[]) => /\| predicted \| observed \|[^]*?\n\n|\| predicted \| observed \|[^]*$/.exec(all.find(p => p.text.includes('| predicted | observed |'))?.text || '')?.[0]
  .split('\n').map(l => /^\| (\d+–\d+%) \| ([\d.]+%)/.exec(l)).filter(m => !!m).map(m => `${m[1]}: ${m[2]}`).join('; ');
/** The passages that answer a question best, in the report's own words. */
export function findReport(query: string) {
  const every = loadReport(), all = every.filter(p => !BASIS.includes(p.head)), want = [...new Set(words(query))].filter(w => !STOP.has(w));
  const has = (list: string[], w: string) => list.filter(x => x.startsWith(w) || (x.length > 4 && w.startsWith(x))).length;
  const weight = want.map(w => Math.log(1 + all.length / (1 + all.filter(p => has(p.words, w) || has(p.title, w)).length)));
  const best = all.map(p => ({ p, score: want.reduce((sum, w, i) => {
    const n = has(p.words, w);
    return sum + weight[i] * ((has(p.title, w) ? 2 : 0) + (n ? 1 + Math.log(n) / 3 : 0));
  }, 0) })).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, KEPT);
  return {
    link: '/report',
    how_the_chances_did: { chance_given_and_share_who_got_a_place_2025_2026: outcomes(every), say: 'Asked how far to trust a chance, answer with two or three of these pairs, exactly as they stand, then what is least sure. The 80% interval is about thresholds, not about chances.' },
    in_short: BASIS.map(h => every.find(p => p.head === h)?.text).join('\n\n'), passages: best.map(({ p }) => ({ from: p.from, section: p.head, text: p.text.slice(0, LONG * 1.5) })),
    ...(best.length ? {} : { sections: [...new Set(all.map(p => p.head))].slice(0, 60), note: 'Nothing matched. Ask with words from one of these.' }),
  };
}
