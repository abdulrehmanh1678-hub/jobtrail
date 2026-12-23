import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { createJob, type Job, type JobFields, type Stage } from '../src/lib/job';
import { collectPage, type PageSnapshot } from '../src/lib/snapshot';

export const fixture = (name: string) => readFileSync(`tests/fixtures/${name}.html`, 'utf8');

/**
 * Runs the page reader the way Chrome does: only its source goes into the page.
 * If it ever leaned on something from its own module, every test that uses this would fail.
 */
export function readHtml(html: string, url = 'https://jobs.example/post/1'): PageSnapshot {
  const page = new JSDOM(html, { url, runScripts: 'outside-only' });
  const json = page.window.eval(`JSON.stringify((${collectPage.toString()})())`) as string;
  return JSON.parse(json) as PageSnapshot;
}

export const posting = (data: Record<string, unknown>, heading = '') =>
  `<title>${heading}</title><h1>${heading}</h1><script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', ...data })}</script>`;

export const at = (day: string) => new Date(`${day}T12:00:00`);

export const job = (fields: Partial<JobFields> = {}, stage: Stage = 'saved', day = '2026-12-01'): Job =>
  createJob({ title: 'Web Developer', company: 'Oriel & Finch', ...fields }, stage, at(day));
