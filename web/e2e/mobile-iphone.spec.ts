import { test, expect, type Page } from '@playwright/test';
import { boot, openSchool } from './helpers';

// What Safari leaves a page on the iPhones sold or in use in December 2026, its
// toolbar shown (SE, 16e, 17 Pro, Pro Max). The app was gone through at these
// sizes; these are the faults found there that measure plainly.
test.skip(({ isMobile }) => !isMobile, 'phone only');
const SIZES = [[375, 549], [390, 699], [402, 714], [440, 796]] as const;
const start = async (page: Page, [width, height]: readonly [number, number], prefs: Record<string, string> = {}, path = '/') => {
  await page.setViewportSize({ width, height });
  await page.addInitScript(p => { for (const k in p) localStorage.setItem(k, p[k]); }, prefs);
  await boot(page, path);
};
const average = async (page: Page, v = '4,25') => { await page.fill('#my-points', v); await page.press('#my-points', 'Enter'); await expect(page.locator('#legend')).toHaveClass(/by-chance/); };

for (const size of SIZES) for (const lang of ['no', 'en']) {
  test(`every setting keeps to one line at ${size[0]} ${lang}`, async ({ page }) => {
    await start(page, size, { 'pk-lang': lang });
    await page.locator('#settings-btn').tap();
    await expect(page.locator('#settings')).toBeVisible();
    const off = await page.evaluate(() => [...document.querySelectorAll('#settings .row')].filter(r => {
      const [a, b] = [r.firstElementChild!, r.querySelector('.seg, button')!].map(e => e.getBoundingClientRect());
      return Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) > 3;
    }).map(r => r.textContent));
    expect(off).toEqual([]);
  });
}

for (const size of SIZES) {
  test(`the header stands still between the map and the list at ${size[0]}`, async ({ page }) => {
    await start(page, size);
    const row = () => page.evaluate(() => ['.brand', '.viewrow', '#view-toggle'].map(q => { const r = document.querySelector(q)!.getBoundingClientRect(); return [q, Math.round(r.top), Math.round(r.height)]; }));
    const map = await row();
    await page.locator('#view-list').tap();
    await expect(page.locator('#listview')).toBeVisible();
    await expect.poll(row).toEqual(map.map(([q]) => [q, expect.any(Number), map.find(m => m[0] === q)![2]]));
    const list = await row();
    expect(Math.max(...list.map((r, i) => Math.abs((r[1] as number) - (map[i][1] as number)))), 'no part of it moves by more than the card’s own margin').toBeLessThanOrEqual(8);
  });
}

for (const size of SIZES.slice(1)) {
  test(`an average leaves the level beside the legend’s title and every school in sight at ${size[0]}`, async ({ page }) => {
    await start(page, size);
    await average(page);
    const line = await page.evaluate(() => [...document.querySelectorAll('#legend-title > .tipped, #legend-title button.lv')].map(e => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; }));
    expect(line).toHaveLength(2);
    expect(Math.abs(line[0] - line[1]), 'the level’s switch is on the title’s line').toBeLessThan(5);
    // the cards have grown over the map: it is framed again
    await expect.poll(() => page.evaluate(() => {
      const top = document.getElementById('panel')!.getBoundingClientRect().bottom, foot = document.getElementById('legend')!.getBoundingClientRect().top;
      return [...document.querySelectorAll('#map :is(.pk-cluster, .pk-dot:not(.pk-priv))')].map(e => e.getBoundingClientRect())
        .filter(r => r.width && ((r.top + r.bottom) / 2 < top || (r.top + r.bottom) / 2 > foot)).length;
    }), { message: 'clusters whose middle lies under a card' }).toBe(0);
  });
}

test('a map the reader has moved is not framed again by an average', async ({ page }) => {
  await start(page, [402, 714]);
  await page.locator('.pk-zoom-in').tap();
  const at = () => page.evaluate(() => [...document.querySelectorAll('#map :is(.pk-cluster, .pk-dot)')].map(e => e.getBoundingClientRect()).filter(r => r.width).map(r => r.left + r.width / 2).sort((a, b) => a - b));
  await page.waitForTimeout(900);
  const before = await at();
  await average(page);
  await page.waitForTimeout(900);
  const after = await at();
  expect(after.length).toBe(before.length);
  expect(Math.max(...after.map((x, i) => Math.abs(x - before[i])))).toBeLessThan(2);
});

test('a head pressed in the list explains itself beside the list, not in the window’s corner', async ({ page }) => {
  await start(page, [402, 714]);
  await page.locator('#view-list').tap();
  await page.locator('#listview th.col-value button').tap();
  const near = () => page.evaluate(() => {
    const t = document.getElementById('tip')!.getBoundingClientRect(), h = document.querySelector('#listview th.col-value')!.getBoundingClientRect();
    return t.height ? Math.min(Math.abs(h.top - t.bottom), Math.abs(t.top - h.bottom)) : 999;
  });
  await expect.poll(near).toBeLessThan(12);
  // and a figure in a row opens its school with no loose explanation over it
  await page.locator('#listview tbody tr td.cut').first().tap();
  await expect(page.locator('#side')).toHaveClass(/open/);
  await expect(page.locator('#tip')).toBeHidden();
});

test('a programme low on the school’s page opens its chart in sight, in text of 12px and more', async ({ page }) => {
  await start(page, [402, 714]);
  await openSchool(page, 'Vestland', 'Førde vidaregåande skule');
  const row = page.locator('#s-list .prow').nth(3);
  await row.evaluate(e => { const sc = document.querySelector('#side > .scroll')!; sc.scrollTop += e.getBoundingClientRect().bottom - sc.getBoundingClientRect().bottom + 4; });
  await row.locator('button.nm').tap();
  await expect.poll(() => page.evaluate(() => document.querySelector('.chart-card')!.getBoundingClientRect().bottom - innerHeight)).toBeLessThanOrEqual(0);
  const small = await page.evaluate(() => {
    const svg = document.getElementById('the-chart') as unknown as SVGSVGElement, k = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    return [...svg.querySelectorAll('text')].filter(t => parseFloat(getComputedStyle(t).fontSize) * k < 11.9).map(t => t.textContent);
  });
  expect(small).toEqual([]);
});

test('a wish that is refused says why where it is pressed', async ({ page }) => {
  await start(page, [402, 714], { 'pk-listmode': 'areas' });
  await page.locator('#view-list').tap();
  // three programmes are the most a Vg1 application holds
  const said = page.locator('#pick-note.show');
  for (let i = 0; i < 40 && !(await said.count()); i++) {
    const b = page.locator('#listview .pick:not(.on)').nth(i);
    await b.scrollIntoViewIfNeeded();
    await b.tap();
  }
  await expect(said).toBeInViewport();
});

test('turning the phone keeps the school that was found', async ({ page }) => {
  await start(page, [402, 714]);
  await page.locator('#searchov-btn').tap();
  await page.fill('#ov-q', 'Førde');
  await page.locator('#ov-list [role=option]').first().tap();
  await page.waitForTimeout(1200);
  const zoomed = () => page.evaluate(() => document.querySelectorAll('#map .pk-dot').length);
  if (await page.locator('#side.open').count()) await page.locator('#side .close:not(.bug)').tap();
  await expect.poll(zoomed).toBe(1);        // flown there, and no other school near
  await page.setViewportSize({ width: 750, height: 340 });
  await page.waitForTimeout(500);
  await page.setViewportSize({ width: 402, height: 714 });
  await page.waitForTimeout(500);
  expect(await zoomed()).toBe(1);
});

for (const [font, px] of [['', 24], ['xl', 31]] as const) {
  test(`a county’s page follows the theme and the text size ${font}`, async ({ page }) => {
    await page.setViewportSize({ width: 402, height: 714 });
    await page.addInitScript(f => { localStorage.setItem('pk-theme', 'dark'); if (f) localStorage.setItem('pk-font', f); }, font);
    await page.goto('/akershus');
    const [bg, h] = await page.evaluate(() => [getComputedStyle(document.body).backgroundColor, document.querySelector('h1')!.getBoundingClientRect().height / Math.max(1, Math.round(document.querySelector('h1')!.getBoundingClientRect().height / (24 * 1.2)))]);
    expect(bg.match(/\d+/g)!.slice(0, 3).every(n => +n < 60), `dark: ${bg}`).toBe(true);
    expect(h as number).toBeGreaterThan(px * .9);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('the legend stands as wide as the control card, with an average too', async ({ page }) => {
  await start(page, SIZES[2]);
  const edges = (id: string) => page.locator(id).evaluate((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; });
  expect(await edges('#legend')).toEqual(await edges('#panel'));
  await average(page);
  expect(await edges('#legend')).toEqual(await edges('#panel'));
});

test('sideways the list has the note under its fields on one line', async ({ page }) => {
  await start(page, [750, 340]);
  await average(page);
  await page.locator('#view-list').tap();
  await expect(page.locator('#listview')).toBeVisible();
  const h = await page.locator('#pts-note').evaluate((e) => e.getBoundingClientRect().height);
  expect(h).toBeLessThan(20);
  const left = (id: string) => page.locator(id).evaluate((e) => Math.round(e.getBoundingClientRect().left));
  expect(Math.abs(await left('#pts-note') - await left('#map-fylke'))).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const lang of ['no', 'en']) test(`the note and «Hvor bor du?» share a line at 390 ${lang}`, async ({ page }) => {
  await start(page, SIZES[1], { 'pk-lang': lang });
  await average(page);
  const mid = (id: string) => page.locator(id).evaluate((e) => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; });
  await expect(page.locator('#home-row .homesel, #home-row button').first()).toBeVisible();
  expect(Math.abs(await mid('#pts-note') - await mid('#home-row'))).toBeLessThan(6);
});

test('turning the phone frames the map again and throws nothing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await start(page, SIZES[2]);
  await average(page);
  for (const [width, height] of [[750, 340], [402, 714]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
  }
  await expect(page.locator('#panel-sum')).toBeHidden();
  const under = await page.evaluate(() => {
    const p = document.getElementById('panel')!.getBoundingClientRect().bottom, l = document.getElementById('legend')!.getBoundingClientRect().top;
    return [...document.querySelectorAll('.maplibregl-marker')].map(e => e.getBoundingClientRect()).filter(r => r.width >= 28 && (r.top + r.height / 2 < p || r.top + r.height / 2 > l)).length;
  });
  expect(under).toBe(0);
  expect(errors).toEqual([]);
});

test('a school closed after an average and a wish leaves a card that fits', async ({ page }) => {
  await start(page, SIZES[0], {}, '/akershus/asker');
  await page.locator('#s-points').fill('4,1');
  await page.locator('#s-points').press('Enter');
  await page.locator('#s-list .pick').first().tap();
  await page.locator('#s-photo .close:not(.bug)').tap();
  await expect(page.locator('#side')).not.toHaveClass(/open/);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => { const p = document.getElementById('panel')!; return p.scrollHeight - p.clientHeight; })).toBeLessThanOrEqual(6);
  // and no menu stands ringed as if it had been chosen
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('SELECT');
});

test('Rådgiver has no field for the average', async ({ page }) => {
  await start(page, SIZES[2], { 'pk-adv': '1' });
  await page.locator('#view-adv').tap();
  await expect(page.locator('#advisor')).toBeVisible();
  await expect(page.locator('#pts-field')).toBeHidden();
});
