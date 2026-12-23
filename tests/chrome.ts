import { vi } from 'vitest';

type Changes = Record<string, { oldValue?: unknown; newValue?: unknown }>;
type Listener = (changes: Changes, area: string) => void;

/** A small stand-in for the parts of the extension API that JobTrail uses. Storage really stores, and copies like Chrome does. */
export function installChrome() {
  const data = new Map<string, unknown>();
  const listeners = new Set<Listener>();
  const emit = (changes: Changes) => listeners.forEach((listener) => listener(changes, 'local'));
  const event = () => {
    const handlers: ((...args: never[]) => void)[] = [];
    return { addListener: (handler: (...args: never[]) => void) => handlers.push(handler), handlers };
  };

  const fake = {
    storage: {
      local: {
        get: vi.fn(async (key: string | null) =>
          structuredClone(key === null ? Object.fromEntries(data) : data.has(key) ? { [key]: data.get(key) } : {}),
        ),
        set: vi.fn(async (items: Record<string, unknown>) => {
          const changes: Changes = {};
          for (const [key, value] of Object.entries(items)) {
            changes[key] = { oldValue: data.get(key), newValue: value };
            data.set(key, structuredClone(value));
          }
          emit(changes);
        }),
        remove: vi.fn(async (keys: string[]) => {
          const changes: Changes = {};
          for (const key of keys) if (data.delete(key)) changes[key] = {};
          emit(changes);
        }),
      },
      onChanged: {
        addListener: (listener: Listener) => listeners.add(listener),
        removeListener: (listener: Listener) => listeners.delete(listener),
      },
    },
    tabs: {
      query: vi.fn(async () => [{ id: 7, url: 'https://jobs.example/1' }] as unknown[]),
      create: vi.fn(async () => ({})),
      update: vi.fn(async () => ({})),
    },
    windows: { update: vi.fn(async () => ({})) },
    scripting: { executeScript: vi.fn(async () => [] as unknown[]) },
    runtime: {
      getURL: (path: string) => `chrome-extension://jobtrail/${path}`,
      getContexts: vi.fn(async () => [] as unknown[]),
      onInstalled: event(),
      onStartup: event(),
    },
    action: {
      setBadgeText: vi.fn(async () => {}),
      setBadgeBackgroundColor: vi.fn(async () => {}),
      setBadgeTextColor: vi.fn(async () => {}),
      setTitle: vi.fn(async () => {}),
    },
    alarms: { create: vi.fn(async () => {}), onAlarm: event() },
  };
  vi.stubGlobal('chrome', fake);

  // One queue for each name, which is what the real lock manager gives an exclusive lock.
  const queues = new Map<string, Promise<unknown>>();
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: (name: string, work: () => Promise<unknown>) => {
        const next = (queues.get(name) ?? Promise.resolve()).then(work);
        queues.set(name, next.catch(() => {}));
        return next;
      },
    },
  });
  return fake;
}

export type FakeChrome = ReturnType<typeof installChrome>;
export const fakeChrome = () => chrome as unknown as FakeChrome;
