import { debounce, MarkdownView, Notice, Plugin, TFile, WorkspaceLeaf } from 'obsidian';
import { CountData, Counts } from './counts.ts';
import { DailyState, watchDaily } from './daily.ts';
import { defaults, Options, withDefaults } from './options.ts';
import { settingsTab } from './internals.ts';
import { Lamp } from './lamp.ts';
import { Screen } from './screen.ts';
import { CompanionSettings } from './settings.ts';
import { VaultReader } from './vault.ts';

interface Data { options: Options; counts: CountData; daily: DailyState }
const DEVICE = 'hifi-companion-device', STYLE_SETTINGS = 'obsidian-style-settings';

export default class HiFiCompanion extends Plugin {
  options!: Options;
  data!: Data;
  counts!: Counts;
  vault!: VaultReader;
  private screens = new Map<WorkspaceLeaf, Screen>();
  private typedAt = new Map<string, number>();
  private device = '';
  private lamp!: Lamp;
  private tab!: CompanionSettings;

  get dailyPath(): string { const p = this.options.dailyNote.trim().replace(/^\/+/, ''); return !p || /\.md$/i.test(p) ? p : `${p}.md`; }

  private refreshSoon = debounce(() => { this.vault.forget(); for (const s of this.screens.values()) s.refresh(); }, 1200, true);
  private saveSoon = debounce(() => void this.save(), 4000, true);

  override async onload(): Promise<void> {
    this.data = this.read(await this.loadData());
    this.options = this.data.options;
    const id = this.app.loadLocalStorage(DEVICE) as unknown;
    this.device = typeof id === 'string' && id ? id : Math.random().toString(36).slice(2, 10);
    if (id !== this.device) this.app.saveLocalStorage(DEVICE, this.device);
    this.counts = new Counts(this.data.counts, this.device);
    this.vault = new VaultReader(this.app);
    this.addSettingTab(this.tab = new CompanionSettings(this.app, this));
    this.lamp = new Lamp(() => this.options.followClock, () => { if (settingsTab(this.app) === STYLE_SETTINGS || this.app.workspace.getLeavesOfType('style-settings').length) this.tab.showClock(); });
    this.register(() => this.lamp.stop());
    this.addCommand({ id: 'clear-daily', name: 'Mark the daily note as cleared today', checkCallback: (checking) => { if (!this.app.vault.getFileByPath(this.dailyPath)) return false; if (!checking) this.clearDaily(); return true; } });
    this.app.workspace.onLayoutReady(() => this.start());
  }

  /** Turned on by hand, perhaps because the theme asked for it: then the switch for the clock is the next step. */
  override onUserEnable(): void { if (this.lamp.wanted && !this.options.followClock) this.tab.showClock(); }

  private start(): void {
    const { workspace, vault, metadataCache } = this.app;
    void this.vault.readConfig().then((c) => { if (c) this.redraw(); });
    void this.checkDaily();
    this.place();
    workspace.iterateAllLeaves((l) => { if (l.view instanceof MarkdownView && l.view.file) void this.begin(l.view.file); });

    this.registerEvent(workspace.on('layout-change', () => this.place()));
    this.registerEvent(workspace.on('active-leaf-change', (l) => { this.place(); if (l && this.screens.has(l)) this.config(); }));
    this.registerEvent(workspace.on('file-open', (f) => { if (f) void this.begin(f); this.refreshSoon(); }));
    this.registerEvent(workspace.on('css-change', () => { for (const s of this.screens.values()) s.draw(); }));
    this.registerEvent(workspace.on('quit', (tasks) => tasks.add(() => this.save())));
    this.registerEvent(workspace.on('editor-change', (editor, info) => {
      const f = info.file;
      if (!f || f.extension !== 'md') return;
      const { path } = f;
      this.typedAt.set(path, Date.now());
      // the first change of the day: what is on disk is still the note from before it
      void this.begin(f).then(() => this.countSoon(path, () => (info.file?.path === path ? editor.getValue() : null)));
    }));

    this.registerEvent(vault.on('create', (f) => { if (f instanceof TFile && f.path === this.dailyPath) { Object.assign(this.data.daily, { path: f.path, since: Date.now(), peak: 0 }); this.saveSoon(); } this.refreshSoon(); }));
    this.registerEvent(vault.on('delete', () => this.refreshSoon()));
    this.registerEvent(vault.on('rename', (f, from) => { if (f instanceof TFile) { this.counts.rename(from, f.path); if (this.data.daily.path === from && this.dailyPath === from) this.options.dailyNote = this.data.daily.path = f.path; this.saveSoon(); } this.refreshSoon(); }));
    this.registerEvent(vault.on('modify', (f) => { if (f instanceof TFile && f.extension === 'md') void this.modified(f); this.refreshSoon(); }));
    this.registerEvent(metadataCache.on('changed', () => this.refreshSoon()));
    this.registerEvent(metadataCache.on('resolved', () => this.refreshSoon()));

    let day = new Date().toDateString();
    this.registerInterval(window.setInterval(() => {
      const now = new Date().toDateString();
      this.place(); this.lamp.set();
      if (now !== day) { day = now; this.redraw(); } else for (const s of this.screens.values()) s.tick();
    }, 3000));
    this.registerDomEvent(window, 'focus', () => { this.lamp.set(); if (this.screens.size) this.config(); });
  }

  override onunload(): void { for (const s of this.screens.values()) s.destroy(); this.screens.clear(); void this.save(); }

  /** Puts a screen on each new tab, and forgets the ones whose tab moved on to a note. */
  private place(): void {
    const now = new Map<WorkspaceLeaf, HTMLElement>();
    for (const leaf of this.app.workspace.getLeavesOfType('empty')) { const host = leaf.view.containerEl.querySelector<HTMLElement>('.empty-state'); if (host) now.set(leaf, host); }
    for (const [leaf, s] of this.screens) if (!now.has(leaf) || !now.get(leaf)?.contains(s.root)) { s.destroy(); this.screens.delete(leaf); }
    for (const [leaf, host] of now) if (!this.screens.has(leaf)) {
      this.vault.reshuffle();
      this.screens.set(leaf, new Screen(this, leaf, host));
      this.config();
    }
  }
  private config = debounce(() => void this.vault.readConfig().then((c) => { if (c) this.redraw(); }), 200, true);
  private redraw(): void { this.vault.forget(); for (const s of this.screens.values()) s.draw(); }

  /* ---------- counting ---------- */
  private starting = new Map<string, Promise<void>>();
  private async begin(f: TFile): Promise<void> {
    if (f.extension !== 'md' || this.counts.has(f.path)) return;
    const running = this.starting.get(f.path);
    if (running) return running;
    const p = this.app.vault.cachedRead(f).then((t) => this.counts.start(f.path, t), () => undefined).finally(() => this.starting.delete(f.path));
    this.starting.set(f.path, p);
    return p;
  }
  private waiting = new Map<string, number>();
  private countSoon(path: string, text: () => string | null): void {
    window.clearTimeout(this.waiting.get(path));
    this.waiting.set(path, window.setTimeout(() => { this.waiting.delete(path); void this.count(path, text()); }, 700));
  }
  /** With no text, the editor has moved on to another note, so the saved file is read instead. */
  private async count(path: string, text: string | null): Promise<void> {
    const f = text === null ? this.app.vault.getFileByPath(path) : null;
    if (f) text = await this.app.vault.cachedRead(f);
    if (text === null) return;
    this.counts.typed(path, text); this.saveSoon(); this.refreshSoon();
  }
  private async modified(f: TFile): Promise<void> {
    const mine = Date.now() - (this.typedAt.get(f.path) ?? 0) < 5000, daily = f.path === this.dailyPath;
    if ((mine || !this.counts.has(f.path)) && !daily) return;
    const text = await this.app.vault.cachedRead(f);
    if (!mine) this.counts.changed(f.path, text);
    if (daily) this.watch(f, text);
    this.saveSoon();
  }

  /* ---------- the running daily note ---------- */
  private watch(f: TFile, text: string): void { if (watchDaily(this.data.daily, f.path, text, f.stat.ctime, Date.now())) { this.saveSoon(); this.refreshSoon(); } }
  private async checkDaily(): Promise<void> { const f = this.app.vault.getFileByPath(this.dailyPath); if (f) this.watch(f, await this.app.vault.cachedRead(f)); }
  clearDaily(): void {
    const f = this.app.vault.getFileByPath(this.dailyPath);
    if (!f) return;
    Object.assign(this.data.daily, { path: f.path, since: Date.now(), peak: 0 });
    new Notice(`${f.basename} counts from today.`);
    this.saveSoon(); this.redraw();
  }

  /* ---------- saving ---------- */
  private read(raw: unknown): Data {
    const d = (raw && typeof raw === 'object' ? raw : {}) as Partial<Data>;
    return { options: withDefaults(defaults(), d.options), counts: { days: d.counts?.days ?? {}, today: d.counts?.today ?? {} }, daily: { path: '', since: 0, peak: 0, ...d.daily } };
  }
  optionsChanged(): void { this.data.options = this.options; this.lamp.set(); void this.checkDaily(); this.saveSoon(); this.redraw(); }
  async save(): Promise<void> { this.data.options = this.options; await this.saveData(this.data); }

  /** Another computer saved this plugin's data and a sync brought it here. */
  override async onExternalSettingsChange(): Promise<void> {
    const d = this.read(await this.loadData());
    this.options = this.data.options = d.options;
    if (d.daily.path === this.data.daily.path ? d.daily.since >= this.data.daily.since : !!d.daily.path) this.data.daily = d.daily;
    this.counts.merge(d.counts);
    this.lamp.set();
    this.redraw();
  }
}
