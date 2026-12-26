// How long the running daily note has been going. It starts over when the note is made anew, when most of its text goes, or when the person says so.
// The file's own creation time is only trusted once: some sync tools replace the file, which would restart the count for no reason.
import { countWords } from './counts.ts';

export interface DailyState { path: string; since: number; peak: number }
const WORTH_CLEARING = 40;

/** Call with the note's text whenever it changes. Returns true when the state changed. `peak` is the most words it has held since it was last cleared. */
export function watchDaily(s: DailyState, path: string, text: string, created: number, now: number): boolean {
  const words = countWords(text);
  if (s.path !== path || !s.since) { Object.assign(s, { path, since: created || now, peak: words }); return true; }
  if (s.peak >= WORTH_CLEARING && words < s.peak * .4) { s.since = now; s.peak = words; return true; }
  if (words > s.peak) { s.peak = words; return true; }
  return false;
}
