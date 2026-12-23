import { describe, expect, it } from 'vitest';
import { dueJobs, searchJobs, sortJobs } from '../src/lib/find';
import { moveJob } from '../src/lib/job';
import { appliedOn, furthest, median, summarise } from '../src/lib/stats';
import { at, job } from './helpers';

const applied = (day: string) => moveJob(job({}, 'saved', day), 'applied', at(day));

describe('statistics', () => {
  const interviewed = moveJob(applied('2026-12-01'), 'interview', at('2026-12-09'));
  const jobs = [
    job(),
    applied('2026-12-22'),
    interviewed,
    moveJob(interviewed, 'closed', at('2026-12-12')),
    moveJob(job(), 'closed', at('2026-12-02')),
  ];

  it('counts how far each job got, closed ones included', () => {
    const stats = summarise(jobs, '2026-12-23');
    expect(stats).toMatchObject({ total: 5, open: 3, reached: { saved: 5, applied: 3, interview: 2, offer: 0 }, medianDaysToInterview: 8 });
    expect(stats.interviewRate).toBeCloseTo(2 / 3);
  });

  it('puts applications in the right week', () => {
    const { weeks } = summarise(jobs, '2026-12-23');
    expect(weeks).toHaveLength(8);
    expect(weeks.at(-1)).toEqual({ start: '2026-12-21', applied: 1 });
    expect(weeks.find((week) => week.start === '2026-11-30')?.applied).toBe(2);
    expect(weeks.reduce((sum, week) => sum + week.applied, 0)).toBe(3);
  });

  it('has no rates before there is anything to divide', () => {
    expect(summarise([], '2026-12-23')).toMatchObject({ total: 0, interviewRate: null, medianDaysToInterview: null });
  });

  it('counts a job that skipped straight to an interview as applied for', () => {
    const skipped = moveJob(job(), 'interview', at('2026-12-05'));
    expect(appliedOn(skipped)).toBe('2026-12-05');
    expect(furthest(moveJob(skipped, 'closed'))).toBe('interview');
    expect(summarise([skipped], '2026-12-23').reached.applied).toBe(1);
  });

  it('takes the middle', () => {
    expect(median([9, 1, 3])).toBe(3);
    expect(median([1, 2, 10, 20])).toBe(6);
    expect(median([])).toBeNull();
  });
});

describe('finding jobs', () => {
  const list = [
    job({ title: 'Développeur Web', company: 'Quillstone', followUp: '2026-12-30' }, 'saved', '2026-12-01'),
    job({ title: 'Clerk', company: 'brindle', notes: 'Ask about C++', followUp: '2026-12-20', deadline: '2027-01-01' }, 'saved', '2026-12-03'),
    job({ title: 'Cook', company: 'Alder' }, 'saved', '2026-12-02'),
  ];
  const titles = (jobs: typeof list) => jobs.map((item) => item.title);

  it('searches every word, whatever the case or accents', () => {
    expect(titles(searchJobs(list, 'developpeur QUILL'))).toEqual(['Développeur Web']);
    expect(titles(searchJobs(list, 'c++'))).toEqual(['Clerk']);
    expect(searchJobs(list, 'clerk quill')).toEqual([]);
    expect(searchJobs(list, '  ')).toHaveLength(3);
  });

  it('sorts, with jobs that have no date last', () => {
    expect(titles(sortJobs(list, 'newest'))).toEqual(['Clerk', 'Cook', 'Développeur Web']);
    expect(titles(sortJobs(list, 'follow-up'))).toEqual(['Clerk', 'Développeur Web', 'Cook']);
    expect(titles(sortJobs(list, 'deadline'))).toEqual(['Clerk', 'Cook', 'Développeur Web']);
    expect(titles(sortJobs(list, 'company'))).toEqual(['Cook', 'Clerk', 'Développeur Web']);
  });

  it('finds what is due', () => expect(titles(dueJobs(list, '2026-12-23'))).toEqual(['Clerk']));
});
