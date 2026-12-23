/** A calendar day in the person's own time zone, written YYYY-MM-DD so it sorts as text. */
export type Day = string;

const pad = (value: number) => String(value).padStart(2, '0');

export function toDay(date: Date): Day {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isDay(value: unknown): value is Day {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = fromDay(value);
  return !Number.isNaN(date.getTime()) && toDay(date) === value;
}

/** Noon, so that adding days never lands on the wrong side of a clock change. */
export function fromDay(day: Day): Date {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  return new Date(year, month - 1, date, 12);
}

export function addDays(day: Day, count: number): Day {
  const date = fromDay(day);
  date.setDate(date.getDate() + count);
  return toDay(date);
}

export function daysBetween(from: Day, to: Day): number {
  return Math.round((fromDay(to).getTime() - fromDay(from).getTime()) / 86_400_000);
}

/** The Monday of the week that holds this day. */
export function weekStart(day: Day): Day {
  return addDays(day, -((fromDay(day).getDay() + 6) % 7));
}

export function formatDay(day: Day, today: Day): string {
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return fromDay(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** "today", "in 3 days", "2 days ago": how far a day is from today. */
export function relativeDay(day: Day, today: Day): string {
  const days = daysBetween(today, day);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

/**
 * Reads the dates that people and spreadsheets write. A date like 03/04/2026 can mean
 * two different days, so it comes back as 'unclear' rather than as a guess.
 */
export function readDay(value: string): Day | null | 'unclear' {
  const text = value.trim();
  if (!text) return null;
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(text);
  if (iso) return check(iso[1], iso[2], iso[3]);
  const short = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text);
  if (short) {
    const [first, second] = [Number(short[1]), Number(short[2])];
    if (first === second || second > 12) return check(short[3], short[1], short[2]);
    if (first > 12) return check(short[3], short[2], short[1]);
    return 'unclear';
  }
  const named = /^(?:(\d{1,2}) )?([A-Za-z]{3,9})\.?(?: (\d{1,2}))?,? (\d{4})$/.exec(text);
  if (named) {
    const month = MONTHS.indexOf((named[2] ?? '').slice(0, 3).toLowerCase()) + 1;
    return check(named[4], String(month), named[1] ?? named[3]);
  }
  return 'unclear';
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function check(year = '', month = '', date = ''): Day | 'unclear' {
  const day = `${year}-${month.padStart(2, '0')}-${date.padStart(2, '0')}`;
  return isDay(day) ? day : 'unclear';
}
