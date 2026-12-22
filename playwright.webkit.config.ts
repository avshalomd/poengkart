import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

// Every browser test once more in Safari's engine, at an iPhone's size and a
// computer's. A config of its own, so that `npm run e2e` still needs Chromium
// alone. Playwright's WebKit is not Safari itself: a phone's keyboard, its
// toolbars and its GPU are only on a real iPhone.
export default defineConfig({
  ...base,
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 14'] } },
    { name: 'safari', use: { ...devices['Desktop Safari'], viewport: { width: 1400, height: 900 } } },
  ],
});
