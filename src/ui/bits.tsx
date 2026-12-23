import type { ReactNode } from 'react';
import { addDays, type Day } from '../lib/dates';
import { rank, type Stage, STAGE_NAMES, STAGES } from '../lib/job';

export function Brand() {
  return (
    <span className="brand">
      <img src="/icons/icon-48.png" alt="" />
      JobTrail
    </span>
  );
}

export function Field({ label, tag, children }: { label: string; tag?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">
        {label}
        {tag}
      </span>
      {children}
    </label>
  );
}

/** Picks a stage. Underneath it is a plain set of radio buttons, so it works from the keyboard. */
export function Trail({ value, onChange, name }: { value: Stage; onChange: (stage: Stage) => void; name: string }) {
  return (
    <fieldset className="trail">
      <legend className="sr-only">Stage</legend>
      {STAGES.map((stage) => {
        const position = stage === value ? 'here passed' : rank(stage) < rank(value) ? 'passed' : '';
        return (
          <label key={stage} className={position}>
            <input className="sr-only" type="radio" name={name} checked={stage === value} onChange={() => onChange(stage)} />
            <span className="stop" aria-hidden="true" />
            {STAGE_NAMES[stage]}
          </label>
        );
      })}
    </fieldset>
  );
}

const LATER = [
  ['In 3 days', 3],
  ['In a week', 7],
  ['In 2 weeks', 14],
] as const;

export function FollowUp({ value, today, onChange }: { value: Day | ''; today: Day; onChange: (day: Day | '') => void }) {
  return (
    <div>
      <Field label="Follow up on">
        <input type="date" value={value} onChange={(event) => onChange(event.target.value)} />
      </Field>
      <div className="quick">
        {LATER.map(([label, days]) => (
          <button key={days} type="button" className="button plain" onClick={() => onChange(addDays(today, days))}>
            {label}
          </button>
        ))}
        {value && (
          <button type="button" className="button plain" onClick={() => onChange('')}>
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
