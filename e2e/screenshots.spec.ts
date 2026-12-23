import type { Page } from '@playwright/test';
import { expect, test } from './extension';

// Takes the pictures for the README: `SCREENSHOTS=1 npm run e2e`.
test.skip(!process.env['SCREENSHOTS'], 'Only when pictures are wanted.');

async function openBoard(page: Page, id: string) {
  await page.goto(`chrome-extension://${id}/board.html`);
  await page.setViewportSize({ width: 1360, height: 800 });
  await page.getByRole('button', { name: 'Look around with example jobs' }).click();
  await expect(page.getByRole('listitem').first()).toBeVisible();
  // The message about the examples goes away by itself.
  await expect(page.locator('.toast')).toBeHidden({ timeout: 12_000 });
}

test('popup', async ({ context, openPopup, site }) => {
  const page = await context.newPage();
  await page.goto(`${site}/structured`);
  const popup = await openPopup(page);
  await popup.getByText('Applied', { exact: true }).click();
  await popup.locator('main').screenshot({ path: 'docs/popup.png' });
  await popup.close();
  await page.goto(`${site}/plain`);
  const guessed = await openPopup(page);
  await expect(guessed.getByText('Guessed, please check').first()).toBeVisible();
  await guessed.locator('main').screenshot({ path: 'docs/popup-guessed.png' });
});

test('board', async ({ context, extensionId }) => {
  const page = await context.newPage();
  await openBoard(page, extensionId);
  await page.screenshot({ path: 'docs/board.png' });
  await page.getByRole('button', { name: /Graduate Software Engineer/ }).click();
  await page.screenshot({ path: 'docs/details.png' });
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Numbers' }).click();
  await page.locator('.weeks li').nth(4).hover();
  await page.screenshot({ path: 'docs/numbers.png' });
  await page.setViewportSize({ width: 700, height: 800 });
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  await page.screenshot({ path: 'test-results/narrow.png' });
});

test.describe('dark', () => {
  test.use({ colorScheme: 'dark' });
  test('board', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await openBoard(page, extensionId);
    await page.screenshot({ path: 'docs/board-dark.png' });
  });
});
