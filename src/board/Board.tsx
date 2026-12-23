import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toCsv } from '../lib/csv';
import { toDay } from '../lib/dates';
import { downloadText } from '../lib/download';
import { dueJobs, searchJobs, type Sort, sortJobs, SORTS } from '../lib/find';
import { type Job, moveJob, type Stage, STAGE_NAMES, STAGES } from '../lib/job';
import { sampleJobs } from '../lib/samples';
import { putJobs, removeJobs, saveProblem, updateJob } from '../lib/store';
import { Brand } from '../ui/bits';
import { Column } from './Column';
import { Details } from './Details';
import { ImportDialog } from './ImportDialog';
import { Numbers } from './Numbers';
import { useJobs } from './useJobs';

interface Toast {
  text: string;
  undo?: () => Promise<unknown>;
}

const jobInAddress = () => /^#job=([\w-]{1,64})$/.exec(location.hash)?.[1] ?? null;

export function Board() {
  const jobs = useJobs();
  const [tab, setTab] = useState<'jobs' | 'numbers'>('jobs');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('newest');
  const [onlyDue, setOnlyDue] = useState(false);
  const [openId, setOpenId] = useState<string | 'new' | null>(jobInAddress);
  const [file, setFile] = useState<File | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const today = toDay(new Date());

  useEffect(() => {
    const follow = () => {
      const id = jobInAddress();
      if (id) setOpenId(id);
    };
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(timer);
  }, [toast]);

  const close = useCallback(() => {
    setOpenId(null);
    // Forget the address, so that opening the same job from the popup again still counts as a change.
    if (location.hash) history.replaceState(null, '', location.pathname);
  }, []);

  /** Runs a change and shows what happened, with a way back when there is one. */
  const act = useCallback(async (change: () => Promise<unknown>, done: Toast) => {
    try {
      await change();
      setToast(done);
    } catch (error) {
      setToast({ text: saveProblem(error) });
    }
  }, []);

  const move = useCallback(
    (id: string, stage: Stage) => {
      const before = jobs?.find((job) => job.id === id);
      if (!before || before.stage === stage) return;
      const undo = () => updateJob(id, (job) => ({ ...job, stage: before.stage, outcome: before.outcome, history: before.history }));
      void act(() => updateJob(id, (job) => moveJob(job, stage)), { text: `${before.title || before.company} moved to ${STAGE_NAMES[stage]}.`, undo });
    },
    [act, jobs],
  );

  const remove = (job: Job) => {
    close();
    void act(() => removeJobs([job.id]), { text: `${job.title || job.company} deleted.`, undo: () => putJobs([job]) });
  };

  const due = useMemo(() => dueJobs(jobs ?? [], today), [jobs, today]);
  const shown = useMemo(() => sortJobs(searchJobs(onlyDue ? due : (jobs ?? []), query), sort), [due, jobs, onlyDue, query, sort]);

  if (!jobs) return null;
  const samples = jobs.filter((job) => job.sample);
  const openJob = jobs.find((job) => job.id === openId);
  const filtering = onlyDue || query.trim() !== '';

  return (
    <div className={openJob || openId === 'new' ? 'layout with-details' : 'layout'}>
      <header className="top">
        <h1>
          <Brand />
        </h1>
        <nav aria-label="Views">
          <button type="button" aria-current={tab === 'jobs' ? 'page' : undefined} onClick={() => setTab('jobs')}>
            Board
          </button>
          <button type="button" aria-current={tab === 'numbers' ? 'page' : undefined} onClick={() => setTab('numbers')}>
            Numbers
          </button>
        </nav>
        <div className="actions">
          <button type="button" className="button plain" onClick={() => filePicker.current?.click()}>
            Import CSV
          </button>
          <button
            type="button"
            className="button plain"
            disabled={jobs.length === 0}
            onClick={() => downloadText(`jobtrail-${today}.csv`, toCsv(sortJobs(jobs, 'newest')))}
          >
            Export CSV
          </button>
          <button type="button" className="button main" onClick={() => setOpenId('new')}>
            Add a job
          </button>
        </div>
        <input
          ref={filePicker}
          type="file"
          accept=".csv,.tsv,.txt,text/csv"
          aria-label="CSV file to import"
          hidden
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            // Picking the same file again should work too.
            event.target.value = '';
          }}
        />
      </header>

      <main>
        {jobs.length === 0 ? (
          <Empty onSamples={() => void act(() => putJobs(sampleJobs()), { text: 'Example jobs added.' })} onImport={() => filePicker.current?.click()} />
        ) : tab === 'numbers' ? (
          <Numbers jobs={jobs} today={today} />
        ) : (
          <>
            <div className="filters">
              <input
                type="search"
                className="control search"
                placeholder="Search title, company, notes…"
                aria-label="Search jobs"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <button
                type="button"
                className={due.length > 0 ? 'button due' : 'button'}
                aria-pressed={onlyDue}
                disabled={due.length === 0 && !onlyDue}
                onClick={() => setOnlyDue(!onlyDue)}
              >
                {due.length} to follow up
              </button>
              <label className="sort">
                <span>Sort by</span>
                <select className="control" value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
                  {Object.entries(SORTS).map(([name, label]) => (
                    <option key={name} value={name}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {filtering && (
                <p className="count" role="status">
                  Showing {shown.length} of {jobs.length}
                </p>
              )}
              {samples.length > 0 && (
                <button
                  type="button"
                  className="button plain clear-samples"
                  onClick={() => {
                    close();
                    void act(() => removeJobs(samples.map((job) => job.id)), { text: 'Example jobs removed.', undo: () => putJobs(samples) });
                  }}
                >
                  Remove example jobs
                </button>
              )}
            </div>
            <div className="columns">
              {STAGES.map((stage) => (
                <Column
                  key={stage}
                  stage={stage}
                  jobs={shown.filter((job) => job.stage === stage)}
                  today={today}
                  openId={openId}
                  onOpen={setOpenId}
                  onDropJob={(id) => move(id, stage)}
                />
              ))}
            </div>
          </>
        )}
      </main>

      {(openJob || openId === 'new') && (
        <Details
          key={openId}
          job={openJob ?? null}
          jobs={jobs}
          today={today}
          onClose={close}
          onDelete={remove}
          onSaved={(text) => setToast({ text })}
        />
      )}
      {file && (
        <ImportDialog
          file={file}
          jobs={jobs}
          onClose={() => setFile(null)}
          onImport={(added) => {
            setFile(null);
            void act(() => putJobs(added), {
              text: `${added.length} ${added.length === 1 ? 'job' : 'jobs'} added.`,
              undo: () => removeJobs(added.map((job) => job.id)),
            });
          }}
        />
      )}
      <div className="toasts" role="status">
        {toast && (
          <div className="toast">
            {toast.text}
            {toast.undo && (
              <button
                type="button"
                onClick={() => {
                  const { undo } = toast;
                  setToast(null);
                  if (undo) void undo().catch((error: unknown) => setToast({ text: saveProblem(error) }));
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Empty({ onSamples, onImport }: { onSamples: () => void; onImport: () => void }) {
  return (
    <section className="empty">
      <h2>Save your first job</h2>
      <p>
        Open a job post on any site, then click the JobTrail icon in the toolbar or press <kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>J</kbd>. The title,
        company and location are read from the page, and you can correct them before saving.
      </p>
      <p>
        <button type="button" className="button main" onClick={onSamples}>
          Look around with example jobs
        </button>
        <button type="button" className="button" onClick={onImport}>
          Import a spreadsheet
        </button>
      </p>
    </section>
  );
}
