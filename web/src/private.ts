/* A private school's sheet. It runs its own intake and publishes no
   poenggrense, so the sheet is an info page: where the school is, what it
   offers, how one applies and how applicants are ranked, and the applicant
   counts that were published with a year. Nothing here is a threshold, and
   nothing of it reaches the model, the wish list or the dots' colours. */
import { esc } from './helpers';
import { CATS, t } from './i18n';
import { S } from './state';
import type { PrivFigure, PrivProgramme, School } from './types';

const nb = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
// «2025-26», Udir's form, as the app writes a school year: «2025/26»
const yearLabel = (y: string) => y.replace('-', '/');
const web = (u?: string) => u ? (u.startsWith('http') ? u : 'https://' + u) : '';

/** The programmes the map's lens and the sheet count: Vg1 alone unless the
    later years are on, as for a public school (levelScope). */
export const privProgrammes = (s: School): PrivProgramme[] =>
  (s.priv?.programmes || []).filter(p => S.allLevels || p.level === 'Vg1');

// A Vg1 programme is the utdanningsprogram itself, which the app can name in
// both languages; a Vg2 or Vg3 programområde has Udir's Norwegian name only.
const progLabel = (p: PrivProgramme) =>
  p.level === 'Vg1' && CATS[p.category] ? CATS[p.category][S.lang] : p.name;

/** The tooltip's line under the school's name. */
export function privTipLine(s: School): string {
  const n = new Set(privProgrammes(s).map(p => p.category)).size;
  return t('privTip') + (n ? `<br>${t('privTipProgs', n)}` : '');
}

export function privMetaHtml(s: School): string {
  const meta: string[] = [];
  if (s.url) meta.push(`<a href="${esc(web(s.url))}" target="_blank" rel="noopener">${t('website')} ↗</a>`);
  if (s.address) meta.push(`<span>${esc(s.address)}</span>`);
  if (s.fylke) meta.push(`<span>${esc(s.fylke)}</span>`);
  meta.push(`<span class="round priv">${t('privChip')}</span>`);
  return meta.join('');
}

function applyHtml(s: School): string {
  const p = s.priv!, rows: [string, string][] = [];
  if (p.ranking) rows.push([t('privRankLabel'), t('privRank', p.ranking)]);
  if (p.channel) rows.push([t('privChannelLabel'), t('privChannel', p.channel)]);
  if (p.deadline) {
    const [m, d] = p.deadline.split('-').map(Number);
    rows.push([t('privDeadlineLabel'), p.rolling ? t('privRolling', t('privDate', d, m)) : t('privDate', d, m)]);
  }
  const f = p.fee;
  if (f) rows.push([t('privFeeLabel'), f.none ? t('privFeeNone') :
    t('privFee', f.min === f.max ? nb(f.min!) : `${nb(f.min!)}–${nb(f.max!)}`, f.per, f.months, f.year, f.extra)]);
  const span = (lo: number, hi: number) => lo === hi ? nb(lo) : `${nb(lo)}–${nb(hi)}`;
  const b = p.board;
  if (b) rows.push([t('privBoardLabel'), t('privBoard', span(b.min, b.max), b.per, b.year, b.from, b.meals ? nb(b.meals) : null)]);
  const prices = f?.source || b?.source;
  return `<section class="pv-card"><h3>${t('privApplyH')}</h3>` +
    (rows.length ? `<dl class="pv-dl">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : '') +
    (p.rules_url ? `<p class="pv-link"><a href="${esc(p.rules_url)}" target="_blank" rel="noopener">${t('privRules')} ↗</a></p>` : '') +
    (prices ? `<p class="pv-link"><a href="${esc(prices)}" target="_blank" rel="noopener">${t('privFeeSrc')} ↗</a></p>` : '') +
    `</section>`;
}

function offerHtml(s: School): string {
  const p = s.priv!, all = p.programmes || [], shown = privProgrammes(s);
  const head = `<section class="pv-card"><h3>${t('privOfferH', yearLabel(p.pupil_year))}</h3>`;
  if (!all.length) return head + `<p class="pv-none">${t('privNoPupils', yearLabel(p.pupil_year))}</p></section>`;
  const total = all.reduce((n, x) => n + x.pupils, 0);
  // Two Vg1 codes of one utdanningsprogram (a Steiner school's humanistfag and
  // realfag) are one row, since the row is named by the programme.
  const merged: PrivProgramme[] = [];
  for (const x of shown) {
    const twin = x.level === 'Vg1' && merged.find(m => m.level === 'Vg1' && m.category === x.category);
    if (twin) twin.pupils += x.pupils; else merged.push({ ...x });
  }
  merged.sort((a, b) => a.level.localeCompare(b.level) || b.pupils - a.pupils);
  // With the later years off the rows are Vg1 alone, and say so: they do not
  // add up to the school's total under them.
  const rows = merged.map(x =>
    `<tr><th scope="row">${esc(progLabel(x))}${S.allLevels ? ` <span class="pv-lvl">${x.level}</span>` : ''}</th>` +
    `<td>${t(S.allLevels ? 'privPupils' : 'privPupilsVg1', nb(x.pupils))}</td></tr>`).join('');
  return head +
    (rows ? `<table class="pv-table">${rows}</table>` : '') +
    `<p class="pv-sum">${t('privTotal', nb(total))}</p>` +
    `<p class="pv-src">${t('privPupilSrc', +p.pupil_year.slice(0, 4))}</p></section>`;
}

function figuresHtml(s: School): string {
  const figs = s.priv!.figures || [];
  // no card where nothing was published: 74 of the 87 sheets ended on a
  // sentence saying so, and a reader can do nothing with it
  if (!figs.length) return '';
  const head = `<section class="pv-card"><h3>${t('privFigH')}</h3>`;
  const scope = (f: PrivFigure) => f.scope === 'vg1' ? 'Vg1' :
    f.category && CATS[f.category] ? CATS[f.category][S.lang] : f.programme || '';
  let last = '';
  const rows = figs.map(f => {
    const yr = f.year === last ? '' : f.year;
    last = f.year;
    return `<tr${yr ? ' class="pv-first"' : ''}><th scope="row">${esc(yr)}</th><td class="pv-scope">${esc(scope(f))}</td>` +
      `<td class="pv-n"><span>${t('privApplicants', nb(f.applicants), f.places ? nb(f.places) : null)}</span>` +
      `<a href="${esc(f.source)}" target="_blank" rel="noopener">${esc(f.source_name)} ↗</a></td></tr>`;
  }).join('');
  return head + `<table class="pv-table pv-figs">${rows}</table>` +
    `<p class="pv-src">${t('privFigNote')}</p></section>`;
}

// Someone who knows a public school's sheet looks for the threshold, the chart
// and the chance here: the sheet opens by saying they are absent, and why.
const noteHtml = (): string =>
  `<div class="pv-note" role="note"><span class="sign" aria-hidden="true">i</span>` +
  `<p><b>${t('privNoteH')}</b> ${t('privNote')}</p></div>`;

export const privateHtml = (s: School): string => noteHtml() + applyHtml(s) + offerHtml(s) + figuresHtml(s);
