import { test, expect } from '@playwright/test';
import { boot, openSchool, touchTarget } from './helpers';

test.skip(({ isMobile }) => !isMobile, 'phone only');

const noSideScroll = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

test('nothing scrolls sideways, and the school sheet fits the screen', async ({ page }) => {
  await boot(page);
  expect(await noSideScroll(page)).toBe(true);
  // the heaviest sheet in the dataset
  await openSchool(page, 'Vestland', 'Førde vidaregåande skule');
  expect(await noSideScroll(page)).toBe(true);
  const vp = page.viewportSize()!;
  const side = await page.locator('#side').boundingBox();
  expect(side!.height).toBeLessThanOrEqual(vp.height + 1);
  await page.keyboard.press('Escape');
  await expect(page.locator('#side')).not.toHaveClass(/open/);
});

// «Liste» was 1.5px wider than its half of the switch, and Safari hyphenated it:
// «Lis-te», on two lines, made the whole row taller. Chromium has no Norwegian
// hyphenation, so what is measured is the room, not the line break.
for (const adv of [false, true]) test(`every part of the view switch has room for its label (${adv ? 'three' : 'two'} parts)`, async ({ page }) => {
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(on => document.body.classList.toggle('has-adv', on), adv);
  for (const lang of ['no', 'en']) {
    await page.evaluate(l => (window as any).setLang(l), lang);
    const parts = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#view-toggle button')]
      .filter(b => b.offsetWidth).map(b => {
        const text = document.createRange(), cs = getComputedStyle(b);
        text.selectNodeContents(b);
        const room = b.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        return { label: b.textContent, short: text.getBoundingClientRect().width - room, lines: text.getClientRects().length };
      }));
    expect(parts).toHaveLength(adv ? 3 : 2);
    for (const p of parts) {
      expect(p.short, `${lang} ${p.label}`).toBeLessThanOrEqual(0.5);
      expect(p.lines, `${lang} ${p.label}`).toBe(1);
    }
  }
});

test('every setting keeps its choice beside its label', async ({ page }) => {
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#settings-btn');
  for (const lang of ['no', 'en']) {
    await page.click(`#settings-body .seg button[data-k="lang"][data-v="${lang}"]`);
    const dropped = await page.evaluate(() => [...document.querySelectorAll('#settings .row')]
      .filter(r => r.children[1].getBoundingClientRect().top >= r.children[0].getBoundingClientRect().bottom)
      .map(r => r.children[0].textContent));
    expect(dropped, lang).toEqual([]);
  }
});

test('the settings, the calculator and the help sheet fit the screen', async ({ page }) => {
  await boot(page);
  const vp = page.viewportSize()!;
  for (const [btn, sheet] of [['#settings-btn', '#settings'], ['#calc-open', '#calc'], ['#help-btn', '#intro']] as const) {
    await page.click(btn);
    await expect(page.locator(sheet)).toBeVisible();
    const box = await page.locator(sheet).boundingBox();
    expect(box!.height, sheet).toBeLessThanOrEqual(vp.height + 1);
    expect(await noSideScroll(page), sheet).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator(sheet)).toBeHidden();
  }
});

// The tap area, not the painted box: the `@media (pointer: coarse)` block grows
// an invisible ::after out of the small icon buttons, every one to the 44px
// the rest of the app is held to.
const TOUCH_HEIGHT: Record<string, number> = {
  '#help-btn': 44, '#settings-btn': 44, '#calc-open': 44,
  '#searchov-btn': 44, '#view-map': 44, '#view-list': 44,
};

test('every control in the panel keeps its tap area', async ({ page }) => {
  await boot(page);
  for (const [sel, min] of Object.entries(TOUCH_HEIGHT)) {
    const { h, w } = await touchTarget(page, sel);
    expect(h, `${sel} height`).toBeGreaterThanOrEqual(min);
    // WCAG 2.5.8 AA, which every one of them clears in both directions
    expect(w, `${sel} width`).toBeGreaterThanOrEqual(24);
  }
});

test('the points field asks for the decimal keypad, and stays in sight when the keyboard opens', async ({ page }) => {
  await boot(page);
  // web/index.html: a points field that summoned the full QWERTY would be a
  // phone bug of its own
  await expect(page.locator('#my-points')).toHaveAttribute('inputmode', 'decimal');
  await expect(page.locator('#pts-field')).toBeVisible();

  const box = () => page.evaluate(() => {
    const el = document.getElementById('panel');
    const p = el!.getBoundingClientRect(), f = document.getElementById('my-points')!.getBoundingClientRect();
    return { scrollable: el!.scrollHeight > el!.clientHeight, inside: f.top >= p.top - 1 && f.bottom <= p.bottom + 1 };
  });
  await page.locator('#my-points').focus();
  const vp = page.viewportSize()!;
  // A software keyboard is not something Playwright can raise, but what it does
  // to the page is take roughly half the height — which is the part commit
  // 453b812 had to survive: the panel's cap shrinks, the field falls below it.
  await page.setViewportSize({ width: vp.width, height: Math.round(vp.height / 2) });
  await expect.poll(async () => (await box()).scrollable, { message: 'the shrunk panel scrolls' }).toBe(true);
  await expect.poll(async () => (await box()).inside, { message: 'the focused field is in the panel' }).toBe(true);

  // and the counter-case, so the assertion above cannot pass by accident:
  // scrolled away the field really is out of view, and focus brings it back
  // (panel's focusin → keepPanelFocusInView in web/src/boot.ts)
  await page.evaluate(() => { document.getElementById('my-points')!.blur(); document.getElementById('panel')!.scrollTop = 0; });
  expect((await box()).inside, 'scrolled to the top the field is out of view').toBe(false);
  await page.locator('#my-points').focus();
  await expect.poll(async () => (await box()).inside, { message: 'refocus scrolls it back' }).toBe(true);
  await page.setViewportSize(vp);
});

test('the panel folds to one row once the reader uses the map', async ({ page }) => {
  await boot(page);
  const panel = (await page.locator('#panel').boundingBox())!, before = panel.height;
  // in the open map between the card and the legend: a fixed y=500 was the
  // legend on a 640px-high Android screen, and a drag there folds nothing
  const legendTop = (await page.locator('#legend').boundingBox())!.y;
  const y = Math.round((panel.y + panel.height + legendTop) / 2) - 20;
  await page.mouse.move(150, y); await page.mouse.down(); await page.mouse.move(190, y + 40, { steps: 5 }); await page.mouse.up();
  await expect(page.locator('body')).toHaveClass(/panel-folded/);
  await expect.poll(async () => (await page.locator('#panel').boundingBox())!.height).toBeLessThan(before);
  // the folded line says what the two selects it hides are set to
  await expect(page.locator('#panel-sum')).toContainText('Hele landet');
});

/* The legend's five swatches are one continuous colour ramp, so they have to
 * sit on one line whatever the labels beneath them do.
 *
 * `#legend .bins { align-items: center }` aligned every .bin on its own middle
 * instead. Folded that is invisible, because all five labels are one line; open
 * it is not. On a phone the legend is a two-column grid whose second column is
 * `minmax(0, max-content)`, so unfolding «Vis mer» lets the keys claim their
 * content width and starves the scale to its 140px floor — «30–34», «34–38»
 * and «38–42» then wrap onto a second line, those three bins grow taller, and
 * centring lifts their swatches 6,5px above «< 30» and «42+». A reader wrote in
 * to say the legend "looks broken (like stairs)", which is exactly what that is.
 *
 * The state this measures is the starved one, where the labels wrap; if a later
 * change gives the scale enough width that they stop wrapping, this passes for
 * a different reason, and the rule it guards still has to hold.
 */
test('the legend’s colour ramp stays on one line with «Vis mer» open', async ({ page }) => {
  await boot(page);
  await page.click('#legend-more > summary');
  await expect(page.locator('#legend-more')).toHaveJSProperty('open', true);
  const tops = await page.locator('#legend .bin .sw').evaluateAll(els =>
    els.map(e => e.getBoundingClientRect().top));
  expect(tops, 'five bins in the default national view').toHaveLength(5);
  expect(Math.max(...tops) - Math.min(...tops), 'the swatches share a top edge').toBeLessThanOrEqual(0.5);
});

// Visitors on a phone lost the ✕ once they scrolled a long sheet: it sat on
// the photo and left with it. It now rides a bar at the top of the sheet.
// And the sheet covers the panel here, so it carries its own points field.
test('a scrolled sheet keeps its ✕ on screen, and its own points field moves the chance', async ({ page }) => {
  await boot(page);
  await openSchool(page, 'Vestland', 'Førde vidaregåande skule');
  await page.locator('#side > .scroll').evaluate(e => e.scrollTo(0, e.scrollHeight));
  await expect(page.locator('#s-photo')).toHaveClass(/stuck/);
  const x = page.locator('#s-photo button.close:not(.bug)');
  const box = await x.boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(80);
  await page.locator('#side > .scroll').evaluate(e => e.scrollTo(0, 0));
  await page.locator('#s-points').fill('4,1');
  await page.locator('#s-pts-act').click();
  await expect(page.locator('#s-chance .h')).toContainText('4,1 i snitt');
  await page.locator('#side > .scroll').evaluate(e => e.scrollTo(0, e.scrollHeight));
  await x.click();
  await expect(page.locator('#side')).not.toHaveClass(/open/);
  await expect(page.locator('#my-points')).toHaveValue('4,1');
});

// The note under the field is the question a refused figure asks, so it has to
// be where the reader can see it, and nothing may jump while they retype.
test('a short screen scrolls the field’s question into sight', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await boot(page);
  await page.fill('#my-points', '30,2');
  await page.press('#my-points', 'Enter');
  await expect(page.locator('#pts-note .lnk')).toHaveText('Mente du 3,02?');
  // the panel stops at the legend and scrolls inside: the note ends within it,
  // clear of the fade along the panel's foot
  const clear = () => page.evaluate(() => {
    const el = document.getElementById('panel')!;
    const p = el.getBoundingClientRect(), fade = parseFloat(getComputedStyle(el, '::after').height);
    const n = document.getElementById('pts-note')!.getBoundingClientRect();
    return n.top >= p.top - 1 && n.bottom <= p.bottom - fade + 1;
  });
  await expect.poll(clear, { message: 'the question is inside the panel’s box, above its fade' }).toBe(true);
  // under a finger the suggestion is a button as tall as the ✕ beside the field
  expect((await page.locator('#pts-note .lnk').boundingBox())!.height, 'the suggestion is a 34px button').toBeGreaterThanOrEqual(34);
  // held sideways the panel is one row of fields and stops at the legend too,
  // whose title is three lines once there is a chance to show
  await page.setViewportSize({ width: 568, height: 320 });
  await page.fill('#my-points', '4,25');
  await page.press('#my-points', 'Enter');
  await expect(page.locator('#pts-note')).toContainText('4,25 i snitt tilsvarer 42,5');
  // where the whole card would run into the legend it folds, and is opened by its line
  if (await page.locator('#panel-sum').isVisible()) await page.locator('#panel-sum').tap();
  await expect.poll(clear, { message: 'the note is in sight sideways' }).toBe(true);
  // and lies under all three fields, not in the last one's column
  const wide = await page.evaluate(() => document.getElementById('pts-note')!.getBoundingClientRect().width
    / document.getElementById('panel')!.getBoundingClientRect().width);
  expect(wide, 'the note spans the panel sideways').toBeGreaterThan(0.9);
  await expect.poll(() => page.evaluate(() =>
    document.getElementById('panel')!.getBoundingClientRect().bottom <= document.getElementById('legend')!.getBoundingClientRect().top),
    { message: 'the panel stops above the legend' }).toBe(true);
});

test('retyping a submitted average moves nothing under the sheet’s field, and taking the suggestion keeps the keyboard down', async ({ page }) => {
  await boot(page);
  await openSchool(page, 'Akershus', 'Asker');
  await page.locator('#s-points').fill('4,5');
  await page.locator('#s-pts-act').click();
  await expect(page.locator('#s-pts-note')).toContainText('4,5 i snitt tilsvarer 45,0');
  // from the field, not from the screen: the submit scrolls the note into sight
  const top = () => page.evaluate(() => Math.round(document.getElementById('s-chance')!.getBoundingClientRect().top
    - document.getElementById('s-pts')!.getBoundingClientRect().top));
  const before = await top();
  await page.locator('#s-points').focus();
  await page.keyboard.press('End'); await page.keyboard.type('5');
  // the old note keeps its box, unseen, until the new figure is submitted
  await expect(page.locator('#s-pts-note')).toHaveCSS('visibility', 'hidden');
  expect(await top(), 'the chance block stays where it was').toBe(before);
  await page.locator('#s-points').fill('45');
  await page.locator('#s-pts-act').click();
  await page.locator('#s-pts-note .lnk').tap();
  await expect(page.locator('#s-points')).toHaveValue('4,5');
  // a tap that focused the field would raise the keyboard over the answer
  expect(await page.evaluate(() => document.activeElement?.id)).not.toBe('s-points');
});

test('at Ekstra stor the header’s icons stay inside the panel, and the name with them', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const header = () => page.evaluate(() => {
    const panel = document.getElementById('panel')!, p = panel.getBoundingClientRect();
    const out = [...panel.querySelectorAll('.brand .ico')].filter(i => i.getBoundingClientRect().right > p.right).length;
    const name = panel.querySelector('.brand h1')!;
    // Safari rounds the two widths apart by a pixel where the text size zooms the card
    return { out, sideways: Math.max(0, panel.scrollWidth - panel.clientWidth - 1), shown: name.getBoundingClientRect().width > 2, name: name.textContent };
  });
  await boot(page);
  expect(await header()).toEqual({ out: 0, sideways: 0, shown: true, name: 'Poengkart' });
  for (const font of ['lg', 'xl']) {
    await page.evaluate(f => localStorage.setItem('pk-font', f), font);
    await boot(page);
    await expect(page.locator('html')).toHaveAttribute('data-font', font);
    expect(await header(), `Poengkart at ${font}`).toEqual({ out: 0, sideways: 0, shown: true, name: 'Poengkart' });
    await expect(page.locator('#settings-btn')).toBeInViewport({ ratio: 1 });
  }
});
