import type { Locator, Page } from '@playwright/test';
import { serve, ME } from '../e2e/advisor-stub';

/** What a step has to work with. `press` is a press that also checks that the
 *  keyboard is left somewhere: focus thrown back to <body> sends a keyboard
 *  reader to the top of the page, and has been shipped five times. */
export interface Hand { page: Page; press(what: string | Locator, name?: string): Promise<void>; go(path: string): Promise<void> }
export interface Screen { name: string; then(h: Hand): Promise<void> }

const first = (page: Page, css: string) => page.locator(css).first();
// on a phone the card folds once the map is used, and its fields and buttons with it
const unfold = async (h: Hand) => { if (await h.page.locator('#panel-sum').isVisible()) await h.press('#panel-sum'); };
const open = async (h: Hand, button: string) => { await unfold(h); await h.press(button); };
const bottom = (page: Page, css: string) => page.locator(css).first().evaluate(e => { e.scrollTop = e.scrollHeight; });

/* One walk through the app, each screen from where the one before it left off.
   A new screen is one line here, and is then looked at in every size, text size,
   theme and language of playwright.screens.config.ts. */
export const SCREENS: Screen[] = [
  { name: 'the map', then: h => h.go('/') },
  { name: 'the legend unfolded', then: h => h.press('#legend-more > summary') },
  { name: 'the settings', then: async h => { await h.press('#legend-more > summary'); await open(h, '#settings-btn'); } },
  { name: 'the foot of the settings', then: h => bottom(h.page, '#settings .sheet') },
  { name: 'the help', then: async h => { await h.press('#settings .x'); await open(h, '#help-btn'); } },
  { name: 'the foot of the help, all unfolded', then: async h => { await h.page.locator('#intro details').evaluateAll(ds => ds.forEach(d => { (d as HTMLDetailsElement).open = true; })); await bottom(h.page, '#intro .sheet'); } },
  { name: 'the calculator', then: async h => { await h.press('#intro .x'); await open(h, '#calc-open'); } },
  { name: 'the calculator with grades', then: async h => { for (const i of [0, 3, 6]) await h.press(h.page.locator('#calc-body .subj').nth(i).locator('button[data-g="4"]')); } },
  { name: 'the search', then: async h => { await h.press('#calc .x'); await open(h, '#searchov-btn'); } },
  { name: 'the search with hits', then: h => h.page.fill('#ov-q', 'berg') },
  { name: 'the search with none', then: h => h.page.fill('#ov-q', 'xyzzy') },
  { name: 'an average that cannot be', then: async h => { await h.press('#ov-x'); await unfold(h); await h.page.fill('#my-points', '30,2'); await h.page.press('#my-points', 'Enter'); } },
  { name: 'an average', then: async h => { await h.page.fill('#my-points', '4,25'); await h.page.press('#my-points', 'Enter'); } },
  { name: 'a county and a programme', then: async h => { await unfold(h); await h.page.selectOption('#map-fylke', 'Trøndelag'); await unfold(h); await h.page.selectOption('#map-cat', { index: 6 }); } },
  { name: 'the list', then: h => open(h, '#view-list') },
  { name: 'the list by programme', then: h => h.press(h.page.locator('#listview .seg button[aria-pressed=false]').first()) },
  { name: 'the list sorted', then: h => h.press(h.page.locator('#listview th button').last()) },
  { name: 'a school', then: h => h.go('/akershus/asker') },
  { name: 'a programme in the chart', then: h => h.press(first(h.page, '#s-list .prow button.nm')) },
  { name: 'a wish', then: h => h.press(first(h.page, '#s-list .prow .pick')) },
  { name: 'the foot of the school, all unfolded', then: async h => { await h.page.locator('#side details').evaluateAll(ds => ds.forEach(d => { (d as HTMLDetailsElement).open = true; })); await bottom(h.page, '#side > .scroll'); } },
  { name: 'the report form', then: async h => { await h.page.locator('#side > .scroll').evaluate(e => { e.scrollTop = 0; }); await h.press('#s-photo .bug'); } },
  { name: 'a school with a long name', then: h => h.go('/vestland/forde-vidaregaande-skule') },
  { name: 'a school with guidance figures only', then: h => h.go('/vestfold/faerder-videregaende-skole') },
  { name: 'a private school', then: async h => { await h.go('/'); await open(h, '#searchov-btn'); await h.page.fill('#ov-q', 'akademiet drammen'); await h.page.keyboard.press('Enter'); } },
  { name: 'the wishes on the map', then: async h => { await h.go('/'); await unfold(h); } },
  { name: 'a county’s page', then: h => h.go('/akershus') },
  { name: 'a county’s page in English', then: h => h.go('/en/akershus') },
  { name: 'a programme’s page', then: h => h.go('/akershus/elektro-og-datateknologi') },
  { name: 'a county with guidance figures only', then: h => h.go('/telemark') },
  { name: 'an address that is no page', then: h => h.go('/finnes-ikke/noe') },
  { name: 'Rådgiver, signed out', then: async h => { await serve(h.page, { in: false }); await h.go('/radgiver'); } },
  { name: 'Rådgiver', then: async h => { await h.page.unroute('**/api/radgiver'); await serve(h.page, ME); await h.page.evaluate(() => localStorage.setItem('pk-adv', '1')); await h.go('/radgiver'); await h.page.locator('#adv-in').waitFor(); } },
  { name: 'an answer in Rådgiver', then: async h => { await h.page.fill('#adv-in', 'Hvor kan eleven komme inn på elektro i Asker?'); await h.press('#adv-send'); await h.page.locator('#advisor .md table').waitFor(); } },
  { name: 'the map with three views', then: h => h.go('/') },
];
