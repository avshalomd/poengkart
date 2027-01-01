import type { Page } from '@playwright/test';

/* What is wrong with a screen whatever it shows. Each rule is a fault that has
   been shipped and found by a person looking, most of them several times:

   sideways        the page scrolls sideways
   off screen      text or a control that cannot be scrolled to
   cut             text clipped with no «…»
   over text       two texts drawn on each other
   covered         a control in sight that a press would not reach
   boxes           the card, the legend, the map's buttons or a notice on each other
   lines           a choice in a row of choices that breaks onto two lines
   torn word       a word broken with no hyphen
   small tap       under 24 px to hit with a finger (WCAG 2.5.8)
   zooms           a field iPhone Safari zooms in on (under 16 px)
   leaked          undefined, NaN, null or [object Object] in what is read or heard
   language        a word the other language left behind
   no name         a control a screen reader has nothing to say for
   twice           an id used twice

   It runs inside the page, so it must not reach for anything outside itself. */
export interface Fault { kind: string; at: string; text: string; by: string }

export function findFaults(page: Page): Promise<Fault[]> {
  return page.evaluate(() => {
    const W = document.documentElement.clientWidth, H = innerHeight;
    const found = new Map<string, Fault>();
    const box = (e: Element) => e.getBoundingClientRect();
    const name = (e: Element) => {
      const p: string[] = [];
      for (let n: Element | null = e, i = 0; n && i < 3; n = n.parentElement, i++) {
        if (n.id) { p.unshift('#' + n.id); break; }
        p.unshift(n.tagName.toLowerCase() + (n.classList[0] ? '.' + n.classList[0] : ''));
      }
      return p.join(' > ');
    };
    const say = (kind: string, e: Element, by: string | number = '') => {
      const at = name(e), key = kind + at;
      if (!found.has(key)) found.set(key, { kind, at, by: String(by), text: (e.textContent || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 50) });
    };
    const style = new Map<Element, CSSStyleDeclaration>();
    const css = (e: Element) => style.get(e) ?? style.set(e, getComputedStyle(e)).get(e)!;
    const ups = function* (e: Element | null) { for (; e && e !== document.body; e = e.parentElement) yield e; };
    // kept for screen readers alone: clipped to a pixel
    const unseen = '.vh, [hidden], noscript, canvas, svg *';
    const seen = (e: Element) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && box(e).width > 1 && box(e).height > 1 && !e.closest(unseen) && ![...ups(e)].some(p => css(p).clipPath === 'inset(50%)');
    const range = (n: Node) => { const r = document.createRange(); r.selectNodeContents(n); return r; };
    const scroller = (e: Element, axis: 'X' | 'Y') => { for (const p of ups(e)) if (/auto|scroll/.test(css(p)[`overflow${axis}`]) && (axis === 'X' ? p.scrollWidth > p.clientWidth : p.scrollHeight > p.clientHeight)) return p; return null; };

    if (document.documentElement.scrollWidth > innerWidth + 1) say('sideways', document.documentElement, document.documentElement.scrollWidth - innerWidth);

    // a dialog makes the rest inert, and what is inert is not what is looked at
    const all = [...document.body.querySelectorAll('*')].filter(e => !e.closest('[inert]') && !e.closest('#map .pk-pane') && seen(e));
    // a box that scrolls down should not scroll sideways too: it hides the last icon of a row.
    // a strip made to be swiped says so with scroll-snap
    for (const e of all) if (/auto|scroll/.test(css(e).overflowX) && css(e).scrollSnapType === 'none' && e.scrollWidth > e.clientWidth + 1) say('sideways', e, e.scrollWidth - e.clientWidth);
    const texts: { e: Element; r: DOMRect; n: Text }[] = [];
    for (const e of all) for (const n of e.childNodes) {
      if (n.nodeType !== 3 || !(n as Text).data.trim()) continue;
      const r = range(n).getBoundingClientRect(), s = css(e);
      if (!r.width) continue;
      const dots = [...ups(e)].slice(0, 3).some(p => css(p).textOverflow === 'ellipsis' || css(p).webkitLineClamp !== 'none');
      // what an «…» or a clamp leaves out is not drawn
      const c = dots ? [...ups(e)].slice(0, 3).filter(p => css(p).overflowX !== 'visible').map(box).reduce((a, b) => new DOMRect(Math.max(a.left, b.left), Math.max(a.top, b.top), Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)), r) : r;
      texts.push({ e, r: c, n: n as Text });
      if (!scroller(e, 'X') && !dots && (r.right > W + 1 || r.left < -1)) say('off screen', e, Math.round(Math.max(r.right - W, -r.left)));
      if (!dots) for (const p of [...ups(e)].slice(0, 3)) if (/hidden|clip/.test(css(p).overflowX) && css(p).display !== 'inline' && (r.right > box(p).right + 1 || r.left < box(p).left - 1)) say('cut', e, Math.round(Math.max(r.right - box(p).right, box(p).left - r.left)));
      // a line that ends inside a word, where the browser may break anywhere and may not hyphenate
      if (/anywhere|break-word/.test(s.overflowWrap + s.wordBreak) && s.hyphens !== 'auto' && range(n).getClientRects().length > 1) {
        const t = (n as Text).data, r1 = document.createRange();
        let last = -1e9;
        for (let i = 0; i < t.length; i++) {
          r1.setStart(n, i); r1.setEnd(n, i + 1);
          const q = r1.getBoundingClientRect();
          if (q.width && q.top > last + q.height / 2) { if (last > -1e9 && /\p{L}/u.test(t[i]) && /\p{L}/u.test(t[i - 1])) say('torn word', e, t.slice(Math.max(0, i - 8), i) + '|' + t.slice(i, i + 8)); last = q.top; }
        }
      }
    }

    // in Norwegian «null» is the figure nought
    const leaked = document.documentElement.lang === 'en' ? /\b(undefined|NaN|Infinity|null)\b|\[object / : /\b(undefined|NaN|Infinity)\b|\[object /;
    for (const { e, n } of texts) if (leaked.test(n.data)) say('leaked', e, n.data.trim().slice(0, 60));
    for (const e of all) for (const a of ['aria-label', 'title', 'placeholder', 'alt', 'aria-description']) if (leaked.test(e.getAttribute(a) || '')) say('leaked', e, e.getAttribute(a)!.slice(0, 60));

    // what the other language left behind. Names of schools, programmes and places are Norwegian in both
    const other = document.documentElement.lang === 'en' ? /(?<![\p{L}-])(ikke|eller|velg|lukk|søk|foto|skoler|inntak|programområder?|ingen|vis|tilbake)(?![\p{L}-])/iu : /(?<![\p{L}-])(the|and|close|search|photo|schools?|back|show|open|more|your|with)(?![\p{L}-])/iu;
    const foreign = (e: Element, s: string) => { if (other.test(s) && !e.closest('[lang]:not(html)')) say('language', e, s.trim().slice(0, 60)); };
    for (const { e, n } of texts) foreign(e, n.data);
    for (const e of all) for (const a of ['aria-label', 'title', 'placeholder', 'alt']) foreign(e, e.getAttribute(a) || '');

    const ids = new Map<string, number>();
    for (const e of document.querySelectorAll('[id]')) if (!e.closest('noscript')) ids.set(e.id, (ids.get(e.id) || 0) + 1);
    for (const [id, n] of ids) if (n > 1) say('twice', document.getElementById(id)!, n);

    // what stays put while the rest scrolls lies over what is on its way past: a
    // dialog's title, its foot, a school's photo. And a notice goes by itself
    const passing = (h: Element | null) => !!h && [...ups(h)].some(p => css(p).position === 'sticky' || p.id === 'toast');
    // what a press at a point reaches
    const reaches = (e: Element, x: number, y: number) => { const h = document.elementFromPoint(x, y); return !h || h === e || e.contains(h) || h.contains(e) || !!(e as HTMLInputElement).labels?.length && [...(e as HTMLInputElement).labels!].some(l => l.contains(h)); };
    const touch = matchMedia('(pointer: coarse)').matches;
    for (const e of all) {
      if (!e.matches('button, select, input, textarea, summary, a[href], [role=button]')) continue;
      const r = box(e), s = css(e), x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
      const inline = e.matches('a') && s.display === 'inline';
      if (!e.closest('[aria-hidden=true]') && !(e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.getAttribute('title') || (e as HTMLInputElement).labels?.length || (e as HTMLElement).innerText?.trim() || e.querySelector('img[alt]:not([alt=""]), .vh'))) say('no name', e);
      if (!scroller(e, 'X') && (r.right > W + 1 || r.left < -1)) say('off screen', e, Math.round(Math.max(r.right - W, -r.left)));
      // above or below the window with nothing that scrolls there
      const page = document.documentElement.scrollHeight > H + 1;
      if (!page && !scroller(e, 'Y') && (r.bottom > H + 1 || r.top < -1)) say('off screen', e, `${Math.round(r.top)} to ${Math.round(r.bottom)} of ${H}`);
      // in sight, and in sight inside whatever scrolls it
      const clip = [...ups(e.parentElement)].filter(p => css(p).overflowY !== 'visible').map(box).concat(new DOMRect(0, 0, W, H));
      if (!inline && clip.every(c => x > c.left && x < c.right && r.top >= c.top - 1 && r.bottom <= c.bottom + 1) && s.pointerEvents !== 'none' && !reaches(e, x, y) && !passing(document.elementFromPoint(x, y))) say('covered', e, 'by ' + name(document.elementFromPoint(x, y)!));
      if (e.matches('input:not([type=checkbox], [type=radio], [type=range])') && (e as HTMLInputElement).value && e.scrollWidth > e.clientWidth + 1) say('cut', e, (e as HTMLInputElement).value);
      if (touch && !inline) {
        const a = getComputedStyle(e, '::after'), px = (v: string) => parseFloat(v) || 0, grown = a.content !== 'none' && a.position === 'absolute';
        const h = r.height - (grown ? px(a.top) + px(a.bottom) : 0), w = r.width - (grown ? px(a.left) + px(a.right) : 0);
        if (h < 23.5 || w < 23.5) say('small tap', e, `${Math.round(w)}×${Math.round(h)}`);
      }
      if (touch && e.matches('input:not([type=checkbox], [type=radio]), textarea') && parseFloat(s.fontSize) < 16) say('zooms', e, s.fontSize);
      if (e.matches('.seg button, .viewrow button')) {
        const ys = new Set([...range(e).getClientRects()].filter(q => q.width > 1 && q.height > 4).map(q => Math.round((q.top + q.bottom) / 2 / 6)));
        if (ys.size > 1 && !e.querySelector('svg')) say('lines', e, ys.size);
      }
    }

    // text on text, where each is really what is drawn there
    const clear = texts.filter(({ e, r }) => r.top < H && r.bottom > 0 && r.width > 2 && css(e).display !== 'inline' && reaches(e, Math.min(W - 1, Math.max(0, (r.left + r.right) / 2)), (r.top + r.bottom) / 2));
    const over = (a: DOMRect, b: DOMRect) => [Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)];
    clear.forEach((a, i) => clear.slice(i + 1).forEach(b => {
      if (a.e.contains(b.e) || b.e.contains(a.e)) return;
      const [x, y] = over(a.r, b.r);
      if (x > 2 && y > 4 && !passing(a.e) && !passing(b.e)) say('over text', b.e, 'on ' + name(a.e));
    }));

    const floats = ['#panel', '#legend', '.pk-zoom-in', '.pk-zoom-out', '.pk-locate', '#toast'].map(q => document.querySelector(q)).filter((e): e is Element => !!e && all.includes(e));
    floats.forEach((a, i) => floats.slice(i + 1).forEach(b => {
      const [x, y] = over(box(a), box(b));
      if (x > 1 && y > 1 && !a.contains(b) && !b.contains(a)) say('boxes', b, `on ${name(a)} by ${Math.round(x)}×${Math.round(y)}`);
    }));
    return [...found.values()];
  });
}
