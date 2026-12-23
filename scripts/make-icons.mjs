// Draws the toolbar icons without any image library: `npm run icons`.
// The mark is the pair of offset blazes that hikers paint on a tree to show that the trail turns.
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const PINE = [30, 97, 72];
const SNOW = [255, 255, 255];
const BLAZE = [242, 181, 29];
const SAMPLES = 8;

const inRound = (x, y, [left, top, width, height, radius]) => {
  const dx = Math.max(left + radius - x, x - (left + width - radius), 0);
  const dy = Math.max(top + radius - y, y - (top + height - radius), 0);
  return dx * dx + dy * dy <= radius * radius;
};

// On a 32-unit grid: left, top, width, height, corner radius.
const TILE = [0, 0, 32, 32, 7];
const LOWER = [8, 15, 7, 11, 1.2];
const UPPER = [17, 6, 7, 11, 1.2];

function pixel(size, column, row) {
  const sum = [0, 0, 0];
  let covered = 0;
  for (let i = 0; i < SAMPLES * SAMPLES; i += 1) {
    const x = ((column + ((i % SAMPLES) + 0.5) / SAMPLES) * 32) / size;
    const y = ((row + (Math.floor(i / SAMPLES) + 0.5) / SAMPLES) * 32) / size;
    if (!inRound(x, y, TILE)) continue;
    const colour = inRound(x, y, UPPER) ? BLAZE : inRound(x, y, LOWER) ? SNOW : PINE;
    colour.forEach((value, channel) => (sum[channel] += value));
    covered += 1;
  }
  return [...sum.map((value) => (covered ? Math.round(value / covered) : 0)), Math.round((255 * covered) / SAMPLES ** 2)];
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

for (const size of [16, 32, 48, 128]) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const rows = Array.from({ length: size }, (_, row) => [0, ...Array.from({ length: size }, (_, column) => pixel(size, column, row)).flat()]);
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from(rows.flat()), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(new URL(`../public/icons/icon-${size}.png`, import.meta.url), png);
}
