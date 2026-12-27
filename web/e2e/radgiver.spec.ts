import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { boot, watchErrors } from './helpers';

/* The rådgiver view in a real browser, against answers written here: the
   preview server has no function behind /api/radgiver. The server itself is
   held by test/node/radgiver-server.test.ts. */
const ME = { in: true, email: 'kari@skole.no', name: 'Kari', role: 'radgiver', work: 'Skolen', joined: true, admin: false };
const ANSWER = [
  { t: 'text', d: 'Slik ser det ut:\n\n| Skole | Sjanse |\n|---|---|\n| [Asker](/akershus/asker) | 45 % |\n\nFristen er 1. mars' },
  { t: 'cite', url: 'https://www.vigo.no/', title: 'Vigo' },
  { t: 'done', append: [{ role: 'user', content: [{ type: 'text', text: 'q' }] }, { role: 'assistant', content: [{ type: 'text', text: 'a' }] }], full: false },
];
const serve = (page: Page, me: object) => page.route('**/api/radgiver', r => {
  const b = r.request().postDataJSON();
  return b.do === 'chat' ? r.fulfill({ contentType: 'application/x-ndjson', body: ANSWER.map(e => JSON.stringify(e)).join('\n') + '\n' })
    : r.fulfill({ json: b.do === 'me' ? me : b.do === 'verify' ? ME : { ok: true } });
});
const serious = async (page: Page) => (await new AxeBuilder({ page }).exclude('#map').analyze()).violations
  .filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id} ${v.nodes.map(n => n.target).join(' ')}`);
const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));

test('a reader who is not invited sees no third part, and asks the server nothing', async ({ page }) => {
  let asked = 0;
  await page.route('**/api/radgiver', r => { asked++; return r.abort(); });
  await boot(page);
  await expect(page.locator('#view-list')).toBeVisible();
  await expect(page.locator('#view-adv')).toBeHidden();
  expect(asked).toBe(0);
});

test('the invitation opens the view, and a code signs in', async ({ page }) => {
  await serve(page, { in: false });
  await boot(page, '/radgiver#e=kari%40skole.no');
  await expect(page).toHaveURL('/');                          // the address does not stay in the bar
  await expect(page.locator('#adv-email')).toHaveValue('kari@skole.no');
  await settled(page);
  expect(await serious(page)).toEqual([]);
  await page.keyboard.press('Enter');
  await page.locator('#adv-code').fill('123456');
  await page.keyboard.press('Enter');
  await expect(page.locator('#adv-in')).toBeVisible();
  // known here now: the third part is there on the next visit, and the map still works
  await page.click('#view-map');
  await expect(page.locator('#advisor')).toBeHidden();
  await page.reload();
  await expect(page.locator('#view-adv')).toBeVisible();
});

test('a question is answered, and a school in the answer opens beside it', async ({ page }) => {
  const errors = watchErrors(page);
  await serve(page, ME);
  await boot(page, '/radgiver');
  await page.locator('.tries button').first().click();
  await expect(page.locator('#adv-in')).not.toBeEmpty();
  await page.locator('#adv-send').click();     // on a phone Enter is a new line
  await expect(page.locator('#advisor td').nth(1)).toHaveText('45 %');
  await settled(page);
  expect(await serious(page)).toEqual([]);
  // the box to write in stands at the foot of the window, and nothing runs off to the side
  const box = (await page.locator('.composer').boundingBox())!, size = page.viewportSize()!;
  expect(Math.round(box.y + box.height)).toBe(size.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('#advisor a[data-school]').click();
  await expect(page.locator('#side')).toHaveClass(/open/);
  await expect(page.locator('#s-photo .name h2')).toContainText('Asker');
  expect(errors().filter(e => !/Failed to load|cartocdn|_vercel/.test(e))).toEqual([]);
});
