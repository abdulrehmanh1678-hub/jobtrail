import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { type BrowserContext, chromium, type Page, test as base, type Worker } from '@playwright/test';

interface Fixtures {
  context: BrowserContext;
  worker: Worker;
  extensionId: string;
  /** Addresses of the invented job pages, served from this machine. */
  site: string;
  /** Opens the popup over a page by pressing the real keyboard shortcut, and gives back the popup. */
  openPopup: (page: Page) => Promise<Page>;
}

const extension = resolve('dist');

export const test = base.extend<Fixtures>({
   
  site: async ({}, use) => {
    const server: Server = createServer((request, response) => {
      const name = /^\/([a-z]+)/.exec(request.url ?? '')?.[1] ?? '';
      try {
        const html = readFileSync(`tests/fixtures/${name}.html`);
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
      } catch {
        response.writeHead(404).end();
      }
    });
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    server.close();
  },

  context: async ({ colorScheme }, use) => {
    const profile = mkdtempSync(join(tmpdir(), 'jobtrail-'));
    const context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      headless: false,
      viewport: null,
      colorScheme,
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, '--window-size=1360,860', '--window-position=0,0'],
    });
    await use(context);
    await context.close();
    rmSync(profile, { recursive: true, force: true });
  },

  worker: async ({ context }, use) => {
    await use(context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker')));
  },

  extensionId: async ({ worker }, use) => {
    await use(new URL(worker.url()).host);
  },

  openPopup: async ({ context, worker }, use) => {
    await use(async (page) => {
      await page.bringToFront();
      await page.locator('body').click({ position: { x: 5, y: 5 } });
      // The shortcut has to be a real key press. It is what makes Chrome grant activeTab, and a
      // press sent through the debugging protocol goes to the page and never reaches the browser.
      const shortcut = await worker.evaluate(async () => (await chrome.commands.getAll()).find((command) => command.name === '_execute_action')?.shortcut);
      if (!shortcut) throw new Error('Chrome gave the popup no shortcut.');
      const opened = context.waitForEvent('page', { predicate: (candidate) => candidate.url().includes('/popup.html') || candidate.url() === '', timeout: 15_000 });
      execFileSync('xdotool', ['key', '--clearmodifiers', shortcut.toLowerCase()]);
      const popup = await opened;
      await popup.waitForURL(/popup\.html/);
      return popup;
    });
  },
});

export { expect } from '@playwright/test';
