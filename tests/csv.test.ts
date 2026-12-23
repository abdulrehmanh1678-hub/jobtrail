import { describe, expect, it } from 'vitest';
import { ImportError, parseCsv, planImport, toCsv } from '../src/lib/csv';
import { moveJob } from '../src/lib/job';
import { sampleJobs } from '../src/lib/samples';
import { at, job } from './helpers';

const plan = (text: string, existing = [] as Parameters<typeof planImport>[1]) => planImport(text, existing, at('2026-12-23'));

describe('parseCsv', () => {
  it('reads quotes, doubled quotes and line breaks inside cells', () => {
    expect(parseCsv('\ufeffa,"b ""c""",\r\n"line 1\nline 2",,x')).toEqual([
      ['a', 'b "c"', ''],
      ['line 1\nline 2', '', 'x'],
    ]);
  });

  it('finds the separator', () => {
    expect(parseCsv('a;b;c\n1,5;2;3')).toEqual([['a', 'b', 'c'], ['1,5', '2', '3']]);
    expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('skips empty rows and copes with an open quote', () => {
    expect(parseCsv('a,b\n\n,\n"open,1')).toEqual([['a', 'b'], ['open,1']]);
  });
});

describe('export', () => {
  it('survives the round trip', () => {
    const tricky = [
      job({ title: '=1+1', company: "'=x", notes: 'Say "hi",\nthen wait', url: 'https://jobs.example/1?a=1&b=2', salary: '-5' }),
      ...sampleJobs(at('2026-12-23')),
      { ...moveJob(job({ title: '@clerk' }), 'closed', at('2026-12-05')), outcome: 'withdrawn' as const },
    ];
    const { jobs, duplicates, problems, ignored } = plan(toCsv(tricky));
    expect({ duplicates, problems, ignored }).toEqual({ duplicates: 0, problems: [], ignored: [] });
    const strip = (list: typeof jobs) => list.map((item) => ({ ...item, id: '', createdAt: '', updatedAt: '', sample: undefined }));
    expect(strip(jobs)).toEqual(strip(tricky));
  });

  it('never lets a cell start a formula', () => {
    const csv = toCsv([job({ title: '=HYPERLINK("https://bad.example")', company: '+44', location: '@home', notes: '-1' })]);
    for (const row of parseCsv(csv).slice(1)) for (const cell of row) expect(cell).not.toMatch(/^[=+\-@]/);
  });
});

describe('import', () => {
  it("understands other people's column names and statuses", () => {
    const { jobs, ignored, problems } = plan(
      'Position,Employer,Status,Date Applied,URL,Mood\nClerk,Pinecast,Rejected,2026-12-02,https://a.example/1,Good\nCook,Oriel,Phone screen,,,\nBaker,Oriel,,2026-12-01,,',
    );
    expect(problems).toEqual([]);
    expect(ignored).toEqual(['Mood']);
    expect(jobs.map(({ title, stage, outcome }) => [title, stage, outcome])).toEqual([
      ['Clerk', 'closed', 'rejected'],
      ['Cook', 'interview', ''],
      ['Baker', 'applied', ''],
    ]);
    expect(jobs[0]?.history).toContainEqual({ stage: 'applied', on: '2026-12-02' });
  });

  it('skips jobs that are already there, in the board or in the file', () => {
    const existing = [job({ url: 'https://a.example/1' })];
    const { jobs, duplicates } = plan('title,company,link\nX,Y,https://a.example/1?utm_source=z\nClerk,Pinecast,\nclerk,pinecast,', existing);
    expect(jobs).toHaveLength(1);
    expect(duplicates).toBe(2);
  });

  it('says what it could not read, by row', () => {
    const { jobs, problems } = plan('title,stage,deadline,link\nClerk,Maybe,03/04/2026,javascript:alert(1)\n,applied,,');
    expect(jobs[0]).toMatchObject({ stage: 'saved', deadline: '', url: '' });
    expect(problems.map((text) => text.slice(0, 6))).toEqual(['Row 2:', 'Row 2:', 'Row 2:', 'Row 3:']);
  });

  it('refuses a file with nothing to go on', () => {
    expect(() => plan('')).toThrow(ImportError);
    expect(() => plan('a,b\n1,2')).toThrow(/Title or Company/);
  });
});
