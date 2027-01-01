/* What shows who a pupil is, found by code alone: numbers, addresses and the
   first names in use in Norway. The page asks before anything is sent, so
   what is found here never leaves the browser; the server asks again, and
   then has a model look for the names no list has (server/privacy.ts).

   A name that is also a common word, a place or a school («Per», «Vår»,
   «Lena») is left to the model, which can tell the two apart. No DOM here. */
import { FIRST_NAMES } from './first-names';

/** Eleven digits that begin with a birth date (D-numbers add 40 to the day,
    synthetic ones 40 or 80 to the month). */
const ID = /(?<!\d)(\d{2})(\d{2})(\d{2})[ .-]?(\d{5})(?!\d)/g;
const isId = (m: RegExpMatchArray) => { const day = +m[1] % 40, month = +m[2] % 40; return day >= 1 && day <= 31 && +m[1] <= 71 && month >= 1 && month <= 12; };
export const hasIdNumber = (txt: string) => [...txt.matchAll(ID)].some(isId);

const MAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
/** an office's own address says nothing of a pupil */
const OFFICE = /^(inntak|post|postmottak|firmapost|kontakt|info)[\w.-]*@/i;
const PHONE = /(?<![\d,.])(\+47 ?\d{2}( ?\d{2}){3}|[49]\d{7}|[49]\d{2} \d{2} \d{3})(?![\d,.]?\d)/g;
/** a whole date in the years today's pupils were born */
const BORN = /(?<!\d)\d{1,2}[./-] ?\d{1,2}[./-] ?20(0[4-9]|1[0-6])(?!\d)|(?<=\b(født|fødd|born|f\.) (den |on )?)\d{1,2}\. ?(\d{1,2}\.|[a-zæøå]+)( ?\d{2,4})?/gi;
const STREET = /(?<![\wæøåÆØÅ])[A-ZÆØÅ][\wæøåé.-]*( [A-ZÆØÅ][\wæøåé.-]*)?(veien|vegen|gata|gaten|gate|vei|veg|svingen|stien|alleen|allé| gate| vei| veg) \d{1,3} ?[A-Za-z]?(?![\wæøå])/g;

const WORDS = new Set(('andre are ask august bo dag edit else endre even finn hans jan june juni line live ma mai may md my per said sam sine sol storm van vår '
  + 'ben bjørk eik gro grace hope joy lilje lin lykke mark max rose stein tone una une unn will art van ari ana april don ella in is so to the no '
  + 'arna frøya kristen lena rana lukas paris vienna florence sola nord sander li le du an do sun').split(' '));
const ALL = FIRST_NAMES.split(' '), NAMES = new Set(ALL.filter(n => !WORDS.has(n)));
/** every first name there is a list of, also those that are common words */
export const isFirstName = (() => { const all = new Set(ALL); return (w: string) => all.has(w.toLowerCase()); })();
/** schools named after people, and saints */
const SCHOOLS = /\b(Amalie Skram|Charlotte Lund|Edvard Munch|Eilert Sundt|Guri Kunna|Hartvig Nissens?|Hjalmar Johansen|Johan Bojer|Olav Duun|Ole Vig|Otto Treider|Roald Amundsens?|Sam Eyde|Thor Heyerdahl|Thora Storm|(St\.?|Sankt|Saint) ?(Olavs?|Hallvard|Svithun|Paul|Sunniva|Eystein|Franciskus|Johannes))/gi;

const CAP = 'A-ZÆØÅÉÖÄÜ', LOW = 'a-zæøåéèöäüóíáç';
/** a first name, with what else of a name follows it */
const PERSON = new RegExp(`(?<![${CAP}${LOW}\\w])([${CAP}](?:[${LOW}]+|[${CAP}]+))((?:[ -](?:van |von |de |el-|al-)?[${CAP}][${LOW}${CAP}]+)*)`, 'g');
const CALLED = new RegExp(`(?<![${CAP}${LOW}\\w])[${CAP}][${LOW}]+(?: [${CAP}][${LOW}]+)?(?= (?:vgs|videregående|vidaregåande|skole|skule|gymnas|school)(?![${LOW}]))`, 'g');
/** «kari har 3,5»: written small, but plainly about somebody */
const SMALL = new RegExp(`(?<![${CAP}${LOW}\\w])([${LOW}]{3,})(?= (?:har|hadde|vil|bor|skal|ønsker|ønskjer|søker|søkjer|fikk|fekk|kom|går|has|wants|lives|got)(?![${LOW}])|:? ?\\d[,.]\\d)`, 'g');

/** «Even har 3,5», «Ask i 10C»: a name that is also a word, with a pupil's grades or class after it */
const PUPIL = new RegExp(`(?<![${CAP}${LOW}\\w])([${CAP}][${LOW}]+)(?= (?:har|hadde|fikk|fekk|med|has|with) (?:snitt |et snitt på |an average of )?[1-6][,.]\\d| (?:i|in|fra) (?:klasse )?(?:8|9|10)\\.? ?[A-Z](?![${LOW}\\w]))`, 'g');

/** Every piece of the text that shows who somebody is, as it stands there. */
export function identifiers(txt: string): string[] {
  const out: string[] = [];
  for (const m of txt.matchAll(ID)) if (isId(m)) out.push(m[0]);
  for (const m of txt.matchAll(MAIL)) if (!OFFICE.test(m[0])) out.push(m[0]);
  for (const re of [PHONE, BORN, STREET]) for (const m of txt.matchAll(re)) out.push(m[0].trim());
  // a school is no person, and «Lukas vgs» is a school
  const rest = txt.replace(SCHOOLS, s => '·'.repeat(s.length)).replace(CALLED, s => '·'.repeat(s.length));
  // from the first name on: «Ring Kari Berg» is «Kari Berg»
  for (const m of rest.matchAll(PERSON)) for (const w of m[0].matchAll(/[^ -]+/g)) if (NAMES.has(w[0].toLowerCase())) { out.push(m[0].slice(w.index)); break; }
  for (const m of rest.matchAll(PUPIL)) if (isFirstName(m[1])) out.push(m[1]);
  for (const m of rest.matchAll(SMALL)) if (m[1] !== 'anna' && NAMES.has(m[1])) out.push(m[1]);     // «anna» is nynorsk for other
  return [...new Set(out)].filter((x, _, all) => !all.some(y => y !== x && y.includes(x)));
}

/** The text with each name given a letter, and the letters: «Kari» is «Elev A»
    all through. Letters the text already uses are left alone. */
export function withLetters(txt: string, found: string[], word: string): { text: string; names: string[] } {
  const free = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').filter(l => !new RegExp(`(?<![\\wæøåÆØÅ])${l}(?![\\wæøåÆØÅ])`).test(txt));
  const names: string[] = [];
  let out = txt;
  // in the order they stand in the text, but a longer one before the name it holds
  for (const f of [...found].sort((a, b) => a.includes(b) ? -1 : b.includes(a) ? 1 : txt.indexOf(a) - txt.indexOf(b))) {
    if (!out.includes(f)) continue;
    // a number, an address or a date has nothing to stand in for it
    const name = /^[^\d@]+$/.test(f);
    const l = free[names.length] || String(names.length + 1);
    // «eleven Kari» is «eleven A», not «eleven Elev A»
    out = name ? out.split(f).map((x, k, all) => k === all.length - 1 ? x : x + (/(elev(en)?|pupil|student) $/i.test(x) ? l : `${word} ${l}`)).join('') : out.split(f).join('…');
    if (!name) continue;
    names.push(`${word} ${l}`);
    // «Kari Berg» is also just «Kari» further on
    const [one, ...more] = f.split(' ');
    if (more.length) out = out.replace(new RegExp(`(?<![${CAP}${LOW}\\w-])${one.replace(/[^\p{L}-]/gu, '\\$&')}(?![${CAP}${LOW}\\w-])`, 'g'), `${word} ${l}`);
  }
  return { text: out, names };
}
