/* Where the chrome leaves room for the map. These functions read the page and
   nothing else — no state, no data — because they run twice: in the app, and
   in the page's first script (first.ts), which places the still picture the
   HTML carries before the app has been downloaded. The two must agree to the
   pixel, or the schools would jump when the app takes over. */
import type { Pad } from './geo';

/** The level of clusters a zoom shows. A phone frames the country at 3.6 to 3.9,
    and rounded down it opened on the clusters of a whole level further out. */
export const clusterLevel = (zoom: number) => Math.floor(zoom + (innerWidth <= 560 ? 0.5 : innerHeight <= 480 ? 0.4 : 0));

export function framePad(): Pad {
  // The panel and legend float over the map, so fit the country into what is
  // actually visible. Each pad is capped: on a phone held sideways the panel
  // is over half the width, and paying that in full squeezed Norway into the
  // right-hand third and dropped the zoom a whole step.
  const box = id => document.getElementById(id)!.getBoundingClientRect();
  const p = box('panel'), l = box('legend');
  const cap = (v, max) => Math.max(12, Math.min(Math.round(v), Math.round(max)));
  // On a short screen every pixel of height counts, and the legend sits
  // bottom-left while the country sits centre-right — let the map run under it
  // rather than shrink the whole of Norway to avoid a corner.
  // The private schools' key is one more row on the legend. Beside a map wider
  // than a phone the left pad already clears the legend's column, so the frame
  // is not shrunk for that row: on a 900px-high screen its 21px took the
  // opening view from zoom 5.02 to 4.98 and a whole level of clusters with it
  // (28 became 13).
  const key = document.querySelector<HTMLElement>('#legend .key-priv');
  const keyRow = innerWidth > 560 && key && !key.hidden
    ? key.offsetHeight + (parseFloat(getComputedStyle(key).marginTop) || 0) : 0;
  const bottom = innerHeight <= 480 ? 12
    : cap(innerHeight - l.top - keyRow + 12, innerHeight * 0.3);
  if (innerWidth <= 560) return { left: 12, top: cap(p.bottom + 12, innerHeight * 0.45), right: 12, bottom };
  return { left: cap(p.right + 12, innerWidth * 0.32), top: 12, right: 12, bottom };
}

let sbw = -1;
function scrollbarWidth() {
  if (sbw >= 0) return sbw;
  const d = document.createElement('div');
  d.style.cssText = 'position:absolute;visibility:hidden;width:50px;height:50px;overflow:scroll;scrollbar-width:thin';
  document.body.append(d);
  sbw = Math.min(16, d.offsetWidth - d.clientWidth);
  d.remove();
  return sbw;
}

export function layControls() {
  const root = document.documentElement.style, panel = document.getElementById('panel')!;
  // what a scrollbar takes here: 0 where it lies over the page (a phone, a Mac)
  root.setProperty('--sbw', scrollbarWidth() + 'px');
  // held sideways the notes under the points field run under all three fields
  const ps = getComputedStyle(panel), inner = panel.clientWidth - parseFloat(ps.paddingLeft) - parseFloat(ps.paddingRight);
  if (inner > 0) root.setProperty('--fields', Math.floor(inner) + 'px');
  // An opened legend takes what the control card leaves at its full height, and
  // at least a good third of the window: at 1280x640 it squeezed the card until the points
  // field was out of sight, and on a phone held sideways it lay over it.
  const lg = document.getElementById('legend');
  if (lg?.querySelector('.more[open]')) {
    const zoom = parseFloat(getComputedStyle(lg).zoom) || 1, pr = panel.getBoundingClientRect();
    const foot = innerHeight - lg.getBoundingClientRect().bottom;
    const whole = pr.top + panel.scrollHeight * (parseFloat(getComputedStyle(panel).zoom) || 1);
    const credit = innerWidth <= 560 ? 32 : 0;     // the map's credit line stands between the two
    root.setProperty('--legend-max', Math.round(Math.max(innerHeight * .36, innerHeight - whole - 12 - credit - foot) / zoom) + 'px');
  }
  // The rect and not offsetHeight: the text-size setting puts a `zoom` on the
  // legend, and offsetHeight reports the height BEFORE that zoom — 125px for a
  // legend really 162px tall at the largest step. Both numbers below were then
  // short by a third: the map's zoom-out button sat buried under the legend and
  // the panel ran off the bottom of a phone. The rect is 0 whenever the legend
  // is hidden — by attribute OR by the view-list / side-open CSS — so it still
  // doubles as the visibility test.
  const h = document.getElementById('legend')?.getBoundingClientRect().height || 0;
  // Lift by the legend's real top, not its height alone: the attribution's
  // bottom margin never counted the legend's own bottom offset, so the credit
  // links ended 4–9px under the legend on a phone.
  const lr = document.getElementById('legend')?.getBoundingClientRect();
  const ctrls = document.querySelector('.maplibregl-ctrl-bottom-right');
  // A phone, or a map as narrow as one: an iPad held upright with a school open
  // leaves the map 350px, and the locate and zoom buttons stood under the legend
  const mapRight = document.getElementById('map')?.getBoundingClientRect().right || innerWidth;
  const tight = innerWidth <= 560 || (h > 0 && mapRight > lr!.left && mapRight - lr!.right < 64);
  const lift = tight && h ? innerHeight - lr!.top + 8 : 0;
  document.documentElement.style.setProperty('--ctrl-lift', lift + 'px');
  // The panel's height cap used to reserve a flat 150px for the legend, but the
  // legend is 200px tall in the default national view — it carries the
  // mixed-rounds warning whenever the selection spans counties that publish
  // different intake rounds, which "Hele landet" always does. The panel then
  // ran 80px under it and hid the bottom of the reader's own choices list.
  // Reserve what the legend actually measures: 22px bottom offset, its height,
  // a 12px gap and the panel's own top (14px, 10px on a phone).
  // Painted lengths, not the stylesheet's: at Ekstra stor the panel's 14px top
  // and the legend's 22px offset are both drawn a third larger, and the
  // unzoomed figures left the panel 1px from the legend instead of 12.
  const pEl = document.getElementById('panel'), pr = pEl!.getBoundingClientRect();
  const panelTop = pr.height ? pr.top : parseFloat(getComputedStyle(pEl!).top) || 14;
  let gap = h ? innerHeight - lr!.top + 12 + panelTop : 46 + panelTop;
  // On a phone the panel spans the whole width, so the map's bottom-right
  // controls have only the strip between the panel and the legend to stand in.
  // Reserve that strip as well: with the ten wishes vigo allows, the choices
  // list grew the panel down over the locate and zoom buttons and they stopped
  // taking taps. The panel scrolls inside itself, so nothing is lost by it.
  if (tight && ctrls) {
    const cr = ctrls.getBoundingClientRect();
    // From the lift set above, not from the column's top: the margin that lifts
    // it is transitioned, so its rect still stood at the foot of the screen when
    // read here, and at boot the panel's cap came out 125px too tall and covered
    // the locate and zoom buttons. 12 gap + the panel's own top.
    // The tiles' credit has its room kept before it is there (stillmap.ts), but
    // nothing to cover yet: counted now, its line folded a small phone's card.
    const room = ctrls.querySelector('.credit-room')?.getBoundingClientRect().height || 0;
    if (cr.height) gap = Math.max(gap, lift + cr.height - room + 12 + panelTop);
  }
  // A phone's keyboard takes half the window and the reserve stays 267px: at
  // 320×568 the card was capped to 21px around the very field being typed in.
  // Below the height where card, controls and legend all fit, the card keeps
  // 180px (the folded card with its note) and lies over the controls until the
  // keyboard goes; the resize that follows measures again. Sideways the card
  // is one row of three fields, 140px with the first line of its note: held to
  // 180px at 568×320 it stood 17px into the legend's chance title.
  gap = Math.min(gap, Math.max(panelTop + 8, innerHeight - (innerWidth > 560 ? 140 : 180)));
  // The panel spends that reserve inside its own `zoom`, where a px length is
  // multiplied by the zoom before it is painted, so `calc(100dvh - gap)` gave a
  // panel a third too tall at the largest text step. Divide the budget by the
  // zoom; at z = 1 this is exactly the old `gap`.
  const z = parseFloat(getComputedStyle(document.getElementById('panel')!).zoom) || 1;
  document.documentElement.style.setProperty(
    '--panel-reserve', Math.round(innerHeight - (innerHeight - gap) / z) + 'px');
}

export const phoneCard = () => matchMedia('(max-width: 560px), (max-height: 480px)').matches;
// A phone whose browser leaves the page under ~620px of height (Samsung
// Internet's bottom toolbar on a 360×800 screen, Android's text zoom) caps the
// unfolded card above its last row, and the wish list sat scrolled out of it
// with nothing to say it was there. Such a card starts folded: the fold that
// the first touch on the map would make anyway. Boot only: a card the reader
// unfolds, or one shrunk by the keyboard, scrolls as it did.
export const cardCrowded = () => {
  const p = document.getElementById('panel');
  return !!p && phoneCard() && p.scrollHeight > p.clientHeight + 1;
};

// where #side is the full-width sheet: phones, and iPad widths at Stor/Ekstra
// stor text (the CSS rule of the same shape lives beside the 760px block)
export const phoneSheet = () => {
  const f = document.documentElement.dataset.font;
  // a phone held sideways too: wider than 760px, but the 480px sheet stood over
  // the right third of its landscape card (the CSS query is the same)
  return matchMedia('(max-width: 760px), (max-width: 1023px) and (max-height: 480px)').matches
    || (f === 'lg' && matchMedia('(max-width: 1024px)').matches)
    || (f === 'xl' && matchMedia('(max-width: 1080px)').matches);
};
