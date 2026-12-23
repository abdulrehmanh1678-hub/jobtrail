import { useEffect, useRef, useState } from 'react';
import { ImportError, type ImportPlan, MAX_IMPORT_BYTES, planImport } from '../lib/csv';
import type { Job } from '../lib/job';

interface ImportProps {
  file: File;
  jobs: readonly Job[];
  onClose: () => void;
  onImport: (jobs: Job[]) => void;
}

const count = (number: number, one: string, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;

/** Shows what an import will do before it does it. */
export function ImportDialog({ file, jobs, onClose, onImport }: ImportProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [problem, setProblem] = useState('');
  /** The board as it was when the file was picked: the plan is made once and then stays put while it is read. */
  const [existing] = useState(jobs);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    let current = true;
    const read = async () => {
      if (file.size > MAX_IMPORT_BYTES) throw new ImportError('This file is too big. JobTrail can import up to 8 MB.');
      return planImport(await file.text(), existing);
    };
    read()
      .then((result) => current && setPlan(result))
      .catch((error: unknown) => current && setProblem(error instanceof ImportError ? error.message : 'This file could not be read.'));
    return () => {
      current = false;
    };
  }, [existing, file]);

  return (
    <dialog ref={dialog} className="import" aria-labelledby="import-title" onClose={onClose}>
      <h2 id="import-title">Import {file.name}</h2>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {plan && (
        <>
          <p>
            {plan.jobs.length > 0 ? `${count(plan.jobs.length, 'new job')} to add.` : 'There is nothing new to add.'}
            {plan.duplicates > 0 && ` ${count(plan.duplicates, 'row is', 'rows are')} already on your board and will be skipped.`}
          </p>
          {plan.jobs.length > 0 && (
            <ul className="preview">
              {plan.jobs.slice(0, 5).map((job) => (
                <li key={job.id}>{[job.title, job.company].filter(Boolean).join(', ')}</li>
              ))}
              {plan.jobs.length > 5 && <li>and {plan.jobs.length - 5} more</li>}
            </ul>
          )}
          {plan.ignored.length > 0 && <p>Columns left out: {plan.ignored.slice(0, 10).join(', ')}.</p>}
          {plan.problems.length > 0 && (
            <section>
              <h3>{count(plan.problems.length, 'thing')} to know</h3>
              <ul className="problems">
                {plan.problems.slice(0, 50).map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      <div className="dialog-end">
        {plan && plan.jobs.length > 0 && (
          <button type="button" className="button main" onClick={() => onImport(plan.jobs)}>
            Add {count(plan.jobs.length, 'job')}
          </button>
        )}
        <button type="button" className="button" onClick={() => dialog.current?.close()}>
          {plan && plan.jobs.length > 0 ? 'Cancel' : 'Close'}
        </button>
      </div>
    </dialog>
  );
}
