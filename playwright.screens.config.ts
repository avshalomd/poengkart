import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

// Every main screen, at the sizes, text sizes, themes and languages where
// something has been cut, covered or pushed off the screen before. A config of
// its own so that it runs beside the browser tests, not after them. Each
// project walks the same screens (web/screens/states.ts) and looks for the same
// faults (web/screens/faults.ts): a new screen or a new fault is one entry.
const phone = (width: number, height: number) => ({ ...devices['Pixel 7'], viewport: { width, height } });
const at = (use: object, lang: 'no' | 'en', font: 'n' | 'lg' | 'xl', colorScheme: 'light' | 'dark', contrast = false) =>
  ({ testMatch: 'screens.spec.ts', use: { ...use, colorScheme, locale: lang === 'no' ? 'nb-NO' : 'en-GB' }, metadata: { lang, font, contrast } });
const desk = (width: number, height: number) => ({ ...devices['Desktop Chrome'], viewport: { width, height } });

export default defineConfig({
  ...base,
  testDir: 'web/screens',
  // a walk over every screen is one test, and a fault is there on every try
  timeout: 120_000,
  retries: 0,
  use: { ...base.use, reducedMotion: 'reduce', launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } } as any,
  projects: [
    { name: 'built-pages', testMatch: 'pages.spec.ts' },
    { name: 'small-phone', ...at(phone(320, 568), 'no', 'n', 'light') },
    { name: 'phone-largest-text', ...at(phone(360, 640), 'no', 'xl', 'dark') },
    { name: 'phone-english', ...at(phone(375, 667), 'en', 'n', 'dark') },
    { name: 'phone-larger-text', ...at(phone(412, 780), 'en', 'lg', 'light') },
    { name: 'phone-sideways', ...at(phone(667, 331), 'no', 'n', 'light') },
    { name: 'phone-sideways-largest-text', ...at(phone(750, 340), 'no', 'xl', 'light') },
    { name: 'tablet', ...at(phone(820, 1180), 'no', 'lg', 'dark') },
    { name: 'narrow-window', ...at(desk(800, 700), 'no', 'n', 'light') },
    { name: 'laptop-largest-text', ...at(desk(1280, 640), 'no', 'xl', 'dark', true) },
    { name: 'desktop', ...at(desk(1440, 810), 'en', 'n', 'light', true) },
  ],
});
