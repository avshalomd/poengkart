import { test, expect } from '@playwright/test';

// The county pages in English (layouts/County.astro): the page, its twin, and
// the app opening in English from its links.
test('a county page exists in English and opens the app in English', async ({ page }) => {
  await page.goto('/oslo');
  await page.click('a.other');
  await expect(page).toHaveURL(/\/en\/oslo$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('h1')).toHaveText(/^Admission thresholds in Oslo \d{4}$/);
  await expect(page.locator('link[rel="alternate"][hreflang="nb"]')).toHaveAttribute('href', 'https://poengkart.no/oslo');
  await page.click('a.cta');
  await page.waitForFunction(() => performance.getEntriesByName('pk:boot-done').length > 0);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#view-map')).toHaveText('Map');
  expect(new URL(page.url()).hash).toBe('');
  expect(new URL(page.url()).search).toBe('?f=Oslo');
});

test('a school opened from the English page is in English, and its county link goes back there', async ({ page }) => {
  await page.goto('/en/akershus');
  await page.locator('section.school h2 a', { hasText: /^Asker$/ }).click();
  await page.waitForFunction(() => performance.getEntriesByName('pk:boot-done').length > 0);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#s-photo .name h2')).toHaveText('Asker');
  await expect(page.locator('#s-meta a', { hasText: 'Akershus' })).toHaveAttribute('href', '/en/akershus');
  expect(new URL(page.url()).hash).toBe('');
});
