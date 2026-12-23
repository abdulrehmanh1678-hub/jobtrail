import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, toDay } from '../src/lib/dates';
import { loadJobs, putJobs } from '../src/lib/store';
import { Popup } from '../src/popup/Popup';
import { fakeChrome } from './chrome';
import { fixture, job, readHtml } from './helpers';

const show = (name: string, url?: string) => {
  fakeChrome().scripting.executeScript.mockResolvedValue([{ result: readHtml(fixture(name), url) }]);
  render(<Popup />);
  return screen.findByRole('textbox', { name: /Job title/ });
};
const box = (name: RegExp) => screen.getByRole<HTMLInputElement>('textbox', { name });

beforeEach(() => vi.spyOn(window, 'close').mockImplementation(() => {}));

describe('the popup', () => {
  it('fills the form from the page and saves it', async () => {
    const user = userEvent.setup();
    await show('structured', 'https://harbour-loop.example/jobs/12');
    expect(box(/Company/).value).toBe('Harbour Loop');
    expect(screen.queryByText(/Guessed/)).toBeNull();
    await user.type(box(/Notes/), 'Mention the ports');
    await user.click(screen.getByRole('button', { name: 'Save job' }));
    expect(await screen.findByRole('heading', { name: 'Job saved' })).toBeTruthy();
    expect(await loadJobs()).toMatchObject([
      { title: 'Junior Backend Developer & Tester', company: 'Harbour Loop', notes: 'Mention the ports', stage: 'saved', url: 'https://harbour-loop.example/jobs/12', deadline: '2027-01-15' },
    ]);
    await user.click(screen.getByRole('button', { name: 'See it on the board' }));
    const [saved] = await loadJobs();
    expect(fakeChrome().tabs.create).toHaveBeenCalledWith({ url: `chrome-extension://jobtrail/board.html#job=${saved?.id}` });
    await waitFor(() => expect(window.close).toHaveBeenCalled());
  });

  it('marks guesses until they are corrected', async () => {
    const user = userEvent.setup();
    const title = await show('plain');
    const before = screen.getAllByText('Guessed, please check').length;
    await user.type(title, '!');
    expect(screen.getAllByText('Guessed, please check')).toHaveLength(before - 1);
  });

  it('suggests a follow-up after a week when the job was applied for', async () => {
    const user = userEvent.setup();
    await show('plain');
    await user.click(screen.getByRole('radio', { name: 'Applied' }));
    const week = addDays(toDay(new Date()), 7);
    expect(screen.getByLabelText<HTMLInputElement>('Follow up on').value).toBe(week);
    await user.click(screen.getByRole('button', { name: 'Save job' }));
    await screen.findByText(/Follow up in 7 days/);
    expect(await loadJobs()).toMatchObject([{ stage: 'applied', followUp: week }]);
  });

  it('opens the saved copy instead of saving a job twice', async () => {
    const user = userEvent.setup();
    await putJobs([job({ title: 'My own title', url: 'https://jobs.example/post/1', notes: 'Keep me' }, 'interview')]);
    const title = await show('plain');
    expect(title).toHaveProperty('value', 'My own title');
    expect(screen.getByText(/It is in Interviewing/)).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: 'Offer' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByRole('heading', { name: 'Changes saved' });
    expect(await loadJobs()).toMatchObject([{ title: 'My own title', notes: 'Keep me', stage: 'offer' }]);
  });

  it('saves a second job from the same address when the person says it is another one', async () => {
    const user = userEvent.setup();
    await putJobs([job({ url: 'https://jobs.example/post/1' })]);
    await show('plain');
    await user.click(screen.getByRole('button', { name: "It's a different job" }));
    expect(box(/Job title/).value).toBe('Data Analyst Intern');
    await user.click(screen.getByRole('button', { name: 'Save job' }));
    await screen.findByRole('heading', { name: 'Job saved' });
    expect(await loadJobs()).toHaveLength(2);
  });

  it('can be filled in by hand on a page Chrome keeps closed', async () => {
    const user = userEvent.setup();
    fakeChrome().scripting.executeScript.mockRejectedValue(new Error('Cannot access'));
    render(<Popup />);
    expect(await screen.findByText(/doesn't let extensions read/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Save job' }));
    expect(screen.getByRole('alert').textContent).toMatch(/Add a job title or a company/);
    await user.type(box(/Company/), 'Pinecast');
    await user.click(screen.getByRole('button', { name: 'Save job' }));
    await screen.findByRole('heading', { name: 'Job saved' });
  });

  it('refuses a link that is not a web address', async () => {
    const user = userEvent.setup();
    await show('plain');
    await user.clear(box(/Link/));
    await user.type(box(/Link/), 'javascript:alert(1)');
    await user.click(screen.getByRole('button', { name: 'Save job' }));
    expect(screen.getByRole('alert').textContent).toMatch(/https/);
    expect(await loadJobs()).toEqual([]);
  });

  it('says when a page lists several jobs', async () => {
    await show('list');
    expect(screen.getByText(/lists several jobs/)).toBeTruthy();
  });

  it('keeps the form when saving fails', async () => {
    const user = userEvent.setup();
    await show('plain');
    fakeChrome().storage.local.set.mockRejectedValueOnce(new Error('QUOTA_BYTES quota exceeded'));
    await user.click(screen.getByRole('button', { name: 'Save job' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/no room left/);
    expect(box(/Job title/).value).toBe('Data Analyst Intern');
  });
});
