import { test, expect } from '@playwright/test';
import { boot } from './helpers';

// Unfolded on a phone, the keys' column took what it liked and left the scale
// 28px a bin: «30–34» broke after the dash. And the held-out county's key drew
// a plain dot beside a line that begins «Stiplet ring».
test('the unfolded legend keeps each scale label on one line', async ({ page }) => {
  await boot(page);
  await page.locator('#legend-more > summary').click();
  const heights = await page.locator('#legend .bl').evaluateAll(els => els.map(e => e.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThanOrEqual(5);
  expect(Math.max(...heights)).toBeLessThan(18);
});

test('the held-out key is drawn with the dashed edge the map gives the marker', async ({ page }) => {
  await boot(page);
  await page.locator('#legend-more > summary').click();
  const edge = await page.locator('#legend .dot.held-dot').evaluate(e => {
    const c = getComputedStyle(e);
    return { style: c.borderTopStyle, width: parseFloat(c.borderTopWidth), box: parseFloat(c.width) };
  });
  expect(edge.style).toBe('dashed');
  expect(edge.width).toBeGreaterThanOrEqual(2);
  expect(edge.box).toBeGreaterThanOrEqual(12);
});
