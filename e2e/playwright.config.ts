import { defineConfig } from '@playwright/test';

const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true };
const desktop = { viewport: { width: 1280, height: 860 } };

export default defineConfig({
  testDir: '.',
  outputDir: '/out/results',
  // One server, one database.
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  timeout: 30_000,
  expect: { timeout: 5000 },
  reporter: 'list',
  // The service worker has its own tests, in offline.spec.ts.
  use: { serviceWorkers: 'block', baseURL: process.env.E2E_URL, trace: 'retain-on-failure', screenshot: 'only-on-failure', locale: 'en-GB', timezoneId: 'Europe/Paris' },
  projects: [
    { name: 'phone', use: { browserName: 'chromium', ...phone } },
    { name: 'desktop', use: { browserName: 'chromium', ...desktop } },
    { name: 'phone-webkit', use: { browserName: 'webkit', ...phone } },
    { name: 'desktop-webkit', use: { browserName: 'webkit', ...desktop } },
  ],
});
