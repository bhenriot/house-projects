import type { Page } from '@playwright/test';
import { expect, shot, test, titles } from './helpers';

const finding = async (page: Page, isPhone: boolean) => {
  await page.getByRole('button', { name: isPhone ? 'Search, filter and sort' : 'Filter and sort' }).click();
  await expect(page.getByRole('group', { name: 'Status' })).toBeVisible();
};
const pick = (page: Page, group: string, name: string) => page.getByRole('group', { name: group }).getByRole('button', { name, exact: true }).click();
const goDone = async (page: Page, isPhone: boolean) => {
  if (isPhone) {
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: /^Done projects/ }).click();
  } else await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Done projects' })).toBeVisible();
};

test('searches steps too, shows where, and keeps each project’s number', async ({ page, start, isPhone }) => {
  await start();
  if (isPhone) await finding(page, true);
  const box = page.getByLabel('Search projects');
  if (isPhone) await expect(box).toBeFocused();
  await box.fill('wood');
  await expect(page.locator('.card')).toHaveCount(2);
  await expect(page.locator('.plate')).toHaveText(['1', '4']);
  await expect(page.locator('.hit').first()).toHaveText('Step: “…beams for damp and woodworm”');
  await expect(page.getByText('2 of 6 shown. Dragging is off while you search.')).toBeVisible();
  await shot(page, 'search');
  await box.fill('zzz');
  await expect(page.getByRole('heading', { name: 'Nothing found' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.locator('.card')).toHaveCount(6);
  await expect(page.getByText('Dragging is off')).toHaveCount(0);
});

test('filters and sorts, and dragging says why it’s off', async ({ page, start, isPhone }) => {
  await start();
  await finding(page, isPhone);
  await pick(page, 'Owner', 'Boris');
  expect(await titles(page)).toEqual(['House Roof Insulation', 'Fix Kitchen drawers']);
  await expect(page.locator('.plate')).toHaveText(['1', '3']);
  await pick(page, 'Status', 'Doing');
  expect(await titles(page)).toEqual(['Fix Kitchen drawers']);
  await pick(page, 'Status', 'Any');
  await pick(page, 'Owner', 'Anyone');
  await pick(page, 'Sort', 'Cost');
  expect((await titles(page)).slice(0, 2)).toEqual(['Fix Kitchen drawers', 'Create a Compost system']);
  const why = page.getByText('Dragging is off while the order isn’t yours.');
  await expect(why).toBeVisible();
  await shot(page, 'filters');

  const [from, to] = [await page.locator('.pic').nth(0).boundingBox(), await page.locator('.pic').nth(1).boundingBox()];
  await page.mouse.move(from!.x + 60, from!.y + 60);
  await page.mouse.down();
  await page.mouse.move(to!.x + 60, to!.y + 60, { steps: 5 });
  await expect(page.locator('.say.bump')).toHaveCount(1);
  await expect(page.locator('.ghost')).toHaveCount(0);
  await page.mouse.up();
  await expect(page.locator('.page')).toHaveCount(0);

  await page.getByRole('button', { name: 'Clear' }).click();
  expect((await titles(page))[0]).toBe('House Roof Insulation');
});

test('done projects have their own view, and can come back', async ({ page, start, isPhone }) => {
  await start({ projects: [{ title: 'Paint the hallway', status: 'done', diyEur: 180 }, { title: 'Roof' }, { title: 'Door' }] });
  await expect(page.locator('.plate')).toHaveText(['1', '2']);
  await goDone(page, isPhone);
  expect(await titles(page)).toEqual(['Paint the hallway']);
  await shot(page, 'done');
  await page.locator('.card').click();
  await page.getByRole('button', { name: 'Status: Done. Change' }).click();
  await page.getByRole('dialog', { name: 'Status' }).getByRole('button', { name: 'Planned' }).click();
  await expect(page.getByText('Back on the board as number 3')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Nothing finished yet' })).toBeVisible();
  await page.goBack();
  expect(await titles(page)).toEqual(['Roof', 'Door', 'Paint the hallway']);

  await page.locator('.card').first().click();
  await page.getByRole('button', { name: 'Status: Idea. Change' }).click();
  await page.getByRole('dialog', { name: 'Status' }).getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Moved to Done')).toBeVisible();
  expect(await titles(page)).toEqual(['Door', 'Paint the hallway']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.card')).toHaveCount(3);
  expect(await titles(page)).toEqual(['Roof', 'Door', 'Paint the hallway']);
});

test('on a computer: searching or adding from Done goes to the board', async ({ page, start, isPhone }) => {
  test.skip(isPhone);
  await start({ projects: [{ title: 'Paint the hallway', status: 'done' }, { title: 'Roof' }] });
  await goDone(page, false);
  const box = page.getByLabel('Search projects');
  await box.pressSequentially('ro');
  await expect(box).toBeFocused();
  await expect(box).toHaveValue('ro');
  expect(await titles(page)).toEqual(['Roof']);
  await goDone(page, false);
  await page.getByRole('button', { name: 'Add project' }).click();
  await page.getByLabel('Title', { exact: true }).fill('Lamp');
  await page.getByLabel('Title', { exact: true }).press('Enter');
  await expect(page.getByText('Added as number 2')).toBeVisible();
  await expect(page.locator('.card')).toHaveCount(2);
});

test('searching works offline', async ({ page, start, isPhone, context }) => {
  await start();
  await expect(page.locator('.card')).toHaveCount(6);
  if (isPhone) await finding(page, true);
  await context.setOffline(true);
  await expect(page.getByText('You’re offline.')).toBeVisible();
  await page.getByLabel('Search projects').pressSequentially('compost');
  await expect(page.locator('.card')).toHaveCount(1);
});
