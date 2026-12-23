// Zips the build into release/jobtrail-<version>.zip, the file the Chrome Web Store takes.
// The timestamps are fixed, so the same code always gives the same zip.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
const { version } = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));

const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name))
  .sort();
const entries = Object.fromEntries(files.map((file) => [relative(dist, file).split(sep).join('/'), readFileSync(file)]));

mkdirSync(join(root, 'release'), { recursive: true });
const target = join(root, 'release', `jobtrail-${version}.zip`);
const zip = zipSync(entries, { level: 9, mtime: new Date(2026, 0, 1) });
writeFileSync(target, zip);
console.log(`${relative(root, target)}: ${files.length} files, ${(zip.length / 1024).toFixed(0)} KB`);
