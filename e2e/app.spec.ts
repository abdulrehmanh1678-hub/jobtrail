import { readFileSync } from 'node:fs';
import { expect, test } from './extension';

test('reads a job page after one key press and saves it to the board', async ({ context, openPopup, site }) => {
  const page = await context.newPage();
  await page.goto(`${site}/structured?utm_source=newsletter`);
  const popup = await openPopup(page);

  await expect(popup.getByLabel('Job title')).toHaveValue('Junior Backend Developer & Tester');
  await expect(popup.getByLabel('Company')).toHaveValue('Harbour Loop');
  await expect(popup.getByLabel('Location')).toHaveValue('Porto, Portugal');
  // Chrome never makes a popup taller than 600 pixels, so the Save button has to fit above that.
  const button = await popup.getByRole('button', { name: 'Save job' }).boundingBox();
  expect((button?.y ?? Infinity) + (button?.height ?? 0)).toBeLessThanOrEqual(600);
  await popup.getByText('Applied', { exact: true }).click();
  await popup.getByRole('button', { name: 'Save job' }).click();
  await expect(popup.getByRole('heading', { name: 'Job saved under Applied' })).toBeVisible();

  const opened = context.waitForEvent('page');
  await popup.getByRole('button', { name: 'See it on the board' }).click();
  const board = await opened;
  const details = board.getByRole('complementary', { name: 'Job details' });
  await expect(details.getByRole('link', { name: 'Open the post on 127.0.0.1' })).toHaveAttribute('href', `${site}/structured`);
  await expect(board.getByRole('region', { name: /Applied/ })).toContainText('Harbour Loop');
});

test('has no access to a page until it is asked to read it', async ({ context, worker, site }) => {
  const page = await context.newPage();
  await page.goto(`${site}/structured`);
  const result = await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const read = await chrome.scripting
      .executeScript({ target: { tabId: tab?.id ?? -1 }, func: () => document.title })
      .then(() => 'read', () => 'refused');
    return { read, address: tab?.url ?? 'hidden' };
  });
  expect(result).toEqual({ read: 'refused', address: 'hidden' });
});

test('knows a job it has saved before', async ({ context, openPopup, site }) => {
  const page = await context.newPage();
  await page.goto(`${site}/plain`);
  const first = await openPopup(page);
  await expect(first.getByText('Please check').first()).toBeVisible();
  await first.getByRole('button', { name: 'Save job' }).click();
  await expect(first.getByRole('heading', { name: 'Job saved' })).toBeVisible();
  await first.close();

  await page.goto(`${site}/plain?utm_campaign=again`);
  const second = await openPopup(page);
  await expect(second.getByText('You saved this job today. It is in Saved.')).toBeVisible();
});

test('shows a hostile page as harmless text', async ({ context, openPopup, extensionId, site }) => {
  const page = await context.newPage();
  await page.goto(`${site}/hostile`);
  const popup = await openPopup(page);
  await expect(popup.getByLabel('Job title')).toHaveValue(/Clerk/);
  await popup.getByRole('button', { name: 'Save job' }).click();
  await expect(popup.getByRole('heading', { name: 'Job saved' })).toBeVisible();

  const board = await context.newPage();
  await board.goto(`chrome-extension://${extensionId}/board.html`);
  await expect(board.getByRole('button', { name: /Clerk/ })).toBeVisible();
  await expect(board).toHaveTitle('JobTrail');
  expect(await board.locator('main img, main script').count()).toBe(0);
});

test('cannot make a network request, even if its own code tried', async ({ context, extensionId, site }) => {
  const board = await context.newPage();
  await board.goto(`chrome-extension://${extensionId}/board.html`);
  const outcome = await board.evaluate((url) => fetch(url, { mode: 'no-cors' }).then(() => 'sent', () => 'blocked'), `${site}/plain`);
  expect(outcome).toBe('blocked');
});

test('moves a card by dragging, and the toolbar counts what is due', async ({ context, worker, extensionId }) => {
  const board = await context.newPage();
  await board.goto(`chrome-extension://${extensionId}/board.html`);
  await board.getByRole('button', { name: 'Look around with example jobs' }).click();
  await expect.poll(() => worker.evaluate(() => chrome.action.getBadgeText({}))).toBe('2');

  const card = board.getByRole('listitem').filter({ hasText: 'Data Analyst Intern' });
  await card.dragTo(board.getByRole('region', { name: /Interviewing/ }));
  await expect(board.getByRole('region', { name: /Interviewing/ })).toContainText('Data Analyst Intern');
  await board.reload();
  await expect(board.getByRole('region', { name: /Interviewing/ })).toContainText('Data Analyst Intern');
});

test('exports a spreadsheet and reads it back', async ({ context, extensionId }) => {
  const board = await context.newPage();
  await board.goto(`chrome-extension://${extensionId}/board.html`);
  await board.getByRole('button', { name: 'Look around with example jobs' }).click();
  const download = board.waitForEvent('download');
  await board.getByRole('button', { name: 'Export CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^jobtrail-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = readFileSync(await file.path());

  await board.getByRole('button', { name: 'Remove example jobs' }).click();
  await expect(board.getByText('Save your first job')).toBeVisible();
  await board.getByLabel('CSV file to import').setInputFiles({ name: 'jobs.csv', mimeType: 'text/csv', buffer: csv });
  await board.getByRole('button', { name: 'Add 13 jobs' }).click();
  await expect(board.getByRole('region', { name: /Closed/ })).toContainText('Ostler Robotics');
});
