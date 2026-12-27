/* The chat prints a model's words into the page, and this is the only door:
   everything is escaped, and a small Markdown is let through. */
import { isOfficial } from './advisor-shared';
import { esc, schoolPath, slug } from './helpers';
import { schoolBySlug } from './router';
import { S } from './state';
import type { School } from './types';

/** a school's address, public or private (a private school's sheet opens over the map) */
export const anyBySlug = (f: string, n: string): School | null =>
  schoolBySlug(f, n) || S.PRIV.find(x => schoolPath(x) === `/${f}/${n}`) || null;

// «…-vidaregaende-skule»: bokmål and nynorsk mixed in one path, or the ending left out
const core = (n: string) => n.replace(/-vid[ea]rega(e|a)nde-sk[ou]le$/, '');
const nearly = (f: string, n: string): School | null => {
  const hit = (S.DATA?.schools || []).filter(s => { const [, sf, sn] = schoolPath(s).split('/'); return sf === f && core(sn) === core(n); });
  return hit.length === 1 ? hit[0] : null;
};

// links the chat may print: a school's own page, and the official sites
export function allowedHref(u: string): { href: string; school?: School } | null {
  if (u === '/report') return { href: u };
  // a model sometimes spells a path with the name's own letters (ullern-videregående-skole)
  const m = /^\/([^/\s]+)\/([^/\s]+)$/.exec(u);
  if (m) {
    let f = m[1], n = m[2];
    try { f = decodeURIComponent(f); n = decodeURIComponent(n); } catch (e) { return null; }
    const s = anyBySlug(slug(f), slug(n)) || nearly(slug(f), slug(n));
    return s ? { href: schoolPath(s), school: s } : null;
  }
  let url: URL;
  try { url = new URL(u); } catch (e) { return null; }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.replace(/^www\./, '');
  const counties = (S.DATA?.counties || []).map(c => { try { return new URL(c.source).hostname.replace(/^www\./, ''); } catch (e) { return ''; } });
  return isOfficial(host) || counties.some(h => h && (host === h || host.endsWith('.' + h))) ? { href: url.href } : null;
}

function inline(txt: string): string {
  let h = esc(txt);
  h = h.replace(/\[([^\]]+)\]\(\s*([^)\s]+)\s*\)/g, (_, label, u) => {
    // a model sometimes writes a path JSON-escaped: (\/oslo\/…)
    const ok = allowedHref(u.replace(/&amp;/g, '&').replace(/\\\//g, '/'));
    if (!ok) return label;
    return ok.school ? `<a href="${esc(ok.href)}" data-school="${esc(ok.href)}">${label}</a>`
                     : `<a href="${esc(ok.href)}" target="_blank" rel="noopener">${label} ↗</a>`;
  });
  // a bare official address (https://www.vilbli.no) is a link too; an href
  // or a link's own label follows `"` or `>`, so neither is matched again
  h = h.replace(/(^|[\s(«])(https:\/\/[^\s<)»]*[^\s<)».,;:!?])/g, (all, pre, u) => {
    const ok = allowedHref(u.replace(/&amp;/g, '&'));
    return ok && !ok.school ? `${pre}<a href="${esc(ok.href)}" target="_blank" rel="noopener">${u} ↗</a>` : all;
  });
  h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  h = h.replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  return h;
}
const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
const figure = (c: string) => /^[*~≈<>≥≤+−-]*\s?\d[\d\s,.:–-]*\s?(%|km|poeng|points)?\**$|^[–—-]?$/.test(c);
/** A table's lines as a table. A column of figures lies to the right. */
function table(lines: string[]): string {
  const [head, , ...rows] = lines.map(cells), n = head.length;
  const num = head.map((_, i) => rows.length > 0 && rows.every(r => figure(r[i] || '')) && rows.some(r => r[i]));
  const tr = (r: string[], tag: string) => '<tr>' + Array.from({ length: n }, (_, i) => `<${tag}${num[i] ? ' class="num"' : ''}>${inline(r[i] || '')}</${tag}>`).join('') + '</tr>';
  return `<div class="tblwrap"><table><thead>${tr(head, 'th')}</thead><tbody>${rows.map(r => tr(r, 'td')).join('')}</tbody></table></div>`;
}
/** A small, safe Markdown: paragraphs, bullet and numbered lists, tables, bold,
    italics and the links allowedHref lets through. Everything else is text. */
export function md(src: string): string {
  const out: string[] = [];
  let list: 'ul' | 'ol' | null = null, para: string[] = [];
  const flushP = () => { if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; };
  const flushL = () => { if (list) out.push(`</${list}>`); list = null; };
  const all = src.replace(/\r/g, '').split('\n');
  for (let i = 0; i < all.length; i++) {
    const line = all[i].trimEnd();
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|[\s:|-]+\|?\s*$/.test(all[i + 1] || '')) {
      let j = i + 2;
      while (j < all.length && /^\s*\|/.test(all[j])) j++;
      flushP(); flushL(); out.push(table(all.slice(i, j)));
      i = j - 1;
      continue;
    }
    const b = /^\s*[-*•]\s+(.*)$/.exec(line), n = /^\s*\d+[.)]\s+(.*)$/.exec(line), hd = /^#{1,4}\s+(.*)$/.exec(line);
    if (b || n) {
      flushP();
      const want = b ? 'ul' : 'ol';
      if (list !== want) { flushL(); out.push(`<${want}>`); list = want; }
      out.push(`<li>${inline((b || n)![1])}</li>`);
    } else if (!line.trim()) { flushP(); flushL(); }
    else if (hd) { flushP(); flushL(); out.push(`<p><strong>${inline(hd[1])}</strong></p>`); }
    else { flushL(); para.push(line); }
  }
  flushP(); flushL();
  return out.join('');
}


/** What can be shown of an answer that is still coming: without the start of a
    link, a table or a bold word whose end has not arrived. */
export function sofar(txt: string): string {
  let s = txt.replace(/\[[^\]\n]*(\]\([^)\s]*)?$/, '').replace(/\*+$/, '');
  const at = s.lastIndexOf('\n') + 1, line = s.slice(at);
  if (/^\s*\|/.test(line)) s = s.slice(0, at);
  // a heading row says nothing before the rule under it has come
  if (!/\n\s*\|[\s:|-]+\|?\s*(\n|$)/.test(s.slice(s.lastIndexOf('\n\n') + 1))) s = s.replace(/(^|\n)\s*\|[^\n]*\n?$/, '$1');
  const row = s.slice(s.lastIndexOf('\n') + 1);
  return (row.match(/\*\*/g) || []).length % 2 ? s + '**' : s;
}
