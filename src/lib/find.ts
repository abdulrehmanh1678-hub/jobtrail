import { type Day } from './dates';
import { isDue, type Job } from './job';
import { fold } from './text';

export const SORTS = { newest: 'Newest first', 'follow-up': 'Next follow-up', deadline: 'Closest deadline', company: 'Company A to Z' } as const;
export type Sort = keyof typeof SORTS;

/** Every word has to appear somewhere in the job. Case and accents don't matter. */
export function searchJobs(jobs: readonly Job[], query: string): Job[] {
  const words = fold(query).split(' ').filter(Boolean);
  if (words.length === 0) return [...jobs];
  return jobs.filter((job) => {
    const text = fold([job.title, job.company, job.location, job.type, job.contact, job.notes].join(' '));
    return words.every((word) => text.includes(word));
  });
}

export const dueJobs = (jobs: readonly Job[], today: Day): Job[] => jobs.filter((job) => isDue(job, today));

const byDay = (a: Day | '', b: Day | '') => (a || '9999').localeCompare(b || '9999');

export function sortJobs(jobs: readonly Job[], sort: Sort): Job[] {
  const newest = (a: Job, b: Job) => b.createdAt.localeCompare(a.createdAt);
  const order: Record<Sort, (a: Job, b: Job) => number> = {
    newest,
    'follow-up': (a, b) => byDay(a.followUp, b.followUp) || newest(a, b),
    deadline: (a, b) => byDay(a.deadline, b.deadline) || newest(a, b),
    company: (a, b) => a.company.localeCompare(b.company, undefined, { sensitivity: 'base' }) || newest(a, b),
  };
  return [...jobs].sort(order[sort]);
}
