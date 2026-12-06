import { test, expect, type Page } from '@playwright/test';
import { boot } from './helpers';

// Android-only concerns (Android report, 5 Dec 2026: «the colours looked all
// wrong, much darker»). Browsers on Android darken pages by themselves: Chrome's
// auto dark theme for web pages and Samsung Internet's force dark. Chrome's can
// be emulated through CDP; Samsung Internet's own algorithm cannot, so what is
// checked for it is the declaration it reads.
test.skip(({ isMobile, browserName }) => !isMobile || browserName !== 'chromium', 'Android Chrome only');

test('the page declares its own light and dark themes before any stylesheet', async ({ page }) => {
  await boot(page);
  const head = await page.evaluate(() => {
    const els = [...document.head.children];
    const meta = els.findIndex(e => e.matches('meta[name="color-scheme"]'));
    const css = els.findIndex(e => e.matches('link[rel="stylesheet"], style'));
    return { content: (els[meta] as HTMLMetaElement | undefined)?.content ?? null, meta, css };
  });
  expect(head.content).toBe('light dark');
  expect(head.meta).toBeLessThan(head.css);
});

/** The painted colour of one pixel, after any darkening the browser applied. */
async function pixel(page: Page, x: number, y: number): Promise<number[]> {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
  return page.evaluate(async b64 => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = 1;
    const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
    return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, png.toString('base64'));
}

// «We almost couldn't see the difference between the colours of the items on
// the map»: the dots were ringed in the card's white (#fff, or #171b21 in
// dark), which stood 1.0–1.2:1 on the tiles, and the scale's palest bin (light)
// and darkest bin (dark) are under 3:1 against the land themselves, so those
// dots had no visible edge. The ring is now the marker's boundary: WCAG 1.4.11
// asks 3:1 of it against what it sits on, here the style's land and water.
test('every school’s dot is ringed in a colour that stands 3:1 on the map’s land and water', async ({ page }) => {
  await boot(page, '/?f=Vestland');
  const res = await page.evaluate(async () => {
    const dark = getComputedStyle(document.documentElement).colorScheme.includes('dark');
    const style = await (await fetch(dark ? '/map/dark-matter.json' : '/map/voyager.json')).json();
    const paint = (id: string) => style.layers.find((l: any) => l.id === id)?.paint;
    const grounds: string[] = [paint('background')['background-color'], paint('water')['fill-color']];
    const rgb = (c: string) => {
      const x = document.createElement('i'); x.style.color = c; document.body.appendChild(x);
      const v = getComputedStyle(x).color.match(/[\d.]+/g)!.slice(0, 3).map(Number); x.remove(); return v;
    };
    const lum = ([r, g, b]: number[]) => [r, g, b].map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a: number[], b: number[]) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const rings = [...new Set([...document.querySelectorAll<HTMLElement>('#map .pk-dot:not(.pk-priv)')]
      .filter(d => getComputedStyle(d).borderTopStyle === 'solid')
      .map(d => getComputedStyle(d).borderTopColor))];
    return { dark, rings, worst: Math.min(...rings.flatMap(r => grounds.map(g => ratio(rgb(r), rgb(g))))) };
  });
  expect(res.rings.length, 'dots on the map').toBeGreaterThan(0);
  expect(res.worst, `rings ${res.rings} (${res.dark ? 'dark' : 'light'})`).toBeGreaterThanOrEqual(3);
});

test('Chrome’s auto dark theme leaves the app’s own dark theme as drawn', async ({ page, context }) => {
  test.skip(test.info().project.use.colorScheme !== 'dark', 'dark phone only');
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setAutoDarkModeOverride', { enabled: true });
  await boot(page);
  // the county select's field is --surface-solid; Chrome repaints a page it
  // darkens (a light root) and leaves one whose root says color-scheme: dark
  const box = (await page.locator('#map-fylke').boundingBox())!;
  const painted = await pixel(page, Math.round(box.x + box.width - 30), Math.round(box.y + box.height / 2));
  const own = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--surface-solid').trim());
  const want = [1, 3, 5].map(i => parseInt(own.slice(i, i + 2), 16));
  painted.forEach((v, i) => expect(Math.abs(v - want[i]), `channel ${i}: ${painted} vs ${own}`).toBeLessThanOrEqual(3));
});
