import { addDays, toDay } from './dates';
import { createJob, type Job, type JobFields, type Outcome, type Stage } from './job';

type Sample = Partial<Omit<JobFields, 'followUp' | 'deadline'>> & {
  title: string;
  company: string;
  /** Days from today: negative is in the past. */
  steps: [Stage, number][];
  followUp?: number;
  deadline?: number;
  outcome?: Outcome;
};

// Every company, person and address here is invented.
const SAMPLES: Sample[] = [
  { title: 'Junior Backend Developer', company: 'Harbour Loop', location: 'Remote (Europe)', salary: '€38,000 to €46,000 a year', type: 'Full-time', steps: [['saved', -1]], deadline: 6, notes: 'They use Python and Postgres. Mention the booking app.' },
  { title: 'Data Analyst Intern', company: 'Fernwick Labs', location: 'Leeds, UK', type: 'Internship', steps: [['saved', -3]], deadline: 2 },
  { title: 'Front-end Developer', company: 'Saltmarsh Games', location: 'Remote', type: 'Contract', salary: '$32 an hour', steps: [['saved', -5]], followUp: 1 },
  { title: 'Software Engineer, Payments', company: 'Brindle & Vane', location: 'Dublin, Ireland', type: 'Full-time', steps: [['saved', -10], ['applied', -8]], followUp: -1, contact: 'Ines Marlow', notes: 'Applied through their form. Ines asked for a code sample.' },
  { title: 'Python Developer', company: 'Quillstone', location: 'Remote (Worldwide)', type: 'Full-time', steps: [['saved', -6], ['applied', -5]], followUp: 2 },
  { title: 'IT Support Engineer', company: 'Copperline Health', location: 'Porto, Portugal', type: 'Full-time', steps: [['saved', -13], ['applied', -12]], followUp: 0 },
  { title: 'Web Developer', company: 'Oriel & Finch', location: 'Manchester, UK', type: 'Part-time', steps: [['saved', -20], ['applied', -19]] },
  { title: 'Graduate Software Engineer', company: 'Lanternfield', location: 'Berlin, Germany', salary: '€52,000 a year', type: 'Full-time', steps: [['saved', -29], ['applied', -27], ['interview', -16]], followUp: 3, contact: 'Tomas Reyk', notes: 'Second call on Monday. Prepare the system design question.' },
  { title: 'QA Automation Engineer', company: 'Pinecast', location: 'Remote', type: 'Contract', steps: [['saved', -24], ['applied', -22], ['interview', -13]] },
  { title: 'Full-stack Developer', company: 'Marrowbeck Studio', location: 'Remote', salary: '$2,400 a month', type: 'Contract', steps: [['saved', -41], ['applied', -40], ['interview', -33], ['offer', -4]], followUp: 1, notes: 'They want an answer this week.' },
  { title: 'Network Technician', company: 'Tallowby Telecom', location: 'Ankara, Turkey', type: 'Full-time', steps: [['saved', -48], ['applied', -47], ['closed', -30]], outcome: 'no-reply' },
  { title: 'Machine Learning Intern', company: 'Ostler Robotics', location: 'Utrecht, Netherlands', type: 'Internship', steps: [['saved', -38], ['applied', -36], ['interview', -28], ['closed', -21]], outcome: 'rejected' },
  { title: 'Junior DevOps Engineer', company: 'Wrenfold', location: 'Remote (EU)', type: 'Full-time', steps: [['saved', -34], ['applied', -33], ['closed', -26]], outcome: 'withdrawn' },
];

const slug = (text: string) => text.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');

export function sampleJobs(now = new Date()): Job[] {
  const today = toDay(now);
  return SAMPLES.map(({ steps, followUp, deadline, outcome, ...fields }) => {
    const history = steps.map(([stage, days]) => ({ stage, on: addDays(today, days) }));
    const [first, last] = [history[0], history.at(-1)];
    const createdAt = new Date(now);
    createdAt.setDate(createdAt.getDate() + (steps[0]?.[1] ?? 0));
    return {
      ...createJob(
        {
          ...fields,
          url: `https://${slug(fields.company)}.example/jobs/${slug(fields.title)}`,
          followUp: followUp === undefined ? '' : addDays(today, followUp),
          deadline: deadline === undefined ? '' : addDays(today, deadline),
        },
        last?.stage ?? first?.stage,
        createdAt,
      ),
      outcome: outcome ?? '',
      history,
      sample: true as const,
    };
  });
}
