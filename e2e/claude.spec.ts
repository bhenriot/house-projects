// What Claude fills in, with a fake Claude (server.ts).
import type { APIRequestContext, Page } from '@playwright/test';
import { expect, shot, test } from './helpers';

const claude = (request: APIRequestContext, mode: 'busy' | 'answer' | 'limit' | 'fail') => request.post('/test/claude', { data: { mode } });
const create = async (page: Page, title: string) => {
  await page.locator('.hd').getByRole('button', { name: /Add (a )?project/ }).click();
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByRole('dialog').getByRole('button', { name: 'Add project' }).click();
};
const open = (page: Page, title: RegExp) => page.getByRole('button', { name: title }).first().click();

test('a title is enough: Claude fills in the rest, and leaves what’s being typed', async ({ page, request, start }) => {
  await start({ projects: [{ title: 'Paint the hall' }] });
  await claude(request, 'busy');
  await create(page, 'Insulate the attic');
  const card = page.getByRole('button', { name: /Insulate the attic.*Estimating/ });
  await expect(card).toBeVisible();
  await expect(page.getByRole('button', { name: /Paint the hall.*No budget/ })).toBeVisible();
  await shot(page, 'estimating');
  await open(page, /Insulate the attic/);
  await expect(page.getByText('Claude is filling in what’s empty.')).toBeVisible();
  await expect(page.getByPlaceholder('Claude is writing this…')).toBeVisible();
  await shot(page, 'estimating-project');

  // In the field with nothing typed yet when the answer comes: nothing appears under the cursor.
  const description = page.getByLabel('Description');
  await description.click();
  await claude(request, 'answer');
  await expect(page.getByRole('button', { name: 'Lay the wool', exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(description).toHaveValue('');
  await page.getByLabel('Doing it ourselves').click();
  await expect(description).toHaveValue(/glass wool/);
  await expect(page.getByLabel('Doing it ourselves')).toHaveValue('1300');
  await page.getByLabel('Doing it ourselves').blur();
  await expect(page.getByLabel(/^With a/)).toHaveValue('€5.5k');
  await expect(page.getByText('Claude is filling in')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Fill in with Claude' })).toHaveCount(0);
  await shot(page, 'filled');

  // Cleared stays cleared, until asked.
  await description.fill('');
  await description.blur();
  await expect(page.getByPlaceholder('Add a description')).toBeVisible();
  await page.getByRole('button', { name: 'Fill in with Claude' }).click();
  await expect(description).toHaveValue(/glass wool/, { timeout: 10_000 });
});

test('what someone typed meanwhile wins', async ({ page, request, start }) => {
  await start({ projects: [{ title: 'Insulate the attic' }] });
  await claude(request, 'busy');
  await open(page, /Insulate the attic/);
  await shot(page, 'fill-button');
  await page.getByRole('button', { name: 'Fill in with Claude' }).click();
  await expect(page.getByText('Claude is filling in')).toBeVisible();
  const description = page.getByLabel('Description');
  await description.click();
  await description.pressSequentially('Only the north side');
  await claude(request, 'answer');
  await expect(page.getByRole('button', { name: 'Lay the wool', exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(description).toHaveValue('Only the north side');
  await description.blur();
  await page.waitForTimeout(300);
  await page.reload();
  await expect(description).toHaveValue('Only the north side');
  await expect(page.getByLabel('Doing it ourselves')).toHaveValue('€1.3k');
});

test('a limit or a failure: later, or "Try now"', async ({ page, request, start }) => {
  await start({ projects: [] });
  await claude(request, 'limit');
  await create(page, 'Insulate the attic');
  await expect(page.getByRole('button', { name: /Insulate the attic.*Estimate later/ })).toBeVisible({ timeout: 10_000 });
  await shot(page, 'later');
  await open(page, /Insulate the attic/);
  await expect(page.getByText('Claude has reached its limit for now. It tries again by itself.')).toBeVisible();
  await shot(page, 'later-project');
  await claude(request, 'fail');
  await page.getByRole('button', { name: 'Try now' }).click();
  await expect(page.getByText('Claude couldn’t finish this one.')).toBeVisible({ timeout: 10_000 });
  await claude(request, 'answer');
  await page.getByRole('button', { name: 'Try now' }).click();
  await expect(page.getByLabel('Description')).toHaveValue(/glass wool/, { timeout: 10_000 });
});
