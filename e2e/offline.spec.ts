import type { Page } from '@playwright/test';
import { expect, shot, test } from './helpers';

test.use({ serviceWorkers: 'allow' });
// Playwright can only take the connection away from a service worker in Chromium.
test.skip(({ browserName }) => browserName !== 'chromium');

const MESSAGE = 'You’re offline. You can look, but not change anything.';
const ready = async (page: Page, pictures: number) => {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => null));
  await expect.poll(() => page.evaluate(async () => (await (await caches.open('cards')).keys()).length)).toBe(pictures);
};
const allLoaded = (page: Page) => page.evaluate(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));

test('opens without a connection: board, pictures and projects to look at', async ({ page, start, context }) => {
  await start();
  await expect(page.locator('.card')).toHaveCount(6);
  const pictures = await page.evaluate(async () => (await (await fetch('/api/projects')).json()).projects.flatMap((p: { pictures: unknown[] }) => p.pictures).length);
  await ready(page, pictures);

  await context.setOffline(true);
  await page.goto('/');
  await expect(page.locator('.card')).toHaveCount(6);
  await expect(page.getByText(MESSAGE)).toBeVisible();
  for (const card of await page.locator('.card').all()) await card.scrollIntoViewIfNeeded();
  await expect.poll(() => allLoaded(page)).toBe(true);
  await page.evaluate(() => scrollTo(0, 0));
  await shot(page, 'offline-board');

  await page.locator('.card').first().click();
  await expect(page.locator('.sl img').first()).toBeVisible();
  await expect.poll(() => allLoaded(page)).toBe(true);
  await shot(page, 'offline-project');

  await context.setOffline(false);
  await expect(page.getByText(MESSAGE)).toBeHidden();
});

test('a server that can’t be reached counts as offline, and never shows an old board once it can', async ({ page, start, request }) => {
  await start({ projects: [{ title: 'Roof' }] });
  await ready(page, 0);
  await page.route('**/api/projects', (route) => route.abort());
  await request.post('/api/projects', { data: { title: 'Added meanwhile' } });
  await page.reload();
  await expect(page.getByText(MESSAGE)).toBeVisible();
  await expect(page.locator('.card')).toHaveCount(1);
  await page.unroute('**/api/projects');
  await expect(page.locator('.card')).toHaveCount(2, { timeout: 15_000 });
  await expect(page.getByText(MESSAGE)).toBeHidden();
});

test('a slow server: the saved board shows after a moment', async ({ page, start }) => {
  await start({ projects: [{ title: 'Roof' }] });
  await ready(page, 0);
  await page.route('**/api/projects', async (route) => {
    await new Promise((done) => setTimeout(done, 5000));
    await route.continue();
  });
  await page.reload();
  await expect(page.locator('.card')).toHaveCount(1);
  await expect(page.getByText(MESSAGE)).toBeHidden({ timeout: 10_000 });
});

test('a new version waits for half-typed text, then loads by itself', async ({ page, start, request }) => {
  await start({ projects: [{ title: 'Roof' }] });
  await ready(page, 0);
  await page.locator('.card').first().click();
  const step = page.getByPlaceholder(/step/i).first();
  await step.fill('Call the roof');
  await page.evaluate(() => ((window as unknown as { old: boolean }).old = true));
  const isOld = () => page.evaluate(() => 'old' in window);

  await request.post('/test/new-version');
  // What coming back to the app does.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting)).toBe(true);
  await page.waitForTimeout(6000);
  expect(await isOld()).toBe(true);
  await expect(step).toHaveValue('Call the roof');

  await step.press('Enter');
  await step.blur();
  await expect.poll(isOld, { timeout: 15_000 }).toBe(false);
  await expect(page.getByText('Call the roof')).toBeVisible();
});

test('can be installed', async ({ page, start }) => {
  await start({});
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href)).json());
  expect(manifest).toMatchObject({ name: 'House Projects', display: 'standalone', start_url: '/' });
  for (const src of [...manifest.icons.map((i: { src: string }) => i.src), '/apple-touch-icon.png'])
    expect((await page.request.get(src)).headers()['content-type']).toBe('image/png');
});
