/** The raw material read from a page. Every string in it was written by the site, so none of it is trusted. */
export interface PageSnapshot {
  url: string;
  documentTitle: string;
  heading: string;
  meta: Record<string, string>;
  /** The text of each JSON-LD block, unparsed. */
  jsonLd: string[];
  /** Job posts marked up in the page's own HTML, as microdata or RDFa, in the shape that JSON-LD would have. */
  embedded: MarkedUp[];
  /** Short texts from elements whose class, id or test id mentions the word. */
  hints: { company: string[]; location: string[] };
  description: string;
}

export interface MarkedUp {
  [property: string]: string | MarkedUp | (string | MarkedUp)[];
}

/**
 * Runs inside the job page, once, when the person opens the popup.
 *
 * Chrome sends only this function's own source to the page, so it can't use anything
 * defined outside itself. It reads and never writes, and every value has a size limit.
 * All of the interpreting happens later, in the extension.
 */
export function collectPage(): PageSnapshot {
  const text = (element: Element | null | undefined, max: number): string => {
    if (!element) return '';
    const visible = (element as HTMLElement).innerText;
    return (typeof visible === 'string' ? visible : (element.textContent ?? '')).trim().slice(0, max);
  };

  const meta: Record<string, string> = {};
  for (const name of ['og:title', 'og:site_name', 'og:description', 'description']) {
    const tag = document.querySelector(`meta[property="${name}"], meta[name="${name}"]`);
    meta[name] = (tag?.getAttribute('content') ?? '').slice(0, 1000);
  }

  const jsonLd: string[] = [];
  let budget = 1_000_000;
  for (const script of Array.from(document.querySelectorAll('script[type="application/ld+json" i]')).slice(0, 40)) {
    const source = script.textContent ?? '';
    if (source.length > budget) continue;
    budget -= source.length;
    jsonLd.push(source);
  }

  const hintsFor = (word: string): string[] => {
    const selector = ['data-testid', 'data-test', 'data-automation', 'data-automation-id', 'class', 'id']
      .map((name) => `[${name}*="${word}" i]`)
      .join(',');
    const found: string[] = [];
    for (const element of Array.from(document.querySelectorAll(selector)).slice(0, 200)) {
      if (element.closest('nav, footer, aside, form, script, style')) continue;
      const value = text(element, 200);
      if (value && value.length <= 80 && !value.includes('\n') && !found.includes(value)) found.push(value);
      if (found.length === 6) break;
    }
    return found;
  };

  // Microdata and RDFa say the same thing with other attributes. In both, a property belongs to the nearest item around it.
  const readItem = (item: Element, scope: string, type: string, property: string, depth: number): MarkedUp => {
    const last = (name: string) => name.replace(/^.*[/#:]/, '');
    const found: MarkedUp = { '@type': (item.getAttribute(type) ?? '').trim().split(/\s+/).map(last).slice(0, 5) };
    const holders = Array.from(item.querySelectorAll(`[${property}]`)).slice(0, 300);
    for (const holder of holders) {
      if (holder.parentElement?.closest(`[${scope}]`) !== item) continue;
      const nested = holder.hasAttribute(scope) && depth < 4;
      for (const name of (holder.getAttribute(property) ?? '').trim().split(/\s+/).map(last).slice(0, 5)) {
        if (!name || name === '__proto__') continue;
        const value = nested
          ? readItem(holder, scope, type, property, depth + 1)
          : name === 'url' && holder.hasAttribute('href')
            ? String((holder as HTMLAnchorElement).href).slice(0, 4000)
            : (holder.getAttribute('content') ?? holder.getAttribute('datetime') ?? text(holder, 20_000)).slice(0, name === 'description' ? 20_000 : 1000);
        if (value === '') continue;
        const before = found[name];
        if (before === undefined) found[name] = value;
        else if (!Array.isArray(before)) found[name] = [before, value];
        else if (before.length < 50) before.push(value);
      }
    }
    return found;
  };
  const embedded = [
    ...Array.from(document.querySelectorAll('[itemscope][itemtype*="schema.org/JobPosting" i]'), (item) => readItem(item, 'itemscope', 'itemtype', 'itemprop', 0)),
    ...Array.from(document.querySelectorAll('[typeof~="JobPosting"], [typeof$=":JobPosting"], [typeof$="schema.org/JobPosting"]'), (item) =>
      readItem(item, 'typeof', 'typeof', 'property', 0),
    ),
  ].slice(0, 50);

  let description = '';
  for (const element of Array.from(document.querySelectorAll('[class*="description" i], [id*="description" i]')).slice(0, 40)) {
    const value = text(element, 20_000);
    if (value.length > description.length) description = value;
  }

  const heading = Array.from(document.querySelectorAll('h1'), (element) => text(element, 300)).find(Boolean) ?? '';

  return {
    url: location.href.slice(0, 4000),
    documentTitle: document.title.slice(0, 300),
    heading,
    meta,
    jsonLd,
    embedded,
    hints: { company: hintsFor('company').concat(hintsFor('employer')).slice(0, 6), location: hintsFor('location') },
    description,
  };
}
