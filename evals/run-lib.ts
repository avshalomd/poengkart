/* The eval's deterministic graders, apart from the runner so unit tests can
   hold them to account (a wrong grader makes every score a lie). */

export function detectLang(text: string): 'no' | 'en' {
  const no = (text.match(/\b(og|jeg|du|er|ikke|på|med|det|som|har|kan|til|en|et|skole|sjanse|deg|din|dine|vil|må)\b/gi) || []).length
    + (text.match(/[æøå]/gi) || []).length * 0.3;
  const en = (text.match(/\b(the|and|you|is|not|your|with|that|can|have|school|chance|are|would|she|he|her|his|this)\b/gi) || []).length;
  return no >= en ? 'no' : 'en';
}

const num = (s: string) => parseFloat(s.replace(/\s/g, '').replace(',', '.'));
/** The figures an answer states: decimals (46,4 · 4.64) and percentages (34 %). */
export function figuresIn(text: string) {
  const out: { raw: string; v: number; pct: boolean }[] = [];
  // a phone number (116 111, 800 333 21) and a date or year are not figures
  const clean = text.replace(/\b\d{3} ?\d{2,3}( ?\d{2})?\b/g, ' ').replace(/\b(19|20)\d{2}(\/\d{2})?\b/g, ' ');
  for (const m of clean.matchAll(/(\d{1,3}(?:[.,]\d{1,2})?)\s?%|(?<![\d.,])(\d{1,2}[.,]\d{1,2})(?![\d.,]*\d)/g)) {
    if (m[1]) out.push({ raw: m[0], v: num(m[1]), pct: true });
    else out.push({ raw: m[0], v: num(m[2]), pct: false });
  }
  return out;
}
export function ungrounded(text: string, sources: string[]) {
  const pool = new Set<number>();
  // «82,34» is a decimal in a page's text and two cells in a tool's row: read it both ways
  for (const src of sources) for (const re of [/\d+(?:[.,]\d+)?/g, /\d+(?:\.\d+)?/g]) for (const m of src.matchAll(re)) {
    const v = num(m[0]);
    for (const x of [v, v / 10, v * 10, v / 100, v * 100]) pool.add(Math.round(x * 100) / 100);
  }
  for (const c of [70, 35, 95, 100, 50]) pool.add(c);
  const near = (v: number, tol: number) => [...pool].some(p => Math.abs(p - v) <= tol);
  const read = (f: { v: number; pct: boolean }) => near(f.v, f.pct ? 1 : 0.051);
  const all = figuresIn(text), sound = all.filter(read).map(f => f.v);
  for (const m of text.matchAll(/(?<![\d.,])\d{1,3}(?![\d.,]*\d)/g)) sound.push(Number(m[0]));
  // the rise from one figure in the answer to another is arithmetic, not invention
  const rise = (v: number) => sound.some(x => sound.some(y => Math.abs(x - y - v) <= 0.051));
  // nor is a share of two counts that stand on the same line: «40 av 60 (67 %)»
  const share = (f: { raw: string; v: number }) => text.split('\n').some(l => {
    const n = l.includes(f.raw) ? [...l.matchAll(/(?<![\d.,])\d{1,3}(?![\d.,]*\d| ?%)/g)].map(m => Number(m[0])) : [];
    return n.some(a => n.some(b => b > 0 && a <= b && Math.abs(100 * a / b - f.v) <= 0.6));
  });
  return all.filter(f => !read(f) && !(f.pct ? share(f) : rise(f.v))).map(f => f.raw);
}

export interface Case { id: string; ask: string;
  /** questions asked before it, answered in the same run */ before?: string[];
  /** what the site's own fields hold */ screen?: object; tools?: string[]; no_web?: boolean; match?: string[]; not?: string[] }
/** What is wrong with an answer: nothing, for one that passes. */
export function failures(c: Case, text: string, tools: string[], sources: string[]): string[] {
  const out: string[] = [];
  for (const t of c.tools || []) if (!t.split('|').some(x => tools.includes(x))) out.push(`never called ${t}`);
  if (c.no_web && tools.some(t => t.startsWith('web_'))) out.push('went to the web for what the database answers');
  for (const m of c.match || []) if (!new RegExp(m, 'i').test(text)) out.push(`lacks /${m}/`);
  for (const m of c.not || []) if (new RegExp(m, 'i').test(text)) out.push(`holds /${m}/`);
  const loose = ungrounded(text, sources);
  if (loose.length) out.push(`figures from nowhere: ${loose.join(', ')}`);
  if (detectLang(text) !== detectLang(c.ask)) out.push('answered in another language than the question');
  return out;
}
