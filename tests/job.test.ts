import { describe, expect, it } from 'vitest';
import { cleanFields, createJob, findSame, isDue, moveJob, reviveJob } from '../src/lib/job';
import { sampleJobs } from '../src/lib/samples';
import { safeUrl, urlKey } from '../src/lib/url';
import { at, job } from './helpers';

describe('moving a job', () => {
  it('writes down each stage with its date', () => {
    const applied = moveJob(job({}, 'saved', '2026-12-01'), 'applied', at('2026-12-03'));
    const interview = moveJob(applied, 'interview', at('2026-12-10'));
    expect(interview.stage).toBe('interview');
    expect(interview.history).toEqual([
      { stage: 'saved', on: '2026-12-01' },
      { stage: 'applied', on: '2026-12-03' },
      { stage: 'interview', on: '2026-12-10' },
    ]);
  });

  it('forgets later stages when it goes back, and keeps the first date', () => {
    const applied = moveJob(job(), 'applied', at('2026-12-03'));
    const back = moveJob(moveJob(applied, 'offer', at('2026-12-10')), 'applied', at('2026-12-11'));
    expect(back.history).toEqual(applied.history);
  });

  it('clears the outcome when a closed job is opened again', () => {
    const closed = { ...moveJob(job(), 'closed', at('2026-12-03')), outcome: 'rejected' as const };
    expect(moveJob(closed, 'applied').outcome).toBe('');
  });

  it('changes nothing when the stage is the same', () => {
    const saved = job();
    expect(moveJob(saved, 'saved')).toBe(saved);
  });
});

describe('follow-ups', () => {
  it('is due from its day until the job closes', () => {
    const waiting = job({ followUp: '2026-12-10' });
    expect(isDue(waiting, '2026-12-09')).toBe(false);
    expect(isDue(waiting, '2026-12-10')).toBe(true);
    expect(isDue(waiting, '2026-12-20')).toBe(true);
    expect(isDue(moveJob(waiting, 'closed'), '2026-12-20')).toBe(false);
    expect(isDue(job(), '2026-12-20')).toBe(false);
  });
});

describe('reading a job back from storage', () => {
  it('gives back what was saved', () => {
    for (const saved of [job(), moveJob(job(), 'offer'), ...sampleJobs()]) expect(reviveJob(structuredClone(saved))).toEqual(saved);
  });

  it('repairs what it can', () => {
    const repaired = reviveJob({ id: 'a', title: 'Clerk', stage: 'promoted', url: 'javascript:alert(1)', followUp: '2026-02-31', history: 'none', createdAt: 5 });
    expect(repaired).toMatchObject({ stage: 'saved', url: '', followUp: '', outcome: '' });
    expect(repaired?.history).toHaveLength(1);
  });

  it('refuses what is not a job', () => {
    for (const value of [null, 'job', 5, [], {}, { id: 'a' }, { title: 'No id' }]) expect(reviveJob(value)).toBeNull();
  });
});

describe('finding a saved copy', () => {
  const saved = [job({ url: 'https://jobs.example/1' }), job({ title: 'Clerk', company: 'Pinecast' })];
  const same = (url: string, title = '', company = '') => findSame(saved, { url, title, company });

  it('goes by the address first', () => {
    expect(same('https://www.jobs.example/1/?utm_source=mail#apply')).toBe(saved[0]);
    expect(same('https://jobs.example/2')).toBeUndefined();
  });

  it('goes by the names when one side has no address', () => {
    expect(same('', 'web developer', 'ORIEL  & Finch')).toBe(saved[0]);
    expect(same('https://jobs.example/3', 'Clerk', 'Pinecast')).toBe(saved[1]);
  });

  it('keeps two posts for the same role apart when their addresses differ', () => {
    expect(same('https://jobs.example/9', 'Web Developer', 'Oriel & Finch')).toBeUndefined();
  });

  it('never matches on a missing company', () => expect(same('', 'Clerk')).toBeUndefined());
});

describe('links', () => {
  it.each(['javascript:alert(1)', 'data:text/html,hi', 'file:///etc/passwd', 'chrome://settings', 'not a link', '', 5])('refuses %s', (value) =>
    expect(safeUrl(value)).toBe(''),
  );

  it('drops tracking, sign-in details and scroll positions, but keeps what identifies the job', () => {
    expect(safeUrl('https://me:secret@jobs.example/a?id=7&utm_source=x&gclid=1&ref=REQ-5#apply')).toBe('https://jobs.example/a?id=7&ref=REQ-5');
    expect(safeUrl('https://jobs.example/#/post/7')).toBe('https://jobs.example/#/post/7');
  });

  it("ignores order, www and a last slash when comparing", () => {
    expect(urlKey('https://www.jobs.example/a/?b=2&a=1')).toBe(urlKey('http://jobs.example/a?a=1&b=2'));
    expect(urlKey('https://jobs.example/a?id=1')).not.toBe(urlKey('https://jobs.example/a?id=2'));
  });
});

describe('cleaning what was typed', () => {
  it('tidies spacing, hidden characters and length', () => {
    const fields = cleanFields({ title: '  Web \n Developer\u202e ', notes: 'one\r\n\r\n\r\n\r\ntwo  ', company: 'x'.repeat(500), salary: 5 });
    expect(fields).toMatchObject({ title: 'Web Developer', notes: 'one\n\ntwo', salary: '5' });
    expect(fields.company).toHaveLength(200);
  });

  it('never cuts an emoji in half', () => expect(cleanFields({ title: `${'x'.repeat(199)}😀` }).title).toBe('x'.repeat(199)));

  it('puts a new job in the stage it starts in', () => {
    expect(createJob({ title: 'Clerk' }, 'applied', at('2026-12-03')).history.map((step) => step.stage)).toEqual(['saved', 'applied']);
  });
});
