// The settings page. A part's extra fields appear only when what it shows needs them.
import { App, PluginSettingTab, Setting, SettingGroup } from 'obsidian';
import type HiFiCompanion from './main.ts';
import { defaults, DialKind, DialOptions, LampKind, LampOptions, ListKind, ListOptions } from './options.ts';
import { findCommand, openSettings } from './internals.ts';
import { CommandModal, PathSuggest } from './pickers.ts';

const LISTS: Record<ListKind, string> = { recent: 'Recent notes', bookmarks: 'Bookmarks', folder: 'Notes in a folder', tag: 'Notes with a tag', none: 'Nothing' };
const DIALS: Record<DialKind, string> = { daily: 'Daily note age', folder: 'Folder, by last edit', tasks: 'Open tasks', date: 'Countdown to a date', month: 'Daily notes this month' };
const LAMPS: Record<LampKind, string> = { tasks: 'Open tasks', unlinked: 'Unlinked notes', broken: 'Broken links', folder: 'Notes in a folder', tag: 'Notes with a tag' };

export class CompanionSettings extends PluginSettingTab {
  constructor(app: App, private plugin: HiFiCompanion) { super(app, plugin); }

  private picked = false;
  /** Opens this page at the switch for the clock and lights it up, until it is turned on or the page is left. */
  showClock(): void {
    window.setTimeout(() => {
      this.picked = true;
      openSettings(this.app, this.plugin.manifest.id);
      const row = this.containerEl.querySelector<HTMLElement>('.hfc-picked');
      row?.scrollIntoView({ block: 'center' });
      row?.querySelector<HTMLElement>('.checkbox-container')?.focus({ preventScroll: true });
    }, 0);
  }

  /** Saves and redraws open new tabs. With `again`, this page is drawn again too, because other fields depend on the choice. */
  private changed(again = false): void {
    this.plugin.optionsChanged();
    if (!again) return;
    const top = this.containerEl.scrollTop, focus = this.containerEl.doc.activeElement?.closest('[data-hfc]')?.getAttribute('data-hfc');
    this.display();
    this.containerEl.scrollTop = top;
    if (focus) this.containerEl.querySelector<HTMLElement>(`[data-hfc="${focus}"] :is(select, .checkbox-container, input)`)?.focus();
  }

  private group(title: string): (name: string, desc?: string, sub?: boolean) => Setting {
    const g = new SettingGroup(this.containerEl);
    if (title) g.setHeading(title);
    return (name, desc = '', sub = false) => {
      let made!: Setting;
      g.addSetting((s) => { made = s.setName(name).setDesc(desc); if (sub) s.settingEl.addClass('hfc-sub'); s.settingEl.dataset.hfc = `${title}/${name}`; });
      return made;
    };
  }
  private choose<K extends string>(s: Setting, list: Record<K, string>, value: K, set: (v: K) => void, again = true): Setting {
    return s.addDropdown((d) => d.addOptions(list).setValue(value).onChange((v) => { set(v as K); this.changed(again); }));
  }
  private toggle(s: Setting, value: boolean, set: (v: boolean) => void): Setting { return s.addToggle((t) => t.setValue(value).onChange((v) => { set(v); this.changed(true); })); }
  private number(s: Setting, value: number, fallback: number, set: (v: number) => void): Setting {
    return s.addText((t) => { t.inputEl.type = 'number'; t.inputEl.min = '1'; t.inputEl.addClass('hfc-number'); t.setPlaceholder(String(fallback)).setValue(String(value)).onChange((v) => { const n = Math.round(Number(v)); set(n >= 1 && n <= 999999 ? n : fallback); this.changed(); }); });
  }
  private path(s: Setting, kind: 'folder' | 'note', value: string, set: (v: string) => void): Setting {
    return s.addText((t) => { const save = (v: string): void => { set(v.trim()); this.changed(); }; t.setPlaceholder(kind === 'folder' ? 'Projects' : 'Daily.md').setValue(value).onChange(save); new PathSuggest(this.app, t.inputEl, kind, save); });
  }
  private tag(s: Setting, value: string, set: (v: string) => void): Setting { return s.addText((t) => t.setPlaceholder('review').setValue(value).onChange((v) => { set(v); this.changed(); })); }

  /** The folder or tag field that a list or a lamp may need. */
  private source(row: (name: string, desc?: string, sub?: boolean) => Setting, o: ListOptions | LampOptions, name: string): void {
    if (o.show === 'folder') this.path(row(`${name} folder`, 'Folders inside it count too.', true), 'folder', o.folder, (v) => { o.folder = v; });
    if (o.show === 'tag') this.tag(row(`${name} tag`, 'Tags under it count too.', true), o.tag, (v) => { o.tag = v; });
  }

  private dial(row: (name: string, desc?: string, sub?: boolean) => Setting, o: DialOptions, name: string, where: string): void {
    const s = this.choose(row(name, where), DIALS, o.show, (v) => { o.show = v; });
    this.toggle(s, o.on, (v) => { o.on = v; });
    if (!o.on) return;
    if (o.show === 'daily') this.number(row(`${name} turns red after`, 'Days.', true), o.dailyLimit, 7, (v) => { o.dailyLimit = v; });
    if (o.show === 'tasks') this.number(row(`${name} turns red after`, 'Open tasks.', true), o.tasksLimit, 20, (v) => { o.tasksLimit = v; });
    if (o.show === 'folder') this.path(row(`${name} folder`, 'One light for each note edited in the last 30 days.', true), 'folder', o.folder, (v) => { o.folder = v; });
    if (o.show === 'date') {
      row(`${name} date`, 'Red in the last seven days.', true).addText((t) => { t.inputEl.type = 'date'; t.setValue(o.date).onChange((v) => { o.date = v; this.changed(); }); });
      row(`${name} label`, 'What the date is for.', true).addText((t) => t.setPlaceholder('Countdown').setValue(o.dateName).onChange((v) => { o.dateName = v; this.changed(); }));
    }
  }

  override display(): void {
    const { containerEl, plugin } = this, o = plugin.options;
    containerEl.empty();
    containerEl.addClass('hfc-settings');

    let row = this.group('Dial lamp');
    const body = window.document.body, elsewhere = body.hasClass('hf-lit-off') ? 'Always off' : body.hasClass('hf-lit-on') ? 'Always on' : '';
    const clock = row('Follow system clock', `The dials light up at 7 PM and go dark at 7 AM.${elsewhere ? ` To use this, also set Dial lamp to Follow system clock in Style Settings. It is set to ${elsewhere} there now.` : ''}`);
    this.toggle(clock, o.followClock, (v) => { o.followClock = v; this.picked = false; });
    clock.settingEl.toggleClass('hfc-picked', this.picked && !o.followClock);

    row = this.group('Layout');
    this.choose(row('Arrangement', 'Wings puts the parts left and right of the dial. Pair puts them in a second unit.'), { wings: 'Wings', pair: 'Pair' }, o.layout, (v) => { o.layout = v; }, false);
    this.choose(row('Surface', 'What the instruments sit on.'), { page: 'Page', glass: 'Glass', panel: 'Black panel', trim: 'Metal trim', metal: 'Brushed metal' }, o.surface, (v) => { o.surface = v; }, false);

    row = this.group('Main dial');
    this.choose(row('Clock', 'In the middle until you turn the dial.'), { '12': '12-hour', '24': '24-hour', off: 'Off' }, o.clock, (v) => { o.clock = v; }, false);
    this.choose(row('Upper names', 'In the dial\'s first color.'), LISTS, o.up.show, (v) => { o.up.show = v; });
    this.source(row, o.up, 'Upper');
    this.choose(row('Lower names', 'In the dial\'s second color.'), LISTS, o.down.show, (v) => { o.down.show = v; });
    this.source(row, o.down, 'Lower');

    row = this.group('Small dials');
    this.dial(row, o.first, 'First dial', 'On the left.');
    this.dial(row, o.second, 'Second dial', 'On the right.');
    if ([o.first, o.second].some((d) => d.on && d.show === 'daily')) {
      this.path(row('Daily note', 'The one note you keep adding to and clear from time to time. Its count starts over when you make the note anew, when most of its text is gone, or when you right-click the dial.'), 'note', o.dailyNote, (v) => { o.dailyNote = v; });
    }

    row = this.group('Meter and faders');
    this.toggle(this.choose(row('Meter', 'Words, edits and finished tasks count from the day you installed the plugin.'), { words: 'Words today', edits: 'Notes edited today', tasks: 'Tasks finished today' }, o.meter.show, (v) => { o.meter.show = v; }), o.meter.on, (v) => { o.meter.on = v; });
    if (o.meter.on) this.number(row('Goal', 'The red lamp lights when you reach it.', true), o.meter.goals[o.meter.show], defaults().meter.goals[o.meter.show], (v) => { o.meter.goals[o.meter.show] = v; });
    this.toggle(this.choose(row('Faders', 'The last seven days.'), { words: 'Words per day', edits: 'Notes edited per day', created: 'Notes created per day' }, o.faders.show, (v) => { o.faders.show = v; }, false), o.faders.on, (v) => { o.faders.on = v; });

    row = this.group('Lamps');
    this.toggle(row('Show the lamps', 'A lamp goes out at zero. Press one to see its list.'), o.lamps.on, (v) => { o.lamps.on = v; });
    if (o.lamps.on) for (const [l, name] of [[o.lamps.left, 'Left lamp'], [o.lamps.middle, 'Middle lamp'], [o.lamps.right, 'Right lamp']] as const) {
      this.choose(row(name, '', true), LAMPS, l.show, (v) => { l.show = v; });
      this.source(row, l, name);
    }

    row = this.group('Note window');
    this.toggle(this.choose(row('Note'), { old: 'An old, untouched note', random: 'A random note', pinned: 'One note you choose' }, o.note.show, (v) => { o.note.show = v; }), o.note.on, (v) => { o.note.on = v; });
    if (o.note.on && o.note.show === 'pinned') this.path(row('Pinned note', '', true), 'note', o.note.path, (v) => { o.note.path = v; });

    row = this.group('Switches');
    this.toggle(row('Show the switches', 'Each one can run any Obsidian command.'), o.switches.on, (v) => { o.switches.on = v; });
    if (o.switches.on) ['First switch', 'Second switch', 'Third switch', 'Fourth switch'].forEach((name, i) => {
      const id = o.switches.commands[i], c = id ? findCommand(this.app, id) : undefined;
      row(name, id && !c ? 'This command isn\'t available right now.' : '', true)
        .addButton((b) => b.setButtonText(c?.name ?? (id || 'Choose a command')).onClick(() => new CommandModal(this.app, (p) => { o.switches.commands[i] = p.id; this.changed(true); }).open()))
        .addExtraButton((b) => b.setIcon('x').setTooltip('Remove this switch').setDisabled(!id).onClick(() => { o.switches.commands[i] = ''; this.changed(true); }));
    });

    row = this.group('');
    row('Reset', 'Puts every part back to how it started. Your counts stay.').addButton((b) => b.setButtonText('Reset').onClick(() => { plugin.options = defaults(); this.changed(true); }));
  }

  override hide(): void { this.picked = false; void this.plugin.save(); super.hide(); }
}
