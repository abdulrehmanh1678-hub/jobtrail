import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, formatDay, isDay, readDay, relativeDay, weekStart } from '../src/lib/dates';

describe('days', () => {
  it('adds days across months, years and clock changes', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(daysBetween('2026-03-01', '2026-11-30')).toBe(274);
  });

  it('knows a real day', () => {
    expect(isDay('2026-02-28')).toBe(true);
    for (const value of ['2026-02-30', '2026-2-3', '', null, '2026-12-01T00:00']) expect(isDay(value)).toBe(false);
  });

  it('starts weeks on Monday', () => {
    expect(weekStart('2026-12-23')).toBe('2026-12-21');
    expect(weekStart('2026-12-21')).toBe('2026-12-21');
    expect(weekStart('2026-12-27')).toBe('2026-12-21');
  });

  it('says how far away a day is', () => {
    const say = (day: string) => relativeDay(day, '2026-12-23');
    expect(['2026-12-23', '2026-12-24', '2026-12-22', '2026-12-30', '2026-12-13'].map(say)).toEqual(['today', 'tomorrow', 'yesterday', 'in 7 days', '10 days ago']);
  });

  it('writes the year only when it is another one', () => {
    expect(formatDay('2026-12-03', '2026-12-23')).toBe('3 Dec');
    expect(formatDay('2027-01-03', '2026-12-23')).toBe('3 Jan 2027');
  });
});

describe('readDay', () => {
  it.each([
    ['2026-12-03', '2026-12-03'],
    ['2026/12/3', '2026-12-03'],
    ['2026-12-03T10:00:00Z', '2026-12-03'],
    ['23/12/2026', '2026-12-23'],
    ['12/23/2026', '2026-12-23'],
    ['05.05.2026', '2026-05-05'],
    ['3 Dec 2026', '2026-12-03'],
    ['December 3, 2026', '2026-12-03'],
    ['', null],
    ['03/04/2026', 'unclear'],
    ['31/31/2026', 'unclear'],
    ['next week', 'unclear'],
    ['3 Foo 2026', 'unclear'],
  ])('reads "%s" as %s', (value, expected) => expect(readDay(value)).toBe(expected));
});
