import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { type AddressInfo, createServer as createSocket } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { type Browser, type BrowserContext, chromium, expect, type Page, test as base, type Worker } from '@playwright/test';

interface Fixtures {
  context: BrowserContext;
  worker: Worker;
  extensionId: string;
  /** Addresses of the invented job pages, served from this machine. */
  site: string;
  debugPort: number;
  /** Opens the popup over a page by pressing the real keyboard shortcut, and gives back the popup. */
  openPopup: (page: Page) => Promise<Page>;
}

const extension = resolve('dist');

const freePort = () =>
  new Promise<number>((done) => {
    const probe = createSocket().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => done(port));
    });
  });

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

   
  debugPort: async ({}, use) => use(await freePort()),

  context: async ({ colorScheme, debugPort }, use) => {
    const profile = mkdtempSync(join(tmpdir(), 'jobtrail-'));
    const context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      headless: false,
      viewport: null,
      colorScheme,
      args: [
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
        `--remote-debugging-port=${debugPort}`,
        '--window-size=1360,860',
        '--window-position=0,0',
      ],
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

  openPopup: async ({ debugPort, worker }, use) => {
    const connections: Browser[] = [];
    await use(async (page) => {
      await page.bringToFront();
      await page.locator('h1').click();
      // The shortcut has to be a real key press. It is what makes Chrome grant activeTab, and a
      // press sent through the debugging protocol goes to the page and never reaches the browser.
      const shortcut = await worker.evaluate(async () => (await chrome.commands.getAll()).find((command) => command.name === '_execute_action')?.shortcut);
      if (!shortcut) throw new Error('Chrome gave the popup no shortcut.');
      execFileSync('xdotool', ['key', '--clearmodifiers', shortcut.toLowerCase()]);
      await expect.poll(() => worker.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['POPUP' as chrome.runtime.ContextType] })).length)).toBe(1);

      // Playwright overlooks a popup that opens while it is connected, but sees one that is already there.
      const connection = await chromium.connectOverCDP(`http://127.0.0.1:${debugPort}`);
      connections.push(connection);
      const popup = connection
        .contexts()
        .flatMap((other) => other.pages())
        .find((candidate) => candidate.url().endsWith('/popup.html'));
      if (!popup) throw new Error('The popup opened, but the test could not reach it.');
      return popup;
    });
    for (const connection of connections) await connection.close();
  },
});

export { expect };
