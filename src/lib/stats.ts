import { addDays, type Day, daysBetween, weekStart } from './dates';
import { type Job, rank, STAGES, type Stage } from './job';

export interface Week {
  start: Day;
  applied: number;
}

export interface Stats {
  total: number;
  /** Jobs that are not closed. */
  open: number;
  /** How many jobs ever got as far as each stage before closing. */
  reached: Record<Exclude<Stage, 'closed'>, number>;
  /** Of the jobs applied for, the share that led to an interview. Null until there is one application. */
  interviewRate: number | null;
  /** The middle wait between applying and the first interview. */
  medianDaysToInterview: number | null;
  /** The last eight weeks, oldest first. */
  weeks: Week[];
}

const OPEN_STAGES = STAGES.filter((stage) => stage !== 'closed');

/** The furthest stage a job got to, not counting the closing itself. */
export function furthest(job: Job): Exclude<Stage, 'closed'> {
  const reached = job.history.map((step) => step.stage).filter((stage) => stage !== 'closed');
  return reached.sort((a, b) => rank(b) - rank(a))[0] ?? 'saved';
}

/** A job that jumped straight to an interview was still applied for, so the first later step stands in for the date. */
export function appliedOn(job: Job): Day | null {
  return job.history.find((step) => step.stage !== 'saved' && step.stage !== 'closed')?.on ?? null;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[middle] as number) : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
}

export function summarise(jobs: readonly Job[], today: Day): Stats {
  const reached = Object.fromEntries(
    OPEN_STAGES.map((stage) => [stage, jobs.filter((job) => rank(furthest(job)) >= rank(stage)).length]),
  ) as Stats['reached'];

  const waits = jobs.flatMap((job) => {
    const applied = job.history.find((step) => step.stage === 'applied');
    const interview = job.history.find((step) => step.stage === 'interview');
    return applied && interview ? [Math.max(0, daysBetween(applied.on, interview.on))] : [];
  });

  const thisWeek = weekStart(today);
  const applications = jobs.map(appliedOn).filter((day) => day !== null);
  const weeks = Array.from({ length: 8 }, (_, index) => {
    const start = addDays(thisWeek, (index - 7) * 7);
    const end = addDays(start, 7);
    return { start, applied: applications.filter((day) => day >= start && day < end).length };
  });

  return {
    total: jobs.length,
    open: jobs.filter((job) => job.stage !== 'closed').length,
    reached,
    interviewRate: reached.applied > 0 ? reached.interview / reached.applied : null,
    medianDaysToInterview: median(waits),
    weeks,
  };
}
