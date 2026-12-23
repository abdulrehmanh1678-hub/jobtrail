import { type FormEvent, useEffect, useRef, useState } from 'react';
import { type Day, formatDay } from '../lib/dates';
import {
  cleanFields,
  createJob,
  EMPTY_FIELDS,
  findSame,
  type Job,
  type JobFields,
  moveJob,
  OUTCOME_NAMES,
  OUTCOMES,
  type Outcome,
  type Stage,
  STAGE_NAMES,
} from '../lib/job';
import { putJobs, saveProblem, updateJob } from '../lib/store';
import { safeUrl, siteOf } from '../lib/url';
import { Field, FollowUp, Trail } from '../ui/bits';

interface DetailsProps {
  /** Null when adding a job by hand. */
  job: Job | null;
  jobs: readonly Job[];
  today: Day;
  onClose: () => void;
  onDelete: (job: Job) => void;
  onSaved: (text: string) => void;
}

type Draft = Partial<JobFields & { stage: Stage; outcome: Outcome | '' }>;

export function Details({ job, jobs, today, onClose, onDelete, onSaved }: DetailsProps) {
  /** Only what was changed here, so a save never undoes what another window saved meanwhile. */
  const [draft, setDraft] = useState<Draft>({});
  const [leaving, setLeaving] = useState(false);
  const [problem, setProblem] = useState('');
  const panel = useRef<HTMLElement>(null);

  const now = { ...(job ?? { ...EMPTY_FIELDS, stage: 'saved' as Stage, outcome: '' as const }), ...draft };
  const changed = Object.keys(draft).length > 0;
  const link = safeUrl(now.url);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => before?.focus();
  }, []);

  const set = <Name extends keyof Draft>(name: Name, value: Draft[Name]) => {
    setLeaving(false);
    setDraft((current) => ({ ...current, [name]: value }));
  };

  const text = (name: 'title' | 'company' | 'location' | 'salary' | 'type' | 'contact' | 'url', label: string) => (
    <Field label={label}>
      <input value={now[name]} type={name === 'url' ? 'url' : 'text'} onChange={(event) => set(name, event.target.value)} />
    </Field>
  );

  const leave = () => (changed ? setLeaving(true) : onClose());

  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    const fields = cleanFields(now);
    if (!fields.title && !fields.company) return setProblem('Add a job title or a company first.');
    if (now.url.trim() && !fields.url) return setProblem('The link has to start with https:// or http://.');
    try {
      if (job) {
        const patch = Object.fromEntries(Object.keys(draft).flatMap((name) => (name in fields ? [[name, fields[name as keyof JobFields]]] : [])));
        await updateJob(job.id, (stored) => {
          const moved = moveJob(stored, draft.stage ?? stored.stage);
          const outcome = moved.stage === 'closed' ? (draft.outcome ?? moved.outcome) : '';
          return { ...moved, ...patch, outcome, updatedAt: new Date().toISOString() };
        });
      } else {
        const same = findSame(jobs, fields);
        if (same) return setProblem(`This job is already on the board, in ${STAGE_NAMES[same.stage]}.`);
        await putJobs([{ ...createJob(fields, now.stage), outcome: now.stage === 'closed' ? now.outcome : '' }]);
      }
      onSaved(job ? 'Changes saved.' : 'Job added.');
      onClose();
    } catch (error) {
      setProblem(saveProblem(error));
    }
  };

  return (
    <aside
      ref={panel}
      className="details"
      tabIndex={-1}
      aria-label={job ? 'Job details' : 'Add a job'}
      onKeyDown={(event) => {
        if (event.key === 'Escape') leave();
      }}
    >
      <form onSubmit={(event) => void save(event)} noValidate>
        <div className="details-top">
          <h2>{job ? job.title || job.company : 'Add a job'}</h2>
          <button type="button" className="button plain" onClick={leave}>
            Close
          </button>
        </div>
        {link && job && (
          <a href={link} target="_blank" rel="noopener noreferrer">
            Open the post on {siteOf(link)}
          </a>
        )}

        <Trail value={now.stage} onChange={(stage) => set('stage', stage)} name="details-stage" />
        {now.stage === 'closed' && (
          <Field label="How did it end?">
            <select value={now.outcome} onChange={(event) => set('outcome', event.target.value as Outcome | '')}>
              <option value="">Not saying</option>
              {OUTCOMES.map((outcome) => (
                <option key={outcome} value={outcome}>
                  {OUTCOME_NAMES[outcome]}
                </option>
              ))}
            </select>
          </Field>
        )}
        {now.stage !== 'closed' && <FollowUp value={now.followUp} today={today} onChange={(day) => set('followUp', day)} />}
        <Field label="Notes">
          <textarea value={now.notes} rows={5} onChange={(event) => set('notes', event.target.value)} />
        </Field>
        {text('contact', 'Contact')}

        <div className="pair">
          {text('title', 'Job title')}
          {text('company', 'Company')}
          {text('location', 'Location')}
          {text('type', 'Type')}
          {text('salary', 'Salary')}
          <Field label="Apply by">
            <input type="date" value={now.deadline} onChange={(event) => set('deadline', event.target.value)} />
          </Field>
        </div>
        {text('url', 'Link')}

        {job && (
          <section>
            <h3>History</h3>
            <ol className="history">
              {job.history.map((step) => (
                <li key={step.stage}>
                  {STAGE_NAMES[step.stage]} <time dateTime={step.on}>{formatDay(step.on, today)}</time>
                </li>
              ))}
            </ol>
          </section>
        )}
        {job?.description && (
          <details>
            <summary>Description, as it was when you saved it</summary>
            <p className="description">{job.description}</p>
          </details>
        )}

        <div className="details-end">
          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}
          {leaving ? (
            <>
              <p role="alert">You have changes that aren't saved.</p>
              <button type="submit" className="button main">
                Save them
              </button>
              <button type="button" className="button" onClick={onClose}>
                Discard them
              </button>
            </>
          ) : (
            <>
              <button type="submit" className="button main" disabled={!changed}>
                {job ? 'Save changes' : 'Add job'}
              </button>
              {job && (
                <button type="button" className="button plain danger" onClick={() => onDelete(job)}>
                  Delete job
                </button>
              )}
            </>
          )}
        </div>
      </form>
    </aside>
  );
}
