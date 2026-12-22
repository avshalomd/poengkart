import { describe, it, expect } from 'vitest';
import { mkdtempSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { vendor, sizes, FILES, VERSION, BUDGET_GZ } from '../../../tools/vendor-maplibre.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..');

describe('vendoring MapLibre', () => {
  it('copies the three runtime modules under a versioned folder and stays within the payload budget', () => {
    const dest = vendor(mkdtempSync(path.join(tmpdir(), 'ml-')));
    expect(/^\d+\.\d+\.\d+$/.test(VERSION)).toBe(true);
    for (const f of FILES) {
      expect(existsSync(path.join(dest, f)), f).toBe(true);
      expect(statSync(path.join(dest, f)).size).toBeGreaterThan(1000);
    }
    const gz = sizes(dest);
    const total = Object.values(gz).reduce((a, b) => a + b, 0);
    expect(total).toBeLessThan(BUDGET_GZ);
    // the worker's own file is small: the heavy code is the shared module it imports
    expect(gz['maplibre-gl-worker.mjs']).toBeLessThan(20 * 1024);
  });

  it('no page asks for the engine: the app does, once the first frame stands', () => {
    // 300 kB ahead of the data is what kept the schools off a phone's screen
    // for five seconds. The page may not preload it, and the app may import it
    // only where it can wait (map.ts loadEngine): a static import anywhere
    // would put it back in front of everything.
    const read = (f: string) => readFileSync(path.join(root, f), 'utf8');
    expect(read('web/src/layouts/Base.astro')).not.toMatch(/href=[^>]*\/maplibre\//);
    for (const f of readdirSync(path.join(root, 'web/src')).filter(f => f.endsWith('.ts')))
      expect(read(`web/src/${f}`), f).not.toMatch(/^import (?!type)[^;]*'maplibre-gl'/m);
    expect(read('web/src/map.ts')).toContain("import('maplibre-gl')");
    // the version is never typed out: astro.config.mjs defines it from this
    // module's VERSION, so a bump moves the vendored files and the worker's
    // address together
    expect(read('web/src/map.ts')).toContain('`/maplibre/${__MAPLIBRE_VER__}/maplibre-gl-worker.mjs`');
    expect(read('astro.config.mjs')).toMatch(/__MAPLIBRE_VER__:\s*JSON\.stringify\(MAPLIBRE_VER\)/);
  });
});
