// What the settings hold, and how each part starts out.
export type ListKind = 'recent' | 'bookmarks' | 'folder' | 'tag' | 'none';
export type DialKind = 'daily' | 'folder' | 'tasks' | 'date' | 'month';
export type MeterKind = 'words' | 'edits' | 'tasks';
export type FaderKind = 'words' | 'edits' | 'created';
export type LampKind = 'tasks' | 'unlinked' | 'broken' | 'folder' | 'tag';
export type NoteKind = 'old' | 'random' | 'pinned';

export interface ListOptions { show: ListKind; folder: string; tag: string }
export interface DialOptions { on: boolean; show: DialKind; dailyLimit: number; tasksLimit: number; folder: string; date: string; dateName: string }
export interface LampOptions { show: LampKind; folder: string; tag: string }

export interface Options {
  followClock: boolean;
  layout: 'wings' | 'pair';
  surface: 'page' | 'glass' | 'panel' | 'trim' | 'metal';
  clock: '12' | '24' | 'off';
  up: ListOptions;
  down: ListOptions;
  dailyNote: string;
  first: DialOptions;
  second: DialOptions;
  meter: { on: boolean; show: MeterKind; goals: Record<MeterKind, number> };
  faders: { on: boolean; show: FaderKind };
  lamps: { on: boolean; left: LampOptions; middle: LampOptions; right: LampOptions };
  note: { on: boolean; show: NoteKind; path: string };
  switches: { on: boolean; commands: string[] };
}

const list = (show: ListKind): ListOptions => ({ show, folder: 'Projects', tag: '' });
const dial = (show: DialKind): DialOptions => ({ on: true, show, dailyLimit: 7, tasksLimit: 20, folder: 'Projects', date: '', dateName: '' });
const lamp = (show: LampKind): LampOptions => ({ show, folder: '', tag: '' });

export const defaults = (): Options => ({
  followClock: false,
  layout: 'wings', surface: 'page', clock: '12',
  up: list('recent'), down: list('bookmarks'),
  dailyNote: 'Daily.md',
  first: dial('daily'), second: dial('folder'),
  meter: { on: true, show: 'words', goals: { words: 1000, edits: 10, tasks: 5 } },
  faders: { on: true, show: 'words' },
  lamps: { on: true, left: lamp('tasks'), middle: lamp('unlinked'), right: lamp('broken') },
  note: { on: true, show: 'old', path: '' },
  switches: { on: true, commands: ['file-explorer:new-file', 'bases:new-file', 'canvas:new-file', 'switcher:open'] },
});

/** Lays saved values over the defaults, so a setting added in a later version starts at its default. */
export function withDefaults<T>(base: T, saved: unknown): T {
  if (Array.isArray(base)) return (Array.isArray(saved) ? base.map((b: unknown, i): unknown => { const from: unknown = saved[i]; return typeof from === typeof b ? from : b; }) : base) as T;
  if (base && typeof base === 'object') {
    const from = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(base).map(([k, v]) => [k, withDefaults(v, from[k])])) as T;
  }
  return (typeof saved === typeof base ? saved : base) as T;
}
