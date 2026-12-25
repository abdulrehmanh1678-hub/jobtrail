import { isDay, toDay } from './dates';
import type { JobFields } from './job';
import type { PageSnapshot } from './snapshot';
import { fold, htmlToText, line, paragraphs } from './text';
import { safeUrl, urlKey } from './url';

export type FoundFields = Pick<JobFields, 'title' | 'company' | 'location' | 'url' | 'salary' | 'type' | 'deadline' | 'description'>;

/** `data` was published by the site for machines to read. `guess` was worked out from how the page looks. */
export type Source = 'data' | 'guess';

export type Warning =
  /** The page lists several jobs, and nothing says which one is meant. */
  | 'several'
  /** The page's data describes a job that its heading doesn't mention. */
  | 'mismatch'
  /** Nothing on the page looks like a job. */
  | 'nothing';

export interface Extraction {
  fields: FoundFields;
  sources: Partial<Record<keyof FoundFields, Source>>;
  warning: Warning | null;
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]);
const oneLine = (value: unknown, max?: number) => line(typeof value === 'string' ? htmlToText(value, 1000) : value, max);

export function extractJob(page: PageSnapshot): Extraction {
  const published = choosePosting(
    page.jsonLd.flatMap((source) => findPostings(parseLoose(source))),
    page,
  );
  const inPage = choosePosting(findPostings(page.embedded), page);
  // Markup in the page fills the gaps of the JSON. When either can't tell which job is meant, neither can the other.
  const warning = published.warning ?? inPage.warning;

  const layers: [Source, Partial<FoundFields>][] = [
    ['data', published.posting ? readPosting(published.posting) : {}],
    ['data', inPage.posting && warning !== 'several' ? readPosting(inPage.posting) : {}],
    ['guess', readPage(page)],
  ];

  const fields: FoundFields = {
    title: '',
    company: '',
    location: '',
    url: safeUrl(page.url),
    salary: '',
    type: '',
    deadline: '',
    description: '',
  };
  const sources: Extraction['sources'] = {};
  for (const [source, found] of layers) {
    for (const name of Object.keys(found) as (keyof FoundFields)[]) {
      const value = found[name];
      if (!value || fields[name]) continue;
      fields[name] = value;
      sources[name] = source;
    }
  }
  const empty = !fields.title && !fields.company;
  return { fields, sources, warning: warning ?? (empty ? 'nothing' : null) };
}

/** Reads JSON-LD the way sites really write it: with comments around it, raw line breaks in strings and stray commas. */
export function parseLoose(source: string): unknown {
  try {
    return JSON.parse(source);
  } catch {
    const repaired = source
      .replace(/^\s*(?:\/\/\s*)?(?:<!--|<!\[CDATA\[)/, '')
      .replace(/(?:\/\/\s*)?(?:-->|\]\]>)\s*$/, '')
      // Between values a line break is only spacing, and inside a string it is what broke the parse.
       
      .replace(/[\u0000-\u001f]+/g, ' ')
      .replace(/,(\s*[}\]])/g, '$1')
      .replace(/;\s*$/, '');
    try {
      return JSON.parse(repaired);
    } catch {
      return null;
    }
  }
}

/** Finds every JobPosting, wherever the site nested it. The limits stop a hostile page from keeping the popup busy. */
export function findPostings(root: unknown): Json[] {
  const found: Json[] = [];
  const queue: { value: unknown; depth: number }[] = [{ value: root, depth: 0 }];
  for (let seen = 0; seen < queue.length && seen < 5000; seen += 1) {
    const { value, depth } = queue[seen] as (typeof queue)[number];
    if (typeof value !== 'object' || value === null || depth > 10) continue;
    if (isObject(value) && list(value['@type']).some((type) => /(^|[/:])JobPosting$/.test(String(type)))) {
      found.push(value);
      continue;
    }
    for (const child of Object.values(value)) {
      if (typeof child === 'object' && child !== null && queue.length < 20_000) queue.push({ value: child, depth: depth + 1 });
    }
  }
  return found;
}

function choosePosting(postings: Json[], page: PageSnapshot): { posting: Json | null; warning: Warning | null } {
  const first = postings[0];
  if (!first) return { posting: null, warning: null };

  const shown = [page.heading, page.documentTitle, page.meta['og:title'] ?? ''].map(fold).filter(Boolean);
  const isShown = (posting: Json) => {
    const title = fold(oneLine(posting['title'] ?? posting['name']));
    return title !== '' && shown.some((text) => text.includes(title));
  };
  if (postings.length === 1) return { posting: first, warning: shown.length === 0 || isShown(first) ? null : 'mismatch' };

  const here = urlKey(page.url);
  const byAddress = postings.filter((posting) => {
    const main = posting['mainEntityOfPage'];
    return [posting['url'], posting['@id'], isObject(main) ? main['@id'] : main].some((url) => typeof url === 'string' && urlKey(url) === here);
  });
  if (byAddress[0]) return { posting: byAddress[0], warning: null };

  const byTitle = postings.filter(isShown);
  // The same job is sometimes published twice, which is not a real choice.
  const titles = new Set(byTitle.map((posting) => JSON.stringify([posting['title'], posting['jobLocation']])));
  if (byTitle[0] && titles.size === 1) return { posting: byTitle[0], warning: null };
  return { posting: null, warning: 'several' };
}

function readPosting(posting: Json): Partial<FoundFields> {
  const employer = list(posting['hiringOrganization'])[0];
  return {
    title: oneLine(posting['title'] ?? posting['name']),
    company: oneLine(isObject(employer) ? (employer['name'] ?? employer['legalName']) : employer),
    location: readLocation(posting),
    salary: readSalary(posting['baseSalary'], posting['salaryCurrency']) || readSalary(list(posting['estimatedSalary'])[0], posting['salaryCurrency']),
    type: readType(posting['employmentType']),
    deadline: readDeadline(posting['validThrough']),
    description: htmlToText(posting['description']),
  };
}

function readPlace(value: unknown): string {
  if (typeof value === 'string') return oneLine(value, 120);
  if (!isObject(value)) return '';
  const address = value['address'] ?? value;
  if (typeof address === 'string') return oneLine(address, 120);
  if (isObject(address)) {
    const country = address['addressCountry'];
    const parts = [address['addressLocality'], address['addressRegion'], isObject(country) ? country['name'] : country]
      .map((part) => oneLine(part, 60))
      .filter(Boolean);
    // City-states repeat themselves: "Singapore, Singapore".
    if (parts.length > 0) return parts.filter((part, index) => parts.indexOf(part) === index).join(', ');
  }
  return oneLine(value['name'], 120);
}

function readLocation(posting: Json): string {
  const places = [...new Set(list(posting['jobLocation']).slice(0, 50).map(readPlace).filter(Boolean))];
  const shown = places.length > 3 ? `${places.slice(0, 3).join('; ')} and ${places.length - 3} more` : places.join('; ');
  if (!list(posting['jobLocationType']).includes('TELECOMMUTE')) return shown;
  const allowed = [...new Set(list(posting['applicantLocationRequirements']).slice(0, 5).map(readPlace).filter(Boolean))].join(', ') || shown;
  return allowed ? `Remote (${allowed})` : 'Remote';
}

const PERIODS: Record<string, string> = { HOUR: 'an hour', DAY: 'a day', WEEK: 'a week', MONTH: 'a month', YEAR: 'a year' };

function readAmount(value: unknown): number | null {
  const amount = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.replace(/[,\s]/g, '')) : Number.NaN;
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

/** `currency` is the post's own `salaryCurrency`, the older way to say it, for a salary that is only a number. */
export function readSalary(value: unknown, currency?: unknown): string {
  if (typeof value === 'number' || (typeof value === 'string' && /^\s*\d[\d\s,]*(\.\d+)?\s*$/.test(value))) return readSalary({ value }, currency);
  if (typeof value === 'string') return oneLine(value, 120);
  if (!isObject(value)) return '';
  const inner = isObject(value['value']) ? value['value'] : value;
  const low = readAmount(inner['minValue']) ?? readAmount(inner['value']);
  const high = readAmount(inner['maxValue']);
  const first = low ?? high;
  if (first === null) return '';

  const code = line(value['currency'] ?? inner['currency'] ?? currency, 3).toUpperCase();
  const money = (amount: number): string => {
    const digits = { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 };
    try {
      return new Intl.NumberFormat('en-US', { style: 'currency', currency: code, ...digits }).format(amount);
    } catch {
      return new Intl.NumberFormat('en-US', digits).format(amount);
    }
  };
  const period = PERIODS[line(inner['unitText'] ?? value['unitText'], 10).toUpperCase()];
  const range = low !== null && high !== null && high > low ? `${money(low)} to ${money(high)}` : low === null ? `up to ${money(first)}` : money(first);
  return period ? `${range} ${period}` : range;
}

const TYPES: Record<string, string> = {
  FULL_TIME: 'Full-time',
  PART_TIME: 'Part-time',
  CONTRACTOR: 'Contract',
  CONTRACT: 'Contract',
  TEMPORARY: 'Temporary',
  INTERN: 'Internship',
  INTERNSHIP: 'Internship',
  VOLUNTEER: 'Volunteer',
  PER_DIEM: 'Per day',
};

function readType(value: unknown): string {
  const names = list(typeof value === 'string' ? value.split(',') : value)
    .slice(0, 5)
    .map((item) => oneLine(item, 40))
    .filter((item) => item && item.toUpperCase() !== 'OTHER')
    .map((item) => TYPES[item.toUpperCase().replace(/[\s-]+/g, '_')] ?? item);
  return [...new Set(names)].join(', ');
}

function readDeadline(value: unknown): string {
  const text = line(value, 40);
  const day = text.slice(0, 10);
  if (isDay(day)) return day;
  const time = Date.parse(text);
  return Number.isNaN(time) ? '' : toDay(new Date(time));
}

/** Headings that name the page and not the job. */
const GENERIC =
  /^((careers?|jobs?|job (details?|description|openings?|search|board)|open (roles|positions)|vacanc(y|ies)|current openings?)( (at|with) .+)?|careers? (page|site|portal)|home|apply( now)?|welcome|join us|work (with|for) us)$/i;
/** Labels and buttons that sit in elements named after the thing they are about. */
const LABEL = /^(company|employer|location|about|view|see|show|follow|search|all|more|visit|get|select|change|filter|share|save)\b|[:?]$|\b(jobs|reviews|profile|website)$/i;

const firstHint = (hints: string[]): string => hints.map((hint) => line(hint, 120)).find((hint) => hint.length > 1 && !LABEL.test(hint)) ?? '';

/** Stands in for the job's name while the rest of a page title is read. */
const JOB = 'JOB-TITLE';

/** The last resort: headings, page titles and element names. */
function readPage(page: PageSnapshot): Partial<FoundFields> {
  const site = line(page.meta['og:site_name']);
  // Sites count unread messages in the title, and some name the form and not the job.
  const pageTitle = (line(page.meta['og:title']) || line(page.documentTitle)).replace(/^\(\d+\+?\)\s+/, '').replace(/^job application for\s+/i, '');
  const heading = line(page.heading);
  const job = heading && !GENERIC.test(heading) && fold(heading) !== fold(site) ? heading : '';
  // The heading can hold a dash of its own ("Developer - Islamabad"), so it is taken off before the title is split.
  const leads = job && pageTitle.slice(0, job.length).toLowerCase() === job.toLowerCase() && !/^[\p{L}\p{N}]/u.test(pageTitle.slice(job.length));
  const after = leads ? pageTitle.slice(job.length) : null;
  const segments = (after === null ? pageTitle : `${JOB}${after}`)
    .split(/\s+[|·•–—-]\s+|\s*\|\s*/)
    .map((segment) => segment.trim())
    .filter((segment) => segment && fold(segment) !== fold(site) && !GENERIC.test(segment));

  let company = firstHint(page.hints.company);
  let location = firstHint(page.hints.location);
  let titleFromPage = segments[0] ?? '';

  // "Harbour Loop is hiring a Data Analyst in Porto"
  const hiring = /^(.{2,80}?)\s+(?:is\s+)?hiring\s+(?:an?\s+)?(.{2,120}?)(?:\s+in\s+(.{2,80}))?$/i.exec(segments[0] ?? '');
  // "Data Analyst job in Porto"
  const placed = /^(.{2,120}?)\s+(?:job|vacancy)\s+in\s+(.{2,80})$/i.exec(segments[0] ?? '');
  // "Data Analyst at Harbour Loop"
  const at = /^(.{2,120}?)\s+(?:at|@)\s+(.{2,80})$/i.exec(segments[0] ?? '');
  if (hiring) {
    company ||= hiring[1] ?? '';
    titleFromPage = hiring[2] ?? '';
    location ||= hiring[3] ?? '';
  } else if (placed) {
    titleFromPage = placed[1] ?? '';
    location ||= placed[2] ?? '';
  } else if (at) {
    titleFromPage = at[1] ?? '';
    company ||= at[2] ?? '';
  }

  const title = job || titleFromPage;

  // Without a job title, a company name on its own says nothing about the page.
  if (!title) return {};
  const rest = segments.filter((segment) => fold(segment) !== fold(title) && segment !== segments[0]);
  company ||= rest[0] ?? '';
  company ||= site;
  return {
    title,
    company: fold(company) === fold(title) ? '' : line(company),
    location: line(location),
    description: paragraphs(page.description),
  };
}
