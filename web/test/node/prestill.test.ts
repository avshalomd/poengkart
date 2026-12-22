import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataset } from '../../src/data';
import { shownSchools } from '../../src/helpers';
import { dressSheet, dressShell, fillShell, ownSchool } from '../../src/prerender';
import { prestill, SHEET_PARTS, stillSheet } from '../../src/prestill';
import { S } from '../../src/state';
import type { Model } from '../../src/types';

const here = path.dirname(fileURLToPath(import.meta.url));
const shell = readFileSync(path.join(here, '../../src/shell.html'), 'utf8');
const model: Model = JSON.parse(readFileSync(path.join(here, '../data/model.json'), 'utf8'));
const data = loadDataset();
const still = () => prestill(shell, data, model, []);

describe('the picture the page carries', () => {
  it('is drawn in the build, and leaves the build as it found it', () => {
    expect(typeof document).toBe('undefined');
    const lens = S.mapCat, map = S.map;
    still();
    expect(typeof document).toBe('undefined');
    expect(typeof window).toBe('undefined');
    expect([S.mapCat, S.map]).toEqual([lens, map]);
  });
  it('holds every school the app would show, at every zoom', () => {
    const d = still().data;
    S.DATA = data;
    const n = shownSchools().filter(s => s.lat).length;
    for (const [z, dots] of Object.entries(d.at))
      expect(dots.reduce((a, [, , , , text]) => a + (Number(text) || 1), 0), `zoom ${z}`).toBe(n);
    S.DATA = null;
  });
  it('names its colours rather than fixing them, so either theme can answer', () => {
    const s = still();
    for (const [, css] of s.data.looks) expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
    expect(s.legend).toContain('background:var(--seq-');
    // a dot is filled, not only ringed: an emulated page drops colours it cannot compute
    const dots = s.data.looks.filter(([c]) => c === 'pk-dot');
    expect(dots.length).toBeGreaterThan(0);
    for (const [, css] of dots) expect(css).toMatch(/background-color:color-mix\(in srgb, var\(--/);
  });
  it('goes into the shell in its three places, and the shell’s own comments stay out', () => {
    const html = dressShell(shell, still(), true);
    expect(html).toContain('<div id="map" class="maplibregl-map"><div class="stillmap">');
    expect(html).toContain('>Fylke</label>');
    expect(html).toContain('id="still-data"');
    expect(html.match(/<!--/g)).toEqual(['<!--']);        // <!--fylker-->, filled by the layout
    for (const id of ['panel', 'map', 'listview', 'side', 'legend', 'intro', 'toast'])
      expect(html.match(new RegExp(`id="${id}"`, 'g')), id).toHaveLength(1);
    // a school's page opens on the school: no country, no dots
    const own = dressShell(shell, still(), false);
    expect(own).not.toContain('class="coast"');
    expect(own).not.toContain('still-data');
    expect(own).toContain('pk-zoom-in');
    expect(() => dressShell(shell.replace('id="legend"', 'id="key"'), still(), true)).toThrow(/anchor/);
  });
  it("a school's page carries its chart, its line on the chances and the school itself", () => {
    const s = data.schools.find(x => x.name === 'Asker')!;
    const parts = stillSheet(shell, s, data, model, []);
    expect(Object.keys(parts)).toEqual([...SHEET_PARTS]);
    const html = dressSheet(fillShell(shell, s, data), parts);
    expect(html).toContain('id="the-chart"');
    expect(html).toMatch(/<div class="chance prompt" id="s-chance"><div data-here="[^"]+">[^<]+/);
    expect(html).toMatch(/<label id="s-pts-label"[^>]*>[^<]+/);
    // each part replaced the whole of what it stands for: nothing left over to
    // close the sheet early and put its rows outside it
    const divs = (h: string) => [h.match(/<div\b/g)!.length, h.match(/<\/div>/g)!.length];
    expect(divs(html)[0]).toBe(divs(html)[1]);
    for (const id of ['s-notes', 's-list', 'chart-svg', 's-points', 'chart-data']) expect(html.match(new RegExp(`id="${id}"`, 'g')), id).toHaveLength(1);
    const carried = JSON.parse(ownSchool(s).match(/>([\s\S]*)<\/script>/)![1]);
    const { _pk, ...rest } = s;
    expect(carried).toEqual(rest);
  });
});
