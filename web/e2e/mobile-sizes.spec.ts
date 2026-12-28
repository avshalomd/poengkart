import { test, expect, type Page } from '@playwright/test';
import { boot } from './helpers';

// Every main flow was looked at on small phones, sideways and with the largest
// text (27 Dec 2026). These are the faults found there that measure plainly.
const start = async (page: Page, width: number, height: number, font = '') => {
  await page.setViewportSize({ width, height });
  await page.addInitScript(f => { if (f) localStorage.setItem('pk-font', f); }, font);
  await boot(page);
};

for (const [width, height, font] of [[320, 568, ''], [360, 640, ''], [360, 640, 'xl'], [667, 331, ''], [667, 331, 'xl']] as const) {
  test(`the average is shown whole at ${width}x${height} ${font}`, async ({ page }) => {
    await start(page, width, height, font);
    await page.fill('#my-points', '4,25');
    await page.press('#my-points', 'Enter');
    // folding narrows the field, and it was cut to «4,»
    await page.locator('#legend-more > summary').click();
    await expect.poll(() => page.locator('#my-points').evaluate((e: HTMLInputElement) => {
      const s = getComputedStyle(e), c = document.createElement('canvas').getContext('2d')!;
      c.font = s.font;
      return e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - c.measureText(e.value).width;
    }), { message: 'the field has room for its figure' }).toBeGreaterThan(0);
  });
}

test('the unfolded legend leaves the control card clear, and gives it back', async ({ page }) => {
  await start(page, 320, 568);
  const folded = () => page.evaluate(() => document.body.classList.contains('panel-folded'));
  const before = await folded();
  await page.locator('#legend-more > summary').click();
  await expect.poll(() => page.evaluate(() =>
    document.getElementById('legend')!.getBoundingClientRect().top - document.getElementById('panel')!.getBoundingClientRect().bottom),
  { message: 'the legend starts below the card' }).toBeGreaterThanOrEqual(0);
  await page.locator('#legend-more > summary').click();
  await expect.poll(folded).toBe(before);
});

test('a dialog keeps its title and ✕ in sight at the largest text', async ({ page }) => {
  await start(page, 360, 640, 'xl');
  await page.click('#settings-btn');
  const sheet = page.locator('#settings .sheet');
  await sheet.evaluate(e => { e.scrollTop = e.scrollHeight; });
  expect(await sheet.evaluate(e => e.scrollTop), 'the sheet scrolls at this size').toBeGreaterThan(0);
  const at = await page.evaluate(() => {
    const s = document.querySelector('#settings .sheet')!.getBoundingClientRect();
    const x = document.querySelector('#settings .sheet .x')!.getBoundingClientRect();
    const h = document.querySelector('#settings .sheet .head')!.getBoundingClientRect();
    return { x: x.top - s.top, h: h.top - s.top, hit: !!document.elementFromPoint(x.x + x.width / 2, x.y + x.height / 2)?.closest('.x') };
  });
  expect(at.x).toBeGreaterThanOrEqual(0);
  expect(Math.abs(at.h), 'nothing shows above the title').toBeLessThan(2);
  expect(at.hit, 'the ✕ can be pressed').toBe(true);
});

test('no setting breaks its choices in the middle of a word', async ({ page }) => {
  await start(page, 320, 568, 'xl');
  await page.click('#settings-btn');
  const lines = await page.locator('#settings .seg button').evaluateAll(els => els.filter(e => e.textContent!.trim()).map(e => {
    const r = document.createRange(); r.selectNodeContents(e);
    return [e.textContent, new Set([...r.getClientRects()].map(q => Math.round(q.top))).size];
  }));
  expect(lines.filter(([, n]) => n !== 1)).toEqual([]);
});

test('the list is no wider than the phone at the largest text', async ({ page }) => {
  await start(page, 360, 640, 'xl');
  await page.click('#view-list');
  await expect(page.locator('#listview table').first()).toBeVisible();
  // it slides in from the right: measured where it comes to rest
  await expect.poll(() => page.locator('#listview table').first().evaluate(e => e.getBoundingClientRect().right - innerWidth)).toBeLessThanOrEqual(0);
});
