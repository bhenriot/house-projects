import type { Page } from '@playwright/test';
import { expect, shot, test } from './helpers';
import { finger, middle } from './touch';

const SEVEN = { projects: [{ title: 'Roof', description: 'x '.repeat(200), steps: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7'] }] };
const steps = (page: Page) => page.locator('.step .txt > span').allTextContents();
const grip = (page: Page, text: string) => page.getByRole('button', { name: new RegExp(`^Move “${text}”, step`) });
const sentTo = (page: Page, end: string) => {
  const sent: string[] = [];
  page.on('request', (r) => r.url().endsWith(end) && sent.push(`${r.method()} ${r.postData() ?? ''}`));
  return sent;
};

test('adds, ticks, edits, assigns and deletes steps', async ({ page, start }) => {
  await start({ projects: [{ title: 'Roof' }] }, '/project/1');
  const add = page.getByLabel('Add a step', { exact: true });
  for (const text of ['Clear out the attic', 'Measure']) {
    await add.fill(text);
    await add.press('Enter');
    await expect(page.locator('.step').last()).toContainText(text);
  }
  await expect(add).toBeFocused();
  await expect(add).toHaveValue('');
  await page.getByRole('checkbox', { name: 'Clear out the attic' }).click();
  await expect(page.getByText('1 of 2 done')).toBeVisible();
  await page.getByRole('button', { name: 'Measure', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Step' });
  await sheet.getByLabel('Step', { exact: true }).fill('Measure the rafters');
  await sheet.getByRole('button', { name: 'Boris' }).click();
  await sheet.getByLabel('By').fill('2031-01-15');
  await shot(page, 'step');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('.step').nth(1)).toContainText('Measure the raftersBoris, by 15 January 2031');
  await page.reload();
  await expect(page.locator('.step').nth(1)).toContainText('Measure the raftersBoris, by 15 January 2031');
  await expect(page.getByRole('checkbox', { name: 'Clear out the attic' })).toBeChecked();
  await page.getByRole('button', { name: 'Clear out the attic', exact: true }).click();
  await page.getByRole('button', { name: 'Delete step' }).click();
  await expect(page.getByText('Step deleted')).toBeVisible();
  await expect(page.locator('.step')).toHaveCount(1);
  await expect(page.locator('.grip')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => steps(page)).toEqual(['Clear out the attic', 'Measure the rafters']);
  // Typed, and the page closed without adding it.
  await add.fill('Buy wool');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('.card').first().click();
  await expect.poll(() => steps(page)).toEqual(['Clear out the attic', 'Measure the rafters', 'Buy wool']);
});

test('who’s helping, and another name for the contractor', async ({ page, start }) => {
  await start({ projects: [{ title: 'Roof', steps: ['Ask'] }] }, '/project/1');
  await expect(page.getByLabel('With a contractor')).toBeVisible();
  await page.getByRole('button', { name: 'No owner yet' }).click();
  const sheet = page.getByRole('dialog', { name: 'People' });
  await sheet.getByRole('button', { name: 'Contractor' }).click();
  await sheet.getByRole('button', { name: 'Mui' }).last().click();
  const name = sheet.getByLabel('Name for the contractor');
  await name.fill('Electrician');
  await name.press('Enter');
  await expect(sheet.getByRole('button', { name: 'Electrician' })).toHaveAttribute('aria-pressed', 'true');
  await shot(page, 'people');
  await page.keyboard.press('Escape');
  await expect(page.getByText('No owner yet, with Mui and an electrician')).toBeVisible();
  await expect(page.getByLabel('With an electrician')).toBeVisible();
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await page.getByRole('dialog', { name: 'Step' }).getByRole('button', { name: 'Electrician' }).click();
  await expect(page.locator('.step small')).toHaveText('Electrician');
  await page.reload();
  await expect(page.getByText('No owner yet, with Mui and an electrician')).toBeVisible();
});

test('the grip: arrow keys, and hidden buttons for VoiceOver', async ({ page, start }) => {
  await start(SEVEN, '/project/1');
  await expect(page.locator('.step')).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Show 3 more steps' })).toBeVisible();
  await grip(page, 'S1').focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#live')).toHaveText('Step moved to 2 of 7');
  await expect(grip(page, 'S1')).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await expect.poll(() => steps(page)).toEqual(['S2', 'S3', 'S4', 'S5', 'S1', 'S6', 'S7']); // unfolded by itself
  await expect(grip(page, 'S1')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Move “S2” up' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Move “S7” up' }).dispatchEvent('click');
  await expect.poll(async () => (await steps(page)).slice(4)).toEqual(['S1', 'S7', 'S6']);
  await page.reload();
  await page.getByRole('button', { name: 'Show 3 more steps' }).click();
  expect(await steps(page)).toEqual(['S2', 'S3', 'S4', 'S5', 'S1', 'S7', 'S6']);
});

test('dragging with the mouse; Escape puts it back and leaves the page open', async ({ page, start, isPhone }) => {
  test.skip(isPhone);
  await start({ six: true }, '/project/1');
  await expect(page.locator('.step')).toHaveCount(4);
  const sent = sentTo(page, '/move');
  const before = await steps(page);
  const pull = async (to: number) => {
    const from = await middle(page, '.step .grip', 0);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await expect(page.locator('.step.up')).toHaveCount(1);
    await page.mouse.move(from.x, from.y + 10, { steps: 3 });
    await expect(page.locator('.step')).toHaveCount(7);
    await page.mouse.move(from.x, (await middle(page, '.step .grip', to)).y + 12, { steps: 10 });
    await page.waitForTimeout(250);
  };
  await pull(2);
  await shot(page, 'step-drag');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.getByRole('dialog', { name: 'House Roof Insulation' })).toBeVisible();
  expect((await steps(page)).slice(0, 4)).toEqual(before);
  await page.waitForTimeout(250);
  await pull(2);
  await page.mouse.up();
  await expect.poll(async () => (await steps(page)).slice(0, 3)).toEqual([before[1], before[2], before[0]]);
  await expect.poll(() => sent).toEqual(['POST {"number":3}']);
  await expect(grip(page, before[0]!)).toBeFocused();
});

test('dragging with a finger: only by the grip, with scrolling at the edge', async ({ page, start, isPhone, browserName }) => {
  test.skip(!isPhone || browserName !== 'chromium', 'needs real touches');
  await start(SEVEN, '/project/1');
  await page.getByRole('button', { name: 'Show 3 more steps' }).click();
  await expect(page.locator('.step')).toHaveCount(7);
  const scroller = page.locator('.proj .scro');
  const top = () => scroller.evaluate((e) => e.scrollTop);
  await page.locator('.step').first().scrollIntoViewIfNeeded();
  const sent = sentTo(page, '/move');
  const f = await finger(page);

  // Swiping on the text scrolls.
  const text = await middle(page, '.step .txt', 0);
  const was = await top();
  await f.down(text.x, text.y);
  await f.move(text.x, text.y - 200);
  await f.up();
  await expect.poll(top).toBeGreaterThan(was + 100);
  expect(await steps(page)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7']);
  await page.waitForTimeout(700);

  // A second finger cancels.
  await scroller.evaluate((e) => (e.scrollTop = 420));
  await page.waitForTimeout(300); // touches land on what was last painted
  let from = await middle(page, '.step .grip', 0);
  await f.down(from.x, from.y);
  await f.move(from.x, from.y + 120);
  await expect(page.locator('.step.up')).toHaveCount(1);
  await f.second(60, 300);
  await expect(page.locator('.step.up')).toHaveCount(0);
  await f.up();
  expect(sent).toEqual([]);

  // Down to the last place, past the edge of the screen.
  await scroller.evaluate((e) => (e.scrollTop = 150));
  await page.waitForTimeout(300); // touches land on what was last painted
  from = await middle(page, '.step .grip', 0);
  const start0 = await top();
  await f.down(from.x, from.y);
  await f.move(from.x, 835);
  await page.waitForTimeout(1500);
  await shot(page, 'step-drag');
  expect(await top()).toBeGreaterThan(start0);
  await f.up();
  await expect.poll(() => steps(page)).toEqual(['S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S1']);
  await expect.poll(() => sent).toEqual(['POST {"number":7}']);
});

test('steps and helpers when adding, with the one still being typed', async ({ page, start }) => {
  await start({}, '/new');
  const add = page.getByRole('dialog', { name: 'New project' });
  await add.getByLabel('Title', { exact: true }).fill('Build a wood shelter');
  await add.getByRole('button', { name: 'Add more details' }).click();
  await add.getByRole('button', { name: 'Contractor' }).click();
  await add.getByLabel('What kind of contractor?').fill('Carpenter');
  await expect(add.getByLabel('With a carpenter')).toBeVisible();
  const step = add.getByLabel('Add a step', { exact: true });
  for (const text of ['Level the ground', 'Buy posts', 'Oops']) {
    await step.fill(text);
    await step.press('Enter');
  }
  await add.getByRole('button', { name: 'Remove Oops' }).click();
  await grip(page, 'Buy posts').focus();
  await page.keyboard.press('ArrowUp');
  expect(await add.locator('.step span.txt').allTextContents()).toEqual(['Buy posts', 'Level the ground']);
  await expect(grip(page, 'Buy posts')).toBeFocused();
  await step.fill('Put on the roof');
  await add.locator('.stl').scrollIntoViewIfNeeded();
  await shot(page, 'add-steps');
  await add.getByRole('button', { name: 'Add project' }).click();
  await page.locator('.card').first().click();
  await expect.poll(() => steps(page)).toEqual(['Buy posts', 'Level the ground', 'Put on the roof']);
  await expect(page.getByText('No owner yet, with a carpenter')).toBeVisible();
});

test('the whole page, for comparing with the prototype', async ({ page, start }) => {
  await start({ six: true }, '/project/1');
  await expect(page.locator('.step')).toHaveCount(4);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth));
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.locator('.proj .scro').evaluate((e) => (e.scrollTop = 0));
    await shot(page, `full-${scheme}`);
    await page.locator('.proj .scro').evaluate((e) => (e.scrollTop = 560));
    await shot(page, `full2-${scheme}`);
  }
  if (!test.info().project.name.startsWith('phone')) return;
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.locator('.proj .scro').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
});
