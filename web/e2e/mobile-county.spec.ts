import { expect, test } from '@playwright/test';

test('a county’s page opens on its map, which leads to the same place as the button', async ({ page }) => {
  await page.goto('/akershus');
  const map = page.locator('.cmap a'), box = (await map.boundingBox())!, h1 = (await page.locator('h1').boundingBox())!;
  expect(await map.locator('circle').count()).toBeGreaterThan(20);
  expect(await map.getAttribute('href')).toBe(await page.locator('.cta').getAttribute('href'));
  const w = page.viewportSize()!.width;
  if (w <= 700) { expect(box.y + box.height).toBeLessThan(h1.y); expect(box.width).toBe(w); }        // over the words, from edge to edge
  else expect(box.x).toBeGreaterThan(h1.x + h1.width - 1);                                                 // beside them
  // the header stands where the app's own does
  const mark = (await page.locator('.top img').boundingBox())!;
  await page.goto('/?v=list');
  await expect(page.locator('#listview tbody tr').first()).toBeVisible();
  const own = (await page.locator('#panel .brand .mark').boundingBox())!;
  expect(Math.abs(mark.x - own.x), `${mark.x} and ${own.x}`).toBeLessThan(1.5);
  expect(Math.abs(mark.y - own.y), `${mark.y} and ${own.y}`).toBeLessThan(1.5);
  expect(mark.width).toBe(own.width);
});
