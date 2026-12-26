// The few parts of Obsidian used here that its plugin documentation doesn't cover. Each one is looked up when needed and may be missing.
import { App, Command } from 'obsidian';

interface Undocumented {
  commands?: { commands?: Record<string, Command>; executeCommandById?(id: string, event?: Event): boolean };
  hotkeyManager?: { printHotkeyForCommand?(id: string): string };
  metadataCache: { isUserIgnored?(path: string): boolean };
  setting?: { open?(): void; openTabById?(id: string): void };
}
const inside = (app: App): Undocumented => app as unknown as Undocumented;

export const allCommands = (app: App): Command[] => Object.values(inside(app).commands?.commands ?? {});
export const findCommand = (app: App, id: string): Command | undefined => inside(app).commands?.commands?.[id];
export const runCommand = (app: App, id: string, event?: Event): boolean => inside(app).commands?.executeCommandById?.(id, event) ?? false;
export const hotkeyFor = (app: App, id: string): string => inside(app).hotkeyManager?.printHotkeyForCommand?.(id) ?? '';
/** True for files the person listed under Excluded files. */
export const isExcluded = (app: App, path: string): boolean => inside(app).metadataCache.isUserIgnored?.(path) ?? false;
export const openSettings = (app: App, tab: string): void => { const s = inside(app).setting; s?.open?.(); s?.openTabById?.(tab); };
