import { describe, expect, it } from 'vitest';
import { extractJob, findPostings, parseLoose, readSalary } from '../src/lib/extract';
import { fixture, posting, readHtml } from './helpers';

const read = (html: string, url?: string) => extractJob(readHtml(html, url));

describe('a page with job data', () => {
  it('reads every field from the data', () => {
    const { fields, sources, warning } = read(fixture('structured'), 'https://harbour-loop.example/jobs/12?utm_source=mail');
    expect(warning).toBeNull();
    expect(fields).toEqual({
      title: 'Junior Backend Developer & Tester',
      company: 'Harbour Loop',
      location: 'Porto, Portugal',
      url: 'https://harbour-loop.example/jobs/12',
      salary: '€38,000 to €46,000 a year',
      type: 'Full-time',
      deadline: '2027-01-15',
      description: 'We build a booking app for small ports.\n\n• Write Python\n• Write tests',
    });
    expect(new Set(Object.values(sources))).toEqual(new Set(['data']));
  });

  it('reads microdata', () => {
    const { fields, sources } = read(fixture('microdata'));
    expect(fields).toMatchObject({
      title: 'Network Technician',
      company: 'Tallowby Telecom',
      location: 'Ankara, Turkey',
      type: 'Full-time',
      deadline: '2027-02-01',
      description: 'Look after routers and switches.',
    });
    expect(sources.company).toBe('data');
  });

  // schema.org's own example, which none of the invented pages were modelled on.
  it.each(['microdata', 'rdfa', 'json-ld'])("reads schema.org's example as %s", (format) => {
    const { fields, sources, warning } = read(fixture(`schema-org-${format}`));
    expect(warning).toBeNull();
    expect(fields).toMatchObject({ title: 'Software Engineer', location: 'Kirkland, WA', salary: '$100,000', type: 'Full-time' });
    expect(fields.description).toContain('seeks a full-time mid-level software engineer');
    // The JSON-LD version of the example leaves the employer out.
    expect(fields.company).toBe(format === 'json-ld' ? '' : 'ABC Company Inc.');
    expect(sources).toMatchObject({ title: 'data', location: 'data', salary: 'data' });
  });

  it('reads a salary range nested in the markup', () => {
    const { fields } = read(`<h1>Clerk</h1><div itemscope itemtype="http://schema.org/JobPosting"><a itemprop="title" href="/apply">Clerk</a>
      <div itemprop="baseSalary" itemscope itemtype="http://schema.org/MonetaryAmount"><meta itemprop="currency" content="EUR">
        <span itemprop="value" itemscope itemtype="http://schema.org/QuantitativeValue">
          <span itemprop="minValue">2,100</span> to <span itemprop="maxValue">2,600</span> <meta itemprop="unitText" content="MONTH"></span></div>
      <span itemprop="jobLocation">Leeds</span><span itemprop="jobLocation">York</span></div>`);
    expect(fields).toMatchObject({ title: 'Clerk', salary: '€2,100 to €2,600 a month', location: 'Leeds; York' });
  });

  it("doesn't take the employer's address for the place of work", () => {
    const { fields } = read(`<h1>Clerk</h1><div itemscope itemtype="https://schema.org/JobPosting"><b itemprop="title">Clerk</b>
      <div itemprop="hiringOrganization" itemscope itemtype="https://schema.org/Organization"><b itemprop="name">Quillstone</b>
        <div itemprop="jobLocation">Head office, Oslo</div></div>
      <div itemprop="jobLocation">Bergen</div></div>`);
    expect(fields).toMatchObject({ company: 'Quillstone', location: 'Bergen' });
  });

  it('fills gaps in the data from the page and marks them as guesses', () => {
    const { fields, sources } = read(`${posting({ title: 'Clerk' }, 'Clerk')}<div class="company-name">Quillstone</div>`);
    expect(fields.company).toBe('Quillstone');
    expect(sources).toMatchObject({ title: 'data', company: 'guess' });
  });

  it('warns when the data is about another job than the heading', () => {
    // Single-page sites often leave the last job's data behind.
    expect(read(posting({ title: 'Head Chef' }, 'Data Analyst')).warning).toBe('mismatch');
    expect(read(posting({ title: 'Data Analyst' }, 'Data Analyst (m/f/d)')).warning).toBeNull();
  });
});

describe('a page with several jobs', () => {
  it("doesn't pick one when nothing says which", () => {
    const { fields, warning } = read(fixture('list'), 'https://pinecast.example/jobs');
    expect(warning).toBe('several');
    expect(fields.title).toBe('');
  });

  it('picks the one with the address of the page', () => {
    const { fields, warning } = read(fixture('list'), 'https://www.pinecast.example/jobs/2/?utm_medium=x');
    expect(warning).toBeNull();
    expect(fields.title).toBe('Support Engineer');
  });

  it('picks the one in the heading', () => {
    const html = fixture('list').replace('<h1>Open roles</h1>', '<h1>QA Automation Engineer</h1>');
    expect(read(html, 'https://pinecast.example/search').fields.title).toBe('QA Automation Engineer');
  });

  it("doesn't pick the first job of a list that is marked up in the page", () => {
    const item = (title: string, id: number) =>
      `<li itemscope itemtype="https://schema.org/JobPosting"><a itemprop="url" href="/jobs/${id}"><span itemprop="title">${title}</span></a></li>`;
    const html = `<title>Open roles</title><h1>Open roles</h1><ul>${item('Clerk', 1)}${item('Cook', 2)}</ul>`;
    expect(read(html, 'https://pinecast.example/jobs')).toMatchObject({ warning: 'several', fields: { title: '' } });
    expect(read(html, 'https://pinecast.example/jobs/2')).toMatchObject({ warning: null, fields: { title: 'Cook' } });
  });

  it('is not confused by the same job published twice', () => {
    const twice = posting({ title: 'Clerk' }, 'Clerk') + posting({ title: 'Clerk' });
    expect(read(twice)).toMatchObject({ warning: null, fields: { title: 'Clerk' } });
  });
});

describe('a page with no job data', () => {
  it('uses the heading and named elements, and skips menus, buttons and labels', () => {
    const { fields, sources } = read(fixture('plain'));
    expect(fields).toMatchObject({
      title: 'Data Analyst Intern',
      company: 'Fernwick Labs',
      location: 'Leeds, UK',
      description: 'Turn messy spreadsheets into clear charts.',
    });
    expect(sources).toMatchObject({ title: 'guess', company: 'guess', location: 'guess' });
  });

  it.each([
    ['Data Analyst at Quillstone | JobNest', { title: 'Data Analyst', company: 'Quillstone', location: '' }],
    ['Quillstone is hiring a Data Analyst in Porto, Portugal | JobNest', { title: 'Data Analyst', company: 'Quillstone', location: 'Porto, Portugal' }],
    ['Data Analyst - Quillstone - JobNest', { title: 'Data Analyst', company: 'Quillstone' }],
    ['Data Analyst | JobNest', { title: 'Data Analyst', company: 'JobNest' }],
    ['Front-end Developer – Saltmarsh Games', { title: 'Front-end Developer', company: 'Saltmarsh Games' }],
    ['(3) Data Analyst | Quillstone | JobNest', { title: 'Data Analyst', company: 'Quillstone' }],
    ['Job Application for Data Analyst at Quillstone', { title: 'Data Analyst', company: 'Quillstone' }],
    ['Data Analyst job in Leeds - Quillstone', { title: 'Data Analyst', company: 'Quillstone', location: 'Leeds' }],
  ])('reads the page title "%s"', (title, expected) => {
    const html = `<title>${title}</title><meta property="og:site_name" content="JobNest"><h1>Job details</h1>`;
    expect(read(html).fields).toMatchObject(expected);
  });

  // Seen on two job boards in Pakistan, with the names changed.
  it('reads the page title around a heading that has a dash of its own', () => {
    const html = '<title>Fullstack Developer - Islamabad - Quill! Global | Career Page</title><h1>Fullstack Developer - Islamabad</h1>';
    expect(read(html).fields).toMatchObject({ title: 'Fullstack Developer - Islamabad', company: 'Quill! Global' });
  });

  it('takes the place from a page title that goes on after the heading', () => {
    const html = '<title>Intermediate PHP Developer job in Islamabad - Quillstone Web</title><h1>Intermediate PHP Developer</h1>';
    expect(read(html).fields).toMatchObject({ title: 'Intermediate PHP Developer', company: 'Quillstone Web', location: 'Islamabad' });
    const longer = '<title>Data Analysts Weekly - Quillstone</title><h1>Data Analyst</h1>';
    expect(read(longer).fields).toMatchObject({ title: 'Data Analyst', company: 'Quillstone' });
    const at = '<title>Data Analyst at Quillstone | JobNest</title><h1>Data Analyst</h1>';
    expect(read(at).fields).toMatchObject({ title: 'Data Analyst', company: 'Quillstone' });
  });

  it("doesn't take a list of openings for a job", () => {
    const { fields, warning } = read('<title>Jobs at New Heights</title><h1>Current openings at New Heights</h1>');
    expect(warning).toBe('nothing');
    expect(fields.title).toBe('');
  });

  it('says so when there is nothing to read', () => {
    expect(read('<title></title>')).toMatchObject({ warning: 'nothing', fields: { title: '', company: '' } });
    expect(read('<title>Careers</title><h1>Jobs</h1>').warning).toBe('nothing');
  });
});

describe('untrusted pages', () => {
  it('turns markup into plain text and drops scripts', () => {
    const { fields } = read(fixture('hostile'), 'https://bad.example/1');
    expect(fields.title).not.toMatch(/<img|onerror/);
    expect(fields.title).toContain('Clerk');
    expect(fields.location).toBe('Nowhere');
    expect(fields.description).toBe('Count the coins.');
    // The link is the address of the tab, never one the page suggests.
    expect(fields.url).toBe('https://bad.example/1');
  });

  it('limits how much it takes', () => {
    const { fields } = read(posting({ title: 'x'.repeat(5000), description: `<p>${'word '.repeat(20_000)}</p>` }));
    expect(fields.title.length).toBeLessThanOrEqual(200);
    expect(fields.description.length).toBeLessThanOrEqual(12_000);
  });

  it('gives up on endless nesting without hanging', () => {
    let deep: unknown = { '@type': 'JobPosting', title: 'Hidden' };
    for (let level = 0; level < 500; level += 1) deep = { child: deep };
    expect(findPostings(deep)).toEqual([]);
    expect(findPostings(Array.from({ length: 50_000 }, () => ({ a: {} })))).toEqual([]);
  });

  it('copes with data of the wrong type', () => {
    const odd = { title: ['a'], hiringOrganization: [null], jobLocation: 5, baseSalary: [], employmentType: {}, validThrough: 'soon', description: 7 };
    expect(read(posting(odd, 'Clerk')).fields).toMatchObject({ title: 'Clerk', salary: '', deadline: '', type: '' });
  });
});

describe('parseLoose', () => {
  it.each([
    ['a comment around it', '<!-- {"a": 1} -->'],
    ['a CDATA block', '//<![CDATA[\n{"a": 1}\n//]]>'],
    ['a trailing comma', '{"a": 1,}'],
    ['a trailing semicolon', '{"a": 1};'],
  ])('repairs %s', (_, source) => expect(parseLoose(source)).toEqual({ a: 1 }));

  it('repairs line breaks inside strings', () => expect(parseLoose('{"a": "one\ntwo"}')).toEqual({ a: 'one two' }));
  it('gives up quietly', () => expect(parseLoose('{nope')).toBeNull());
});

describe('job types', () => {
  it('finds postings by full type name and in type lists', () => {
    expect(findPostings([{ '@type': 'https://schema.org/JobPosting' }, { '@type': ['Thing', 'JobPosting'] }, { '@type': 'NotAJobPosting' }])).toHaveLength(2);
  });

  it('names employment types', () => {
    const type = (value: unknown) => read(posting({ title: 'Clerk', employmentType: value })).fields.type;
    expect(type(['FULL_TIME', 'CONTRACTOR'])).toBe('Full-time, Contract');
    expect(type('PART_TIME, TEMPORARY')).toBe('Part-time, Temporary');
    expect(type('part-time')).toBe('Part-time');
    expect(type('OTHER')).toBe('');
    expect(type('Seasonal')).toBe('Seasonal');
  });
});

describe('locations', () => {
  const place = (city: string, country?: string) => ({ '@type': 'Place', address: { addressLocality: city, addressCountry: country } });
  const where = (data: Record<string, unknown>) => read(posting({ title: 'Clerk', ...data })).fields.location;

  it.each([
    [{ jobLocation: place('Singapore', 'Singapore') }, 'Singapore'],
    [{ jobLocation: { address: '12 Mill Lane, Leeds' } }, '12 Mill Lane, Leeds'],
    [{ jobLocation: [place('Leeds'), place('York'), place('Leeds')] }, 'Leeds; York'],
    [{ jobLocation: ['A', 'B', 'C', 'D', 'E'] }, 'A; B; C and 2 more'],
    [{ jobLocationType: 'TELECOMMUTE' }, 'Remote'],
    [{ jobLocationType: 'TELECOMMUTE', applicantLocationRequirements: [{ '@type': 'Country', name: 'Canada' }, { name: 'Mexico' }] }, 'Remote (Canada, Mexico)'],
    [{ jobLocationType: 'TELECOMMUTE', jobLocation: place('Lisbon', 'PT') }, 'Remote (Lisbon, PT)'],
  ])('reads %j', (data, expected) => expect(where(data)).toBe(expected));
});

describe('readSalary', () => {
  it.each([
    [{ currency: 'USD', value: { minValue: 90000, maxValue: 120000, unitText: 'YEAR' } }, '$90,000 to $120,000 a year'],
    [{ currency: 'USD', value: { value: 32.5, unitText: 'HOUR' } }, '$32.50 an hour'],
    [{ currency: 'GBP', value: { minValue: '30,000', maxValue: '30,000' } }, '£30,000'],
    [{ currency: 'EUR', value: 2400, unitText: 'month' }, '€2,400 a month'],
    [{ currency: 'EUR', value: { maxValue: 5000 } }, 'up to €5,000'],
    [{ currency: '??', value: 100 }, '100'],
    [{ currency: 'USD', value: { minValue: 0, maxValue: 0 } }, ''],
    [48000, '48,000'],
    ['48 000', '48,000'],
    ['Competitive', 'Competitive'],
    ['30-35k', '30-35k'],
    [null, ''],
  ])('writes %j as "%s"', (value, expected) => expect(readSalary(value)).toBe(expected));

  it('takes the currency from the post when the salary is only a number', () => {
    expect(readSalary('52000', 'GBP')).toBe('£52,000');
    expect(readSalary({ currency: 'EUR', value: 10 }, 'GBP')).toBe('€10');
  });
});
