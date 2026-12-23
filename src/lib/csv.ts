import { type Day, isDay, readDay, toDay } from './dates';
import { cleanFields, cleanHistory, createJob, findSame, type Job, type JobFields, OUTCOME_NAMES, OUTCOMES, type Outcome, rank, type Stage, STAGE_NAMES, STAGES, type Step } from './job';
import { fold } from './text';

const COLUMNS = [
  ['Title', 'title'],
  ['Company', 'company'],
  ['Stage', 'stage'],
  ['Outcome', 'outcome'],
  ['Location', 'location'],
  ['Salary', 'salary'],
  ['Type', 'type'],
  ['Follow up on', 'followUp'],
  ['Apply by', 'deadline'],
  ['Contact', 'contact'],
  ['Notes', 'notes'],
  ['Link', 'url'],
  ['History', 'history'],
  ['Description', 'description'],
] as const;

type Column = (typeof COLUMNS)[number][1];

/**
 * A spreadsheet runs any cell that starts with one of these characters as a formula, and the text here
 * was written by strangers. A leading apostrophe makes it plain text. Import takes exactly one off again,
 * so a file survives the round trip unchanged.
 */
const FORMULA = /^'*[=+\-@\t\r]/;
const guard = (value: string) => (FORMULA.test(value) ? `'${value}` : value);
const unguard = (value: string) => (value.startsWith("'") && FORMULA.test(value) ? value.slice(1) : value);

const quote = (value: string) => (/[",\r\n]|^\s|\s$/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

const cellFor = (job: Job, column: Column): string => {
  if (column === 'stage') return STAGE_NAMES[job.stage];
  if (column === 'outcome') return job.outcome ? OUTCOME_NAMES[job.outcome] : '';
  if (column === 'history') return job.history.map((step) => `${STAGE_NAMES[step.stage]} ${step.on}`).join('; ');
  return job[column];
};

export function toCsv(jobs: readonly Job[]): string {
  const rows = [COLUMNS.map(([name]) => name as string), ...jobs.map((job) => COLUMNS.map(([, column]) => guard(cellFor(job, column))))];
  // The byte order mark is what makes Excel read accents correctly.
  return `\ufeff${rows.map((row) => row.map(quote).join(',')).join('\r\n')}\r\n`;
}

/** Reads CSV with quoted cells, doubled quotes, line breaks inside cells and any of the usual separators. */
export function parseCsv(source: string): string[][] {
  const text = source.replace(/^\ufeff/, '');
  const separator = findSeparator(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let wasQuoted = false;

  const endCell = () => {
    row.push(cell);
    cell = '';
    wasQuoted = false;
  };
  const endRow = () => {
    endCell();
    if (row.some((value) => value.trim() !== '')) rows.push(row);
    row = [];
  };

  for (let index = 0; index < text.length; index += 1) {
    const char = text.charAt(index);
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text.charAt(index + 1) === '"') {
        cell += '"';
        index += 1;
      } else quoted = false;
    } else if (char === '"' && cell.trim() === '' && !wasQuoted) {
      cell = '';
      quoted = true;
      wasQuoted = true;
    } else if (char === separator) endCell();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text.charAt(index + 1) === '\n') index += 1;
      endRow();
    } else cell += char;
  }
  if (cell !== '' || row.length > 0) endRow();
  return rows;
}

function findSeparator(text: string): string {
  let quoted = false;
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  for (const char of text.slice(0, 5000)) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && char === '\n') break;
    else if (!quoted && char in counts) counts[char] = (counts[char] ?? 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ',';
}

/** Other names people give these columns in their own spreadsheets. */
const ALIASES: Record<Column, string[]> = {
  title: ['title', 'job title', 'job', 'role', 'position'],
  company: ['company', 'company name', 'employer', 'organisation', 'organization'],
  stage: ['stage', 'status'],
  outcome: ['outcome', 'result'],
  location: ['location', 'city', 'place', 'where'],
  salary: ['salary', 'pay', 'compensation', 'salary range'],
  type: ['type', 'job type', 'employment type', 'contract type'],
  followUp: ['follow up on', 'follow up', 'followup', 'follow up date', 'next follow up', 'reminder'],
  deadline: ['apply by', 'deadline', 'closing date', 'closes'],
  contact: ['contact', 'contact name', 'recruiter', 'contact person'],
  notes: ['notes', 'note', 'comments', 'comment'],
  url: ['link', 'url', 'job link', 'job url', 'website', 'posting'],
  history: ['history'],
  description: ['description', 'job description'],
};

const APPLIED_ON = ['applied on', 'date applied', 'applied date', 'application date', 'applied'];

const STAGE_WORDS: Record<string, Stage> = {
  saved: 'saved',
  wishlist: 'saved',
  bookmarked: 'saved',
  interested: 'saved',
  'to apply': 'saved',
  'not applied': 'saved',
  applied: 'applied',
  sent: 'applied',
  submitted: 'applied',
  interview: 'interview',
  interviewing: 'interview',
  'phone screen': 'interview',
  screening: 'interview',
  offer: 'offer',
  offered: 'offer',
  closed: 'closed',
};

const OUTCOME_WORDS: Record<string, Outcome> = {
  ...Object.fromEntries(OUTCOMES.map((outcome) => [fold(OUTCOME_NAMES[outcome]), outcome])),
  accepted: 'accepted',
  hired: 'accepted',
  rejected: 'rejected',
  declined: 'rejected',
  'no reply': 'no-reply',
  'no response': 'no-reply',
  ghosted: 'no-reply',
  withdrawn: 'withdrawn',
  withdrew: 'withdrawn',
};

export interface ImportPlan {
  jobs: Job[];
  /** Rows that match a job already on the board, or an earlier row of the same file. */
  duplicates: number;
  /** What couldn't be read, with the row number a spreadsheet would show. */
  problems: string[];
  /** Column names with no place in JobTrail. */
  ignored: string[];
}

export class ImportError extends Error {}

export const MAX_IMPORT_BYTES = 8_000_000;

/** Works out what an import would do, without saving anything, so that it can be shown first. */
export function planImport(source: string, existing: readonly Job[], now = new Date()): ImportPlan {
  const [header, ...rows] = parseCsv(source);
  if (!header) throw new ImportError('This file is empty.');

  const names = header.map(fold);
  const find = (aliases: string[]) => names.findIndex((name) => aliases.includes(name));
  const places = Object.fromEntries(Object.entries(ALIASES).map(([column, aliases]) => [column, find(aliases)])) as Record<Column, number>;
  const appliedPlace = find(APPLIED_ON);
  if (places.title < 0 && places.company < 0) {
    throw new ImportError('The first row needs a column called Title or Company.');
  }
  const used = new Set([...Object.values(places), appliedPlace]);
  const plan: ImportPlan = { jobs: [], duplicates: 0, problems: [], ignored: header.filter((name, index) => name.trim() && !used.has(index)) };

  rows.forEach((row, index) => {
    const rowName = `Row ${index + 2}`;
    const cell = (column: Column) => unguard((row[places[column]] ?? '').trim());
    const readDate = (value: string, label: string): Day | '' => {
      const day = readDay(value);
      if (day !== 'unclear') return day ?? '';
      plan.problems.push(`${rowName}: ${label} "${value.slice(0, 40)}" is not a clear date, so it was left blank. Write it as 2026-12-31.`);
      return '';
    };

    const raw: Partial<Record<keyof JobFields, string>> = {};
    for (const name of ['title', 'company', 'location', 'url', 'salary', 'type', 'description', 'notes', 'contact'] as const) raw[name] = cell(name);
    raw.followUp = readDate(cell('followUp'), 'the follow-up date');
    raw.deadline = readDate(cell('deadline'), 'the deadline');
    const fields = cleanFields(raw);
    if (!fields.title && !fields.company) {
      plan.problems.push(`${rowName}: no title or company, so it was skipped.`);
      return;
    }
    if (raw.url && !fields.url) plan.problems.push(`${rowName}: the link is not a web address, so it was left blank.`);
    if (findSame(existing, fields) ?? findSame(plan.jobs, fields)) {
      plan.duplicates += 1;
      return;
    }

    const { stage, outcome, unknown } = readStage(cell('stage'), cell('outcome'));
    if (unknown) plan.problems.push(`${rowName}: "${unknown.slice(0, 40)}" is not a stage JobTrail knows, so the job went to ${STAGE_NAMES[stage]}.`);

    const steps = readHistory(cell('history'));
    const applied = appliedPlace >= 0 ? readDate((row[appliedPlace] ?? '').trim(), 'the date applied') : '';
    if (applied && !steps.some((step) => step.stage === 'applied')) steps.push({ stage: 'applied', on: applied });
    // A sheet with only a "Date applied" column still says which jobs were applied for.
    const reached = stage === 'saved' && !cell('stage') && applied ? 'applied' : stage;

    const job = createJob(fields, reached, now);
    const history = cleanHistory(steps, reached, toDay(now));
    plan.jobs.push({ ...job, outcome: reached === 'closed' ? outcome : '', history });
  });
  return plan;
}

function readStage(stageText: string, outcomeText: string): { stage: Stage; outcome: Outcome | ''; unknown?: string } {
  const [stageWord, outcomeWord] = [fold(stageText), fold(outcomeText)];
  const outcome = OUTCOME_WORDS[outcomeWord] ?? OUTCOME_WORDS[stageWord] ?? '';
  const stage = STAGE_WORDS[stageWord];
  if (stage) return { stage, outcome };
  // Many people keep "Rejected" in the status column.
  if (OUTCOME_WORDS[stageWord]) return { stage: 'closed', outcome };
  return stageWord ? { stage: 'saved', outcome: '', unknown: stageText } : { stage: outcome ? 'closed' : 'saved', outcome };
}

function readHistory(text: string): Step[] {
  return text.split(';').flatMap((part) => {
    const match = /^\s*(.+?)\s+(\d{4}-\d{2}-\d{2})\s*$/.exec(part);
    const stage = STAGES.find((name) => STAGE_NAMES[name] === match?.[1]);
    return stage && isDay(match?.[2]) ? [{ stage, on: match[2] }] : [];
  }).sort((a, b) => rank(a.stage) - rank(b.stage));
}
