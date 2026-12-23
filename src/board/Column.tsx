import { type DragEvent, useState } from 'react';
import { type Day, daysBetween, formatDay, relativeDay } from '../lib/dates';
import { isDue, type Job, OUTCOME_NAMES, type Stage, STAGE_NAMES } from '../lib/job';

/** A private type, so a file or a link dropped on the board is not mistaken for a card. */
const CARD = 'application/x-jobtrail';

interface ColumnProps {
  stage: Stage;
  jobs: Job[];
  today: Day;
  openId: string | null;
  onOpen: (id: string) => void;
  onDropJob: (id: string) => void;
}

export function Column({ stage, jobs, today, openId, onOpen, onDropJob }: ColumnProps) {
  const [over, setOver] = useState(false);
  const accepts = (event: DragEvent) => event.dataTransfer.types.includes(CARD);

  return (
    <section
      className={over ? 'column over' : 'column'}
      aria-labelledby={`stage-${stage}`}
      onDragOver={(event) => {
        if (!accepts(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        setOver(false);
        if (!accepts(event)) return;
        event.preventDefault();
        onDropJob(event.dataTransfer.getData(CARD));
      }}
    >
      <h2 id={`stage-${stage}`}>
        {STAGE_NAMES[stage]} <span className="tally">{jobs.length}</span>
      </h2>
      <ul>
        {jobs.map((job) => (
          <Card key={job.id} job={job} today={today} isOpen={job.id === openId} onOpen={onOpen} />
        ))}
      </ul>
    </section>
  );
}

function Card({ job, today, isOpen, onOpen }: { job: Job; today: Day; isOpen: boolean; onOpen: (id: string) => void }) {
  const due = isDue(job, today);
  return (
    <li
      className={`card${due ? ' due' : ''}${isOpen ? ' open' : ''}`}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData(CARD, job.id);
        event.dataTransfer.effectAllowed = 'move';
      }}
    >
      <button type="button" className="card-open" onClick={() => onOpen(job.id)}>
        <span className="title">{job.title || 'Untitled job'}</span>
        <span className="company">{job.company}</span>
      </button>
      {job.location && <p>{job.location}</p>}
      <When job={job} today={today} due={due} />
    </li>
  );
}

/** The one date that matters most for a job in this stage. */
function When({ job, today, due }: { job: Job; today: Day; due: boolean }) {
  if (job.stage === 'closed') return job.outcome ? <p>{OUTCOME_NAMES[job.outcome]}</p> : null;
  if (due) return <p className="flag">Follow up, due {relativeDay(job.followUp, today)}</p>;
  if (job.followUp) return <p>Follow up {relativeDay(job.followUp, today)}</p>;
  if (job.stage === 'saved' && job.deadline) {
    const left = daysBetween(today, job.deadline);
    if (left < 0) return <p>Closed {formatDay(job.deadline, today)}</p>;
    return <p className={left <= 3 ? 'soon' : undefined}>Apply by {formatDay(job.deadline, today)}</p>;
  }
  const since = job.history.at(-1)?.on;
  return since ? <p>{relativeDay(since, today) === 'today' ? 'Since today' : `Since ${formatDay(since, today)}`}</p> : null;
}
