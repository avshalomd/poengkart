import { test, expect, type Page } from '@playwright/test';
import { boot, HINT_KEY, INTRO_SEEN } from './helpers';

/* The load in its three steps: the picture the page carries, the app over it,
   the map engine under it. Each step is held back here so a test can look at
   the one before it — on a slow line a reader does the same. */
const APP = /\/assets\/.*\.js$/, ENGINE = /\/maplibre\/.*\.mjs$/;
async function hold(page: Page, what: RegExp): Promise<() => void> {
  let go = () => {};
  const gate = new Promise<void>(r => { go = r; });
  await page.route(what, async r => { await gate; await r.continue(); });
  return go;
}
const seen = (page: Page) => page.addInitScript(([a, b]) => { localStorage.setItem(a, '1'); localStorage.setItem(b, '9'); }, [INTRO_SEEN, HINT_KEY]);
const booted = (page: Page) => page.waitForFunction(() => performance.getEntriesByName('pk:boot-done').length > 0);
const engine = (page: Page) => page.waitForFunction(() => performance.getEntriesByName('pk:engine').length > 0);
/** The page's font has come and is drawn. Not document.fonts.ready: Safari keeps
    that one until the page has loaded whole, which a held script puts off. */
const fonts = async (page: Page) => {
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(r => /\.woff2/.test(r.name) && (r as PerformanceResourceTiming).responseEnd > 0));
  await page.waitForTimeout(250);
};
/** Two layouts are the same when every figure in them is, to within half a pixel. */
const same = (a: object, b: object) => {
  const parts = (x: object) => JSON.stringify(x).split(/(-?\d+\.\d)(?=[ "])/);
  const [p, q] = [parts(a), parts(b)];
  return p.length === q.length && p.every((v, i) => i % 2 ? Math.abs(+v - +q[i]) <= 0.5 : v === q[i]) ? 'the same' : { a, b };
};
/** Where everything a reader sees stands. */
const places = (page: Page) => page.evaluate(() => {
  const at = (e: Element) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(v => v.toFixed(1)).join(' ') + ' '; };
  const on = (e: Element) => { const r = e.getBoundingClientRect(); return r.left > 0 && r.top > 0 && r.right < innerWidth && r.bottom < innerHeight; };
  return {
    schools: [...document.querySelectorAll('.pk-pane > :is(.pk-dot, .pk-cluster)')].filter(on)
      .map(e => `${at(e)}${e.textContent} ${getComputedStyle(e).backgroundColor}`).sort(),
    panel: at(document.getElementById('panel')!), legend: at(document.getElementById('legend')!),
    buttons: at(document.querySelector('.maplibregl-ctrl-bottom-right')!),
  };
});

test('the page carries its first picture, and nothing in it moves as the app and the engine take over', async ({ page }) => {
  await seen(page);
  const app = await hold(page, APP), eng = await hold(page, ENGINE);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('.pk-pane .pk-cluster').first()).toBeVisible();
  await expect(page.locator('.coast')).toBeVisible();
  await expect(page.locator('#fylke-label')).toHaveText('Fylke');
  await fonts(page);
  const first = await places(page);
  expect(first.schools.length).toBeGreaterThan(3);
  app(); await booted(page);
  await expect.poll(async () => same(await places(page), first)).toBe('the same');
  eng(); await engine(page);
  await expect(page.locator('#map canvas')).toBeVisible();
  await expect.poll(async () => same(await places(page), first)).toBe('the same');
});

test('a font that comes after the first paint leaves the picture framed for the card it made', async ({ page }) => {
  await seen(page);
  const font = await hold(page, /\/fonts\/.*\.woff2$/), app = await hold(page, APP);
  // a fallback whose lines are not as tall as the page's own font, on any machine
  await page.route('/', async r => {
    const res = await r.fetch();
    await r.fulfill({ response: res, body: (await res.text()).replace(/(["']?Instrument Sans["']?),/g, '$1,monospace,') });
  });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('.pk-pane .pk-cluster').first()).toBeVisible();
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  font(); await fonts(page);
  const first = await places(page);
  app(); await booted(page);
  await expect.poll(async () => same(await places(page), first)).toBe('the same');
});

test('what is pressed before the app is there happens when it comes', async ({ page }) => {
  await seen(page);
  const app = await hold(page, APP);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('.pk-pane .pk-cluster').first()).toBeVisible();
  await page.fill('#my-points', '4,5');
  await page.click('#view-list');
  app(); await booted(page);
  await expect(page.locator('#listview')).toBeVisible();
  await expect(page.locator('#my-points')).toHaveValue(/4,5/);
  expect(await page.evaluate(() => (window as any).S.myPoints)).toBe(45);
});

test('the map answers before the engine has come, and the engine keeps what the reader did', async ({ page }) => {
  await seen(page);
  const eng = await hold(page, ENGINE);
  await page.goto('/', { waitUntil: 'commit' }); await booted(page);
  const zoom = () => page.evaluate(() => (window as any).S.map.getZoom() as number);
  const was = await zoom();
  await page.locator('.pk-pane .pk-cluster').filter({ hasText: /^\d{2,}$/ }).first().press('Enter');
  expect(await zoom()).toBeGreaterThan(was);
  // the focused cluster split: one of what it became holds the focus
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('.pk-pane'))).toBe(true);
  // a drag moves the map, and is not a press on the school it began on
  const box = (await page.locator('#map').boundingBox())!, mid = { x: box.x + box.width * .55, y: box.y + box.height * .5 };
  const center = () => page.evaluate(() => { const c = (window as any).S.map.getCenter(); return [c.lng, c.lat].map((v: number) => +v.toFixed(4)); });
  const from = await center();
  await page.mouse.move(mid.x, mid.y); await page.mouse.down(); await page.mouse.move(mid.x + 60, mid.y + 40, { steps: 4 }); await page.mouse.up();
  const to = await center();
  expect(to[0]).toBeLessThan(from[0]); expect(to[1]).toBeGreaterThan(from[1]);
  await expect(page.locator('#side')).not.toHaveClass(/open/);
  const z = await zoom();
  eng(); await engine(page);
  expect(await center()).toEqual(to);
  expect(await zoom()).toBeCloseTo(z, 6);
  await expect(page.locator('#map canvas')).toBeVisible();
  await page.locator('.pk-zoom-out').click();
  await expect.poll(zoom).toBeLessThan(z);
});

test('without the engine the map stays a map', async ({ page }) => {
  await page.route(ENGINE, r => r.abort());
  await boot(page);
  await expect(page.locator('.pk-pane .pk-cluster').first()).toBeVisible();
  await expect(page.locator('.coast')).toBeVisible();
  await page.selectOption('#map-fylke', 'Oslo');
  await page.locator('.pk-zoom-in').click();
  await expect(page.locator('#map .pk-dot, #map .pk-cluster').first()).toBeVisible();
});

test('without the full files a school still opens, shorter', async ({ page }) => {
  await page.route(/\/data\/(schools|private)\.json$/, r => r.fulfill({ status: 500, body: '' }));
  await boot(page);
  await page.click('#view-list');
  await page.locator('#listview tbody tr').first().click();
  await expect(page.locator('#s-photo .name h2')).not.toBeEmpty();
  await expect(page.locator('#side .chart-card')).toBeVisible();
});

test("a school's page stands still as the app takes over, and asks for its photo once", async ({ page }) => {
  await seen(page);
  const app = await hold(page, APP);
  await page.goto('/akershus/asker', { waitUntil: 'commit' });
  await expect(page.locator('#chart-svg svg')).toBeVisible();
  await fonts(page);
  const at = () => page.evaluate(() => ['s-hero', 's-chance', 'chart-svg', 's-list', 's-record'].map(id => {
    const r = document.getElementById(id)!.getBoundingClientRect(); return `${id} ${r.top.toFixed(0)} ${r.height.toFixed(0)}`; }));
  const img = await page.locator('#s-photo img').elementHandle();
  const first = await at();
  app(); await booted(page);
  await expect.poll(at).toEqual(first);
  expect(await page.evaluate(i => i!.isConnected, img)).toBe(true);
});

test('a reader with another language is not shown the Norwegian panel first', async ({ page }) => {
  await seen(page);
  await page.addInitScript(() => localStorage.setItem('pk-lang', 'en'));
  const app = await hold(page, APP);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#panel .brand h1')).toBeVisible();
  await expect(page.locator('#fylke-label')).toBeHidden();
  await expect(page.locator('.pk-pane .pk-cluster')).toHaveCount(0);
  app(); await booted(page);
  await expect(page.locator('#fylke-label')).toHaveText('County');
  await expect(page.locator('#legend-title')).toBeVisible();
});
