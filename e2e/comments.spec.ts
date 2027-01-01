import type { Page } from '@playwright/test';
import { expect, shot, test } from './helpers';

const be = (page: Page, who: string) => page.evaluate((w) => localStorage.setItem('house-projects:me', w), who).then(() => page.goto('/'));
const openRoof = (page: Page) => page.getByRole('button', { name: /House Roof/ }).first().click();
const back = (page: Page) => page.keyboard.press('Escape');

test('a comment gives the other one a dot, until they open the project', async ({ page, start }) => {
  await start();
  await openRoof(page);
  const box = page.getByLabel('Add a comment');
  await box.fill('The beams are dry.\nI can do the clearing.');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(box).toHaveValue('');
  await expect(page.locator('.com')).toHaveText(/Boris.*Today.*The beams are dry/);
  await back(page);
  await expect(page.locator('.dot')).toHaveCount(0);

  await be(page, 'mui');
  await expect(page.locator('.dot')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /House Roof Insulation.*New comment/ })).toBeVisible();
  await shot(page, 'dot');
  await openRoof(page);
  await expect(page.getByRole('button', { name: 'Edit or delete your comment' })).toHaveCount(0);
  await box.fill('I’d rather have wood fibre.');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.com')).toHaveCount(2);
  await expect(page.locator('.com b')).toHaveText(['Boris', 'Mui']);
  await box.scrollIntoViewIfNeeded();
  await shot(page, 'comments');
  await back(page);
  await expect(page.locator('.dot')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.card')).toHaveCount(6);
  await expect(page.locator('.dot')).toHaveCount(0);

  await be(page, 'boris');
  await expect(page.locator('.dot')).toHaveCount(1);
});

test('your own can be changed and deleted, with undo; a half-typed one is kept', async ({ page, start }) => {
  await start();
  await openRoof(page);
  const box = page.getByLabel('Add a comment');
  await box.fill('Frist');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.getByRole('button', { name: 'Edit or delete your comment' }).click();
  const sheet = page.getByRole('dialog', { name: 'Your comment' });
  await sheet.getByLabel('Your comment').fill('First');
  await shot(page, 'comment-sheet');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.com')).toHaveText(/edited.*First/);
  await page.getByRole('button', { name: 'Edit or delete your comment' }).click();
  await sheet.getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('.com')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.com')).toHaveCount(1);

  await box.fill('Half a com');
  await back(page);
  await expect(page.locator('.proj')).toHaveCount(0);
  await openRoof(page);
  await expect(box).toHaveValue('Half a com');
  await expect(page.locator('.com')).toHaveCount(1);
});
