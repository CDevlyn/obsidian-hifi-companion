// Everything the instruments read from the vault. Answers are kept until something in the vault changes.
import { App, getAllTags, moment, normalizePath, TFile, TFolder } from 'obsidian';
import { dayKey } from './counts.ts';
import { isExcluded } from './internals.ts';
import type { LampOptions, ListOptions } from './options.ts';

export interface Entry { name: string; path: string; subpath?: string }
export interface Listed { file: TFile; detail: string; line?: number }

const DAY = 864e5;
export const midnight = (t: number): number => new Date(t).setHours(0, 0, 0, 0);
export const daysBetween = (from: number, to: number): number => Math.max(0, Math.round((midnight(to) - midnight(from)) / DAY));
export const cleanTag = (t: string): string => t.trim().replace(/^#+/, '').replace(/\/+$/, '').toLowerCase();
const lastPart = (path: string): string => path.split('/').filter(Boolean).pop() ?? path;

export class VaultReader {
  private kept = new Map<string, unknown>();
  bookmarks: Entry[] = [];
  private dailyNotes = { format: 'YYYY-MM-DD', folder: '' };
  /** Picks the random note. A new one each time a new tab opens. */
  private seed = Math.random();

  constructor(private app: App) {}

  forget(): void { this.kept.clear(); }
  private keep<T>(key: string, make: () => T): T {
    if (!this.kept.has(key)) this.kept.set(key, make());
    return this.kept.get(key) as T;
  }

  /** Bookmarks and the Daily notes format live in Obsidian's own settings files. Returns true when either changed. */
  async readConfig(): Promise<boolean> {
    const read = async (name: string): Promise<unknown> => {
      const path = normalizePath(`${this.app.vault.configDir}/${name}.json`);
      try { return (await this.app.vault.adapter.exists(path)) ? JSON.parse(await this.app.vault.adapter.read(path)) : null; } catch { return null; }
    };
    const marks = (await read('bookmarks')) as { items?: unknown[] } | null, daily = (await read('daily-notes')) as { format?: string; folder?: string } | null;
    const flat: Entry[] = [];
    const walk = (items: unknown[]): void => { for (const raw of items) {
      const i = raw as { type?: string; path?: string; title?: string; subpath?: string; items?: unknown[] };
      if (i.type === 'group' && Array.isArray(i.items)) walk(i.items);
      else if (i.type === 'file' && i.path) flat.push({ name: i.title || lastPart(i.path).replace(/\.(md|canvas|base)$/, ''), path: i.path, subpath: i.subpath });
    } };
    if (Array.isArray(marks?.items)) walk(marks.items);
    const next = { format: daily?.format || 'YYYY-MM-DD', folder: daily?.folder ?? '' };
    const changed = JSON.stringify([flat, next]) !== JSON.stringify([this.bookmarks, this.dailyNotes]);
    this.bookmarks = flat; this.dailyNotes = next;
    return changed;
  }

  /** Every note, without the ones under Obsidian's Excluded files. */
  notes(): TFile[] { return this.keep('notes', () => this.app.vault.getMarkdownFiles().filter((f) => !isExcluded(this.app, f.path))); }

  inFolder(folder: string): TFile[] {
    const path = normalizePath(folder || '/');
    return this.keep(`folder:${path}`, () => {
      const root = path === '/' ? this.app.vault.getRoot() : this.app.vault.getFolderByPath(path), out: TFile[] = [];
      const walk = (f: TFolder): void => { for (const c of f.children) { if (c instanceof TFolder) walk(c); else if (c instanceof TFile && ['md', 'canvas', 'base'].includes(c.extension)) out.push(c); } };
      if (root) walk(root);
      return out.sort((a, b) => b.stat.mtime - a.stat.mtime);
    });
  }
  hasFolder(folder: string): boolean { return !!folder && !!this.app.vault.getFolderByPath(normalizePath(folder)); }

  tagged(tag: string): TFile[] {
    const t = cleanTag(tag);
    return this.keep(`tag:${t}`, () => !t ? [] : this.notes().filter((f) => {
      const cache = this.app.metadataCache.getFileCache(f), tags = (cache && getAllTags(cache)) || [];
      return tags.some((x) => { const y = cleanTag(x); return y === t || y.startsWith(t + '/'); });
    }).sort((a, b) => b.stat.mtime - a.stat.mtime));
  }

  /** The names on one half of the main dial. */
  names(o: ListOptions, max: number): { title: string; items: Entry[] } | null {
    const of = (files: TFile[]): Entry[] => files.slice(0, max).map((f) => ({ name: f.basename, path: f.path }));
    switch (o.show) {
      case 'none': return null;
      case 'recent': return { title: 'Recent', items: of(this.app.workspace.getLastOpenFiles().map((p) => this.app.vault.getFileByPath(p)).filter((f): f is TFile => !!f && ['md', 'canvas', 'base', 'pdf'].includes(f.extension))) };
      case 'bookmarks': return { title: 'Bookmarks', items: this.bookmarks.filter((b) => this.app.vault.getFileByPath(b.path)).slice(0, max) };
      case 'folder': return { title: lastPart(o.folder) || 'Folder', items: this.hasFolder(o.folder) ? of(this.inFolder(o.folder)) : [] };
      case 'tag': return { title: cleanTag(o.tag) ? `#${cleanTag(o.tag)}` : 'Tag', items: of(this.tagged(o.tag)) };
    }
  }

  openTasks(): { total: number; list: Listed[] } {
    return this.keep('tasks', () => {
      let total = 0; const list: Listed[] = [];
      for (const file of this.notes()) {
        const open = this.app.metadataCache.getFileCache(file)?.listItems?.filter((i) => i.task === ' ');
        if (open?.length) { total += open.length; list.push({ file, detail: `${open.length} open`, line: open[0].position.start.line }); }
      }
      return { total, list: list.sort((a, b) => b.file.stat.mtime - a.file.stat.mtime) };
    });
  }

  /** Notes that no other note links to. */
  unlinked(): Listed[] {
    return this.keep('unlinked', () => {
      const linked = new Set<string>();
      for (const [from, to] of Object.entries(this.app.metadataCache.resolvedLinks)) for (const path in to) if (path !== from) linked.add(path);
      return this.notes().filter((f) => !linked.has(f.path)).sort((a, b) => b.stat.mtime - a.stat.mtime).map((file) => ({ file, detail: file.parent?.path ?? '' }));
    });
  }

  /** Links to notes that don't exist, one line for each. */
  broken(): Listed[] {
    return this.keep('broken', () => this.notes().flatMap((file) => Object.keys(this.app.metadataCache.unresolvedLinks[file.path] ?? {}).map((to) => {
      const cache = this.app.metadataCache.getFileCache(file), at = cache?.links?.find((l) => l.link.split('#')[0] === to) ?? cache?.embeds?.find((l) => l.link.split('#')[0] === to);
      return { file, detail: `links to ${to}`, line: at?.position.start.line };
    })));
  }

  lamp(o: LampOptions): { label: string; count: number; list: Listed[]; color: string } {
    const files = (l: TFile[]): Listed[] => l.map((file) => ({ file, detail: file.parent?.path ?? '' }));
    switch (o.show) {
      case 'tasks': { const t = this.openTasks(); return { label: 'Open tasks', count: t.total, list: t.list, color: 'fm' }; }
      case 'unlinked': { const l = this.unlinked(); return { label: 'Unlinked notes', count: l.length, list: l, color: 'am' }; }
      case 'broken': { const l = this.broken(); return { label: 'Broken links', count: l.length, list: l, color: 'red' }; }
      case 'folder': { const l = this.hasFolder(o.folder) ? files(this.inFolder(o.folder)) : []; return { label: o.folder ? `In ${lastPart(o.folder)}` : 'No folder set', count: l.length, list: l, color: 'fm' }; }
      case 'tag': { const l = files(this.tagged(o.tag)), t = cleanTag(o.tag); return { label: t ? `#${t}` : 'No tag set', count: l.length, list: l, color: 'am' }; }
    }
  }

  /** How many notes were created on each day. */
  created(): Map<string, number> {
    return this.keep('created', () => { const m = new Map<string, number>(); for (const f of this.notes()) { const k = dayKey(new Date(f.stat.ctime)); m.set(k, (m.get(k) ?? 0) + 1); } return m; });
  }

  dailyNotePath(d: Date): string { const { folder, format } = this.dailyNotes; return normalizePath(`${folder ? folder + '/' : ''}${(moment as unknown as (d: Date) => { format(f: string): string })(d).format(format)}.md`); }
  hasDailyNote(d: Date): boolean { return !!this.app.vault.getFileByPath(this.dailyNotePath(d)); }

  /** A note left alone for at least two months, a different one each day. With none that old, the oldest. */
  oldNote(now: Date): TFile | null {
    return this.keep(`old:${dayKey(now)}`, () => {
      const all = [...this.notes()].filter((f) => f.stat.size > 0).sort((a, b) => a.stat.mtime - b.stat.mtime), old = all.filter((f) => now.getTime() - f.stat.mtime > 60 * DAY);
      if (!old.length) return all[0] ?? null;
      const n = [...dayKey(now)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
      return old[n % old.length];
    });
  }
  reshuffle(): void { this.seed = Math.random(); }
  randomNote(): TFile | null { const n = this.notes(); return n[Math.floor(this.seed * n.length)] ?? null; }
}
