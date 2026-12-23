import { type Job, reviveJob } from './job';

const PREFIX = 'job:';
const keyOf = (id: string) => `${PREFIX}${id}`;

/**
 * Each job has its own storage key, so the popup and the board can both be open
 * and saving without one of them writing over the other's work.
 */
export async function loadJobs(): Promise<Job[]> {
  const all = await chrome.storage.local.get(null);
  return Object.entries(all)
    .filter(([key]) => key.startsWith(PREFIX))
    .map(([, value]) => reviveJob(value))
    .filter((job) => job !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}

export async function putJobs(jobs: readonly Job[]): Promise<void> {
  if (jobs.length === 0) return;
  await chrome.storage.local.set(Object.fromEntries(jobs.map((job) => [keyOf(job.id), job])));
}

/** Changes the stored copy of a job and not the caller's, which may be out of date. Returns null if the job is gone. */
export async function updateJob(id: string, change: (job: Job) => Job): Promise<Job | null> {
  return navigator.locks.request(`jobtrail:${id}`, async () => {
    const stored = await chrome.storage.local.get(keyOf(id));
    const job = reviveJob(stored[keyOf(id)]);
    if (!job) return null;
    const next = change(job);
    if (next !== job) await putJobs([next]);
    return next;
  });
}

export async function removeJobs(ids: readonly string[]): Promise<void> {
  if (ids.length > 0) await chrome.storage.local.remove(ids.map(keyOf));
}

/** Calls back whenever a job is added, changed or removed, in this page or any other. */
export function onJobsChanged(callback: () => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'local' && Object.keys(changes).some((key) => key.startsWith(PREFIX))) callback();
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

/** Says what went wrong with a save in words that help. */
export function saveProblem(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return /quota/i.test(message)
    ? 'The browser has no room left for JobTrail. Export your jobs, then delete some old ones.'
    : 'That could not be saved. Please try again.';
}
