import { test, expect } from '@playwright/test';

// A page per programme in a county (layouts/Program.astro): reached from the
// county, ranked, in both languages, and opening the map on what it lists.
test('a programme page is linked from the county and opens the map on it', async ({ page }) => {
  await page.goto('/oslo');
  await page.locator('p.programs a', { hasText: /^Studiespesialisering$/ }).click();
  await expect(page).toHaveURL(/\/oslo\/studiespesialisering$/);
  await expect(page.locator('h1')).toHaveText(/^Studiespesialisering i Oslo: poenggrenser \d{4}$/);
  const top = await page.locator('tbody tr td.n:nth-child(2)').allTextContents();
  const nums = top.filter(x => /^\d/.test(x)).map(x => +x.replace(',', '.'));
  expect(nums.length).toBeGreaterThan(5);
  expect(nums).toEqual([...nums].sort((a, b) => b - a));
  await page.click('a.cta');
  await page.waitForFunction(() => performance.getEntriesByName('pk:boot-done').length > 0);
  expect(new URL(page.url()).search).toBe('?f=Oslo&c=ST');
  await expect(page.locator('#map-fylke')).toHaveValue('Oslo');
});

test('a programme page exists in English, and a school opens from it in English', async ({ page }) => {
  await page.goto('/oslo/studiespesialisering');
  await page.click('a.other');
  await expect(page).toHaveURL(/\/en\/oslo\/studiespesialisering$/);
  await expect(page.locator('h1')).toHaveText(/^General studies in Oslo: admission thresholds \d{4}$/);
  const first = page.locator('tbody th a').first(), name = await first.textContent();
  await first.click();
  await page.waitForFunction(() => performance.getEntriesByName('pk:boot-done').length > 0);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#s-photo .name h2')).toHaveText(name!);
});

test('no page of text scrolls sideways on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const at of ['/oslo', '/en/vestfold', '/more-og-romsdal/helse-og-oppvekstfag', '/en/trondelag/informasjonsteknologi-og-medieproduksjon']) {
    await page.goto(at);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), at).toBe(0);
  }
});
