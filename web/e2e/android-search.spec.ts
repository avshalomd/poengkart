import { test, expect, type Page } from '@playwright/test';
import { boot } from './helpers';

/* The search is a round button that stretches over the Kart/Liste/Rådgiver row,
   the same on a phone and a desktop. */
const ready = async (page: Page, adv: boolean, font = '') => {
  await page.addInitScript(([a, f]) => {
    if (a) localStorage.setItem('pk-adv', '1');
    if (f) localStorage.setItem('pk-font', f as string);
  }, [adv, font] as const);
  await boot(page);
};
const box = async (page: Page, sel: string) => (await page.locator(sel).boundingBox())!;

const SIZES = [[320, 568, ''], [320, 568, 'xl'], [375, 667, ''], [667, 331, ''], [820, 1100, ''], [1280, 720, ''], [1280, 720, 'xl']] as const;
for (const [width, height, font] of SIZES) for (const adv of [false, true]) {
  test(`the search button is round and opens over its row, ${width}x${height} ${font || 'n'}${adv ? ' with Rådgiver' : ''}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await ready(page, adv, font);
    const b = await box(page, '#searchov-btn');
    expect(Math.abs(b.width - b.height), 'round').toBeLessThanOrEqual(1.5);
    const row = await box(page, '.viewrow');
    await page.click('#searchov-btn');
    await expect(page.locator('#ov-q')).toBeFocused();
    const o = await box(page, '#ov-box');
    expect(Math.abs(o.y - row.y)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(o.height - row.height)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(o.x + o.width - row.x - row.width)).toBeLessThanOrEqual(1.5);
    // it hides the switch, from the button's own place to the end of the row
    expect(o.x).toBeLessThanOrEqual(b.x + 1.5);
    // the whole placeholder is read
    const cut = await page.evaluate(() => {
      const q = document.getElementById('ov-q') as HTMLInputElement, c = document.createElement('canvas').getContext('2d')!;
      const s = getComputedStyle(q), ph = getComputedStyle(q, '::placeholder');
      c.font = `${s.fontWeight} ${ph.fontSize} ${s.fontFamily}`;
      return c.measureText(q.placeholder).width - (q.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight));
    });
    expect(cut).toBeLessThanOrEqual(0);

    await page.keyboard.type('bergen');
    const last = page.locator('#ov-list .opt').last();
    await last.scrollIntoViewIfNeeded();
    const l = await box(page, '#ov-list'), e = await box(page, '#ov-list .opt:last-of-type');
    expect(l.y + l.height).toBeLessThanOrEqual(height);
    expect(e.y + e.height).toBeLessThanOrEqual(height);
    // no name runs out of the list (a pixel is Safari's rounding), and it cannot be pushed sideways
    const side = await page.evaluate(() => { const x = document.getElementById('ov-list')!; return [x.scrollWidth - x.clientWidth, getComputedStyle(x).overflowX]; });
    expect(side[0]).toBeLessThanOrEqual(1);
    expect(side[1]).toBe('hidden');

    await page.keyboard.press('Escape');
    await expect(page.locator('#searchov')).toBeHidden();
    await expect(page.locator('#searchov-btn')).toBeFocused();
  });
}

test('the stretched search closes on the cross, on a press outside and on Back', async ({ page }) => {
  await ready(page, true);
  const shut = async (how: () => Promise<unknown>) => {
    await page.click('#searchov-btn');
    await expect(page.locator('#ov-q')).toBeFocused();
    await how();
    await expect(page.locator('#searchov')).toBeHidden();
    await expect(page.locator('#view-map')).toBeVisible();
  };
  await shut(() => page.click('#ov-x'));
  const v = page.viewportSize()!;
  await shut(() => page.mouse.click(v.width - 8, v.height - 8));
  await shut(() => page.goBack());
});

test('the stretched search follows its row when the window changes', async ({ page }) => {
  await ready(page, false);
  await page.click('#searchov-btn');
  const v = page.viewportSize()!;
  await page.setViewportSize({ width: v.width - 40, height: v.height });
  await expect.poll(async () => {
    const o = await box(page, '#ov-box'), r = await box(page, '.viewrow');
    return Math.round(Math.abs(o.x + o.width - r.x - r.width) + Math.abs(o.y - r.y));
  }).toBeLessThanOrEqual(2);
});

test('the search opens over the row on the Rådgiver page too', async ({ page }) => {
  await page.route('**/api/radgiver', r => r.fulfill({ json: { in: true, email: 'kari@skole.no', name: 'Kari', role: 'radgiver', work: 'Skolen', joined: true, admin: false, talks: [] } }));
  await boot(page, '/radgiver');
  await expect(page.locator('body')).toHaveClass(/view-adv/);
  await page.click('#searchov-btn');
  await expect(page.locator('#ov-q')).toBeFocused();
  await page.keyboard.type('berg');
  await expect(page.locator('#ov-list .opt').first()).toBeVisible();
  const o = await box(page, '#ov-box'), r = await box(page, '.viewrow');
  expect(Math.abs(o.y - r.y)).toBeLessThanOrEqual(1.5);
  await page.keyboard.press('Escape');
  await expect(page.locator('#searchov')).toBeHidden();
  await expect(page.locator('body')).toHaveClass(/view-adv/);
});
