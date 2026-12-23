import type { ReactNode } from 'react';
import { type Day, formatDay } from '../lib/dates';
import { type Job, STAGE_NAMES } from '../lib/job';
import { summarise } from '../lib/stats';

const percent = (share: number) => `${Math.round(share * 100)}%`;
const jobsWord = (count: number) => (count === 1 ? '1 job' : `${count} jobs`);

export function Numbers({ jobs, today }: { jobs: readonly Job[]; today: Day }) {
  const stats = summarise(jobs, today);
  const busiest = Math.max(1, ...stats.weeks.map((week) => week.applied));
  const wait = stats.medianDaysToInterview;
  const stages = Object.entries(stats.reached) as [keyof typeof stats.reached, number][];

  return (
    <div className="numbers">
      <dl className="tiles">
        <Tile name="Applied for" value={stats.reached.applied} />
        <Tile name="Still open" value={stats.open} />
        <Tile
          name="Led to an interview"
          value={stats.interviewRate === null ? 'None yet' : percent(stats.interviewRate)}
          note={stats.interviewRate === null ? undefined : `${stats.reached.interview} of ${stats.reached.applied}`}
        />
        <Tile
          name="Typical wait for an interview"
          value={wait === null ? 'None yet' : `${wait} ${wait === 1 ? 'day' : 'days'}`}
          note={wait === null ? undefined : 'Half were quicker, half slower'}
        />
      </dl>

      <figure>
        <figcaption>Applications sent each week</figcaption>
        <ol className="weeks">
          {stats.weeks.map((week, index) => (
            <li key={week.start} tabIndex={0}>
              <span className="tip">
                Week of {formatDay(week.start, today)}: {jobsWord(week.applied)}
              </span>
              <span className="plot" aria-hidden="true">
                {week.applied > 0 && <span className="value">{week.applied}</span>}
                {/* The size comes from the data, so it can't live in the stylesheet. */}
                <span className="bar" style={{ height: percent((week.applied / busiest) * 0.86) }} />
              </span>
              <span className="week" aria-hidden="true">
                {index === stats.weeks.length - 1 ? 'This week' : formatDay(week.start, today)}
              </span>
            </li>
          ))}
        </ol>
      </figure>

      <figure>
        <figcaption>How far your jobs got</figcaption>
        <ol className="reach">
          {stages.map(([stage, count]) => (
            <li key={stage}>
              <span>{STAGE_NAMES[stage]}</span>
              <span className="track" aria-hidden="true">
                <span className="bar" style={{ width: percent(stats.total > 0 ? count / stats.total : 0) }} />
              </span>
              <span className="amount">{count}</span>
            </li>
          ))}
        </ol>
        <p className="caption">Closed jobs count too, at the furthest stage they reached.</p>
      </figure>
    </div>
  );
}

function Tile({ name, value, note }: { name: string; value: ReactNode; note?: string | undefined }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>
        <strong>{value}</strong>
        {note && <span>{note}</span>}
      </dd>
    </div>
  );
}
