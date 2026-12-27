/* The charts in an answer (docs/ui-rules.md for the colours). Lines and dots
   are SVG at the width there is, so the text keeps its size on a phone; bars
   are HTML, because names of schools have to wrap. A chart is a string, as
   the rest of the answer is: it is drawn again while the words arrive. */
import type { Chart } from './advisor-shared';
import { esc } from './helpers';
import { tx } from './radgiver-text';
import { S } from './state';

const loc = () => S.lang === 'en' ? 'en-GB' : 'nb-NO';
/** 41,3 and 3,85: one decimal is what a poenggrense has, two an average. */
export const figure = (v: number | null) => v === null ? '–' : v.toLocaleString(loc(), { maximumFractionDigits: Math.abs(v) < 10 ? 2 : 1 });
const name = (x: number | string) => typeof x === 'number' && !Number.isInteger(x) ? figure(x) : String(x);
const percent = (c: Chart) => /%|prosent|percent|sjanse|chance/i.test(c.y);

/** Round steps over a range: 0, 10, 20 or 38, 40, 42. */
export function ticks(lo: number, hi: number, n = 5): number[] {
  const raw = (hi - lo) / n || 1, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map(m => m * p).find(s => s >= raw * 0.99)!;
  const out: number[] = [];
  for (let v = Math.floor(lo / step + 1e-9) * step; ; v += step) { out.push(+v.toFixed(6)); if (v >= hi - 1e-9) return out; }
}
const values = (c: Chart) => [...c.series.flatMap(s => s.points.map(p => p[1])), c.mark?.at ?? null].filter((v): v is number => v !== null);

function legend(c: Chart): string {
  const of = c.series.length < 2 ? [] : c.series.map((s, i) => `<li><i class="c${i}"></i>${esc(s.name)}</li>`);
  if (c.mark) of.push(`<li class="marked"><i></i>${esc(`${c.mark.name}: ${figure(c.mark.at)}`)}</li>`);
  return of.length ? `<ul class="key">${of.join('')}</ul>` : '';
}
function tableOf(c: Chart): string {
  const xs = [...new Set(c.series.flatMap(s => s.points.map(p => p[0])))];
  if (c.kind === 'line') xs.sort((a, b) => +a - +b);
  const rows = c.kind === 'scatter' ? c.series[0].points.map(p => [p[2] || '', figure(p[0] as number), figure(p[1])])
    : xs.map(x => [name(x), ...c.series.map(s => figure(s.points.find(p => p[0] === x)?.[1] ?? null))]);
  const head = c.kind === 'scatter' ? ['', c.x || 'x', c.y] : ['', ...c.series.map(s => s.name || c.y)];
  return `<details class="how"><summary>${esc(tx('chartTable'))}</summary><div class="tblwrap"><table><thead><tr>${
    head.map((h, i) => `<th${i ? ' class="num"' : ''}>${h ? esc(h) : `<span class="vh">${esc(tx('chartWhat'))}</span>`}</th>`).join('')}</tr></thead><tbody>${
    rows.map(r => `<tr>${r.map((v, i) => `<td${i ? ' class="num"' : ''}>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
}

function bars(c: Chart): string {
  const vs = values(c), min = Math.min(0, ...vs), max = percent(c) && min === 0 ? 100 : Math.max(0, ...vs) * (c.mark ? 1.02 : 1) || 1;
  const at = (v: number) => (v - min) / (max - min), left = min < 0 ? 46 : 0, room = left + 46;
  // a length along the track, less the room its figures need at the ends
  const px = (f: number) => `calc((100% - ${room}px) * ${f.toFixed(4)} + ${left}px)`, wide = (f: number) => `calc((100% - ${room}px) * ${f.toFixed(4)})`;
  const names = [...new Set(c.series.flatMap(s => s.points.map(p => p[0])))];
  const mark = c.mark ? `<i class="mark" style="left:${px(at(c.mark.at))}"></i>` : '';
  return `<ul class="bars${c.series.length > 1 ? ' many' : ''}">${names.map((n, at0) => `<li style="--i:${at0}"><span class="n">${esc(name(n))}</span><span class="t">${mark}${c.series.map((s, i) => {
    const v = s.points.find(p => p[0] === n)?.[1] ?? null;
    if (v === null) return `<span class="b none"><b style="left:${px(at(0))}">${esc(tx('chartNone'))}</b></span>`;
    const a = at(Math.min(0, v)), b = at(Math.max(0, v));
    return `<span class="b"><i class="c${i}${v < 0 ? ' neg' : ''}" style="left:${px(a)};width:${wide(b - a)}"></i><b style="${v < 0 ? `right:calc(100% - (${px(a).slice(5, -1)}))` : `left:${px(b)}`}">${s.name ? `<span class="vh">${esc(s.name)}: </span>` : ''}${esc(figure(v))}</b></span>`;
  }).join('')}</span></li>`).join('')}</ul>`;
}

/** A soft line through the points (monotone cubic): between two years it stays
    between their two figures, so it shows no top or bottom that is not there. */
export function curve(p: [number, number][]): string {
  const f = (v: number) => v.toFixed(1), n = p.length;
  if (!n) return '';
  const s = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]));
  const m = p.map((_, i) => {
    if (!i || i === n - 1) return s[i ? i - 1 : 0] || 0;
    const a = s[i - 1], b = s[i];
    return a * b <= 0 ? 0 : 2 / (1 / a + 1 / b);
  });
  return `M${f(p[0][0])} ${f(p[0][1])}` + p.slice(1).map((q, i) => {
    const h = (q[0] - p[i][0]) / 3;
    return `C${f(p[i][0] + h)} ${f(p[i][1] + m[i] * h)} ${f(q[0] - h)} ${f(q[1] - m[i + 1] * h)} ${f(q[0])} ${f(q[1])}`;
  }).join('');
}

function plot(c: Chart, w: number): string {
  const line = c.kind === 'line', h = Math.round(Math.min(300, Math.max(200, w * 0.42))), all = c.series.flatMap(s => s.points);
  const vs = values(c), pct = percent(c), lo0 = Math.min(...vs), hi0 = Math.max(...vs), pad = Math.max((hi0 - lo0) * 0.12, 0.5);
  const ty = pct && hi0 - lo0 > 30 ? ticks(0, 100, 4) : ticks(Math.max(lo0 - pad, lo0 >= 0 ? 0 : -Infinity), pct ? Math.min(100, hi0 + pad) : hi0 + pad, 4);
  const lo = ty[0], hi = ty[ty.length - 1];
  const xs = [...new Set(all.map(p => p[0] as number))].sort((a, b) => a - b);
  const wantX = line ? xs : ticks(xs[0], xs[xs.length - 1], w < 480 ? 4 : 6), x0 = wantX[0], x1 = Math.max(wantX[wantX.length - 1], x0 + 1e-6);
  const L = 12 + 7 * Math.max(...ty.map(v => figure(v).length)), R = line ? 44 : 14, T = 14, B = line ? 26 : 42;
  const X = (v: number) => L + (v - x0) / (x1 - x0) * (w - L - R), Y = (v: number) => T + (hi - v) / (hi - lo) * (h - T - B), r = (v: number) => v.toFixed(1);
  const every = Math.ceil(wantX.length / Math.max(2, Math.floor((w - L - R) / 46)));
  let axes = ty.map(v => `<line class="grid" x1="${L}" x2="${w - R}" y1="${r(Y(v))}" y2="${r(Y(v))}"/><text x="${L - 8}" y="${r(Y(v) + 4)}" text-anchor="end">${esc(figure(v))}</text>`).join('');
  // counted from the last: the newest year is always named
  axes += wantX.map((v, i) => (wantX.length - 1 - i) % every ? '' : `<text x="${r(X(v))}" y="${h - B + 18}" text-anchor="middle">${esc(line ? name(v) : figure(v))}</text>`).join('');
  if (!line && c.x) axes += `<text x="${r((L + w - R) / 2)}" y="${h - 4}" text-anchor="middle">${esc(c.x)}</text>`;
  if (c.mark) axes += `<line class="mark" x1="${L}" x2="${w - R}" y1="${r(Y(c.mark.at))}" y2="${r(Y(c.mark.at))}"/>`;
  let out = '';
  if (!line) {
    const dots = all.filter(p => p[1] !== null) as [number, number, string?][];
    out += dots.map(p => `<circle class="c0" cx="${r(X(p[0]))}" cy="${r(Y(p[1]))}" r="4"/>`).join('')
      + dots.map(p => `<circle class="hit" cx="${r(X(p[0]))}" cy="${r(Y(p[1]))}" r="12" data-tip="${esc(`${p[2] ? `${p[2]}\n` : ''}${c.x || 'x'}: ${figure(p[0])}\n${c.y}: ${figure(p[1])}`)}"/>`).join('');
  } else {
    const ends: number[] = [];
    c.series.forEach((s, i) => {
      // a year without a figure breaks the line; one between two gaps is still a dot
      let d = '', run: [number, number][] = [];
      for (const p of [...s.points, [0, null] as const]) if (p[1] === null) { d += curve(run); run = []; } else run.push([X(p[0] as number), Y(p[1])]);
      const own = s.points.filter(p => p[1] !== null) as [number, number][], end = own[own.length - 1];
      if (!end) return;
      out += `<path class="c${i}" d="${d}"/>${own.map(p => `<circle class="c${i}" cx="${r(X(p[0]))}" cy="${r(Y(p[1]))}" r="4"/>`).join('')}`;
      const y = Y(end[1]);
      if (ends.every(e => Math.abs(e - y) > 13)) { ends.push(y); out += `<text class="on" x="${r(X(end[0]) + 9)}" y="${r(y + 4)}">${esc(figure(end[1]))}</text>`; }
    });
    const half = xs.length > 1 ? (X(xs[1]) - X(xs[0])) / 2 : 20;
    out += xs.map(x => `<g class="year"><line x1="${r(X(x))}" x2="${r(X(x))}" y1="${T}" y2="${h - B}"/><rect class="hit" x="${r(X(x) - half)}" y="0" width="${r(half * 2)}" height="${h - B}" data-tip="${
      esc(`${name(x)}\n${c.series.map(s => { const p = s.points.find(q => q[0] === x), v = p?.[1] ?? null; return `${s.name ? `${s.name}: ` : ''}${v === null ? tx('chartNone') : figure(v)}`; }).join('\n')}`)}"/></g>`).join('');
  }
  // the figures lie in a picture of their own over the axes, so that they can be uncovered from the left
  const svg = (attrs: string, inside: string) => `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" ${attrs}>${inside}</svg>`;
  return svg(`role="img" aria-label="${esc(`${c.title}. ${tx('chartAlt')}`)}"`, axes) + svg('class="data" aria-hidden="true"', out);
}

const drawn = new WeakMap<Chart, { key: string; html: string }>();
/** The chart for a column this wide. */
export function chartHtml(c: Chart, width: number): string {
  const key = `${width} ${S.lang}`, was = drawn.get(c);
  if (was?.key === key) return was.html;
  const gaps = c.kind === 'line' && c.series.some(s => s.points.some(p => p[1] === null));
  const html = `<figure class="chart" data-k="${esc(`${key} ${c.title}`)}"><figcaption><b>${esc(c.title)}</b><span>${esc(c.y)}</span></figcaption>${legend(c)}${
    c.kind === 'bar' ? bars(c) : `<div class="plot">${plot(c, width)}<p class="tip" hidden></p></div>`}${gaps ? `<p class="note">${esc(tx('chartGaps'))}</p>` : ''}${
    c.kind === 'bar' && c.series.length < 2 ? '' : tableOf(c)}</figure>`;
  drawn.set(c, { key, html });
  return html;
}
/** What is under the pointer or the finger, beside it and inside the chart. */
export function chartTip(ev: Event) {
  const el = ev.target as Element, plot = el.closest('.plot'), hit = el.closest<SVGElement>('[data-tip]');
  for (const p of document.querySelectorAll<HTMLElement>('#advisor .plot .tip:not([hidden])')) if (p.parentElement !== plot || !hit) p.hidden = true;
  // a finger leaves no :hover behind on iPhone: the year's line is marked by hand
  for (const y of document.querySelectorAll('#advisor .plot .year.at')) y.classList.remove('at');
  hit?.closest('.year')?.classList.add('at');
  const tip = plot?.querySelector<HTMLElement>('.tip');
  if (!hit || !tip || !plot) return;
  tip.textContent = hit.dataset.tip!;
  tip.hidden = false;
  // rects are the window's pixels; the box is placed in the chart's own, which the text size zooms
  const box = plot.getBoundingClientRect(), b = hit.getBoundingClientRect(), W = (plot as HTMLElement).offsetWidth, z = box.width / W || 1;
  const mid = (b.left + b.width / 2 - box.left) / z, dot = hit.tagName === 'circle', w = tip.offsetWidth, h = tip.offsetHeight;
  const right = mid + 12 + w <= W, beside = right || mid - 12 - w >= 0;
  // no room on either side: over the drawing, in the place of the names it repeats
  // (unless that is out of sight), and not on the year it explains
  const over = !beside && box.top - h * z > (plot.closest('.talk')?.getBoundingClientRect().top || 0);
  tip.style.left = `${Math.max(0, right ? mid + 12 : beside ? mid - 12 - w : Math.min(W - w, mid - w / 2))}px`;
  tip.style.top = `${dot ? Math.max(0, (b.top - box.top) / z - h) : over ? -h - 2 : 4}px`;
}
