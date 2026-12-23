import { type FormEvent, useEffect, useState } from 'react';
import { addDays, type Day, formatDay, relativeDay, toDay } from '../lib/dates';
import type { Extraction, FoundFields } from '../lib/extract';
import { cleanFields, createJob, EMPTY_FIELDS, findSame, type Job, type JobFields, moveJob, type Stage, STAGE_NAMES } from '../lib/job';
import { loadJobs, putJobs, saveProblem, updateJob } from '../lib/store';
import { openBoard, type PageRead, readCurrentPage } from '../lib/tabs';
import { Brand, Field, FollowUp, Trail } from '../ui/bits';

type View = { name: 'reading' } | { name: 'form'; page: PageRead; existing: Job | null } | { name: 'done'; job: Job; isNew: boolean };

export function Popup() {
  const [view, setView] = useState<View>({ name: 'reading' });

  useEffect(() => {
    let current = true;
    void Promise.all([readCurrentPage(), loadJobs().catch(() => [])]).then(([page, jobs]) => {
      if (!current) return;
      const same = page.ok ? page.found.fields : { ...EMPTY_FIELDS, url: page.url };
      setView({ name: 'form', page, existing: findSame(jobs, same) ?? null });
    });
    return () => {
      current = false;
    };
  }, []);

  const leave = (jobId?: string) => void openBoard(jobId).then(() => window.close());

  return (
    <main>
      <header>
        <Brand />
        <button type="button" className="button plain" onClick={() => leave()}>
          Open board
        </button>
      </header>
      {view.name === 'reading' && <p className="reading">Reading this page…</p>}
      {view.name === 'form' && (
        <SaveForm
          key={view.existing?.id ?? 'new'}
          page={view.page}
          existing={view.existing}
          onDone={(job, isNew) => setView({ name: 'done', job, isNew })}
          onSeparate={() => setView({ ...view, existing: null })}
        />
      )}
      {view.name === 'done' && <Done job={view.job} isNew={view.isNew} onOpen={() => leave(view.job.id)} />}
    </main>
  );
}

const WARNINGS: Record<NonNullable<Extraction['warning']>, string> = {
  several: 'This page lists several jobs. Open the one you want for a better read, or fill it in here.',
  mismatch: 'The data on this page names a different job from its heading. Please check the details.',
  nothing: "This page doesn't look like a job post. You can still fill it in yourself.",
};

interface FormProps {
  page: PageRead;
  existing: Job | null;
  onDone: (job: Job, isNew: boolean) => void;
  /** Some sites show every job at one address, so the saved copy can turn out to be another job. */
  onSeparate: () => void;
}

function SaveForm({ page, existing, onDone, onSeparate }: FormProps) {
  const today = toDay(new Date());
  const [fields, setFields] = useState<JobFields>(() => {
    if (existing) return cleanFields(existing);
    return page.ok ? { ...EMPTY_FIELDS, ...page.found.fields } : { ...EMPTY_FIELDS, url: page.url };
  });
  const [stage, setStage] = useState<Stage>(existing?.stage ?? 'saved');
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (name: keyof JobFields, value: string) => {
    setFields((current) => ({ ...current, [name]: value }));
    setTouched((current) => new Set(current).add(name));
  };

  const pickStage = (next: Stage) => {
    setStage(next);
    // An application needs a reminder more than anything else, so suggest one that is easy to change.
    if (next === 'applied' && !fields.followUp && !touched.has('followUp')) setFields((current) => ({ ...current, followUp: addDays(today, 7) }));
  };

  const guessTag = (name: keyof FoundFields) =>
    !existing && page.ok && page.found.sources[name] === 'guess' && !touched.has(name) ? <span className="guess">Please check</span> : undefined;

  const text = (name: 'title' | 'company' | 'location' | 'salary' | 'type' | 'url' | 'contact', label: string) => (
    <Field label={label} tag={name === 'contact' ? undefined : guessTag(name)}>
      <input value={fields[name]} onChange={(event) => set(name, event.target.value)} type={name === 'url' ? 'url' : 'text'} />
    </Field>
  );

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const tidy = cleanFields(fields);
    if (!tidy.title && !tidy.company) {
      setProblem('Add a job title or a company first.');
      return;
    }
    if (fields.url.trim() && !tidy.url) {
      setProblem('The link has to start with https:// or http://.');
      return;
    }
    setSaving(true);
    try {
      const updated = existing && (await updateJob(existing.id, (job) => moveJob({ ...job, ...tidy, updatedAt: new Date().toISOString() }, stage)));
      if (updated) {
        onDone(updated, false);
        return;
      }
      const job = createJob(tidy, stage);
      await putJobs([job]);
      onDone(job, true);
    } catch (error) {
      setSaving(false);
      setProblem(saveProblem(error));
    }
  };

  return (
    <form onSubmit={(event) => void save(event)} noValidate>
      <Notice page={page} existing={existing} today={today} onSeparate={onSeparate} />
      {text('title', 'Job title')}
      <div className="pair">
        {text('company', 'Company')}
        {text('location', 'Location')}
      </div>
      <Trail value={stage} onChange={pickStage} name="stage" />
      <FollowUp value={fields.followUp} today={today} onChange={(day) => set('followUp', day)} />
      <Field label="Notes">
        <textarea value={fields.notes} onChange={(event) => set('notes', event.target.value)} rows={2} />
      </Field>
      <details>
        <summary>More details</summary>
        <div className="more">
          {text('salary', 'Salary')}
          {text('type', 'Type')}
          <Field label="Apply by" tag={guessTag('deadline')}>
            <input type="date" value={fields.deadline} onChange={(event) => set('deadline', event.target.value)} />
          </Field>
          {text('contact', 'Contact')}
          {text('url', 'Link')}
        </div>
      </details>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      <button type="submit" className="button main" disabled={saving}>
        {existing ? 'Save changes' : 'Save job'}
      </button>
    </form>
  );
}

function Notice({ page, existing, today, onSeparate }: { page: PageRead; existing: Job | null; today: Day; onSeparate: () => void }) {
  if (existing) {
    return (
      <div className="note">
        <p>
          You saved this job {relativeDay(toDay(new Date(existing.createdAt)), today)}. It is in {STAGE_NAMES[existing.stage]}.
        </p>
        <button type="button" className="button plain" onClick={onSeparate}>
          It's a different job
        </button>
      </div>
    );
  }
  if (!page.ok) return <p className="note">Chrome doesn't let extensions read this page. You can fill it in yourself.</p>;
  return page.found.warning ? <p className="note">{WARNINGS[page.found.warning]}</p> : null;
}

function Done({ job, isNew, onOpen }: { job: Job; isNew: boolean; onOpen: () => void }) {
  const today = toDay(new Date());
  return (
    <section className="done" role="status">
      <h1>{!isNew ? 'Changes saved' : job.stage === 'saved' ? 'Job saved' : `Job saved under ${STAGE_NAMES[job.stage]}`}</h1>
      <p>{[job.title, job.company].filter(Boolean).join(' at ')}</p>
      {job.followUp && job.stage !== 'closed' && (
        <p>
          Follow up {relativeDay(job.followUp, today)}, on {formatDay(job.followUp, today)}. The toolbar icon will show a number when it's due.
        </p>
      )}
      <button type="button" className="button main" onClick={onOpen} autoFocus>
        See it on the board
      </button>
    </section>
  );
}
