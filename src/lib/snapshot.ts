/** The raw material read from a page. Every string in it was written by the site, so none of it is trusted. */
export interface PageSnapshot {
  url: string;
  documentTitle: string;
  heading: string;
  meta: Record<string, string>;
  /** The text of each JSON-LD block, unparsed. */
  jsonLd: string[];
  /** schema.org microdata for a job post, by property name. */
  microdata: Record<string, string> | null;
  /** Short texts from elements whose class, id or test id mentions the word. */
  hints: { company: string[]; location: string[] };
  description: string;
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

  let microdata: Record<string, string> | null = null;
  const item = document.querySelector('[itemtype$="schema.org/JobPosting"]');
  if (item) {
    microdata = {};
    const read = (element: Element | null, max = 300): string =>
      element ? (element.getAttribute('content') ?? element.getAttribute('datetime') ?? text(element, max)).slice(0, max) : '';
    for (const name of ['title', 'employmentType', 'validThrough', 'baseSalary', 'jobLocationType']) {
      microdata[name] = read(item.querySelector(`[itemprop="${name}"]`));
    }
    microdata['description'] = read(item.querySelector('[itemprop="description"]'), 20_000);
    const company = item.querySelector('[itemprop="hiringOrganization"]');
    microdata['company'] = read(company?.querySelector('[itemprop="name"]') ?? company);
    const place = item.querySelector('[itemprop="jobLocation"]');
    const address = ['addressLocality', 'addressRegion', 'addressCountry']
      .map((name) => read(place?.querySelector(`[itemprop="${name}"]`) ?? null))
      .filter(Boolean);
    microdata['location'] = address.length > 0 ? address.join(', ') : read(place);
  }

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
    microdata,
    hints: { company: hintsFor('company').concat(hintsFor('employer')).slice(0, 6), location: hintsFor('location') },
    description,
  };
}
