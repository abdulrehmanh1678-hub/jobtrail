import { refreshBadge, REFRESH_ALARM } from './lib/badge';
import { onJobsChanged } from './lib/store';

// The badge shows how many follow-ups are due. Days change while Chrome is open, so it is checked every hour.
const start = () => {
  void chrome.alarms.create(REFRESH_ALARM, { periodInMinutes: 60 });
  void refreshBadge();
};

chrome.runtime.onInstalled.addListener(start);
chrome.runtime.onStartup.addListener(start);
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === REFRESH_ALARM) void refreshBadge();
});
onJobsChanged(() => void refreshBadge());
