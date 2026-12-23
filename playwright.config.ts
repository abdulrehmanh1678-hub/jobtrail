import { defineConfig } from '@playwright/test';

// These tests load the built extension in a real Chromium window. Each one gets its own fresh profile.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  forbidOnly: Boolean(process.env['CI']),
  // Real key presses go to the window in front, so only one browser can run at a time.
  workers: 1,
  timeout: 45_000,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
});
