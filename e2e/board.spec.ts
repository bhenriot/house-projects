import { expect, shot, test, titles } from './helpers';

test('shows the projects in order, in light and dark', async ({ page, start }) => {
  await start();
  await expect(page.locator('.card')).toHaveCount(6);
  expect((await titles(page))[0]).toBe('House Roof Insulation');
  await expect(page.locator('.plate')).toHaveText(['1', '2', '3', '4', '5', '6']);
  await expect(page.locator('.meta')).toHaveText(['Planned(€4k–9k)', 'Idea(~€35k)', 'Doing(€80–300)', 'Planned(~€120)', 'Idea(~€150)', 'Idea(€1k–3k)']);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth));
  expect(await page.evaluate(() => document.fonts.check('600 17px Barlow'))).toBe(true);
  await shot(page, 'board-light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot(page, 'board-dark');
});

test('says what to do on an empty board', async ({ page, start }) => {
  await start({});
  await expect(page.getByRole('heading', { name: 'No projects yet' })).toBeVisible();
  await shot(page, 'empty');
});

test('asks who you are once, and lets you change it', async ({ page, start, isPhone }) => {
  await start();
  await page.evaluate(() => localStorage.clear());
  await page.addInitScript(() => localStorage.getItem('asked') ?? (localStorage.clear(), localStorage.setItem('asked', '1')));
  await page.reload();
  const sheet = page.getByRole('dialog', { name: 'Who are you?' });
  await expect(sheet).toBeVisible();
  await shot(page, 'who');
  await sheet.getByRole('button', { name: 'Mui' }).click();
  await expect(sheet).toBeHidden();
  await page.reload();
  await expect(page.locator('.card')).toHaveCount(6);
  await expect(sheet).toBeHidden();
  if (!isPhone) {
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.locator('main').getByRole('button', { name: 'Mui' })).toHaveAttribute('aria-pressed', 'true');
    return;
  }
  await page.getByRole('button', { name: 'Menu' }).click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu.getByRole('button', { name: 'Mui' })).toHaveAttribute('aria-pressed', 'true');
  await shot(page, 'menu');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

test('long titles in three lines', async ({ page, start }) => {
  await start({
    projects: [
      { title: 'Replace the old wooden shutters on the street side, repaint the ones facing the garden, and fix the hinge that squeaks' },
      { title: 'Donaudampfschifffahrtsgesellschaftskapitänswitwe' },
    ],
  });
  await expect(page.locator('.plate')).toHaveText(['1', '2']);
  await shot(page, 'long');
});

test('never scrolls sideways at 360', async ({ page, start, isPhone }) => {
  test.skip(!isPhone);
  await page.setViewportSize({ width: 360, height: 700 });
  await start();
  await expect(page.locator('.card')).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test('says so when offline', async ({ page, start, context }) => {
  await start();
  await expect(page.locator('.card')).toHaveCount(6);
  await context.setOffline(true);
  await expect(page.getByText('You’re offline. You can look, but not change anything.')).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText('You’re offline.')).toBeHidden();
});
