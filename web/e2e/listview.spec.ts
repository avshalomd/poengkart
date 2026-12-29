import { test, expect } from '@playwright/test';
import { boot } from './helpers';

test('Kart ⇄ Liste shows a sortable table of the visible schools and remembers the view', async ({ page }) => {
  await boot(page);
  await page.click('#view-list');
  await expect(page.locator('#listview')).toBeVisible();
  await expect(page.locator('#view-list')).toHaveAttribute('aria-pressed', 'true');
  const rows = page.locator('#listview tbody tr');
  // the table is drawn a screen at a time (listview.ts) and says how long it is …
  const all = Number(await page.locator('#listview table').getAttribute('aria-rowcount')) - 1;
  expect(all).toBeGreaterThan(100);
  const now = () => page.evaluate(() => { (window as any).renderListView(); return document.querySelectorAll('#listview tbody tr').length; });
  expect(await now()).toBeLessThan(100);
  // … and is whole soon after, untouched: a phone's «Find on page» finds only what is drawn
  await expect(rows).toHaveCount(all);
  // or at once, for a reader who scrolls down before that
  await now();
  await page.locator('#listview .rows-rest').scrollIntoViewIfNeeded();
  await expect.poll(async () => rows.count()).toBeGreaterThan(60);
  const firstBefore = await rows.first().textContent();
  // the header's own <button> does the sorting; the <th> around it takes no click
  // the second column on screen: Sted, or the threshold where a phone has no room for Sted
  const second = page.locator('#listview th:visible').nth(1);
  await second.locator('button').click();
  await expect.poll(async () => rows.first().textContent()).not.toBe(firstBefore);
  await expect(second).toHaveAttribute('aria-sort', /^(ascending|descending)$/);
  await page.reload();
  await page.waitForFunction(() => performance.getEntriesByName('pk:boot-done').length > 0);
  await expect(page.locator('#listview')).toBeVisible();
});

test('a row opens the school beside the table', async ({ page }) => {
  await boot(page);
  await page.click('#view-list');
  await page.locator('#listview tbody tr').first().click();
  await expect(page.locator('#side')).toHaveClass(/open/);
  await expect(page.locator('#s-photo .name h2')).not.toBeEmpty();
});

// listLayout() reads LIST_LAYOUT = { n: [1068, 1582], … } (web/src/sidebar.ts) and
// puts one of three classes on <body>. The widths below sit either side of both
// numbers, so a regression to the 1240px split that commit 0621b00 fixed fails
// here — 1400 alone would pass under either threshold.
const LAYOUTS = [
  { w: 1600, cls: 'lv-wide',  beside: true  },  // three columns: panel, table, school
  { w: 1100, cls: 'lv-split', beside: true  },  // two columns, just over the 1068 split
  { w: 1060, cls: 'lv-thin',  beside: false },  // just under it: the sheet covers the table
  { w: 600,  cls: 'lv-thin',  beside: false },
] as const;

test('the list keeps three layouts, at the 1068 and 1582 thresholds', async ({ page }) => {
  await boot(page);
  await page.click('#view-list');
  await page.locator('#listview tbody tr').first().click();
  await expect(page.locator('#side')).toHaveClass(/open/);
  for (const { w, cls, beside } of LAYOUTS) {
    await page.setViewportSize({ width: w, height: 900 });
    await expect(page.locator('body'), `at ${w}px`).toHaveClass(new RegExp(`\\b${cls}\\b`));
    // lv-stack marks the two that scroll #app, so it is the complement of wide
    await expect.poll(async () => page.locator('body').evaluate(
      b => b.classList.contains('lv-stack')), { message: `lv-stack at ${w}px` }).toBe(cls !== 'lv-wide');
    await expect.poll(async () => {
      const [list, side] = await Promise.all([
        page.locator('#listview').boundingBox(), page.locator('#side').boundingBox()]);
      return !!list && !!side && side.x >= list.x + list.width - 1;
    }, { message: `beside at ${w}px` }).toBe(beside);
  }
});

// where a scrollbar takes room (Windows, a Mac with a mouse), 3px of overhang
// drew two of them across the control card; a headless browser hides them
test('the control card above the table is no scroll container', async ({ page }) => {
  await boot(page);
  await page.click('#view-list');
  await expect(page.locator('body')).toHaveClass(/lv-stack/);
  const o = await page.locator('#panel').evaluate(e => { const s = getComputedStyle(e); return [s.overflowX, s.overflowY]; });
  expect(o).toEqual(['visible', 'visible']);
});

test('a list sent to someone opens as it stood: its rows, its order and its place, on the list', async ({ page, browser }) => {
  await page.goto('/?v=list');
  await expect(page.locator('#listview tbody tr').first()).toBeVisible();
  await page.locator('#listview .lmode button[data-m="areas"]').click();
  await page.locator('#listview th.col-value button').click();         // the lowest threshold first
  await page.evaluate(() => (window as any).onMapFylke('Rogaland'));
  await expect(page).toHaveURL(/\?f=Rogaland&v=list&r=areas&o=value$/);
  const rows = () => page.locator('#listview tbody tr .sc').allInnerTexts().then(x => x.slice(0, 5));
  const first = await rows();
  await page.reload();
  await expect(page.locator('#listview tbody tr').first()).toBeVisible();
  expect(await rows()).toEqual(first);
  const other = await (await browser.newContext()).newPage();          // nothing of this reader's is saved there
  await other.goto(page.url());
  await expect(other.locator('#listview tbody tr').first()).toBeVisible();
  expect((await other.locator('#listview tbody tr .sc').allInnerTexts()).slice(0, 5)).toEqual(first);
  await other.context().close();
});

test('the Vg1 beside the count switches the levels, and the chances end under one another', async ({ page }) => {
  await page.goto('/?v=list&f=Rogaland');
  const chip = page.locator('#listview .lhead button.lv');
  await chip.click();
  await expect(chip).toHaveText('Vg1–Vg3');
  await expect(chip).toBeFocused();
  await chip.click();
  await expect(chip).toHaveText('Vg1');
  await page.locator('#my-points').fill('4,1');
  await page.locator('#my-points').press('Enter');
  await expect(page.locator('#listview .cl b').first()).toBeVisible();
  const ends = await page.locator('#listview tbody .cl b').evaluateAll(b => b.map(e => { const r = document.createRange(); r.selectNodeContents(e); return Math.round(r.getBoundingClientRect().right); }));
  expect(new Set(ends).size, `${[...new Set(ends)]}`).toBe(1);
});
