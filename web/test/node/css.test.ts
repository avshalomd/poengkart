import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';

/* The stylesheet read as text. Two rules the cascade enforces silently — an
   undefined custom property and a rule that loses on specificity both look
   exactly like working CSS in the file. */
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src');
// the rådgiver view's sheet comes on top of app.css and is held to the same rules
const sheets = ['app', 'radgiver', 'page'].map(f => [f, postcss.parse(readFileSync(path.join(src, `styles/${f}.css`), 'utf8'))] as const);
const css = ['app', 'radgiver'].map(f => readFileSync(path.join(src, `styles/${f}.css`), 'utf8')).join('\n');

describe('app.css', () => {
  it('reads no custom property that nothing anywhere defines', () => {
    // `font: 600 18px/1 var(--font, inherit)` shipped once. --font is defined
    // nowhere, so the fallback stood — and `inherit` is a CSS-wide keyword,
    // which inside a shorthand makes the whole declaration invalid at
    // computed-value time: the zoom glyphs quietly fell back to 14px/400.
    const declared = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
    // the app writes the rest itself: style.setProperty('--ctrl-lift', …) and
    // the inline style="--photo-pos:…" the templates carry
    let app = readFileSync(path.join(src, 'layouts/Base.astro'), 'utf8');
    for (const f of readdirSync(src)) if (f.endsWith('.ts')) app += readFileSync(path.join(src, f), 'utf8');
    const written = new Set([...app.matchAll(/(--[\w-]+)\s*(?::|['"`]\s*,)/g)].map(m => m[1]));
    const used = [...new Set([...css.matchAll(/var\(\s*(--[\w-]+)/g)].map(m => m[1]))];
    expect(used.filter(v => !declared.has(v) && !written.has(v))).toEqual([]);
  });

  it('sets no label in capitals and no coloured edge on the left of a box', () => {
    expect(css).not.toMatch(/text-transform:\s*uppercase/);
    expect(css).not.toMatch(/border-left:\s*[1-9]\d*px solid var\(--(accent|warn|danger|good)\)/);
  });

  it('keeps to seven text sizes, one column and one dialog width (docs/ui-rules.md)', () => {
    const page = readFileSync(path.join(src, 'styles/page.css'), 'utf8');
    const sizes = [...(css + page + readFileSync(path.join(src, 'chart.ts'), 'utf8')).matchAll(/font(?:-size)?[:=]\s*"?(?:\d{3} )?([\d.]+)(?:px|")/g)].map(m => +m[1]);
    expect([...new Set(sizes)].sort((a, b) => a - b)).toEqual([12, 13, 14, 16, 19, 24, 32]);
    // page.css's 892px is the list's 860 and its own 16px sides
    expect(css).toMatch(/#listview \.card \{ max-width: 860px/);
    expect(page).toMatch(/main \{ max-width: 892px;[^}]*padding: 16px 16px/);
    expect(css).not.toMatch(/\.sheet \{ max-width/);
  });

  it('zeroes the zoom capsule’s last border with a rule that can win', () => {
    // `.pk-zoom-out { border-bottom: 0 }` (0,1,0) lost to
    // `.maplibregl-ctrl-group button.pk-zoom { border-bottom: 1px solid … }`
    // (0,2,1), and a hairline stayed across the capsule's rounded bottom
    const rule = css.match(/([^{}]*\.pk-zoom-out[^{}]*)\{([^}]*border-bottom:\s*0[^}]*)\}/);
    expect(rule, 'nothing zeroes the last zoom button’s bottom border').toBeTruthy();
    expect(rule![1]).toContain('.maplibregl-ctrl-group button.pk-zoom-out');
  });

  it('says with the pointer that a dot and a cluster are both buttons', () => {
    // Leaflet gave both of them `cursor: pointer` through .leaflet-interactive;
    // the pane's own elements inherit nothing, and the cluster stood under an
    // arrow cursor while the dot beside it had a hand
    for (const sel of ['.pk-dot', '.pk-cluster']) {
      const rule = css.match(new RegExp(`\\n\\s*\\${sel}\\s*\\{([^}]*)\\}`));
      expect(rule, `${sel} has no rule of its own`).toBeTruthy();
      expect(rule![1], sel).toMatch(/cursor:\s*pointer/);
    }
  });

  // `@media (hover: hover) and (pointer: fine)` holds the hover states and only
  // them, in every sheet. A rule that lands there by accident never reaches a
  // phone: the bug button on a school's photo took its place, its centring and
  // its icon size from inside, and was 28px in a 40px circle on every touch
  // screen. A :hover outside it sticks after a tap, and the tapped control sits
  // there looking chosen. The one thing a mouse may have alone is a part that
  // waits out of sight until it is pointed at: opacity and nothing else.
  for (const [name, root] of sheets) it(`${name}.css: hover states and the hover query hold the same rules`, () => {
    const hoverOnly: string[] = [], sticky: string[] = [];
    root.walkRules(r => {
      let inside = false;
      const waits = r.nodes.every(n => n.type === 'decl' && n.prop === 'opacity');
      for (let p: any = r.parent; p; p = p.parent) if (p.type === 'atrule' && /hover:\s*hover/.test(p.params)) inside = true;
      for (const sel of r.selectors) if (inside !== sel.includes(':hover') && !(inside && waits)) (inside ? hoverOnly : sticky).push(`${r.source!.start!.line}: ${sel}`);
    });
    expect(hoverOnly, 'these reach a mouse but never a phone').toEqual([]);
    expect(sticky, 'these stay lit on a phone after a tap').toEqual([]);
  });

  // #tip's transition named its duration and not its curve, and `all` moves what
  // nobody meant to move (a font, a width) when a theme or a size changes
  for (const [name, root] of sheets) it(`${name}.css: a transition names what moves and how`, () => {
    const loose: string[] = [];
    root.walkDecls(/^transition(-property)?$/, d => {
      for (const part of postcss.list.comma(d.value)) {
        if (/^(none|inherit)$/.test(part) || /^[\w-]+ 0s\b/.test(part)) continue;   // a switch has no curve
        if (/\ball\b/.test(part) || d.prop === 'transition' && !/ease|linear|cubic-bezier|steps|var\(/.test(part)) loose.push(`${d.source!.start!.line}: ${part}`);
      }
    });
    expect(loose).toEqual([]);
  });

  it('gives the map’s own buttons the accent focus ring, not the engine’s blue glow', () => {
    // maplibre-gl.css sets `outline: none` on `.maplibregl-ctrl-group button`
    // (0,1,1), which beats the app's bare `:focus-visible` (0,1,0), and paints
    // `box-shadow: 0 0 2px 2px #0096ff` on `:focus` and again on
    // `:focus:focus-visible` (0,3,1) — which a plain `:focus` rule cannot undo
    const ring = css.match(/\.maplibregl-ctrl-group button:focus-visible\s*\{([^}]*)\}/);
    expect(ring, 'nothing gives the map’s buttons the accent ring').toBeTruthy();
    expect(ring![1]).toContain('outline: 2px solid var(--accent)');
    const glow = css.match(/([^{}]*button:focus:focus-visible[^{}]*)\{([^}]*)\}/);
    expect(glow, 'the engine’s blue focus glow is never zeroed').toBeTruthy();
    expect(glow![1]).toContain('.maplibregl-ctrl-group');
    expect(glow![2]).toMatch(/box-shadow:\s*none/);
  });
});
