import type { Page } from '@playwright/test';
import { expect, shot, test, titles } from './helpers';
import { finger, middle } from './touch';

const many = (n: number) => ({ projects: Array.from({ length: n }, (_, i) => ({ title: `P${i + 1}` })) });
const plates = (page: Page) => page.locator('.grid .plate').allTextContents();
const moves = (page: Page) => {
  const sent: string[] = [];
  page.on('request', (r) => r.url().endsWith('/move') && sent.push(r.postData()!));
  return sent;
};
const ready = (page: Page, n: number) => expect(page.locator('.card')).toHaveCount(n);

test.describe('touch', () => {
  test.skip(({ isPhone, browserName }) => !isPhone || browserName !== 'chromium', 'needs real touches');

  test('a long press lifts a card, dropping saves the order once', async ({ page, start }) => {
    await start();
    await ready(page, 6);
    const sent = moves(page);
    const from = await middle(page, '.card', 4);
    const to = await middle(page, '.card', 0);
    const f = await finger(page);
    await f.down(from.x, from.y);
    await page.waitForTimeout(250);
    await expect(page.locator('.ghost')).toHaveCount(0);
    await page.waitForTimeout(200);
    await expect(page.locator('.ghost')).toHaveCount(1);
    await f.move(to.x, to.y + 30);
    await page.waitForTimeout(250);
    await expect(page.locator('.ghost .plate')).toHaveText('1');
    expect(await plates(page)).toEqual(['1', '2', '3', '4', '5', '6']);
    await shot(page, 'dragging');
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await f.up();
    await expect(page.locator('.ghost')).toHaveCount(0);
    const order = ['Reorganize the Kitchen Pantry', 'House Roof Insulation', 'Extend house for Laundry room', 'Fix Kitchen drawers', 'Create a Compost system', 'Design the front door'];
    expect(await titles(page)).toEqual(order);
    await expect(page).toHaveURL('/'); // the drop didn't open it
    await expect.poll(() => sent).toEqual(['{"number":1}']);
    await page.reload();
    await ready(page, 6);
    expect(await titles(page)).toEqual(order);
  });

  test('swiping scrolls, tapping opens', async ({ page, start }) => {
    await start(many(20));
    await ready(page, 20);
    const sent = moves(page);
    const f = await finger(page);
    await f.down(100, 700);
    await f.move(100, 300, 10);
    await f.up();
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
    await expect(page.locator('.ghost')).toHaveCount(0);
    expect(sent).toEqual([]);
    await page.waitForTimeout(600);
    await page.locator('.card h2 button').nth(9).tap();
    await expect(page).toHaveURL('/project/10');
  });

  test('a second finger or an interrupted touch puts the card back', async ({ page, start }) => {
    await start(many(6));
    await ready(page, 6);
    const sent = moves(page);
    const before = await titles(page);
    for (const how of ['second', 'cancel'] as const) {
      const from = await middle(page, '.card', 0);
      const to = await middle(page, '.card', 3);
      const f = await finger(page);
      await f.down(from.x, from.y);
      await page.waitForTimeout(450);
      await f.move(to.x, to.y);
      await expect(page.locator('.ghost .plate')).toHaveText('4');
      await (how === 'second' ? f.second(50, 600) : f.cancel());
      await expect(page.locator('.ghost')).toHaveCount(0);
      expect(await titles(page)).toEqual(before);
      if (how === 'second') await f.up();
      await page.waitForTimeout(700);
    }
    expect(sent).toEqual([]);
  });

  test('scrolls along near the edge', async ({ page, start }) => {
    await start(many(30));
    await ready(page, 30);
    const from = await middle(page, '.card', 1);
    const f = await finger(page);
    await f.down(from.x, from.y);
    await page.waitForTimeout(450);
    await f.move(from.x, 825);
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(600);
    await f.move(from.x, 420);
    await f.up();
    await expect(page.locator('.ghost')).toHaveCount(0);
    expect((await titles(page)).indexOf('P2')).toBeGreaterThan(8);
  });
});

test.describe('mouse', () => {
  test.skip(({ isPhone }) => isPhone);

  test('drags at once, Escape puts it back, a click still opens', async ({ page, start }) => {
    await start();
    await ready(page, 6);
    const sent = moves(page);
    const before = await titles(page);
    const from = await middle(page, '.card', 0);
    const to = await middle(page, '.card', 4);
    const pull = async () => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + 4, from.y);
      await expect(page.locator('.ghost')).toHaveCount(0);
      await page.mouse.move(to.x, to.y, { steps: 10 });
      await expect(page.locator('.ghost .plate')).toHaveText('5');
    };
    await pull();
    await shot(page, 'dragging');
    await page.keyboard.press('Escape');
    await expect(page.locator('.ghost')).toHaveCount(0);
    await page.mouse.up();
    expect(await titles(page)).toEqual(before);
    await page.waitForTimeout(700);
    await pull();
    await page.mouse.up();
    await expect(page.locator('.ghost')).toHaveCount(0);
    expect((await titles(page))[4]).toBe('House Roof Insulation');
    await expect(page).toHaveURL('/');
    await expect.poll(() => sent).toEqual(['{"number":5}']);
    await page.waitForTimeout(700);
    await page.locator('.card').first().click();
    await expect(page).toHaveURL('/project/2');
  });
});

test('moves without dragging, with undo', async ({ page, start }) => {
  await start();
  await ready(page, 6);
  await page.locator('.card').nth(3).click();
  await page.getByRole('button', { name: 'Move or delete' }).click();
  await shot(page, 'more');
  await page.getByRole('button', { name: 'Move to top' }).click();
  await expect(page.getByText('Create a Compost system is now number 1')).toBeVisible();
  await expect(page.locator('.hero .plate')).toHaveText('1');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.hero .plate')).toHaveText('4');
  await page.getByRole('button', { name: 'Move or delete' }).click();
  await page.getByRole('button', { name: 'Move to position… Now 4' }).click();
  await shot(page, 'position');
  await page.getByRole('button', { name: '6', exact: true }).click();
  await expect(page.locator('.hero .plate')).toHaveText('6');
  await page.reload();
  await expect(page.locator('.hero .plate')).toHaveText('6');
});

test('has Move up and Move down for screen readers', async ({ page, start }) => {
  await start(many(3));
  await ready(page, 3);
  await expect(page.getByRole('button', { name: 'Move “P1” up' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Move “P1” down' }).dispatchEvent('click');
  await expect.poll(() => titles(page)).toEqual(['P2', 'P1', 'P3']);
  await expect(page.locator('#live')).toHaveText('P1 is now number 2');
  await page.getByRole('button', { name: 'Move “P3” up' }).dispatchEvent('click');
  await expect.poll(() => titles(page)).toEqual(['P2', 'P3', 'P1']);
});

test('a new project can go to the top right away', async ({ page, start }) => {
  await start(many(2), '/new');
  await page.getByLabel('Title', { exact: true }).fill('Urgent');
  await page.getByRole('dialog').getByRole('button', { name: 'Add project' }).click();
  await page.getByRole('button', { name: 'Move to top' }).click();
  await expect.poll(() => titles(page)).toEqual(['Urgent', 'P1', 'P2']);
});

test('two people moving at once keep a whole order, also with news during a drag', async ({ page, start, request, isPhone }) => {
  await start(many(6));
  await ready(page, 6);
  if (!isPhone) {
    const from = await middle(page, '.card', 0);
    const to = await middle(page, '.card', 2);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await request.post('/api/projects/6/move', { data: { number: 1 } });
    await request.delete('/api/projects/5');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(200);
    await expect(page.locator('.ghost')).toHaveCount(1);
    await page.mouse.up();
    // P1 was dropped as number 3, in the order as Mui left it.
    await expect.poll(() => titles(page)).toEqual(['P6', 'P2', 'P1', 'P3', 'P4']);
  }
  await Promise.all(Array.from({ length: 12 }, (_, i) => request.post(`/api/projects/${(i % 4) + 1}/move`, { data: { number: ((i * 3) % 6) + 1 } })));
  await page.reload();
  await expect(page.locator('.card')).toHaveCount(isPhone ? 6 : 5);
  const shown = await titles(page);
  expect(new Set(shown).size).toBe(shown.length);
  expect(await plates(page)).toEqual(shown.map((_, i) => String(i + 1)));
});

test('reduced motion: no animation, same result', async ({ page, start, isPhone }) => {
  test.skip(isPhone);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(many(4));
  await ready(page, 4);
  const from = await middle(page, '.card', 0);
  const to = await middle(page, '.card', 1);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await expect(page.locator('.ghost')).toHaveCount(1);
  await page.waitForTimeout(50);
  await page.mouse.up();
  await expect.poll(() => titles(page)).toEqual(['P2', 'P1', 'P3', 'P4']);
});
