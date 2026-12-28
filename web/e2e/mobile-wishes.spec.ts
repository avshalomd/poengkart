import { test, expect, type Page } from '@playwright/test';
import { boot, seedWishes } from './helpers';

// The wish list on a phone (Android report, 5 Dec 2026: «we couldn't find the
// list»). On a phone the list lives in the top card, which the school sheet
// covers while a wish is added and which folds on the first touch of the map.
test.skip(({ isMobile }) => !isMobile, 'phone only');

/** The fold row is drawn inside the card's visible box and takes a tap at its centre. */
const wishRowInSight = (page: Page) => page.evaluate(() => {
  const row = document.getElementById('choices-fold'), card = document.getElementById('panel');
  if (!row || !card) return 'missing';
  const r = row.getBoundingClientRect(), c = card.getBoundingClientRect();
  if (!r.height) return 'not drawn';
  if (r.top < c.top - 1 || r.bottom > c.bottom + 1) return `outside the card (${Math.round(r.bottom)} > ${Math.round(c.bottom)})`;
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return hit && row.contains(hit) ? 'ok' : `covered by ${hit?.id || hit?.className}`;
});

test('a wish added after the map was touched is in sight once the sheet closes', async ({ page }) => {
  await boot(page, '/?f=Oslo');
  const vp = page.viewportSize()!;
  // the first touch on the map folds the card (foldPanel in web/src/map.ts)
  // on bare map, not on a dot: that opens its school
  const at = await page.evaluate(vp => {
    for (let y = vp.height / 2 + 40; y > vp.height * .3; y -= 8) for (let x = 24; x < vp.width - 80; x += 8) {
      const near = [[0, 0], [22, 0], [-22, 0], [0, 22], [0, -22]].map(([dx, dy]) => document.elementFromPoint(x + dx, y + dy));
      if (near.every(e => e?.tagName === 'CANVAS')) return { x, y };
    }
    return { x: vp.width / 2, y: vp.height / 2 };
  }, vp);
  await page.touchscreen.tap(at.x, at.y);
  await expect(page.locator('body')).toHaveClass(/panel-folded/);
  await page.locator('#map .pk-dot:not(.pk-priv)').first().click();
  await expect(page.locator('#side')).toHaveClass(/open/);
  const pick = page.locator('#s-list button.pick').first();
  await pick.scrollIntoViewIfNeeded();
  await pick.click();
  await expect(pick).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#side button.close:not(.bug)').click();
  await expect(page.locator('#side')).not.toHaveClass(/open/);
  // the folded card used to drop the whole list: saved, and nowhere on screen
  await expect(page.locator('#choices .h')).toContainText('Ønskene mine (1)');
  await expect.poll(() => wishRowInSight(page)).toBe('ok');
});

test('an opened wish list folds back to its line when the card folds', async ({ page }) => {
  await boot(page, '/?f=Oslo');
  await seedWishes(page, 'Akershus', 'Asker', 2);
  await page.reload();
  await page.waitForFunction(() => performance.getEntriesByName('pk:boot-done').length > 0);
  await page.locator('#choices-fold').click();
  await expect(page.locator('#choices-fold')).toHaveAttribute('aria-expanded', 'true');
  // a touch that starts on the map, where no dot or cluster can take it
  await page.locator('#map canvas').dispatchEvent('touchstart');
  await expect(page.locator('body')).toHaveClass(/panel-folded/);
  await expect(page.locator('#choices-fold')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#choices .list')).toBeHidden();
});

// a 360px Android phone under Samsung Internet's top and bottom bars: the
// unfolded card was capped above its last row, and the wishes sat
// scrolled out of it with nothing to say they were there
for (const height of [600, 540]) test(`on a ${height}px tall phone the wish line and the points field are in sight from the start`, async ({ page }) => {
  await page.setViewportSize({ width: 360, height });
  await boot(page);
  await seedWishes(page, 'Akershus', 'Asker', 1);
  await page.reload();
  await page.waitForFunction(() => performance.getEntriesByName('pk:boot-done').length > 0);
  // the whole card fits at 600; at 540 it starts folded
  if (height < 600) await expect(page.locator('body')).toHaveClass(/panel-folded/);
  await expect.poll(() => wishRowInSight(page)).toBe('ok');
  // and the points field, the card's other control, is whole
  const inCard = await page.evaluate(() => {
    const f = document.getElementById('my-points')!.getBoundingClientRect(), c = document.getElementById('panel')!.getBoundingClientRect();
    return f.top >= c.top && f.bottom <= c.bottom;
  });
  expect(inCard).toBe(true);
});

test('a tall phone keeps the whole card open at boot', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 780 });
  await boot(page);
  await expect(page.locator('body')).not.toHaveClass(/panel-folded/);
});

// Android's text zoom at 130% on a 360px phone leaves 277px of width, where the
// folded card stacks into four rows; under 600px of height its cap still cut
// the wish line off. The line now holds to the card's foot.
test('with 130% text zoom on a short phone the folded card still shows the wish line', async ({ page }) => {
  await page.setViewportSize({ width: 277, height: 560 });
  await boot(page);
  await seedWishes(page, 'Akershus', 'Asker', 1);
  await page.reload();
  await page.waitForFunction(() => performance.getEntriesByName('pk:boot-done').length > 0);
  await page.locator('#map canvas').dispatchEvent('touchstart');
  await expect(page.locator('body')).toHaveClass(/panel-folded/);
  await expect.poll(() => wishRowInSight(page)).toBe('ok');
  // the points field is still whole once the card is scrolled to it
  await page.locator('#my-points').focus();
  await expect.poll(() => page.evaluate(() => {
    const f = document.getElementById('my-points')!.getBoundingClientRect(), c = document.getElementById('panel')!.getBoundingClientRect();
    return f.top >= c.top - 1 && f.bottom <= c.bottom + 1;
  })).toBe(true);
});
