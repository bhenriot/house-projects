import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, shot, test, titles } from './helpers';
import { finger } from './touch';

const card = (page: Page, name: string) => page.locator('.card').filter({ hasText: name });
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });
const saved = (page: Page) => page.waitForResponse((r) => r.url().includes('/api/projects') && r.request().method() !== 'GET');
const photo = (name: string) => ({ name: `${name}.jpg`, mimeType: 'image/jpeg', buffer: fs.readFileSync(`design/d3/${name}.jpg`) });
const position = (page: Page) => page.locator('.ctl > span');

test('adds a project with only a title', async ({ page, start, isPhone }) => {
  await start();
  await page.getByRole('button', { name: isPhone ? 'Add a project' : 'Add project' }).click();
  await expect(page).toHaveURL('/new');
  await expect(page.getByLabel('Title', { exact: true })).toBeFocused();
  await expect(page.getByText('Claude fills in only what you leave empty.')).toBeVisible();
  await shot(page, 'add');
  await dialog(page, 'New project').getByRole('button', { name: 'Add project' }).click();
  await expect(page.getByRole('alert').getByText('Give it a title first.')).toBeVisible();
  await page.getByLabel('Title', { exact: true }).fill('Put a lamp above the sink');
  await dialog(page, 'New project').getByRole('button', { name: 'Add project' }).click();
  await expect(page.getByText('Added as number 7')).toBeVisible();
  await expect(page).toHaveURL('/');
  await expect(card(page, 'Put a lamp')).toBeInViewport();
  await page.reload();
  await expect(page.locator('.card')).toHaveCount(7);
  expect((await titles(page))[6]).toBe('Put a lamp above the sink');
});

test('adds every detail, keeps the draft when closed, and takes pictures and links', async ({ page, start }) => {
  const { site } = await start({}, '/new');
  const add = dialog(page, 'New project');
  await page.getByLabel('Title', { exact: true }).fill('Tile the shower');
  // One button: the iPhone itself asks "library, camera or files", but only without `capture`.
  await expect(add.locator('input[type=file]')).toHaveCount(1);
  await expect(add.locator('input[type=file][capture]')).toHaveCount(0);
  await add.locator('input[type=file]').setInputFiles(photo('tiles'));
  await expect(add.getByRole('button', { name: 'Remove this picture' })).toHaveCount(1);
  await add.getByRole('button', { name: 'Link' }).click();
  const link = dialog(page, 'Paste a link');
  const go = link.getByRole('button', { name: 'Add picture' });
  await link.getByLabel('Link to a picture').fill('tiles');
  await go.click();
  await expect(link.getByText('That doesn’t look like a link. It should start with https://')).toBeVisible();
  await link.getByLabel('Link to a picture').fill(`${site}/private`);
  await go.click();
  await expect(link.getByText('That site doesn’t share its pictures.')).toBeVisible();
  await shot(page, 'link-refused');
  await link.getByLabel('Link to a picture').fill(`${site}/page`);
  await go.click();
  await expect(add.getByRole('button', { name: 'Remove this picture' })).toHaveCount(2);

  await add.getByRole('button', { name: 'Add more details' }).click();
  await add.getByLabel('Description').fill('White tiles,\nup to the ceiling.');
  await add.getByRole('button', { name: 'Planned' }).click();
  await add.getByRole('button', { name: 'Mui' }).first().click();
  await add.getByLabel('Doing it ourselves').fill('1,2k');
  await add.getByLabel('With a contractor').fill('€3000');
  await add.getByLabel('Target date').fill('2031-05-01');
  await add.getByRole('button', { name: 'Spring' }).click();
  await page.reload(); // the iPhone may close the app behind the camera
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Tile the shower');
  await shot(page, 'add-details');
  await add.getByRole('button', { name: 'Close' }).click();
  await expect(add).toBeHidden();
  await page.locator('.hd').getByRole('button', { name: /Add (a )?project/ }).click();
  await add.getByRole('button', { name: 'Add project' }).click();

  await expect(page.locator('.meta')).toHaveText('Planned€1.2k–3k');
  await card(page, 'Tile the shower').click();
  await expect(page.getByLabel('Description')).toHaveValue('White tiles,\nup to the ceiling.');
  await expect(page.getByText('Mui’s project')).toBeVisible();
  await expect(page.getByText('By 1 May 2031, best in spring')).toBeVisible();
  await expect(position(page)).toHaveText('1 / 2');
  // The next one starts empty.
  await page.goto('/new');
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');
});

test('a picture that isn’t one is refused, and added projects can start as done', async ({ page, start }) => {
  await start({}, '/new');
  const add = dialog(page, 'New project');
  await add.locator('input[type=file]').setInputFiles({ name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('hello') });
  await expect(page.getByText('That picture didn’t work. Try another one.')).toBeVisible();
  await expect(add.locator('.got')).toHaveCount(0);
  await page.getByLabel('Title', { exact: true }).fill('Repair the garden gate');
  await add.getByRole('button', { name: 'Add more details' }).click();
  await add.getByRole('button', { name: 'Done' }).click();
  await add.getByRole('button', { name: 'Add project' }).click();
  await expect(page.getByText('Added to Done')).toBeVisible();
  await expect(page.locator('.card')).toHaveCount(0);
  await page.goto('/done');
  await expect.poll(() => titles(page)).toEqual(['Repair the garden gate']);
});

test('opens a project at its own address; back closes it', async ({ page, start }) => {
  await start();
  await card(page, 'House Roof Insulation').click();
  await expect(page).toHaveURL('/project/1');
  await expect(dialog(page, 'House Roof Insulation')).toBeVisible();
  await expect(page.getByText('Boris’s project, with Mui and a roofer')).toBeVisible();
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth));
  await shot(page, 'project-light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot(page, 'project-dark');
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL('/');
  // Opened from a link, closing leads to the board as well.
  await page.goto('/project/3');
  await expect(dialog(page, 'Fix Kitchen drawers')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/');
  await expect(page.locator('.card')).toHaveCount(6);
  await page.goto('/project/99');
  await expect(page).toHaveURL('/');
});

test('saves each field when left, and never an empty title', async ({ page, start }) => {
  await start({ projects: [{ title: 'Fix Kitchen drawers' }] }, '/project/1');
  const title = page.getByLabel('Title', { exact: true });
  await title.fill('');
  await title.blur();
  await expect(title).toHaveValue('Fix Kitchen drawers');
  await title.fill('Fix the drawers');
  await Promise.all([saved(page), title.press('Enter')]);
  const description = page.getByLabel('Description');
  await description.fill('Two drawers stick.');
  await Promise.all([saved(page), description.blur()]);

  const diy = page.getByLabel('Doing it ourselves');
  await diy.fill('1.2k');
  await Promise.all([saved(page), diy.press('Enter')]);
  await expect(diy).toHaveValue('€1.2k');
  await expect(page.locator('.two').getByText('Your figure')).toHaveCount(1);
  await expect(page.locator('.lead')).toContainText('~€1.2k');
  await diy.focus();
  await expect(diy).toHaveValue('1200');
  await diy.fill('a lot');
  await diy.blur();
  await expect(page.getByText('That didn’t save. Try again.')).toBeVisible();
  await expect(diy).toHaveValue('a lot');
  await diy.fill('');
  await Promise.all([saved(page), diy.blur()]);
  await expect(page.locator('.lead')).toContainText('No budget');
  await page.reload();
  await expect(title).toHaveValue('Fix the drawers');
  await expect(description).toHaveValue('Two drawers stick.');
});

test('saves what was being typed when the page is closed', async ({ page, start, isPhone }) => {
  await start({ projects: [{ title: 'A' }] });
  await card(page, 'A').click();
  await page.getByLabel('Description').fill('Half a thought');
  await Promise.all([saved(page), page.goBack()]);
  await card(page, 'A').click();
  await expect(page.getByLabel('Description')).toHaveValue('Half a thought');
  await page.getByLabel('Title', { exact: true }).fill('B');
  await Promise.all([saved(page), page.getByRole('button', { name: isPhone ? 'Back to the board' : 'Close' }).click()]);
  await expect.poll(() => titles(page)).toEqual(['B']);
});

test('keeps what was typed when saving fails, and what someone is typing when news arrives', async ({ page, start, request }) => {
  await start({ projects: [{ title: 'A' }] }, '/project/1');
  const description = page.getByLabel('Description');
  await page.route('**/api/projects/1', (r) => r.abort());
  await description.fill('Important');
  await description.blur();
  await expect(page.getByText('That didn’t save. Try again.')).toBeVisible();
  await expect(description).toHaveValue('Important');
  await page.unroute('**/api/projects/1');
  await Promise.all([saved(page), page.getByRole('button', { name: 'Try again' }).click()]);
  await expect(description).toHaveValue('Important');

  await description.fill('I am typing');
  await request.patch('/api/projects/1', { data: { description: 'From Mui', title: 'Mui’s title' } });
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Mui’s title');
  await expect(description).toHaveValue('I am typing');
});

test('looks at pictures in place, changes the main one, removes one, with undo', async ({ page, start, isPhone }) => {
  await start({ six: true }, '/project/1');
  const first = await page.locator('.sl img').first().getAttribute('src');
  const inView = () => page.evaluate(() => { const c = document.querySelector('.car')!; return c.querySelectorAll('img')[Math.round(c.scrollLeft / c.clientWidth)]!.getAttribute('src'); });
  await expect(position(page)).toHaveText('1 / 3');
  await expect(page.getByRole('button', { name: 'Make main' })).toBeHidden();
  await page.getByRole('button', { name: 'Show picture 3' }).click();
  await expect(position(page)).toHaveText('3 / 3');
  if (!isPhone) {
    await page.getByRole('button', { name: 'Previous picture' }).click();
    await expect(position(page)).toHaveText('2 / 3');
    await page.keyboard.press('ArrowRight');
    await expect(position(page)).toHaveText('3 / 3');
    await expect(page.getByRole('button', { name: 'Next picture' })).toBeHidden();
  }
  const third = await inView();
  await page.getByRole('button', { name: 'Make main' }).click();
  await expect(position(page)).toHaveText('1 / 3');
  await expect(page.getByText('Now the main picture')).toBeVisible();
  expect(await inView()).toBe(third);
  await expect(page.locator('.card').first().locator('img')).toHaveAttribute('src', third!.replace('full', 'card'));
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(position(page)).toHaveText('3 / 3');
  await expect.poll(inView).toBe(third);

  await page.getByRole('button', { name: 'Show picture 1' }).click();
  await expect(position(page)).toHaveText('1 / 3');
  await page.getByRole('button', { name: 'Remove this picture' }).click();
  await expect(position(page)).toHaveText('1 / 2');
  await expect(page.getByText('Picture removed')).toBeVisible();
  expect(await inView()).not.toBe(first);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(position(page)).toHaveText('1 / 3');
  await expect.poll(inView).toBe(first);
});

test('adds pictures to a project, by file and by link', async ({ page, start }) => {
  const { site } = await start({ projects: [{ title: 'A' }] }, '/project/1');
  await page.locator('.hero').getByRole('button', { name: 'Add a picture' }).click();
  const sheet = dialog(page, 'Add a picture');
  await shot(page, 'add-picture');
  await sheet.locator('input[type=file]').setInputFiles([photo('door'), photo('wool')]);
  await expect(page.getByText('Picture added')).toBeVisible();
  await expect(position(page)).toHaveText('2 / 2');
  await page.locator('.ths').getByRole('button', { name: 'Add a picture' }).click();
  await sheet.getByRole('button', { name: 'Paste a link' }).click();
  await page.getByLabel('Link to a picture').fill(`${site}/tiles.jpg`);
  await page.getByRole('button', { name: 'Add picture' }).click();
  await expect(position(page)).toHaveText('3 / 3');
});

test('status, owner, date: saved at once from their sheets', async ({ page, start }) => {
  await start({ projects: [{ title: 'Lamp' }, { title: 'Shelf' }] }, '/project/1');
  await page.getByRole('button', { name: 'Status: Idea. Change' }).click();
  await shot(page, 'status');
  await dialog(page, 'Status').getByRole('button', { name: 'Doing' }).click();
  await expect(page.getByRole('button', { name: 'Status: Doing. Change' })).toBeFocused();
  await page.getByRole('button', { name: 'No owner yet' }).click();
  await dialog(page, 'People').getByRole('button', { name: 'Mui' }).first().click();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Mui’s project')).toBeVisible();
  await page.getByRole('button', { name: 'When No date' }).click();
  await dialog(page, 'When').getByRole('button', { name: 'Autumn' }).click();
  await dialog(page, 'When').getByLabel('Target date').fill('2031-09-10');
  await dialog(page, 'When').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText('By 10 September 2031, best in autumn')).toBeVisible();
  await page.reload();
  await expect(page.getByText('By 10 September 2031, best in autumn')).toBeVisible();

  await page.getByRole('button', { name: 'Status: Doing. Change' }).click();
  await dialog(page, 'Status').getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Moved to Done')).toBeVisible();
  await expect.poll(() => titles(page)).toEqual(['Shelf']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => titles(page)).toEqual(['Lamp', 'Shelf']);
  // Done projects stay reachable, and can come back.
  await card(page, 'Lamp').click();
  await page.getByRole('button', { name: 'Status: Doing. Change' }).click();
  await dialog(page, 'Status').getByRole('button', { name: 'Done' }).click();
  await expect.poll(() => titles(page)).toEqual(['Shelf']);
  await page.goto('/done');
  await card(page, 'Lamp').click();
  await page.getByRole('button', { name: 'Status: Done. Change' }).click();
  await dialog(page, 'Status').getByRole('button', { name: 'Idea' }).click();
  await expect(page.getByText('Back on the board as number 2')).toBeVisible();
});

test('deletes with undo', async ({ page, start }) => {
  await start();
  await card(page, 'Fix Kitchen drawers').click();
  await page.getByRole('button', { name: /^(Delete|Move or delete)$/ }).click();
  await page.getByRole('button', { name: 'Delete You can undo this' }).click();
  await expect(page.getByText('“Fix Kitchen drawers” deleted')).toBeVisible();
  await expect(page.locator('.card')).toHaveCount(5);
  await shot(page, 'deleted');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.card')).toHaveCount(6);
  expect((await titles(page))[2]).toBe('Fix Kitchen drawers');
});

test('offline: opens, but changes nothing', async ({ page, start, context }) => {
  await start();
  await expect(page.locator('.card')).toHaveCount(6);
  await context.setOffline(true);
  await card(page, 'Create a Compost system').click();
  await page.getByLabel('Description').focus();
  await page.keyboard.type('x');
  await expect(page.getByText('You’re offline, so this can’t be saved.')).toBeVisible();
  await expect(page.getByLabel('Description')).toHaveValue('A wooden bin near the kitchen door, with a second one for leaves.');
});

test('keeps focus inside, and gives it back', async ({ page, start, isPhone, browserName }) => {
  test.skip(isPhone || browserName === 'webkit', 'keyboard, and Safari skips buttons with Tab by default');
  await start();
  await page.locator('.card h2 button').nth(1).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('.page'))).toBe(true);
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('.page'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('.card h2 button').nth(1)).toBeFocused();
});

test('swiping a picture shows the next one; swiping up scrolls the page', async ({ page, start, isPhone, browserName }) => {
  test.skip(!isPhone || browserName !== 'chromium', 'needs real touches');
  await start({ six: true }, '/project/1');
  await expect(position(page)).toHaveText('1 / 3');
  const f = await finger(page);
  await f.down(330, 150);
  await f.move(80, 155);
  await f.up();
  await expect(position(page)).toHaveText('2 / 3');
  await expect(page.locator('#live')).toHaveText('Picture 2 of 3');
  await page.waitForTimeout(600);
  await f.down(200, 250);
  await f.move(205, 60);
  await f.up();
  await expect.poll(() => page.locator('.proj .scro').evaluate((e) => e.scrollTop)).toBeGreaterThan(80);
  await expect(position(page)).toHaveText('2 / 3');
});
