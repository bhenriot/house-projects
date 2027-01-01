// About the house, corrected guesses, Re-estimate and price sources, with a fake Claude (server.ts).
import type { APIRequestContext, Page } from '@playwright/test';
import { expect, shot, test } from './helpers';

const claude = (request: APIRequestContext, mode: 'busy' | 'answer' | 'limit') => request.post('/test/claude', { data: { mode } });
/** A project with Claude's estimate, open. */
const estimated = async (page: Page, request: APIRequestContext, title = 'Insulate the attic') => {
  await claude(request, 'answer');
  const { id } = (await (await request.post('/api/projects', { data: { title } })).json()) as { id: number };
  await expect.poll(async () => (await (await request.get('/api/projects')).json()).projects.find((p: { id: number }) => p.id === id).diyEur).toBe(1300);
  await page.goto(`/project/${id}`);
};
const save = (page: Page, name: string) => page.getByRole('dialog', { name }).getByRole('button', { name: 'Save' }).click();

test('a corrected guess is saved, Re-estimate uses it, and the next project too', async ({ page, request, start }) => {
  await start({});
  await estimated(page, request);
  const cost = page.locator('.sec').filter({ has: page.getByRole('heading', { name: /^Cost/ }) });
  await expect(cost.getByText('Rough estimate')).toBeVisible();
  await expect(cost.getByText('Claude assumed attic floor area: 80 m²')).toBeVisible();
  await cost.getByRole('button', { name: 'Show 2 more guesses' }).click();
  await expect(cost.getByText(/^Claude assumed/)).toHaveCount(5);
  await cost.scrollIntoViewIfNeeded();
  await shot(page, 'guesses');

  await cost.getByRole('button', { name: 'Change Attic floor area' }).click();
  await expect(page.getByText('This is about the house, so it’s saved for future projects too.')).toBeVisible();
  await shot(page, 'correct');
  await page.getByRole('dialog', { name: 'Attic floor area' }).getByLabel('Attic floor area').fill('95');
  await save(page, 'Attic floor area');
  await expect(page.getByText('Attic floor area saved for future projects')).toBeVisible();
  await expect(cost.getByText('Attic floor area: 95 m², from you')).toBeVisible();
  await expect(cost.getByText('The costs still use 80 m².')).toBeVisible();
  await expect(page.getByLabel('Doing it ourselves')).toHaveValue('€1.3k');
  await cost.getByRole('button', { name: 'Re-estimate' }).scrollIntoViewIfNeeded();
  await shot(page, 'corrected');

  await claude(request, 'busy');
  await cost.getByRole('button', { name: 'Re-estimate' }).click();
  await expect(cost.getByText('Estimating again with 95 m²')).toBeVisible();
  await expect(cost.getByRole('button', { name: 'Re-estimate' })).toHaveCount(0);
  await claude(request, 'answer');
  await expect(page.getByLabel('Doing it ourselves')).toHaveValue('€1.5k', { timeout: 10_000 });
  await expect(page.getByLabel(/^With a/)).toHaveValue('€6k');
  await expect(cost.getByText('Attic floor area: 95 m², from you')).toBeVisible();
  await expect(cost.getByText(/still use/)).toHaveCount(0);

  await page.goto('/settings');
  await expect(page.locator('.fact')).toHaveText(/Attic floor area.*95 m²/);
});

test('a guess about one project stays there', async ({ page, request, start }) => {
  await start({});
  await estimated(page, request);
  await page.getByRole('button', { name: 'Change Insulation' }).click();
  await expect(page.getByText('This stays with this project.')).toBeVisible();
  await page.getByRole('dialog', { name: 'Insulation' }).getByLabel('Insulation').fill('wood fibre');
  await save(page, 'Insulation');
  await expect(page.getByText('Saved for this project')).toBeVisible();
  await page.goto('/settings');
  await expect(page.getByText('When you correct a guess about the house, it’s kept here.')).toBeVisible();
});

test('a typed cost stays; the new figure is beside it', async ({ page, request, start }) => {
  await start({});
  await estimated(page, request);
  for (const [label, eur] of [['Doing it ourselves', '900'], ['With a contractor', '8000']] as const) {
    await page.getByLabel(label).click();
    await page.getByLabel(label).fill(eur);
    await page.getByLabel(label).blur();
  }
  await expect(page.getByText('Your figure')).toHaveCount(2);
  await expect(page.getByText(/^Claude assumed/)).toHaveCount(0);
  const { projects } = await (await request.get('/api/projects')).json();
  await request.post(`/api/projects/${projects[0].id}/reestimate`);
  await page.reload();
  await expect(page.getByText('Claude now says €1.5k for doing it ourselves. Yours is €900.')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByLabel('Doing it ourselves')).toHaveValue('€900');
  await page.getByText('Claude now says €6k').scrollIntoViewIfNeeded();
  await shot(page, 'offers');
  await page.getByRole('button', { name: 'Keep mine' }).first().click();
  await expect(page.getByText(/Claude now says/)).toHaveCount(1);
  await page.getByRole('button', { name: 'Use €6k' }).click();
  await expect(page.getByLabel(/^With a/)).toHaveValue('€6k');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel(/^With a/)).toHaveValue('€8k');
  await expect(page.getByLabel('Doing it ourselves')).toHaveValue('€900');
});

test('price sources are links, in a new tab', async ({ page, request, start }) => {
  await start({});
  await estimated(page, request);
  await page.getByRole('button', { name: 'See the 2 price sources' }).click();
  const sheet = page.getByRole('dialog', { name: 'Price sources' });
  const link = sheet.getByRole('link', { name: /Isolation des combles/ });
  await expect(link).toHaveAttribute('href', 'https://prix.example/combles');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);
  await expect(sheet.getByText('80 m² of glass wool at €15')).toBeVisible();
  await shot(page, 'sources');
});

test('the questions: answer, in your own words, skip, and come back', async ({ page, start, isPhone }) => {
  await start({});
  if (isPhone) {
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Settings' }).click();
  } else await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.getByText('0 of 11 done.')).toBeVisible();
  await shot(page, 'settings');
  await page.getByRole('button', { name: 'Answer the questions' }).click();
  const ask = (name: string) => expect(page.getByRole('heading', { name })).toBeVisible();
  await ask('When was the house built?');
  await page.getByRole('button', { name: '1850–1914' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await ask('What kind of house is it?');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await ask('How big is it?');
  await page.getByLabel('Living area', { exact: true }).fill('140');
  await page.getByRole('button', { name: '3', exact: true }).click();
  await page.getByLabel('In your own words').fill('The cellar is extra');
  await expect(page.getByText('leave out your street address')).toBeVisible();
  await shot(page, 'question');
  // Closed without Next: saved all the same.
  if (isPhone) await page.getByRole('button', { name: 'Close' }).click();
  else await page.getByRole('button', { name: /^Walls/ }).click();
  if (isPhone) await page.getByRole('button', { name: /^Walls/ }).click();
  await ask('What are the walls made of?');
  await page.getByRole('button', { name: 'Stone' }).click();
  await page.getByRole('button', { name: 'Brick' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  for (const question of ['What is the roof like?', 'How do you heat?', 'How big is the garden?', 'What can reach the house?', 'Near a monument, or in a protected area?', 'Is the space under the roof lived in?']) {
    await ask(question);
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
  }
  await ask('What are you happy to do yourselves?');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page.getByText('All 11 done. Thank you.')).toBeVisible();
  await expect(page.getByText('All 11 done. Estimates no longer say “rough”.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /^Living area/ })).toHaveText(/140 m², 3 floors.*The cellar is extra/);
  await expect(page.getByRole('button', { name: /^Walls/ })).toHaveText(/Stone, brick/);
  await expect(page.getByRole('button', { name: /^Type/ })).toHaveText(/Skipped/);
  await shot(page, 'settings-done');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // Back closes the question, then Settings.
  if (isPhone) {
    await page.getByRole('button', { name: /^Type/ }).click();
    await ask('What kind of house is it?');
    await page.goBack();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  } else await page.getByRole('button', { name: /^Type/ }).click();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'House Projects' })).toBeVisible();
});

test('learned facts: change, remove, undo; only to look at when offline', async ({ page, request, start, context }) => {
  await start({});
  await estimated(page, request);
  await request.post('/api/projects/1/guess', { data: { label: 'Attic floor area', value: '95' } });
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Change or remove Attic floor area' }).click();
  await page.getByRole('dialog').getByLabel('Attic floor area').fill('100');
  await save(page, 'Attic floor area');
  await expect(page.locator('.fact')).toHaveText(/100 m²/);
  await page.getByRole('button', { name: 'Change or remove Attic floor area' }).click();
  await page.getByRole('button', { name: 'Remove' , exact: true }).click();
  await expect(page.locator('.fact')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.fact')).toHaveText(/100 m²/);
  await context.setOffline(true);
  await expect(page.getByText('You’re offline. You can look')).toBeVisible();
  await page.getByRole('button', { name: /^Walls/ }).click();
  await expect(page.getByText('You’re offline, so this can’t be saved.')).toBeVisible();
});
