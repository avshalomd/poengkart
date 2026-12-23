import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { boot, openSchool } from './helpers';

test('where the reader lives is asked under an average, and lowers the chance at a school that puts others first', async ({ page }) => {
  await boot(page);
  await expect(page.locator('#home-row')).toBeHidden();
  await page.fill('#my-points', '4,2');
  await page.press('#my-points', 'Enter');
  await expect(page.locator('#home-row')).toContainText('Hvor bor du?');
  await expect(page.locator('#my-home')).toBeVisible();
  await openSchool(page, 'Trøndelag', 'Strinda videregående skole');
  const chance = page.locator('#s-list .ch:not(.none)').first();
  const before = parseInt(await chance.innerText());
  // a phone's sheet covers the panel: the list there is the sheet's own
  const list = page.locator(await page.locator('#my-home').isVisible() ? '#my-home' : '#s-home');
  await list.selectOption('Trøndelag/Stjørdal');
  await expect(page.locator('#s-chance .who')).toContainText('Søkere fra inntaksområdet Trondheim går foran deg');
  await expect(list).toBeFocused();
  await expect.poll(async () => parseInt(await chance.innerText())).toBeLessThan(before);
  expect(page.url()).not.toContain('Stj');
  const axe = await new AxeBuilder({ page }).include('#panel').include('#s-chance').analyze();
  expect(axe.violations.map(v => v.id)).toEqual([]);
  await page.reload();
  await expect(page.locator('#home-row')).toContainText('Du bor i Stjørdal');
  await list.selectOption('');
  await expect(page.locator('#home-row')).toContainText('Hvor bor du?');
});
