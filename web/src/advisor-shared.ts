/* What the page and the server behind the rådgiver view must agree on: the
   sites the chat may read and link to, and the check that keeps national
   identity numbers out of it. No DOM here; the server imports this file. */

/** The official sources: search and fetch are limited to these on the server
    (server/chat.ts), and the page prints links to no others (radgiver.ts).
    Subdomains count. */
export const OFFICIAL = [
  // the national ones: application, programmes, rules, figures, careers
  'vigo.no', 'vilbli.no', 'udir.no', 'lovdata.no', 'regjeringen.no', 'utdanning.no', 'karriereveiledning.no', 'hkdir.no',
  'samordnaopptak.no', 'ssb.no', 'ung.no', 'statped.no', 'statsforvalteren.no',
  // the counties, and where they keep their admission pages
  'afk.no', 'agderfk.no', 'bfk.no', 'ffk.no', 'innlandetfylke.no', 'mrfylke.no', 'nfk.no', 'ofk.no', 'oslo.kommune.no', 'osloskolen.no',
  'rogfk.no', 'telemarkfylke.no', 'tromsfylke.no', 'trondelagfylke.no', 'vestfoldfylke.no', 'vestlandfylke.no', 'vgs.no',
];
export const isOfficial = (host: string) => { const h = host.toLowerCase(); return OFFICIAL.some(d => h === d || h.endsWith('.' + d)); };

/** Eleven digits that begin with a birth date (D-numbers add 40 to the day,
    synthetic ones 40 or 80 to the month): stopped before the text is sent, on
    the page and again on the server. */
export function hasIdNumber(txt: string): boolean {
  for (const m of txt.matchAll(/(?<!\d)(\d{2})(\d{2})(\d{2})[ .-]?(\d{5})(?!\d)/g)) {
    const day = +m[1] % 40, month = +m[2] % 40;
    if (day >= 1 && day <= 31 && +m[1] <= 71 && month >= 1 && month <= 12) return true;
  }
  return false;
}

/** Longest message one can write, in characters: room for a class of 40 with
    their wishes. */
export const MAX_TEXT = 12_000;
