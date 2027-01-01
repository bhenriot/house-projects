import { test as base, expect, type Page } from '@playwright/test';

interface Options {
  six?: boolean;
  projects?: { title: string; [field: string]: unknown }[];
}

export const test = base.extend<{ start: (options?: Options, path?: string) => Promise<{ site: string }>; isPhone: boolean }>({
  isPhone: async ({ viewport }, use) => use(viewport!.width < 600),
  /** An app with these projects, used by Boris. */
  start: async ({ page, request }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => {
      // WebKit's words for a request cut off because the page went elsewhere: the board, or a picture being kept for
      // offline (offline.ts). The app handles it.
      if (/\/api\/(pictures\/\w+\/card|projects) due to access control checks|^Context is stopped$/.test(e.message)) return;
      errors.push(e.message);
    });
    await use(async (options = { six: true }, path = '/') => {
      const res = await request.post('/test/reset', { data: options });
      expect(res.ok()).toBe(true);
      await page.addInitScript(() => localStorage.getItem('house-projects:me') ?? localStorage.setItem('house-projects:me', 'boris'));
      await page.goto(path);
      return (await res.json()) as { site: string };
    });
    expect(errors).toEqual([]);
  },
});
export { expect };

export const titles = (page: Page) => page.locator('.card h2').allTextContents();
/** For looking at, in /out/shots. */
export const shot = async (page: Page, name: string) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `/out/shots/${test.info().project.name}-${name}.png` });
};
