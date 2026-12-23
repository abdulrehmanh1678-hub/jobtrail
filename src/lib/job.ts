import { type Day, isDay, toDay } from './dates';
import { fold, line, paragraphs } from './text';
import { safeUrl, urlKey } from './url';

export const STAGES = ['saved', 'applied', 'interview', 'offer', 'closed'] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_NAMES: Record<Stage, string> = {
  saved: 'Saved',
  applied: 'Applied',
  interview: 'Interviewing',
  offer: 'Offer',
  closed: 'Closed',
};

export const OUTCOMES = ['accepted', 'rejected', 'no-reply', 'withdrawn'] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const OUTCOME_NAMES: Record<Outcome, string> = {
  accepted: 'I took the job',
  rejected: 'They said no',
  'no-reply': 'No reply',
  withdrawn: 'I withdrew',
};

export interface Step {
  stage: Stage;
  on: Day;
}

/** What a person can type in. */
export interface JobFields {
  title: string;
  company: string;
  location: string;
  url: string;
  salary: string;
  type: string;
  deadline: Day | '';
  description: string;
  notes: string;
  contact: string;
  followUp: Day | '';
}

export interface Job extends JobFields {
  id: string;
  stage: Stage;
  outcome: Outcome | '';
  /** Every stage the job has reached, oldest first. Never empty, and it ends with `stage`. */
  history: Step[];
  createdAt: string;
  updatedAt: string;
  /** Set on the examples that come with the extension, so they can be cleared in one go. */
  sample?: true;
}

export const EMPTY_FIELDS: JobFields = {
  title: '',
  company: '',
  location: '',
  url: '',
  salary: '',
  type: '',
  deadline: '',
  description: '',
  notes: '',
  contact: '',
  followUp: '',
};

export const rank = (stage: Stage): number => STAGES.indexOf(stage);

const day = (value: unknown): Day | '' => (isDay(value) ? value : '');

export function cleanFields(fields: Partial<Record<keyof JobFields, unknown>>): JobFields {
  return {
    title: line(fields.title),
    company: line(fields.company),
    location: line(fields.location),
    url: safeUrl(fields.url),
    salary: line(fields.salary, 120),
    type: line(fields.type, 80),
    deadline: day(fields.deadline),
    description: paragraphs(fields.description),
    notes: paragraphs(fields.notes),
    contact: line(fields.contact),
    followUp: day(fields.followUp),
  };
}

export function createJob(fields: Partial<JobFields>, stage: Stage = 'saved', now = new Date()): Job {
  const on = toDay(now);
  return {
    ...cleanFields(fields),
    id: crypto.randomUUID(),
    stage,
    outcome: '',
    history: stage === 'saved' ? [{ stage, on }] : [{ stage: 'saved', on }, { stage, on }],
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

/**
 * Moves a job and keeps its history honest. Going back a stage is treated as
 * undoing a mistake, so the later steps are dropped instead of counting in the statistics.
 */
export function moveJob(job: Job, stage: Stage, now = new Date()): Job {
  if (job.stage === stage) return job;
  const kept = job.history.filter((step) => rank(step.stage) < rank(stage));
  const earlier = job.history.find((step) => step.stage === stage);
  return {
    ...job,
    stage,
    outcome: '',
    history: [...kept, earlier ?? { stage, on: toDay(now) }],
    updatedAt: now.toISOString(),
  };
}

/** A follow-up is due once its day has come, until the job is closed or the date is moved. */
export function isDue(job: Job, today: Day): boolean {
  return job.stage !== 'closed' && job.followUp !== '' && job.followUp <= today;
}

const isStage = (value: unknown): value is Stage => STAGES.includes(value as Stage);

/** Reads a job back from storage. Whatever is missing or malformed is repaired; a record with no id or name is refused. */
export function reviveJob(value: unknown): Job | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  const id = line(raw['id'], 64);
  const fields = cleanFields(raw);
  if (!id || (!fields.title && !fields.company)) return null;
  const stage = isStage(raw['stage']) ? raw['stage'] : 'saved';
  const createdAt = instant(raw['createdAt']) ?? new Date(0).toISOString();
  const outcome = stage === 'closed' && OUTCOMES.includes(raw['outcome'] as Outcome) ? (raw['outcome'] as Outcome) : '';
  return {
    ...fields,
    id,
    stage,
    outcome,
    history: cleanHistory(raw['history'], stage, toDay(new Date(createdAt))),
    createdAt,
    updatedAt: instant(raw['updatedAt']) ?? createdAt,
    ...(raw['sample'] === true ? { sample: true as const } : {}),
  };
}

function instant(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/** One step for each stage, in stage order, ending with the current one. */
export function cleanHistory(value: unknown, stage: Stage, fallback: Day): Step[] {
  const steps = new Map<Stage, Day>();
  for (const step of Array.isArray(value) ? value.slice(0, 50) : []) {
    const { stage: name, on } = (step ?? {}) as Record<string, unknown>;
    if (isStage(name) && isDay(on) && rank(name) <= rank(stage) && !steps.has(name)) steps.set(name, on);
  }
  if (!steps.has(stage)) steps.set(stage, [...steps.values()].sort().at(-1) ?? fallback);
  return STAGES.filter((name) => steps.has(name)).map((name) => ({ stage: name, on: steps.get(name) as Day }));
}

/** Finds the saved copy of a job: the same address, or the same role at the same company when one has no address. */
export function findSame(jobs: readonly Job[], fields: Pick<JobFields, 'url' | 'title' | 'company'>): Job | undefined {
  const key = urlKey(fields.url);
  if (key) {
    const match = jobs.find((job) => urlKey(job.url) === key);
    if (match) return match;
  }
  const name = nameKey(fields);
  return name ? jobs.find((job) => (!key || !job.url) && nameKey(job) === name) : undefined;
}

function nameKey({ title, company }: Pick<JobFields, 'title' | 'company'>): string {
  const [role, employer] = [fold(title), fold(company)];
  return role && employer ? `${role}|${employer}` : '';
}
