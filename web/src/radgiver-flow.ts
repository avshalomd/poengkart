/* How an answer comes onto the page. The words arrive from the model in
   bursts of ten or twenty; here they are let out at an even pace, whole
   words at a time, and each fades in (styles/radgiver.css). For that a word
   has to stay the same element from one drawing to the next, so an answer
   under way is mended in place and not written anew. */

/** Does the reader want movement? Without it an answer is shown as it comes. */
export const moving = () => matchMedia('(prefers-reduced-motion: no-preference)').matches;

/** Lets a growing text out evenly. It works off what is waiting over most of a
    second, and changes its speed gradually, so a pause between two bursts is
    not seen; when the text is complete the rest comes quickly. */
export class Pace {
  shown = 0;
  private speed = 0;
  private last = 0;
  /** How much to show at this moment (ms) of a text of this length. */
  at(now: number, length: number, whole: boolean): number {
    const dt = Math.min(0.1, this.last ? (now - this.last) / 1000 : 0), wait = length - this.shown;
    this.last = now;
    const want = Math.max(wait / (whole ? 0.3 : 0.8), whole ? 300 : 60);
    this.speed += (want - this.speed) * (1 - Math.exp(-dt / (whole ? 0.08 : 0.25)));
    return this.shown = Math.min(length, this.shown + Math.max(0, this.speed) * dt);
  }
}
/** The text so far without a word that is cut in two. */
export const wholeWords = (s: string, shown: number) => shown >= s.length ? s : s.slice(0, s.slice(0, Math.floor(shown) + 1).search(/\s\S*$/) + 1);

/** Put each word in an element of its own, so that it can fade in. */
export function wrapWords(el: Element) {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), texts: Text[] = [];
  while (walk.nextNode()) texts.push(walk.currentNode as Text);
  for (const t of texts) {
    if (!t.data.trim()) continue;
    const put = document.createDocumentFragment();
    for (const w of t.data.split(/(\s+)/)) if (w) put.append(/\S/.test(w) ? Object.assign(document.createElement('span'), { className: 'w', textContent: w }) : w);
    t.replaceWith(put);
  }
}
/** Make `a` look like `b` and keep every element that is the same in both.
    One with the same data-k is left as it is, with what happens inside it. */
export function morph(a: Element, b: Element) {
  const k = b.getAttribute('data-k');
  if (k !== null && k === a.getAttribute('data-k')) return;
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  const now = [...a.childNodes], want = [...b.childNodes];
  want.forEach((w, i) => {
    const n = now[i];
    if (!n) a.append(w);
    else if (n.nodeName !== w.nodeName) n.replaceWith(w);
    else if (w.nodeType === Node.ELEMENT_NODE) morph(n as Element, w as Element);
    else if (n.nodeValue !== w.nodeValue) n.nodeValue = w.nodeValue;
  });
  for (const n of now.slice(want.length)) n.remove();
}
