/* What the page and the server behind the rådgiver view must agree on: the
   sites the chat may read and link to, and what one event of an answer means.
   No DOM here; the server imports this file. */

/** The official sources: the page prints links to no others (chatmd.ts), and
    the model opens pages on these alone (server/chat.ts). Subdomains count. */
export const OFFICIAL = [
  // the national ones: application, programmes, rules, figures, careers
  'vigo.no', 'vilbli.no', 'udir.no', 'lovdata.no', 'regjeringen.no', 'utdanning.no', 'karriereveiledning.no', 'hkdir.no',
  'samordnaopptak.no', 'ssb.no', 'ung.no', 'statped.no', 'statsforvalteren.no',
  // the counties, and where they keep their admission pages
  'afk.no', 'agderfk.no', 'bfk.no', 'ffk.no', 'innlandetfylke.no', 'mrfylke.no', 'nfk.no', 'ofk.no', 'oslo.kommune.no', 'osloskolen.no',
  'rogfk.no', 'telemarkfylke.no', 'tromsfylke.no', 'trondelagfylke.no', 'vestfoldfylke.no', 'vestlandfylke.no', 'vgs.no',
];
export const isOfficial = (host: string) => { const h = host.toLowerCase(); return OFFICIAL.some(d => h === d || h.endsWith('.' + d)); };

/** The day the terms (radgiver-text.ts) last changed in what they allow. Whoever
    accepted older ones is asked again before the next question. */
export const TERMS = '2026-12-27';

/** Longest message one can write, in characters: room for a class of 40 with
    their wishes. */
export const MAX_TEXT = 12_000;

/** What the model did on the way to an answer: a tool, and what it was asked. */
export interface Step { n: string; w?: string; ok?: boolean }
/** A chart in an answer: names or numbers along one axis, one measure along the
    other. A missing value is null. `mark` is a line across, such as a pupil's points. */
export interface Chart { kind: 'line' | 'bar' | 'scatter'; title: string; y: string; x?: string;
  series: { name: string; points: [x: number | string, y: number | null, name?: string][] }[]; mark?: { at: number; name: string } }
/** A question and what came of it, as the page draws it and the server keeps it. */
export interface Turn { ask: string; text: string; steps: Step[]; charts?: Chart[]; wishes?: number; error?: string; done?: boolean }
/** A conversation in the list. `q` is how it began, for the search. */
export interface TalkInfo { id: string; title: string; q: string; at: string }

/** Take in one event of the stream; the page and the server both do. */
export function take(t: Turn, e: any) {
  const last = t.steps[t.steps.length - 1];
  if (e.t === 'text') { t.text += e.d; for (const s of t.steps) s.ok = true; }
  else if (e.t === 'step') t.steps.push({ n: e.name });
  else if (e.t === 'what' && last) last.w = e.d;
  else if (e.t === 'ran') for (const s of t.steps) s.ok = true;
  else if (e.t === 'action') { if (e.action.type === 'chart') (t.charts ||= []).push(e.action.chart); else t.wishes = e.action.wishes.length; }
  else if (e.t === 'error') t.error = e.code;
  else if (e.t === 'done') t.done = true;
}
/** A name made of the question's own first words, until there is a better one. */
export function firstWords(text: string): string {
  const s = text.replace(/\s+/g, ' ').trim();
  return s.length <= 48 ? s : s.slice(0, 48).replace(/\s\S*$/, '') + ' …';
}
