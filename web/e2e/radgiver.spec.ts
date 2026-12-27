import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { boot, watchErrors } from './helpers';

/* The rådgiver view in a real browser, against answers written here: the
   preview server has no function behind /api/radgiver. The server itself is
   held by test/node/radgiver-server.test.ts. */
const ME = { in: true, email: 'kari@skole.no', name: 'Kari', role: 'radgiver', work: 'Skolen', joined: true, admin: false };
const ANSWER = [
  { t: 'talk', id: 'aaaaaaaa-1', title: 'En elev' }, { t: 'step', name: 'find_programmes' }, { t: 'what', d: 'elektro, Asker' }, { t: 'ran' },
  { t: 'title', d: 'Elektro i Asker' },
  { t: 'text', d: 'Slik ser det ut:\n\n| Skole | Sjanse |\n|---|---|\n| [Asker](/akershus/asker) | 45 % |\n\nFristen er 1. mars' },
  { t: 'done', full: false }, { t: 'used', d: 0.01 },
];
const TALKS = [['Omvalg i Rogaland', 0], ['Fortrinnsrett, frist og dokumentasjon', 1], ['Klasse 10B, trygge ønsker', 4]]
  .map(([title, days], i) => ({ id: `bbbbbbbb-${i}`, title, q: '', at: new Date(Date.now() - (days as number) * 864e5).toISOString() }));
const serve = (page: Page, me: object) => page.route('**/api/radgiver', r => {
  const b = r.request().postDataJSON();
  return b.do === 'chat' ? r.fulfill({ contentType: 'application/x-ndjson', body: ANSWER.map(e => JSON.stringify(e)).join('\n') + '\n' })
    : r.fulfill({ json: b.do === 'me' ? me : b.do === 'verify' ? ME : b.do === 'talks' ? { talks: TALKS }
      : b.do === 'open' ? { ...TALKS[0], full: false, turns: [{ ask: 'Hvem kan velge om?', text: 'Svar.', steps: [], done: true }] } : { ok: true } });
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

test('an invited reader without the mail at hand signs in from the settings', async ({ page }) => {
  await serve(page, { in: false });
  await boot(page);
  const door = page.locator('#settings .door');
  await page.click('#settings-btn');
  await expect(door).toHaveText('Logg inn');
  await door.click();
  await expect(page.locator('#settings')).toBeHidden();
  await expect(page.locator('#view-adv')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#adv-email')).toBeFocused();
  // beside the control panel or under it, never behind it
  const [panel, words] = await Promise.all(['#panel', '#advisor h2'].map(s => page.locator(s).boundingBox()));
  expect(words!.x >= panel!.x + panel!.width || words!.y >= panel!.y + panel!.height).toBe(true);
  await page.fill('#adv-email', 'kari@skole.no');
  await page.keyboard.press('Enter');
  await page.locator('#adv-code').fill('123456');
  await page.keyboard.press('Enter');
  await expect(page.locator('#adv-in')).toBeVisible();
  // from now on it only opens
  await page.click('#view-map');
  await page.click('#settings-btn');
  await expect(door).toHaveText('Åpne');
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

test('a pupil\'s name stops the question, and a press puts a letter in its place', async ({ page }) => {
  await serve(page, ME);
  await boot(page, '/radgiver');
  await expect(page.locator('.beta')).toBeVisible();
  let chats = 0;
  page.on('request', r => { if (r.url().endsWith('/api/radgiver') && r.postDataJSON().do === 'chat') chats++; });
  await page.locator('#adv-in').fill('Kari Berg har 3,5 og vil gå helse. Kari Berg bor i Asker.');
  await page.locator('#adv-send').click();
  await expect(page.locator('#adv-said')).toContainText('Kari Berg');
  await settled(page);
  expect(await serious(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(chats).toBe(0);
  await page.locator('[data-do=swap]').click();
  await expect(page.locator('#adv-in')).toHaveValue('Elev A har 3,5 og vil gå helse. Elev A bor i Asker.');
  await page.locator('#adv-send').click();
  await expect(page.locator('#advisor td').nth(1)).toHaveText('45 %');
});

test('the conversations stand beside the chat, or on a page of their own', async ({ page }) => {
  await serve(page, ME);
  await boot(page, '/radgiver');
  const wide = await page.evaluate(() => document.body.classList.contains('lv-wide'));
  if (!wide) await page.locator('#advisor [data-do=list]').click();
  const list = page.locator(wide ? '.rail' : '#advisor .col');
  await expect(list.locator('.row')).toHaveCount(3);
  await settled(page);
  expect(await serious(page)).toEqual([]);
  // the list begins under the site's own panel, not behind it
  if (wide) {
    const panel = (await page.locator('#panel').boundingBox())!, first = (await list.locator('.new').boundingBox())!;
    expect(first.y).toBeGreaterThanOrEqual(panel.y + panel.height);
  }
  await list.locator('.row').first().click();
  await expect(page.locator('.bar0 .name')).toHaveText('Omvalg i Rogaland');
  await expect(page.locator('#advisor .turn')).toHaveCount(1);
  await settled(page);
  expect(await serious(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a chart in an answer keeps to its column, shows its figures under the pointer, and has a table', async ({ page }) => {
  const charts = [
    { kind: 'line', title: 'Studiespesialisering i Oslo', y: 'Poenggrense', mark: { at: 47, name: 'Elev A' }, series: ['Foss', 'Ullern'].map((name, i) => ({ name, points: [2023, 2024, 2025, 2026].map((x, j) => [x, i && j === 1 ? null : 48 + i * 3 - j]) })) },
    { kind: 'bar', title: 'Sjanse for plass', y: 'Sjanse i prosent', series: [{ name: '', points: [['Et svært langt skolenavn videregående skole', 93], ['Foss', 12]] }] },
    { kind: 'bar', title: 'Endring', y: 'Poeng', series: [{ name: '', points: [['Foss', 4], ['Ullern', -3.5]] }] },
  ];
  await page.route('**/api/radgiver', r => {
    const b = r.request().postDataJSON();
    return b.do === 'chat' ? r.fulfill({ contentType: 'application/x-ndjson', body: [ANSWER[0], ...charts.map(chart => ({ t: 'action', action: { type: 'chart', chart } })), { t: 'text', d: 'Grensen gikk ned.' }, { t: 'done', full: false }].map(e => JSON.stringify(e)).join('\n') + '\n' })
      : r.fulfill({ json: b.do === 'me' ? ME : { talks: [] } });
  });
  await boot(page, '/radgiver');
  await page.locator('#adv-in').fill('Vis grafer');
  await page.locator('#adv-send').click();
  await expect(page.locator('#advisor .chart')).toHaveCount(3);
  await settled(page);
  expect(await serious(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('#advisor .year').nth(1).hover();
  await expect(page.locator('#advisor .tip')).toContainText('Ullern: ingen data');
  // the figure of a fall stands beside its bar, not at the edge of the chart
  const neg = page.locator('#advisor .b:has(.neg)'), bar = (await neg.locator('i').boundingBox())!, fig = (await neg.locator('b').boundingBox())!;
  expect(Math.abs(fig.x + fig.width - bar.x)).toBeLessThan(2);
  await page.locator('#advisor .chart summary').first().click();
  await expect(page.locator('#advisor .chart table').first()).toContainText('2026');
});

test('an invitation goes out with a role and a credit', async ({ page }) => {
  const asked: any[] = [], person = { email: 'ola@skole.no', invited: '2026-12-27', credit: 5, mon: 0.25, admin: true, can: true };
  await page.route('**/api/radgiver', r => {
    const b = r.request().postDataJSON(); asked.push(b);
    return r.fulfill({ json: b.do === 'me' ? { ...ME, admin: true, owner: true } : b.do === 'talks' ? { talks: TALKS } : { sent: true, members: [person], month: 1, cap: 50, usual: 5 } });
  });
  await boot(page, '/radgiver');
  if (!await page.evaluate(() => document.body.classList.contains('lv-wide'))) await page.locator('#advisor [data-do=list]').click();
  await page.locator('[data-do=members]:visible').click();
  await page.locator('#adv-invite').fill('ny@skole.no');
  await page.getByRole('radio', { name: 'Administrator' }).first().check();
  await page.locator('#adv-new-usd').fill('7,5');
  await page.locator('[data-form=invite] .go').click();
  await expect(page.locator('#advisor .said')).toContainText('sendt til ny@skole.no');
  expect(asked.at(-1)).toMatchObject({ do: 'invite', email: 'ny@skole.no', admin: true, usd: 7.5 });
  await page.locator('[data-do=change]').click();
  await expect(page.locator('#adv-set-usd')).toHaveValue('5');
  await settled(page);
  expect(await serious(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
