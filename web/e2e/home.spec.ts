import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { boot, openSchool } from './helpers';

test('where the reader lives is asked under an average, and lowers the chance at a school that puts others first', async ({ page }) => {
  await boot(page);
  await expect(page.locator('#home-row')).toBeHidden();
  await page.fill('#my-points', '4,2');
  await page.press('#my-points', 'Enter');
  await expect(page.locator('#home-row')).toContainText('Hvor bor du?');
  await openSchool(page, 'Trøndelag', 'Strinda videregående skole');
  const chance = page.locator('#s-list .ch:not(.none)').first();
  const before = parseInt(await chance.innerText());
  await page.selectOption('#my-home', 'Trøndelag/Stjørdal');
  await expect(page.locator('#s-chance .who')).toContainText('Søkere fra inntaksområdet Trondheim går foran deg');
  await expect(page.locator('#my-home')).toBeFocused();
  await expect.poll(async () => parseInt(await chance.innerText())).toBeLessThan(before);
  expect(page.url()).not.toContain('Stj');
  const axe = await new AxeBuilder({ page }).include('#panel').include('#s-chance').analyze();
  expect(axe.violations.map(v => v.id)).toEqual([]);
  await page.reload();
  await expect(page.locator('#home-row')).toContainText('Du bor i Stjørdal');
  await page.selectOption('#my-home', '');
  await expect(page.locator('#home-row')).toContainText('Hvor bor du?');
});
