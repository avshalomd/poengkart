import { esc } from "./helpers";
import { t } from "./i18n";

// A filter redraws the map, the note under the select and the list's count, and
// none of it was said: a screen-reader user chose «Idrettsfag» and heard the
// select's new value, nothing of the 76 schools it left. One polite region,
// written after the redraw; the text is cleared first so the same sentence
// twice (two counties with 25 schools) is still read twice.
export function say(msg: string) {
  const el = document.getElementById('sr-status');
  if (!el) return;
  el.textContent = '';
  setTimeout(() => { el.textContent = msg; }, 50);
}

/* ================= tooltips =================
   "Vg1" is second nature inside the school system and opaque outside it, which
   covers most of the people this map is for. Hover explains it on a pointer;
   tap explains it on a touch screen without also selecting the programme row
   the chip sits inside. */
export function showTip(el, html) {
  if (!el?.isConnected) return;
  const tip = document.getElementById('tip');
  tip!.hidden = false;
  tip!.innerHTML = html;
  const r = el.getBoundingClientRect();
  const w = tip!.offsetWidth, h = tip!.offsetHeight;
  let x = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8));
  let y = r.top - h - 8;
  if (y < 8) y = r.bottom + 8;                 // flip below rather than clip
  tip!.style.left = x + 'px';
  tip!.style.top = y + 'px';
  tip!.classList.add('on');
}

// a tapped tip has no pointer leaving it: it stays for as long as its text takes
// to read, about 15 characters a second
const readTime = () => Math.max(4500, 1500 + 65 * document.getElementById('tip')!.textContent!.length);

export function hideTip() {
  const tip = document.getElementById('tip');
  tip!.classList.remove('on');
  tip!.hidden = true;
}

export function bindTips(root) {
  const attach = (el, html) => {
    el.onpointerenter = ev => { if (ev.pointerType === 'mouse') showTip(el, html); };
    el.onpointerleave = ev => { if (ev.pointerType === 'mouse') hideTip(); };
    el.addEventListener('click', ev => {
      ev.stopPropagation();   // do not select the row
      showTip(el, html);
      clearTimeout((showTip as any).timer);
      (showTip as any).timer = setTimeout(hideTip, readTime());
    }, { passive: false });
  };
  // The row's chips carry data-tip rather than a title, and get the same touch
  // handling as the chance chip. Their text reaches a screen reader as the
  // name button's description: an aria-label on a plain span is not read.
  root.querySelectorAll('.ch[data-tip], .soft[data-tip], .jump[data-tip]').forEach(el => attach(el, esc(el.dataset.tip)));
  bindTitleTips(root);
  root.querySelectorAll('.lv').forEach(el => {
    const key = el.textContent.trim();
    const entry = t('levels')[key];
    if (!entry) return;
    el.classList.add('tipped');
    const html = `<b>${esc(entry[0])}</b><br>${esc(entry[1])}`;
    el.onpointerenter = ev => { if (ev.pointerType === 'mouse') showTip(el, html); };
    el.onpointerleave = ev => { if (ev.pointerType === 'mouse') hideTip(); };
    el.addEventListener('click', ev => {
      ev.stopPropagation();   // do not select the row
      showTip(el, html);
      clearTimeout((showTip as any).timer);
      (showTip as any).timer = setTimeout(hideTip, readTime());
    }, { passive: false });
  });
}

// A title attribute is invisible on a phone: no hover, no long-press, and a
// tap on an \u24d8 fell through to whatever sat underneath. Touch gets the
// same text in the app's own tooltip. Interactive elements are skipped — a
// tap on them must keep doing what it says, and their titles are redundant.
export function bindTitleTips(root) {
  root.querySelectorAll('[title]').forEach(el => {
    if (el.closest('a, button, select, input, .pick, .who') || el.classList.contains('nm')) return;
    const txt = el.getAttribute('title');
    // a figure in a row that opens a school: the school is the answer to that tap
    if (!txt || el.closest('tr[data-i]')) return;
    const sorts = el.matches('th');
    el.addEventListener('click', ev => {
      // a mouse has read the head's title before it presses
      if (sorts && matchMedia('(hover: hover)').matches) return;
      // The guard above walks UPWARDS, so it clears an element sitting inside a
      // control but not one wrapped AROUND it — a <th> holding its own sort
      // button, a value chip inside a clickable row. For those, preventDefault
      // cancels the click the browser was about to synthesise, and the tap does
      // nothing at all: on a phone the list could not be sorted by Snitt,
      // Endring or Sjanse, while Skole and Fylke (which carry no title, so no
      // shim) sorted fine. Explain the element, but never swallow its action.
      if (!el.querySelector('a, button, select, input')) {
        ev.preventDefault(); ev.stopPropagation();
      }
      // the press has sorted the list, and the head with it is a new one
      showTip(el.isConnected ? el : document.querySelector(`#listview th.${el.classList[0]}`), esc(txt));
      clearTimeout((showTip as any).timer);
      (showTip as any).timer = setTimeout(hideTip, readTime());
    }, { passive: false });
  });
}

export function initTips() {
  // the next tap anywhere puts a tapped tip away; one on another word opens that
  document.addEventListener('touchstart', () => { if (!document.getElementById('tip')?.hidden) hideTip(); }, { capture: true, passive: true });
}
