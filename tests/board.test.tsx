import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Board } from '../src/board/Board';
import { addDays, toDay } from '../src/lib/dates';
import { moveJob } from '../src/lib/job';
import { loadJobs, putJobs, updateJob } from '../src/lib/store';
import { job } from './helpers';

const today = toDay(new Date());
const column = (name: string) => screen.getByRole('region', { name: new RegExp(`^${name}`) });
const card = (name: RegExp) => screen.findByRole('button', { name });
const details = () => screen.getByRole('complementary');

// jsdom has no layout, so it doesn't open modal dialogs by itself.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

function dataTransfer() {
  const data = new Map<string, string>();
  return {
    setData: (type: string, value: string) => data.set(type, value),
    getData: (type: string) => data.get(type) ?? '',
    get types() {
      return [...data.keys()];
    },
    effectAllowed: '',
    dropEffect: '',
  };
}

describe('the board', () => {
  it('starts empty and can be tried with example jobs', async () => {
    const user = userEvent.setup();
    render(<Board />);
    await user.click(await screen.findByRole('button', { name: /example jobs/ }));
    await waitFor(() => expect(screen.getAllByRole('listitem').length).toBeGreaterThan(10));
    await user.click(screen.getByRole('button', { name: 'Remove example jobs' }));
    expect(await screen.findByText('Save your first job')).toBeTruthy();
  });

  it('moves a dragged card and can take it back', async () => {
    const user = userEvent.setup();
    await putJobs([job({ title: 'Clerk' })]);
    render(<Board />);
    const item = (await card(/Clerk/)).closest('li') as HTMLElement;
    const transfer = dataTransfer();
    fireEvent.dragStart(item, { dataTransfer: transfer });
    fireEvent.dragOver(column('Applied'), { dataTransfer: transfer });
    fireEvent.drop(column('Applied'), { dataTransfer: transfer });
    await waitFor(() => expect(within(column('Applied')).getByText('Clerk')).toBeTruthy());
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(within(column('Saved')).getByText('Clerk')).toBeTruthy());
    expect((await loadJobs())[0]?.history).toHaveLength(1);
  });

  it('ignores files and links dropped on it', async () => {
    await putJobs([job()]);
    render(<Board />);
    await card(/Web Developer/);
    const transfer = dataTransfer();
    transfer.setData('text/uri-list', 'https://a.example');
    expect(fireEvent.drop(column('Applied'), { dataTransfer: transfer })).toBe(true);
    expect((await loadJobs())[0]?.stage).toBe('saved');
  });

  it('searches and shows what is due', async () => {
    const user = userEvent.setup();
    await putJobs([job({ title: 'Clerk', followUp: addDays(today, -1) }), job({ title: 'Cook' })]);
    render(<Board />);
    await card(/Clerk/);
    expect(screen.getByText('Follow up, due yesterday')).toBeTruthy();
    await user.type(screen.getByRole('searchbox'), 'cook');
    expect(screen.queryByText('Clerk')).toBeNull();
    expect(screen.getByText('Showing 1 of 2')).toBeTruthy();
    await user.clear(screen.getByRole('searchbox'));
    await user.click(screen.getByRole('button', { name: '1 to follow up' }));
    expect(screen.queryByText('Cook')).toBeNull();
  });

  it('shows changes made in another window', async () => {
    const saved = job();
    await putJobs([saved]);
    render(<Board />);
    await card(/Web Developer/);
    await act(async () => void (await updateJob(saved.id, (item) => moveJob(item, 'offer'))));
    await waitFor(() => expect(within(column('Offer')).getByText('Web Developer')).toBeTruthy());
  });

  it('shows page text as text', async () => {
    await putJobs([job({ title: '<img src=x onerror=alert(1)>' })]);
    render(<Board />);
    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeTruthy();
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });
});

describe('job details', () => {
  it('edits a job without undoing a change made elsewhere', async () => {
    const user = userEvent.setup();
    const saved = job({ url: 'https://jobs.example/1', description: 'First line\nSecond line' });
    await putJobs([saved]);
    render(<Board />);
    await user.click(await card(/Web Developer/));
    expect(within(details()).getByRole('link').getAttribute('rel')).toContain('noopener');
    await user.type(within(details()).getByRole('textbox', { name: 'Notes' }), 'Call Ines');
    await user.click(within(details()).getByRole('radio', { name: 'Closed' }));
    await user.selectOptions(within(details()).getByRole('combobox', { name: 'How did it end?' }), 'They said no');
    await act(async () => void (await updateJob(saved.id, (item) => ({ ...item, contact: 'Ines' }))));
    await user.click(within(details()).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(screen.queryByRole('complementary')).toBeNull());
    expect(await loadJobs()).toMatchObject([{ notes: 'Call Ines', contact: 'Ines', stage: 'closed', outcome: 'rejected' }]);
  });

  it('asks before losing changes', async () => {
    const user = userEvent.setup();
    await putJobs([job()]);
    render(<Board />);
    await user.click(await card(/Web Developer/));
    await user.type(within(details()).getByRole('textbox', { name: 'Notes' }), 'x');
    await user.keyboard('{Escape}');
    expect(screen.getByText("You have changes that aren't saved.")).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Discard them' }));
    expect(screen.queryByRole('complementary')).toBeNull();
    expect((await loadJobs())[0]?.notes).toBe('');
  });

  it('gives the keyboard back to the card', async () => {
    const user = userEvent.setup();
    await putJobs([job()]);
    render(<Board />);
    await user.click(await card(/Web Developer/));
    await user.keyboard('{Escape}');
    expect(document.activeElement).toBe(await card(/Web Developer/));
  });

  it('deletes a job and can bring it back', async () => {
    const user = userEvent.setup();
    const saved = job();
    await putJobs([saved, job({ title: 'Clerk' })]);
    render(<Board />);
    await user.click(await card(/Web Developer/));
    await user.click(screen.getByRole('button', { name: 'Delete job' }));
    await waitFor(() => expect(screen.queryByText('Web Developer')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await card(/Web Developer/);
    expect(await loadJobs()).toContainEqual(saved);
  });

  it('adds a job by hand, but not twice', async () => {
    const user = userEvent.setup();
    await putJobs([job()]);
    render(<Board />);
    await user.click(await screen.findByRole('button', { name: 'Add a job' }));
    await user.type(within(details()).getByRole('textbox', { name: 'Job title' }), 'web developer');
    await user.type(within(details()).getByRole('textbox', { name: 'Company' }), 'Oriel & Finch');
    await user.click(within(details()).getByRole('button', { name: 'Add job' }));
    expect(await screen.findByText('This job is already on the board, in Saved.')).toBeTruthy();
    await user.type(within(details()).getByRole('textbox', { name: 'Job title' }), ' II');
    await user.click(within(details()).getByRole('button', { name: 'Add job' }));
    await card(/web developer II/);
  });

  it('opens the job named in the address', async () => {
    const saved = job();
    await putJobs([saved]);
    location.hash = `#job=${saved.id}`;
    render(<Board />);
    expect(await screen.findByRole('complementary', { name: 'Job details' })).toBeTruthy();
  });
});

describe('spreadsheets', () => {
  const pick = async (text: string) => {
    fireEvent.change(await screen.findByLabelText('CSV file to import'), { target: { files: [new File([text], 'my jobs.csv')] } });
    return screen.findByRole('dialog', { name: 'Import my jobs.csv' });
  };

  it('shows what an import will do, then does it, then can undo it', async () => {
    const user = userEvent.setup();
    await putJobs([job()]);
    render(<Board />);
    const dialog = await pick('title,company,deadline\nWeb Developer,Oriel & Finch,\nClerk,Pinecast,03/04/2026');
    expect(await within(dialog).findByText(/1 new job to add. 1 row is already on your board/)).toBeTruthy();
    expect(within(dialog).getByText(/not a clear date/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Add 1 job' }));
    await card(/Clerk/);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.queryByText('Clerk')).toBeNull());
  });

  it('explains a file it cannot use', async () => {
    const user = userEvent.setup();
    render(<Board />);
    const dialog = await pick('a,b\n1,2');
    expect((await within(dialog).findByRole('alert')).textContent).toMatch(/Title or Company/);
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('exports every job', async () => {
    const user = userEvent.setup();
    const blobs: Blob[] = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => (blobs.push(blob), 'blob:x'), revokeObjectURL: () => {} }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await putJobs([job({ title: 'Clerk' })]);
    render(<Board />);
    await card(/Clerk/);
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(click).toHaveBeenCalled();
    expect(blobs).toHaveLength(1);
  });
});

describe('the numbers', () => {
  it('sums up the search', async () => {
    const user = userEvent.setup();
    await putJobs([job({}, 'interview', today), job({ title: 'Clerk' }, 'applied', today), job({ title: 'Cook' }, 'saved', today)]);
    render(<Board />);
    await card(/Cook/);
    await user.click(screen.getByRole('button', { name: 'Numbers' }));
    expect(screen.getByText('50%')).toBeTruthy();
    expect(screen.getByText('1 of 2')).toBeTruthy();
    expect(screen.getByText(/: 2 jobs/)).toBeTruthy();
  });
});
