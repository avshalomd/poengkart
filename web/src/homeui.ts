/* The one question about where the reader lives: a line of text under the
   average, and the same line in a school's chance box, with the browser's own
   list behind it. No field of its own: it matters only once an average is
   given, and most readers answer it once. The answer is a kommune at the
   finest, stays in this browser, and is in no address, no feedback report and
   no copied list (home.ts has what it does to the chance). */
import { esc } from './helpers';
import { areaFirst, areasOf, homeName, homesOf, okHome, postcodesFor, RULES, standing, WHOLE } from './home';
import { t } from './i18n';
import { S } from './state';
import type { Program, School } from './types';

const KEY = 'pk-home';
export function loadHome() {
  try {
    const v = localStorage.getItem(KEY);
    S.home = okHome(v) ? v : null;
    if (v !== null && !S.home) localStorage.removeItem(KEY);
  } catch (e) {}
}
export function saveHome(v: string) {
  S.home = okHome(v) ? v : null;
  try { if (S.home) localStorage.setItem(KEY, S.home); else localStorage.removeItem(KEY); } catch (e) {}
}
const opt = (v: string, label: string) => `<option value="${esc(v)}"${v === (S.home || '') ? ' selected' : ''}>${esc(label)}</option>`;
/** The question as a line of link text over a native select. `first` is the
    county to list first: the one the reader is looking at. */
export function homeSelect(id: string, first: string): string {
  const split = Object.keys(RULES).sort((a, b) => +(b === first) - +(a === first) || a.localeCompare(b, 'nb'));
  const txt = S.home ? t('homeSet', homeName(S.home)) : t('homeAsk');
  return `<span class="homesel"><span class="lnk" aria-hidden="true">${esc(txt)}</span>` +
    `<select id="${id}" class="home" aria-label="${esc(t('homeAsk'))}">${opt('', t('homeNone'))}` +
    split.map(f => `<optgroup label="${esc(f)}">${homesOf(f).map(k => opt(`${f}/${k}`, k)).join('')}</optgroup>`).join('') +
    `<optgroup label="${esc(t('homeOther'))}">${WHOLE.map(f => opt(f, f)).join('')}</optgroup></select></span>`;
}
/** Who goes first at this school, for the chance box: the line that stands in
    the box (who), and what belongs under «Vis mer» (more). */
export function homeLines(s: School, progs: Program[]): { who: string; more: string } {
  const st = progs.map(p => standing(s, p));
  const area = areasOf(s).join(t('listAnd')), pick = homeSelect('s-home', s.fylke);
  const line = (txt: string) => `<div class="who">${esc(txt)} ${pick}</div>`;
  const first = progs.filter(p => areaFirst(s, p)).length;
  let who = '';
  if (st.includes('county')) who = line(t('homeOutCounty', s.fylke));
  else if (st.includes('area')) {
    const pc = postcodesFor(s);
    who = line(t('homeOutArea', area) + (pc ? ' ' + t('homePostcodes', pc) : ''));
  } else if (!S.home) {
    if (first) who = line(t('homeFirst', area));
  } else if (first) who = line(t('homeIn', area));
  const more = s.fylke === 'Innlandet' ? t('homeInnlandet') : s.fylke === 'Telemark' ? t('homeTelemark')
    : first && first < progs.length ? t('homePart', first, progs.length) : '';
  return { who, more };
}
