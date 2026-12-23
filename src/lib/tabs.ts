import { type Extraction, extractJob } from './extract';
import { EMPTY_FIELDS } from './job';
import { collectPage } from './snapshot';
import { safeUrl } from './url';

export type PageRead = { ok: true; found: Extraction } | { ok: false; url: string };

/**
 * Reads the tab the person is looking at. Opening the popup is what gives the extension
 * access to that one tab, and only until the tab moves on to another site.
 */
export async function readCurrentPage(): Promise<PageRead> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    if (tab?.id === undefined) throw new Error('There is no tab to read.');
    const [frame] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: collectPage });
    if (!frame?.result) throw new Error('The page gave nothing back.');
    return { ok: true, found: extractJob(frame.result) };
  } catch {
    // Chrome keeps its own pages, the Web Store and PDF files closed to extensions.
    return { ok: false, url: safeUrl(tab?.url) || EMPTY_FIELDS.url };
  }
}

/** Shows the board, in the tab where it is already open if there is one. */
export async function openBoard(jobId?: string): Promise<void> {
  const url = chrome.runtime.getURL(jobId ? `board.html#job=${jobId}` : 'board.html');
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['TAB' as chrome.runtime.ContextType] });
  const open = contexts.find((context) => context.documentUrl?.startsWith(chrome.runtime.getURL('board.html')));
  if (!open) {
    await chrome.tabs.create({ url });
    return;
  }
  await chrome.tabs.update(open.tabId, { active: true, ...(jobId ? { url } : {}) });
  await chrome.windows.update(open.windowId, { focused: true });
}
