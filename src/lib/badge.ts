import { toDay } from './dates';
import { dueJobs } from './find';
import { loadJobs } from './store';

export const REFRESH_ALARM = 'refresh-badge';

export async function refreshBadge(now = new Date()): Promise<void> {
  const due = dueJobs(await loadJobs(), toDay(now)).length;
  await chrome.action.setBadgeBackgroundColor({ color: '#f2b51d' });
  await chrome.action.setBadgeTextColor({ color: '#17211c' });
  await chrome.action.setBadgeText({ text: due > 0 ? String(due) : '' });
  await chrome.action.setTitle({ title: due > 0 ? `Save this job (${due} to follow up)` : 'Save this job' });
}
