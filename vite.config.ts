import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const readJson = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as Record<string, unknown>;

/** Writes manifest.json into the build, with the version taken from package.json so the two can't drift. */
const manifest: Plugin = {
  name: 'extension-manifest',
  apply: 'build',
  generateBundle() {
    const { manifest_version, name, ...rest } = readJson('./src/manifest.json');
    const version = readJson('./package.json')['version'];
    this.emitFile({
      type: 'asset',
      fileName: 'manifest.json',
      source: `${JSON.stringify({ manifest_version, name, version, ...rest }, null, 2)}\n`,
    });
  },
};

export default defineConfig({
  base: './',
  plugins: [react(), manifest],
  build: {
    target: 'chrome116',
    // The polyfill calls fetch, which the content security policy forbids. Chrome has not needed it for years.
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: { popup: 'popup.html', board: 'board.html', background: 'src/background.ts' },
      output: {
        // The manifest names the service worker, so that file can't carry a hash.
        entryFileNames: (chunk) => (chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js'),
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
    coverage: { include: ['src/**'], exclude: ['src/**/main.tsx', 'src/**/*.json'], reporter: ['text'] },
  },
});
