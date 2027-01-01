import { test } from '@playwright/test';
import { HINT_KEY, INTRO_SEEN, watchErrors } from '../e2e/helpers';
import AxeBuilder from '@axe-core/playwright';
import { findFaults } from './faults';
import { SCREENS, type Hand } from './states';

const DOT = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

/* Faults that are known and meant to be there, each with its reason. A fault
   belongs here only if a person looked at the screen and would leave it so. */
const MEANT: { kind: string; at: RegExp; why: string }[] = [
  { kind: 'small tap', at: /\.nm\b/, why: 'the whole row takes the press, and it is 31 px and up' },
  { kind: 'boxes', at: /toast/, why: 'a notice that goes by itself, where the largest text leaves a phone on its side no clear spot' },
];

test.use({ actionTimeout: 4000 });

test('no screen has a part that is cut, covered, torn or out of reach', async ({ page }, info) => {
  const { lang, font } = info.project.metadata as { lang: string; font: string };
  const errors = watchErrors(page), found: string[] = [];
  let screen = '';
  const note = (s: string) => found.push(`${screen}: ${s}`);

  // the county's photos, the map's tiles and the count of visits are not ours to test
  await page.route(u => u.hostname !== 'localhost', r => /\.png(\?|$)/.test(r.request().url())
    ? r.fulfill({ contentType: 'image/png', body: DOT })
    : r.request().resourceType() === 'image'
    ? r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540"/>' })
    : /\.json(\?|$)/.test(r.request().url()) ? r.fulfill({ json: {} }) : r.fulfill({ body: '' }));
  await page.addInitScript(([l, f, seen, hint]) => {
    localStorage.setItem(seen, '1');
    localStorage.setItem(hint, '9');
    if (!localStorage.getItem('pk-lang')) localStorage.setItem('pk-lang', l);
    if (f !== 'n') localStorage.setItem('pk-font', f);
  }, [lang, font, INTRO_SEEN, HINT_KEY]);

  const still = async () => {
    await page.waitForFunction(() => document.fonts.status === 'loaded' && document.getAnimations().every(a => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity), null, { timeout: 5000 });
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  };
  const hand: Hand = {
    page,
    go: async path => {
      await page.goto(path);
      // a county's page is text and has no app to wait for
      await page.waitForFunction(() => !document.getElementById('panel') || performance.getEntriesByName('pk:boot-done').length > 0, null, { timeout: 15_000 });
    },
    press: async (what, name = String(what)) => {
      const el = typeof what === 'string' ? page.locator(what).first() : what;
      await el.click({ trial: true });      // in sight, still, and with nothing over it
      await el.press('Enter');
      await still();
      // under a finger the sent question lets go of its field on purpose, to put the keyboard away
      if (!(name === '#adv-send' && info.project.use.hasTouch) && await page.evaluate(() => document.activeElement === document.body)) note(`pressing ${name} leaves the focus nowhere`);
    },
  };

  for (const s of SCREENS) {
    screen = s.name;
    await test.step(s.name, async () => {
      try { await s.then(hand); } catch (e) { note(`cannot be reached (${String(e).split('\n')[0]})`); return; }
      await still();
      const faults = (await findFaults(page)).filter(f => !MEANT.some(m => m.kind === f.kind && m.at.test(f.at)));
      // text that is too faint to read: the browser's own sum, in both themes
      if (info.project.metadata.contrast) for (const v of (await new AxeBuilder({ page }).withRules(['color-contrast']).analyze()).violations) for (const n of v.nodes) note(`faint, ${n.target.join(' ')} (${n.any[0]?.data?.contrastRatio} of ${n.any[0]?.data?.expectedContrastRatio})`);
      for (const f of faults) note(`${f.kind}, ${f.at}${f.text ? ` «${f.text}»` : ''}${f.by ? ` (${f.by})` : ''}`);
      if (faults.length) await info.attach(s.name, { body: await page.screenshot(), contentType: 'image/png' });
    });
    for (const e of errors().splice(0)) if (!/Failed to load resource/.test(e)) note(`script error: ${e.split('\n')[0]}`);
  }
  if (found.length) throw new Error(`${found.length} faults\n${found.join('\n')}`);
});
