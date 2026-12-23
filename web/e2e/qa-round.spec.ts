import { test, expect } from '@playwright/test';
import { boot } from './helpers';

// What the test round with eight simulated readers found on 22 Dec 2026, where
// only a real browser shows it.

test('«Prøv igjen» works after the figures failed to load', async ({ page }) => {
  let down = true;
  await page.route('**/data/core.json*', r => down ? r.abort() : r.continue());
  await page.route('**/data/schools.json*', r => down ? r.abort() : r.continue());
  await page.goto('/');
  await expect(page.locator('.boot-fail')).toBeVisible();
  down = false;
  await page.click('.boot-fail .cta');
  await page.waitForFunction(() => performance.getEntriesByName('pk:boot-done').length > 0);
  await expect(page.locator('.boot-fail')).toHaveCount(0);
});

test('a school page keeps its figures when the app cannot load', async ({ page }) => {
  await page.route('**/data/core.json*', r => r.abort());
  await page.route('**/data/schools.json*', r => r.abort());
  await page.goto('/akershus/asker');
  await expect(page.locator('.boot-fail')).toBeVisible();
  await expect(page.locator('#s-photo .name h2')).toHaveText('Asker');
  await expect(page).toHaveTitle(/^Asker/);
});

test('an address with capitals or æøå lands on the page it means', async ({ page }) => {
  await page.goto('/Akershus/Asker');
  await expect.poll(() => new URL(page.url()).pathname).toBe('/akershus/asker');
  await page.goto('/tr%C3%B8ndelag');
  await expect.poll(() => new URL(page.url()).pathname).toBe('/trondelag');
});

test('Back from a second school returns to the school page the reader arrived on', async ({ page, isMobile }) => {
  test.skip(!!isMobile, 'on a phone the sheet covers the list, so a second school cannot be reached from the first');
  await boot(page, '/akershus/asker');
  await page.click('#view-list');
  await page.locator('#listview tbody tr .sc a').filter({ hasNotText: /^Asker$/ }).nth(3).click();
  await expect(page.locator('#s-photo .name h2')).not.toHaveText('Asker');
  await page.goBack();
  await expect(page.locator('#s-photo .name h2')).toHaveText('Asker');
  expect(new URL(page.url()).pathname).toBe('/akershus/asker');
});

test('the ✕ takes focus when a school opens, with reduced motion too', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await boot(page);
  await page.click('#view-list');
  await page.locator('#listview tbody tr .sc a').first().focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#side')).toHaveClass(/open/);
  await expect(page.locator('#s-photo button.close:not(.bug)')).toBeFocused();
});
