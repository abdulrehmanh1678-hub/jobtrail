import { describe, expect, it, vi } from 'vitest';
import { refreshBadge } from '../src/lib/badge';
import { moveJob } from '../src/lib/job';
import { loadJobs, onJobsChanged, putJobs, removeJobs, saveProblem, updateJob } from '../src/lib/store';
import { openBoard, readCurrentPage } from '../src/lib/tabs';
import manifest from '../src/manifest.json';
import { fakeChrome } from './chrome';
import { at, fixture, job, readHtml } from './helpers';

describe('the manifest', () => {
  it('asks for nothing that shows a warning at install, and no sites', () => {
    expect(manifest.permissions.toSorted()).toEqual(['activeTab', 'alarms', 'scripting', 'storage']);
    for (const key of ['host_permissions', 'optional_host_permissions', 'content_scripts', 'externally_connectable', 'web_accessible_resources']) {
      expect(manifest).not.toHaveProperty(key);
    }
  });

  it('blocks every network connection', () => {
    const policy = manifest.content_security_policy.extension_pages;
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("connect-src 'none'");
    expect(policy).not.toMatch(/https?:|\*|unsafe/);
  });

  it('fits the Web Store limit for its description', () => expect(manifest.description.length).toBeLessThanOrEqual(132));
});

describe('storage', () => {
  it('saves, changes and removes jobs, newest first', async () => {
    const [old, recent] = [job({}, 'saved', '2026-12-01'), job({ title: 'Clerk' }, 'saved', '2026-12-05')];
    await putJobs([old, recent]);
    expect((await loadJobs()).map((item) => item.id)).toEqual([recent.id, old.id]);
    await updateJob(old.id, (item) => moveJob(item, 'applied'));
    expect((await loadJobs())[1]?.stage).toBe('applied');
    await removeJobs([recent.id]);
    expect(await loadJobs()).toHaveLength(1);
  });

  it('keeps both changes when two windows save the same job at once', async () => {
    const saved = job();
    await putJobs([saved]);
    await Promise.all([updateJob(saved.id, (item) => ({ ...item, notes: 'From the popup' })), updateJob(saved.id, (item) => moveJob(item, 'applied'))]);
    expect((await loadJobs())[0]).toMatchObject({ notes: 'From the popup', stage: 'applied' });
  });

  it("doesn't bring back a job that was deleted meanwhile", async () => {
    expect(await updateJob('gone', (item) => item)).toBeNull();
    expect(await loadJobs()).toEqual([]);
  });

  it('skips damaged records and other keys', async () => {
    await fakeChrome().storage.local.set({ 'job:x': 'broken', settings: { id: 'a', title: 'Not a job' } });
    expect(await loadJobs()).toEqual([]);
  });

  it('tells listeners about jobs only, until they stop listening', async () => {
    const heard = vi.fn();
    const stop = onJobsChanged(heard);
    await fakeChrome().storage.local.set({ settings: 1 });
    expect(heard).not.toHaveBeenCalled();
    await putJobs([job()]);
    stop();
    await putJobs([job()]);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('explains a full disk', () => {
    expect(saveProblem(new Error('QUOTA_BYTES quota exceeded'))).toMatch(/no room left/);
    expect(saveProblem('odd')).toMatch(/try again/);
  });
});

describe('the toolbar badge', () => {
  it('counts the follow-ups that are due', async () => {
    await putJobs([job({ followUp: '2026-12-20' }), job({ followUp: '2026-12-23' }), job({ followUp: '2026-12-24' }), job()]);
    await refreshBadge(at('2026-12-23'));
    expect(fakeChrome().action.setBadgeText).toHaveBeenLastCalledWith({ text: '2' });
    await refreshBadge(at('2026-12-01'));
    expect(fakeChrome().action.setBadgeText).toHaveBeenLastCalledWith({ text: '' });
  });

  it('is refreshed at start, every hour and after each save', async () => {
    vi.resetModules();
    await import('../src/background');
    const { runtime, alarms, action } = fakeChrome();
    runtime.onStartup.handlers.forEach((handler) => handler());
    expect(alarms.create).toHaveBeenCalledWith('refresh-badge', { periodInMinutes: 60 });
    await vi.waitFor(() => expect(action.setTitle).toHaveBeenCalledTimes(1));
    alarms.onAlarm.handlers.forEach((handler) => handler({ name: 'refresh-badge' } as never));
    await vi.waitFor(() => expect(action.setTitle).toHaveBeenCalledTimes(2));
    await putJobs([job()]);
    await vi.waitFor(() => expect(action.setTitle).toHaveBeenCalledTimes(3));
  });
});

describe('the current tab', () => {
  it('reads only the active tab', async () => {
    const { scripting } = fakeChrome();
    scripting.executeScript.mockResolvedValue([{ result: readHtml(fixture('plain')) }]);
    expect(await readCurrentPage()).toMatchObject({ ok: true, found: { fields: { title: 'Data Analyst Intern' } } });
    expect(scripting.executeScript).toHaveBeenCalledWith(expect.objectContaining({ target: { tabId: 7 } }));
  });

  it('falls back to the address when Chrome keeps the page closed', async () => {
    fakeChrome().scripting.executeScript.mockRejectedValue(new Error('Cannot access contents of the page'));
    expect(await readCurrentPage()).toEqual({ ok: false, url: 'https://jobs.example/1' });
    fakeChrome().tabs.query.mockResolvedValue([{ id: 1, url: 'chrome://settings' }]);
    expect(await readCurrentPage()).toEqual({ ok: false, url: '' });
    fakeChrome().tabs.query.mockResolvedValue([]);
    expect(await readCurrentPage()).toEqual({ ok: false, url: '' });
  });
});

describe('opening the board', () => {
  it('opens a tab, or goes to the one that is open', async () => {
    const { tabs, windows, runtime } = fakeChrome();
    await openBoard('abc');
    expect(tabs.create).toHaveBeenCalledWith({ url: 'chrome-extension://jobtrail/board.html#job=abc' });
    runtime.getContexts.mockResolvedValue([{ documentUrl: 'chrome-extension://jobtrail/board.html', tabId: 3, windowId: 9 }]);
    await openBoard();
    expect(tabs.update).toHaveBeenCalledWith(3, { active: true });
    expect(windows.update).toHaveBeenCalledWith(9, { focused: true });
    expect(tabs.create).toHaveBeenCalledTimes(1);
  });
});
