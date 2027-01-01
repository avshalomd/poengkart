/* The text-size setting is a CSS zoom, and the layout code reads the page in
   the window's own pixels. Safari before 26.4 gave the box of a zoomed element
   in that element's pixels instead: at Stor and Ekstra stor the search opened
   beside its row and the card was measured a third too short. Where a zoomed
   box is found to be told that way, the zoom is put back.

   Imported first by the page's first script (first.ts), so everything after it,
   the app included, reads boxes in one kind of pixel. */
const probe = document.createElement('div');
probe.style.cssText = 'position:absolute;visibility:hidden;width:10px;zoom:2';
document.body.append(probe);
const inOwnPixels = Math.round(probe.getBoundingClientRect().width) === 10;
probe.remove();
if (inOwnPixels) {
  // oxlint-disable-next-line typescript/unbound-method -- called with .call(this) below
  const told = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const r = told.call(this);
    // nothing on the page is zoomed but by that setting
    if (!document.documentElement.dataset.font) return r;
    let z = 1;
    for (let el: Element | null = this; el; el = el.parentElement) z *= parseFloat((getComputedStyle(el) as any).zoom) || 1;
    return z === 1 ? r : new DOMRect(r.x * z, r.y * z, r.width * z, r.height * z);
  };
}

export {};
