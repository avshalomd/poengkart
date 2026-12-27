import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'web/e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    locale: 'nb-NO',
  },
  webServer: {
    // --ignore-lock keeps `astro preview` in the foreground: it otherwise
    // daemonizes when it detects a coding agent running it, and Playwright
    // takes the parent's exit for a server that died. Playwright owns this
    // server's lifetime anyway, so the lock file it skips is of no use here.
    command: 'npm run build && npm run preview -- --ignore-lock',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  // the patterns name spec files: matched against the whole path, a bare
  // /school/ took every file of a checkout in a folder called private-schools
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 } } },
    { name: 'desktop-dark', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 }, colorScheme: 'dark' }, testMatch: /(a11y|boot|school|settings)[^/]*\.spec\.ts$/ },
    { name: 'mobile', use: { ...devices['Pixel 5'] }, testMatch: /(mobile|boot|first|school|points|radgiver)[^/]*\.spec\.ts$/ },
    // Android: Chrome's own UA, touch and DPR, at the CSS sizes a page really
    // gets there. 360×640 is a 360×800 screen (Galaxy S/A, most mid-range
    // phones) less Samsung Internet's top and bottom bars; 412×780 a 412×915
    // screen in Chrome, dark. Neither is in the iPhone-sized `mobile` project.
    { name: 'android', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 640 } }, testMatch: /(mobile|android|boot|school)[^/]*\.spec\.ts$/ },
    { name: 'android-dark', use: { ...devices['Pixel 7'], viewport: { width: 412, height: 780 }, colorScheme: 'dark' }, testMatch: /(mobile|android)[^/]*\.spec\.ts$/ },
  ],
});
