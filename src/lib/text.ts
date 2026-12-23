/** Control characters, plus the invisible direction marks that can make text read differently from what it is. */
 
const UNSAFE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;

function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  // Never leave half of a surrogate pair behind.
  const end = /[\ud800-\udbff]/.test(text.charAt(max - 1)) ? max - 1 : max;
  return text.slice(0, end).trimEnd();
}

/** One tidy line. Anything that isn't text becomes an empty string. */
export function line(value: unknown, max = 200): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value !== 'string') return '';
  return cut(value.replace(UNSAFE, '').replace(/\s+/g, ' ').trim(), max);
}

/** Text that keeps its paragraphs. */
export function paragraphs(value: unknown, max = 12_000): string {
  if (typeof value !== 'string') return '';
  const tidy = value
    .replace(/\r\n?/g, '\n')
    .replace(UNSAFE, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cut(tidy, max);
}

const BLOCKS = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TABLE', 'TR', 'BLOCKQUOTE']);
const SKIPPED = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'SVG', 'HEAD']);

function walk(node: Node): string {
  if (node.nodeType === 3) return (node.nodeValue ?? '').replace(/\s+/g, ' ');
  if (node.nodeType !== 1) return '';
  const name = node.nodeName.toUpperCase();
  if (SKIPPED.has(name)) return '';
  if (name === 'BR') return '\n';
  const inner = Array.from(node.childNodes, walk).join('');
  if (name === 'LI') return `\n• ${inner.trim()}`;
  return BLOCKS.has(name) ? `\n\n${inner}\n\n` : inner;
}

const LEFTOVER_TAG = /<\/?(p|br|hr|li|ul|ol|div|strong|b|i|em|u|a|span|font|img|svg|table|tr|td|script|style|iframe|h[1-6])\b[^>]*>/i;

/**
 * Turns the HTML that job posts carry in their data into plain text.
 * DOMParser documents are inert: scripts don't run and images don't load.
 */
export function htmlToText(value: unknown, max?: number): string {
  if (typeof value !== 'string') return '';
  let text = value.slice(0, 200_000);
  // Some sites escape their HTML twice, so a second pass is sometimes needed.
  for (let pass = 0; pass < 2; pass += 1) {
    if (!/[<&]/.test(text)) break;
    const plain = !LEFTOVER_TAG.test(text);
    const source = plain ? text.replace(/</g, '&lt;').replace(/\n/g, '<br>') : text;
    text = walk(new DOMParser().parseFromString(source, 'text/html').body);
    if (!LEFTOVER_TAG.test(text)) break;
  }
  return paragraphs(text, max);
}

/** For comparing names: case, accents, punctuation and spacing don't count. */
export function fold(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim();
}
