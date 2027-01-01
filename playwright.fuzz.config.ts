import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

// The random reader (web/fuzz/monkey.spec.ts), run once a week by
// .github/workflows/maintenance.yml and never as part of a pull request's tests.
export default defineConfig({
  ...base,
  testDir: 'web/fuzz',
  timeout: 150_000,
  retries: 0,
  // a control that leaves between the look and the press must not hold the run
  use: { ...base.use, actionTimeout: 2_000, navigationTimeout: 15_000 },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 5'] } },
    { name: 'computer', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 } } },
  ],
});
