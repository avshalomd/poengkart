import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';
export default defineConfig({
  ...base,
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 14'] } },
    { name: 'safari', use: { ...devices['Desktop Safari'], viewport: { width: 1400, height: 900 } } },
  ],
});
