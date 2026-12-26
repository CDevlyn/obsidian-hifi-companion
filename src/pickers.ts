// The lists that open from the lamps and from the settings page.
import { AbstractInputSuggest, App, Command, FuzzySuggestModal, prepareFuzzySearch, SuggestModal, TFile, TFolder } from 'obsidian';
import { allCommands } from './internals.ts';
import type { Listed } from './vault.ts';

/** What a lamp stands for, as a list to search and open from. */
export class ListModal extends SuggestModal<Listed> {
  private constructor(app: App, private items: Listed[], private pick: (i: Listed, e: MouseEvent | KeyboardEvent) => void) { super(app); this.limit = 200; }
  static show(app: App, title: string, items: Listed[], empty: string, pick: (i: Listed, e: MouseEvent | KeyboardEvent) => void): void {
    const m = new ListModal(app, items, pick);
    m.setPlaceholder(`${title}: ${items.length === 1 ? '1 result' : `${items.length} results`}`); m.emptyStateText = items.length ? 'Nothing matches.' : empty; m.open();
  }
  getSuggestions(query: string): Listed[] {
    if (!query.trim()) return this.items;
    const match = prepareFuzzySearch(query);
    return this.items.map((i) => ({ i, m: match(`${i.file.basename} ${i.detail}`) })).filter((x) => x.m).sort((a, b) => (b.m?.score ?? 0) - (a.m?.score ?? 0)).map((x) => x.i);
  }
  renderSuggestion(i: Listed, el: HTMLElement): void { el.createDiv({ text: i.file.basename }); if (i.detail) el.createEl('small', { cls: 'hfc-list-detail', text: i.detail }); }
  onChooseSuggestion(i: Listed, e: MouseEvent | KeyboardEvent): void { this.pick(i, e); }
}

export class CommandModal extends FuzzySuggestModal<Command> {
  constructor(app: App, private pick: (c: Command) => void) { super(app); this.setPlaceholder('Search for a command'); }
  getItems(): Command[] { return allCommands(this.app).sort((a, b) => a.name.localeCompare(b.name)); }
  getItemText(c: Command): string { return c.name; }
  onChooseItem(c: Command): void { this.pick(c); }
}

/** Suggests folders or notes while the person types in a settings field. */
export class PathSuggest extends AbstractInputSuggest<TFolder | TFile> {
  constructor(app: App, private input: HTMLInputElement, private kind: 'folder' | 'note', private pick: (path: string) => void) { super(app, input); }
  protected getSuggestions(query: string): (TFolder | TFile)[] {
    const q = query.toLowerCase(), all = this.kind === 'folder' ? this.app.vault.getAllFolders() : this.app.vault.getMarkdownFiles();
    return all.filter((f) => f.path.toLowerCase().includes(q)).sort((a, b) => a.path.length - b.path.length);
  }
  renderSuggestion(f: TFolder | TFile, el: HTMLElement): void { el.setText(f.path); }
  override selectSuggestion(f: TFolder | TFile): void { this.input.value = f.path; this.pick(f.path); this.close(); }
}
