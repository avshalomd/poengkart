// Measures the page as it stands and lists what is out of line. Runs in any browser.
window.__probe = function () {
  const W = document.documentElement.clientWidth, H = innerHeight, out = [], seen = new Set();
  const vis = e => { if (e.checkVisibility && !e.checkVisibility()) return false; const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.visibility === 'visible' && s.display !== 'none' && +s.opacity > .05 && r.width > 1 && r.height > 1 && !e.closest('.vh,[hidden],noscript,.over,#map canvas'); };
  const name = e => { let n = e, p = []; for (let i = 0; n && n.nodeType === 1 && i < 3; i++) { if (n.id) { p.unshift('#' + n.id); break; } const c = typeof n.className === 'string' && n.className.trim().split(/\s+/)[0]; p.unshift(n.tagName.toLowerCase() + (c ? '.' + c : '')); n = n.parentElement; } return p.join(' > '); };
  const say = (k, e, d) => { const n = name(e), key = k + n + (e.textContent || '').trim().slice(0, 12); if (seen.has(key)) return; seen.add(key); out.push({ k, at: n, text: (e.innerText || e.value || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 60), d }); };
  // what is on top: a dialog hides the rest
  const dlg = [...document.querySelectorAll('.modal')].filter(m => !m.hidden && vis(m)).pop();
  const scope = dlg || document.body;
  const R = x => Math.round(x * 10) / 10;
  if (document.documentElement.scrollWidth > innerWidth + .5) out.push({ k: 'sideways', at: 'html', text: '', d: document.documentElement.scrollWidth - innerWidth });
  const all = [...scope.querySelectorAll('*')].filter(e => !e.closest('svg') && !e.closest('#map') && vis(e));
  const own = e => [...e.childNodes].filter(n => n.nodeType === 3 && n.data.trim());
  const rng = e => { const r = document.createRange(); r.selectNodeContents(e); return r; };
  const lines = e => { const ys = []; for (const r of rng(e).getClientRects()) if (r.width > 1 && r.height > 4 && !ys.some(y => Math.abs(y - (r.top + r.height / 2)) < r.height * .6)) ys.push(r.top + r.height / 2); return ys.length; };
  const scrollsX = e => { for (let p = e; p && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 1) return true; return false; };
  const shown = r => r.bottom > 0 && r.top < H && r.right > 0 && r.left < W;
  const ctl = 'button,select,input,summary,[role=button],[role=radio],.pill,.tag,.chip,a.go';
  const texts = [];
  for (const e of all) {
    const s = getComputedStyle(e), r = e.getBoundingClientRect();
    if (e.tagName === 'IMG' && e.complete && !e.naturalWidth && e.getAttribute('src')) say('broken image', e, e.currentSrc.slice(-60));
    if (own(e).length) {
      let t = rng(e).getBoundingClientRect(); if (s.textOverflow === 'ellipsis' && s.overflowX !== 'visible') t = new DOMRect(Math.max(t.left, r.left), t.top, Math.min(t.width, r.width), t.height); texts.push([e, t]);
      if ((t.right > W + 1 || t.left < -1) && !scrollsX(e) && s.textOverflow !== 'ellipsis' && !e.closest('#side:not(.open)')) say('runs off the screen', e, [R(t.left), R(t.right), W]);
      if (/hidden|clip/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1) say(s.textOverflow === 'ellipsis' ? 'cut with …' : 'cut off', e, e.scrollWidth - e.clientWidth);
      if (/hidden|clip/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 3 && !/auto|scroll/.test(s.overflowY)) say('cut off below', e, e.scrollHeight - e.clientHeight);
      // spills over the edge of the nearest painted box
      for (let p = e, i = 0; p && p !== scope && i < 4; p = p.parentElement, i++) { const c = getComputedStyle(p); if ((c.backgroundColor !== 'rgba(0, 0, 0, 0)' || c.borderTopWidth !== '0px') && c.display !== 'inline') { const b = p.getBoundingClientRect(); if ((t.right > b.right + .5 || t.left < b.left - .5 || (e === p || e.parentElement === p) && !/auto|scroll/.test(c.overflowY) && (t.bottom > b.bottom + 3 || t.top < b.top - 3)) && !scrollsX(e) && s.textOverflow !== 'ellipsis') say('spills out of its box', e, { by: [R(b.left - t.left), R(t.right - b.right), R(b.top - t.top), R(t.bottom - b.bottom)] }); break; } }
    }
    if (e.matches(ctl) && !e.matches('input,select') && e.innerText && e.innerText.trim() && r.height < 140) {
      const n = lines(e); if (n > 1 && e.closest('.seg,.viewrow,.util,.brand,.ptsrow,th') ) say('label on ' + n + ' lines', e, R(r.width));
      if (n === 1 && !e.querySelector('svg,img') && s.textAlign === 'center' && !e.closest('th')) { const t = rng(e).getBoundingClientRect(); const dx = (t.left + t.right - r.left - r.right) / 2, dy = (t.top + t.bottom - r.top - r.bottom) / 2; if (Math.abs(dx) > 1.5 || Math.abs(dy) > 2.5) say('label off centre', e, [R(dx), R(dy)]); }
      // how much room is left before it would break
      if (n === 1 && s.whiteSpace !== 'nowrap' && e.closest('.seg,.viewrow')) { const w = rng(e).getBoundingClientRect().width, room = e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - w; if (room < -.5 && ![...e.querySelectorAll('*')].some(x => getComputedStyle(x).textOverflow === 'ellipsis')) say('no room to spare', e, R(room)); }
    }
    if (e.tagName === 'SELECT' || e.tagName === 'INPUT') { const c = document.createElement('canvas').getContext('2d'); c.font = s.font; const v = e.tagName === 'SELECT' ? (e.selectedOptions[0] || {}).text || '' : e.value || e.placeholder; const w = c.measureText(v).width, room = e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); if (e.type !== 'checkbox' && e.type !== 'radio' && w > room + 1) say('field cuts its text', e, { v: v.slice(0, 40), short: R(w - room) }); }
    // controls side by side: same top and height
    const kids = [...e.children].filter(k => vis(k) && k.matches('button,select,input,.seg,.ptsrow,.field') && getComputedStyle(k).position !== 'absolute');
    if (kids.length > 1) for (let i = 1; i < kids.length; i++) { const a = kids[i - 1].getBoundingClientRect(), b = kids[i].getBoundingClientRect(); if (b.left >= a.right - 2 && b.top < a.bottom && a.top < b.bottom) { const dc = (a.top + a.bottom - b.top - b.bottom) / 2, dh = a.height - b.height; if (Math.abs(dc) > 1 ) say('neighbours not level', kids[i], { off: R(dc) }); if (Math.abs(dh) > .8 && Math.abs(dh) < 12) say('neighbours differ in height', kids[i], { h: [R(a.height), R(b.height)] }); } }
    if (matchMedia('(pointer: coarse)').matches && e.matches('button,select,summary,input') && shown(r)) { const a = getComputedStyle(e, '::after'), px = v => v && v.endsWith('px') ? parseFloat(v) : 0, on = a.content !== 'none' && a.position === 'absolute'; const h = r.height - (on ? px(a.top) + px(a.bottom) : 0), w = r.width - (on ? px(a.left) + px(a.right) : 0); if (h < 24 || w < 24) say('small to tap', e, [R(w), R(h)]); }
  }
  // text on text, where both are really on top
  const top = (e, t) => { const x = Math.min(W - 1, Math.max(0, (t.left + t.right) / 2)), y = (t.top + t.bottom) / 2, h = document.elementFromPoint(x, y); return h && (h === e || e.contains(h) || h.contains(e)); };
  const vt = texts.filter(([e, t]) => shown(t) && t.width > 2 && top(e, t)).slice(0, 500);
  for (let i = 0; i < vt.length; i++) for (let j = i + 1; j < vt.length; j++) { const [a, p] = vt[i], [b, q] = vt[j]; if (a.contains(b) || b.contains(a)) continue; if (getComputedStyle(a).display === 'inline' || getComputedStyle(b).display === 'inline') continue; const ox = Math.min(p.right, q.right) - Math.max(p.left, q.left), oy = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top); if (ox > 2 && oy > 4) say('text over text', b, { over: name(a), ox: R(ox), oy: R(oy) }); }
  // floating boxes that cover each other
  const fl = ['#panel', '#legend', '.pk-zoom-in', '.pk-zoom-out', '#side.open', '#toast', '#pick-note', '#tip'].map(q => scope.querySelector(q)).filter(e => e && vis(e) && shown(e.getBoundingClientRect()));
  for (let i = 0; i < fl.length; i++) for (let j = i + 1; j < fl.length; j++) { const a = fl[i].getBoundingClientRect(), b = fl[j].getBoundingClientRect(); const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (ox > 1 && oy > 1 && !fl[i].contains(fl[j]) && !fl[j].contains(fl[i]) && !/side|tip/.test(fl[i].id + fl[j].id)) say('boxes overlap', fl[j], { with: name(fl[i]), ox: R(ox), oy: R(oy) }); }
  // text edges that nearly line up (1 to 5px apart) inside one box
  for (const box of scope.querySelectorAll('.modal .sheet, #panel, #legend, #side .scroll, #listview .card, main')) { if (!vis(box)) continue; const L = new Map(); for (const [e, t] of texts) if (box.contains(e) && !e.closest('button,.seg,select,table,svg') && t.width > 8 && t.left < box.getBoundingClientRect().left + 60) { const k = Math.round(t.left * 2) / 2; if (!L.has(k)) L.set(k, [e, 0]); L.get(k)[1]++; } const ks = [...L.keys()].sort((a, b) => a - b); const main = ks.slice().sort((a, b) => L.get(b)[1] - L.get(a)[1])[0]; for (const k of ks) if (Math.abs(k - main) >= 1 && Math.abs(k - main) <= 5) say('edge nearly lines up', L.get(k)[0], { off: k - main }); }
  const bad = [...document.fonts].filter(f => f.status === 'error').map(f => f.family); if (bad.length) out.push({ k: 'font failed', at: 'document', text: bad.join(), d: 0 });
  return out;
};
