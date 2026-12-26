// Words written, notes edited and tasks finished, day by day. Obsidian keeps no such record, so these start on the day the plugin is installed.
// Each device keeps its own numbers under its own key, so two computers that sync the vault don't overwrite each other.

export interface Day { words: number; edits: number; tasks: number }
/** Per note: [words at the start of the day, words now, finished tasks at the start, finished tasks now, edited (1) or not (0)] */
type Entry = [number, number, number, number, 0 | 1];
export interface CountData {
  days: Record<string, Record<string, Day>>;
  today: Record<string, { date: string; notes: Record<string, Entry> }>;
}

export const dayKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const KEEP_DAYS = 400;

const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;
const EAST_ASIAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
const WORD = /[\p{L}\p{N}]+(?:['’\-_.][\p{L}\p{N}]+)*/gu;
export function countWords(text: string): number {
  const body = text.replace(FRONTMATTER, '');
  const single = body.match(EAST_ASIAN)?.length ?? 0;
  return single + ((single ? body.replace(EAST_ASIAN, ' ') : body).match(WORD)?.length ?? 0);
}
export const countDone = (text: string): number => text.match(/^[ \t>]*(?:[-*+]|\d+[.)])[ \t]+\[[xX]\](?=\s)/gm)?.length ?? 0;

export class Counts {
  private notes = new Map<string, Entry>();
  private day: string;

  constructor(private data: CountData, private device: string, private now: () => Date = () => new Date()) {
    this.day = dayKey(now());
    const saved = data.today[device];
    if (saved?.date === this.day) for (const [p, e] of Object.entries(saved.notes)) this.notes.set(p, [...e] as Entry);
  }

  has(path: string): boolean { this.roll(); return this.notes.has(path); }

  /** The note as it stands before today's first change. */
  start(path: string, text: string): void {
    this.roll();
    if (this.notes.has(path)) return;
    const w = countWords(text), t = countDone(text);
    this.notes.set(path, [w, w, t, t, 0]);
  }

  /** The person changed the note in the editor. */
  typed(path: string, text: string): void {
    this.roll();
    const e = this.notes.get(path);
    if (!e) return this.start(path, text);
    e[1] = countWords(text); e[3] = countDone(text); e[4] = 1;
    this.store();
  }

  /** The file changed some other way: a sync, another plugin, or a box ticked in reading view. Only finished tasks count. */
  changed(path: string, text: string): void {
    this.roll();
    const e = this.notes.get(path);
    if (!e) return;
    const w = countWords(text), t = countDone(text);
    e[0] += w - e[1]; e[1] = w;
    if (t !== e[3]) { e[3] = t; this.store(); }
  }

  rename(from: string, to: string): void {
    const e = this.notes.get(from);
    if (e) { this.notes.delete(from); this.notes.set(to, e); this.store(); }
  }

  /** All devices together. A day before counting began is null. */
  on(key: string): Day | null {
    this.roll();
    const found = Object.values(this.data.days).map((d) => d[key]).filter((d): d is Day => !!d);
    if (!found.length) return key === this.day || Object.values(this.data.days).some((d) => Object.keys(d).some((k) => k < key)) ? { words: 0, edits: 0, tasks: 0 } : null;
    return found.reduce((a, b) => ({ words: a.words + b.words, edits: a.edits + b.edits, tasks: a.tasks + b.tasks }), { words: 0, edits: 0, tasks: 0 });
  }

  /** Another computer's numbers arrived with a sync. Its days replace what we had for it, and ours stay ours. */
  merge(incoming: CountData): void {
    for (const [device, days] of Object.entries(incoming.days)) if (device !== this.device) this.data.days[device] = days;
    for (const [device, today] of Object.entries(incoming.today)) if (device !== this.device) this.data.today[device] = today;
  }

  /** At midnight, what a note holds now becomes its starting point. */
  private roll(): void {
    const today = dayKey(this.now());
    if (today === this.day) return;
    this.day = today;
    for (const e of this.notes.values()) { e[0] = e[1]; e[2] = e[3]; e[4] = 0; }
    this.store();
  }

  private store(): void {
    const total: Day = { words: 0, edits: 0, tasks: 0 }, kept: Record<string, Entry> = {};
    for (const [p, e] of this.notes) {
      total.words += Math.max(0, e[1] - e[0]); total.tasks += Math.max(0, e[3] - e[2]); total.edits += e[4];
      if (e[4] || e[3] !== e[2]) kept[p] = e;
    }
    const mine = (this.data.days[this.device] ??= {});
    mine[this.day] = total;
    const keys = Object.keys(mine).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete mine[k];
    this.data.today[this.device] = { date: this.day, notes: kept };
  }
}
