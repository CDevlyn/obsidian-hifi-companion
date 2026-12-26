// One new tab: the large dial in the middle and the instruments around it.
import { Keymap, Menu, setIcon, TFile, WorkspaceLeaf } from 'obsidian';
import type HiFiCompanion from './main.ts';
import { dayKey } from './counts.ts';
import { findCommand, hotkeyFor, openSettings, runCommand } from './internals.ts';
import { ListModal } from './pickers.ts';
import type { DialOptions, LampKind } from './options.ts';
import { at, Ctx, faders, folderDial, gauge, lamps, line, meter, monthDial, noteWindow, num, shape, svg, switches } from './parts.ts';
import { daysBetween, Entry } from './vault.ts';

type Press = MouseEvent | KeyboardEvent;
type Half = { title: string; items: Entry[] };
// How far the instruments may shrink to fit a low tab before it scrolls instead, and how far they may grow in a large one.
const SMALLEST = .65, SCROLLED = .85, LARGEST = 1.3, STEP = .025, FULL = 900.1, HALF = 549.1;
const SLOTS = [-75, -45, -15, 15, 45, 75], BACK_TO_CLOCK = 6000, DAY = 864e5;
const plural = (n: number, one: string): string => `${num(n)} ${one}${n === 1 ? '' : 's'}`;
let ids = 0;

export class Screen implements Ctx {
  readonly root: HTMLElement;
  private rot = -SLOTS[1];
  private tuned = false;
  private dragging = false;
  private stale = false;
  private timer = 0;
  private minute = '';
  private ring: HTMLElement | null = null;
  private disc: HTMLElement | null = null;
  private halves: [Half | null, Half | null] = [null, null];

  private sizes: ResizeObserver;
  private size = '';
  private lettered = '';

  constructor(private plugin: HiFiCompanion, readonly leaf: WorkspaceLeaf, private host: HTMLElement) {
    this.root = host.createDiv('hfc-scroll');
    host.addClass('hfc-on');
    host.parentElement?.addClass('hfc-under-bar');
    this.sizes = new ResizeObserver(() => this.fit());
    this.sizes.observe(this.root);
    const settle = (): void => { if (this.stale) window.setTimeout(() => this.refresh(), 50); };
    this.root.addEventListener('mouseleave', settle);
    this.root.addEventListener('focusout', settle);
    this.draw();
  }
  destroy(): void {
    this.root.win.clearTimeout(this.timer); this.sizes.disconnect();
    this.host.removeClass('hfc-on'); this.host.parentElement?.removeClass('hfc-under-bar');
    this.root.remove();
  }

  press(el: Element, label: string, run: (e: Press) => void): void {
    el.setAttribute('role', 'button'); el.setAttribute('tabindex', '0'); el.setAttribute('aria-label', label); el.setAttribute('data-tooltip-position', 'none');
    const go = (e: Press): void => { e.preventDefault(); run(e); };
    el.addEventListener('click', (e) => go(e as MouseEvent));
    el.addEventListener('auxclick', (e) => { if ((e as MouseEvent).button === 1) go(e as MouseEvent); });
    el.addEventListener('keydown', (e) => { const k = e as KeyboardEvent; if (k.key === 'Enter' || k.key === ' ') { k.stopPropagation(); go(k); } });
  }

  private async open(path: string, e: Press, state: Record<string, unknown> = {}): Promise<void> {
    const file = this.plugin.app.vault.getFileByPath(path);
    if (!file) return;
    const mod = Keymap.isModEvent(e), leaf = mod ? this.plugin.app.workspace.getLeaf(mod) : this.leaf;
    await leaf.openFile(file, { active: true, eState: state });
  }
  private openFile = (f: TFile, e: Press): void => { void this.open(f.path, e); };

  /** Draws again with new numbers, unless the person is in the middle of using it. */
  refresh(): void {
    if (this.dragging || this.root.matches(':hover') || this.root.contains(this.root.doc.activeElement)) { this.stale = true; return; }
    this.draw();
  }

  draw(): void {
    this.stale = false;
    const { options: o, vault } = this.plugin, sc = createDiv('hfc');
    const rest = [o.meter, o.lamps, o.faders, o.note].filter((p) => p.on).length, dials = o.first.on || o.second.on, any = dials || rest > 0;
    const flags = `${any ? '' : ' is-solo'}${dials ? '' : ' no-dials'}${rest % 2 ? ' is-odd' : ''}`, surface = `on-${o.surface}`;
    const board = sc.createDiv(`hfc-board hfc-${o.layout} ${surface}${flags}`);
    this.halves = [vault.names(o.up, 6), vault.names(o.down, 6)];
    const mid = (p: HTMLElement): void => { this.mainDial(p); if (o.switches.on) this.switches(p); };
    const left = (p: HTMLElement): void => { if (o.first.on) this.small(p, 'first', o.first); if (o.meter.on) this.meter(p); if (o.lamps.on) this.lamps(p); };
    const right = (p: HTMLElement): void => { if (o.second.on) this.small(p, 'second', o.second); if (o.faders.on) this.faders(p); if (o.note.on) this.note(p); };
    if (o.layout === 'wings') {
      if (any) left(board.createDiv('hfc-wing'));
      mid(board.createDiv('hfc-mid'));
      if (any) right(board.createDiv('hfc-wing'));
    } else {
      mid(board.createDiv(`hfc-board hfc-unit hfc-one ${surface}`));
      if (any) { const two = board.createDiv(`hfc-board hfc-unit hfc-two ${surface}`); left(two.createDiv('hfc-wing')); right(two.createDiv('hfc-wing')); }
    }
    this.gear(sc);
    const top = this.root.scrollTop;
    const fit = createDiv('hfc-fit');
    fit.append(sc);
    this.root.replaceChildren(fit);
    this.size = '';
    this.fit();
    this.root.scrollTop = top;
    this.names();
    this.show();
  }

  /** Draws the instruments as large as the tab has room for: smaller in a low or narrow tab, larger in a big one. */
  private fit(): void {
    const { root } = this, fit = root.firstElementChild as HTMLElement | null, sc = fit?.firstElementChild as HTMLElement | null, size = `${root.offsetWidth} ${root.offsetHeight}`;
    if (!fit || !sc || this.size === size || !root.offsetWidth || !root.offsetHeight) return;
    this.size = size;
    const body = root.doc.body, zoom = parseFloat(getComputedStyle(body).getPropertyValue('--zoom-factor')) || 1, phone = body.hasClass('is-mobile');
    const least = phone ? 1 : Math.max(.5, Math.min(SMALLEST, SMALLEST / zoom)), room = root.offsetHeight;
    // the height it takes at this scale, which also decides how wide a layout it gets
    const tall = (s: number, w: number): number => { sc.setCssStyles({ width: `${w / s}px`, minHeight: '0', transform: s === 1 ? '' : `scale(${s})` }); return sc.offsetHeight * s; };
    root.removeClass('is-long');
    const wide = root.clientWidth, floor = wide >= FULL ? FULL : wide >= HALF ? HALF : wide;
    let s = phone ? 1 : Math.max(1, Math.min(LARGEST, wide / floor)), high = tall(s, wide);
    while (high > room + .5 && s > least) { s = Math.max(least, Math.round((s - STEP) * 1000) / 1000); high = tall(s, wide); }
    if (high > room + .5) { root.addClass('is-long'); s = Math.max(s, phone ? 1 : SCROLLED); high = tall(s, root.clientWidth); }
    const end = root.hasClass('is-long') ? Math.max(high, room) : room;
    fit.setCssStyles({ height: `${end}px` });
    sc.setCssStyles({ minHeight: `${end / s}px` });
  }

  private gear(parent: HTMLElement): void {
    const g = parent.createDiv('hfc-gear'); setIcon(g, 'sliders-horizontal');
    this.press(g, 'Choose what each part shows', () => openSettings(this.plugin.app, this.plugin.manifest.id));
    g.removeAttribute('data-tooltip-position');
  }

  /* ---------- the main dial ---------- */
  private mainDial(parent: HTMLElement): void {
    const [up, down] = this.halves, turns = !!(up || down), clock = this.plugin.options.clock !== 'off';
    const dial = parent.createDiv({ cls: `hfc-dial${turns ? ' does-turn' : ''}`, attr: turns ? { tabindex: 0, role: 'group', 'aria-label': 'Main dial. Turn it with the left and right arrow keys.' } : {} });
    const ring = this.ring = dial.createDiv('hfc-ring'), face = svg(ring, '0 0 400 400');
    if (turns || !clock) for (let i = 0; i < 144; i++) line(face, i * 2.5, 185, 190, 'var(--hfc-print)', 1.7, 200);
    else for (let i = 0; i < 60; i++) line(face, i * 6, i % 5 ? 184 : 178, 190, 'var(--hfc-print)', i % 5 ? 1.7 : 2.4, 200);
    if (up) for (const [s, top, h] of [['top', 2.5, 5.5], ['top', 17.5, 12]] as const) dial.createDiv('hfc-hair').setCssStyles({ [s]: `${top}%`, height: `${h}%` });
    if (down) for (const [s, bottom, h] of [['bottom', 2.5, 5.5], ['bottom', 17.5, 12]] as const) dial.createDiv('hfc-hair').setCssStyles({ [s]: `${bottom}%`, height: `${h}%` });
    this.disc = dial.createDiv('hfc-disc');
    if (turns) ring.setCssStyles({ transform: `rotate(${this.rot}deg)` });
    this.minute = '';
    if (!clock) this.tuned = true;
    if (turns) this.turning(dial);
  }

  /** The names around the ring. They are measured in the dial's own lettering and cut to fit, so this runs once the ring is on the page. */
  private names(): void {
    const face = this.ring?.querySelector('svg');
    if (!face) return;
    const { doc } = this.root, ctx = doc.createElement('canvas').getContext('2d'), id = `hfc${ids++}`, font = `600 17px ${getComputedStyle(face).fontFamily}`;
    if (ctx) ctx.font = font;
    // until the dial's lettering has loaded, names are measured in a wider font and cut too short: measure them again when it is there
    if (this.lettered !== font && !doc.fonts.check(font)) void doc.fonts.load(font).then(() => { this.lettered = font; if (this.root.isConnected) this.draw(); }, () => undefined);
    const fit = (s: string): string => { const w = (t: string): number => ctx?.measureText(t).width ?? t.length * 6; if (w(s) <= 70) return s; let t = s; while (t.length > 1 && w(t + '…') > 70) t = t.slice(0, -1); return t.trimEnd() + '…'; };
    const half = (h: Half | null, off: number, color: string, flip: boolean): void => h?.items.forEach((item, i) => {
      const a = off + SLOTS[i], r = flip ? 157 : 147, [x, y] = at(r, flip ? a + 14.6 : a - 14.6, 200), [p, q] = at(r, flip ? a - 14.6 : a + 14.6, 200), path = `${id}-${off}-${i}`;
      shape(face, 'path', { id: path, d: `M${x.toFixed(1)} ${y.toFixed(1)}A${r} ${r} 0 0 ${flip ? 0 : 1} ${p.toFixed(1)} ${q.toFixed(1)}`, fill: 'none' });
      const t = shape(face, 'text', { 'font-size': 17, 'font-weight': 600, fill: color, 'text-anchor': 'middle' });
      shape(t, 'textPath', { href: `#${path}`, startOffset: '50%' }, fit(item.name));
      for (const k of [-1, 0, 1]) { const [cx, cy] = at(174, a + k * 5, 200); shape(face, 'circle', { cx: cx.toFixed(1), cy: cy.toFixed(1), r: k ? 1.5 : 2.6, fill: color }); }
    });
    half(this.halves[0], 0, 'var(--hfc-fm)', false); half(this.halves[1], 180, 'var(--hfc-am)', true);
  }

  private get last(): number { return Math.max(0, Math.max(...this.halves.map((h) => h?.items.length ?? 0)) - 1); }
  private get slot(): number { let best = 0; SLOTS.forEach((a, i) => { if (Math.abs(a + this.rot) < Math.abs(SLOTS[best] + this.rot)) best = i; }); return Math.min(this.last, best); }
  private tune(i: number): void { this.wake(); this.rot = -SLOTS[Math.max(0, Math.min(this.last, i))]; this.show(); }
  /** Leaves the clock for the names, and goes back after a while. */
  private wake(): void {
    if (this.plugin.options.clock === 'off') return;
    this.tuned = true;
    const win = this.root.win;
    win.clearTimeout(this.timer);
    const back = (): void => { if (this.dragging || this.disc?.matches(':hover, :focus-within')) { this.timer = win.setTimeout(back, 1500); return; } this.tuned = false; this.show(); };
    this.timer = win.setTimeout(back, BACK_TO_CLOCK);
  }

  private show(): void {
    const { ring, disc } = this, { clock } = this.plugin.options, [up, down] = this.halves;
    if (!ring || !disc) return;
    if (!up && !down) { this.minute = ''; if (clock === 'off') { disc.empty(); disc.createSpan({ cls: 'hfc-name', text: 'Notes' }); } else this.hands(); }
    else {
      ring.setCssStyles({ transform: `rotate(${this.rot}deg)` });
      if (this.tuned) {
        this.minute = ''; disc.empty();
        const i = this.slot, half = (h: Half | null, flip: boolean): void => {
          if (!h) return;
          const item = h.items[i], b = disc.createDiv(`hfc-half ${flip ? 'mod-down' : 'mod-up'}`), sub = (): void => { b.createSpan({ cls: 'hfc-disc-sub', text: h.title }); };
          if (!flip) sub();
          b.createSpan({ cls: 'hfc-name', text: item?.name ?? (h.items.length ? '' : 'None yet') });
          if (flip) sub();
          if (item) this.press(b, `Open ${item.name}`, (e) => void this.open(item.path, e, item.subpath ? { subpath: item.subpath } : {}));
        };
        half(up, false); half(down, true);
        return;
      }
    }
    if (clock !== 'off') this.tick();
  }

  /** Called every few seconds. Draws only when the minute has changed. */
  tick(): void {
    const { clock } = this.plugin.options;
    if (clock === 'off' || this.tuned || !this.disc) return;
    const d = new Date(), time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: clock === '12' }).replace(/\s*[ap]\.?\s?m\.?$/i, '');
    if (this.minute === time) return;
    this.minute = time;
    this.disc.empty();
    this.disc.createSpan({ cls: 'hfc-disc-sub', text: d.toLocaleDateString(undefined, { weekday: 'long' }) });
    this.disc.createSpan({ cls: 'hfc-time', text: time });
    this.disc.createSpan({ cls: 'hfc-disc-sub', text: d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) });
    if (!this.halves[0] && !this.halves[1]) this.hands();
  }

  /** With no names on the dial, it is a clock face. */
  private hands(): void {
    const face = this.ring?.querySelector('svg');
    if (!face) return;
    face.querySelectorAll('.hfc-hands').forEach((h) => h.remove());
    const g = face.createSvg('g', 'hfc-hands'), d = new Date(), m = d.getMinutes(), h = d.getHours() % 12 + m / 60;
    for (let i = 0; i < 12; i++) { const [x, y] = at(156, i * 30, 200); shape(g, 'text', { x: x.toFixed(1), y: (y + 9.5).toFixed(1), 'font-size': 28, 'font-weight': 600, 'text-anchor': 'middle', fill: 'var(--hfc-fm)' }, String(i || 12)); }
    line(g, h * 30, 80, 124, '#fff', 7, 200); line(g, m * 6, 80, 187, '#fff', 2.6, 200);
  }

  private turning(dial: HTMLElement): void {
    let from: number | null = null, start = 0, moved = 0, sum = 0;
    const angle = (e: PointerEvent): number => { const r = dial.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180 / Math.PI; };
    const wrap = (d: number): number => (d > 180 ? d - 360 : d < -180 ? d + 360 : d);
    dial.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (e.target as Element).closest('.hfc-half')) return;
      from = start = angle(e); moved = 0; this.dragging = true; dial.setPointerCapture(e.pointerId); this.ring?.addClass('is-held');
    });
    dial.addEventListener('pointermove', (e) => {
      if (from === null) return;
      const a = angle(e), d = wrap(a - from);
      from = a; moved += Math.abs(d);
      if (moved < 2) return;
      this.wake(); this.rot = Math.max(-SLOTS[this.last] - 9, Math.min(-SLOTS[0] + 9, this.rot + d)); this.show();
    });
    const end = (e: PointerEvent): void => {
      if (from === null) return;
      from = null; this.dragging = false; this.ring?.removeClass('is-held');
      if (e.type === 'pointerup' && moved < 2 && !(e.target as Element).closest('.hfc-disc')) {
        // a press on a name turns the dial to it
        const s = start + 90, here = wrap(s > 180 ? s - 360 : s) - this.rot, lower = Math.abs(wrap(here)) > 90, on = lower ? wrap(here - 180) : wrap(here);
        let best = 0; SLOTS.forEach((a, i) => { if (Math.abs(a - on) < Math.abs(SLOTS[best] - on)) best = i; });
        this.tune(best);
      } else if (moved < 2) this.tune(this.slot); else this.tune(this.slot);
      if (this.stale) this.refresh();
    };
    dial.addEventListener('pointerup', end); dial.addEventListener('pointercancel', end);
    dial.addEventListener('wheel', (e) => { if (e.ctrlKey) return; e.preventDefault(); sum += e.deltaY || e.deltaX; if (Math.abs(sum) > 40) { this.tune(this.slot + Math.sign(sum)); sum = 0; } }, { passive: false });
    dial.addEventListener('keydown', (e) => { const s = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (s && e.target === dial) { e.preventDefault(); this.tune(this.slot + s); } });
  }

  /* ---------- the parts, with their numbers ---------- */
  private small(parent: HTMLElement, name: 'first' | 'second', o: DialOptions): void {
    const { plugin } = this, { vault, app } = plugin, now = new Date();
    if (o.show === 'daily') {
      const path = plugin.dailyPath, file = path ? app.vault.getFileByPath(path) : null, age = file ? daysBetween(plugin.data.daily.since || file.stat.ctime, now.getTime()) : 0, limit = Math.max(1, o.dailyLimit);
      const el = gauge(parent, name, { value: age, max: limit * 2, red: limit, title: file?.basename ? `${file.basename} note` : 'Daily note', sub: file ? 'days since you cleared it' : 'no note at that path' });
      this.press(el, file ? `Open ${file.basename}` : 'Choose your daily note in settings', (e) => { if (file) this.openFile(file, e); else openSettings(app, plugin.manifest.id); });
      el.addEventListener('contextmenu', (e) => { if (!file) return; e.preventDefault(); new Menu().addItem((i) => i.setTitle('Mark as cleared today').setIcon('rotate-ccw').onClick(() => plugin.clearDaily())).showAtMouseEvent(e); });
    } else if (o.show === 'tasks') {
      const t = vault.openTasks(), limit = Math.max(1, o.tasksLimit), el = gauge(parent, name, { value: t.total, max: limit * 2, red: limit, title: 'Open tasks', sub: 'across all your notes' });
      this.press(el, `Open tasks: ${num(t.total)}`, () => this.list('Open tasks', t.list, 'tasks'));
    } else if (o.show === 'date') {
      const [y, m, d] = o.date.split('-').map(Number), day = y && m && d ? new Date(y, m - 1, d) : null, left = day ? Math.round((day.getTime() - new Date(now).setHours(0, 0, 0, 0)) / DAY) : 0;
      const short = day?.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const el = gauge(parent, name, { value: Math.max(0, left), max: Math.max(14, Math.ceil(left / 14) * 14), red: day ? 7 : 0, low: true, title: o.dateName.trim() || 'Countdown', sub: !day ? 'choose a date in settings' : left > 0 ? `${left === 1 ? 'day' : 'days'} until ${short}` : left === 0 ? 'today' : `${short} has passed` });
      if (!day) this.press(el, 'Choose a date in settings', () => openSettings(app, plugin.manifest.id));
    } else if (o.show === 'folder') {
      const has = vault.hasFolder(o.folder), title = o.folder.split('/').pop() || 'Folder', recent = has ? vault.inFolder(o.folder).filter((f) => now.getTime() - f.stat.mtime < 30 * DAY) : [];
      const dots = recent.slice(0, 24).map((f) => { const d = daysBetween(f.stat.mtime, now.getTime()); return { name: f.basename, days: Math.max(0, now.getTime() - f.stat.mtime) / DAY, when: d ? `edited ${plural(d, 'day')} ago` : 'edited today', open: (e: Press) => this.openFile(f, e) }; });
      const el = folderDial(parent, name, this, title, has ? 'edited in the last 30 days' : 'choose a folder in settings', dots, recent.length);
      if (!has) this.press(el, 'Choose a folder in settings', () => openSettings(app, plugin.manifest.id));
    } else {
      const y = now.getFullYear(), m = now.getMonth(), el = monthDial(parent, name, now.toLocaleDateString(undefined, { month: 'long' }), 'lit days have a note', new Date(y, m + 1, 0).getDate(), now.getDate(), (d) => vault.hasDailyNote(new Date(y, m, d)));
      this.press(el, 'Open today\'s daily note', (e) => { const f = app.vault.getFileByPath(vault.dailyNotePath(now)); if (f) this.openFile(f, e); else this.command('daily-notes', e); });
    }
  }

  private meter(parent: HTMLElement): void {
    const { show, goals } = this.plugin.options.meter, d = this.plugin.counts.on(dayKey(new Date()));
    meter(parent, { words: 'Words today', edits: 'Notes edited today', tasks: 'Tasks finished today' }[show], d?.[show] ?? 0, Math.max(1, goals[show]));
  }

  private faders(parent: HTMLElement): void {
    const { show } = this.plugin.options.faders, created = show === 'created' ? this.plugin.vault.created() : null, today = new Date();
    const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + i), k = dayKey(d); return { letter: d.toLocaleDateString(undefined, { weekday: 'narrow' }), day: d.toLocaleDateString(undefined, { weekday: 'short' }), value: created ? created.get(k) ?? 0 : this.plugin.counts.on(k)?.[show as 'words' | 'edits'] ?? null }; });
    const [title, unit, floor] = ({ words: ['Words this week', 'words', 200], edits: ['Notes edited this week', 'notes edited', 5], created: ['Notes created this week', 'notes created', 5] } as const)[show];
    faders(parent, title, unit, days, floor);
  }

  private lamps(parent: HTMLElement): void {
    const o = this.plugin.options.lamps;
    lamps(parent, this, [o.left, o.middle, o.right].map((l) => { const r = this.plugin.vault.lamp(l); return { ...r, open: () => this.list(r.label, r.list, l.show) }; }));
  }

  private note(parent: HTMLElement): void {
    const o = this.plugin.options.note, { vault, app } = this.plugin, now = new Date(), f = o.show === 'old' ? vault.oldNote(now) : o.show === 'random' ? vault.randomNote() : app.vault.getFileByPath(o.path);
    const title = { old: 'Worth another look', random: 'Random note', pinned: 'Pinned note' }[o.show];
    if (!f) { noteWindow(parent, this, title, 'No note', o.show === 'pinned' ? 'choose one in settings' : 'nothing to show yet', () => { if (o.show === 'pinned') openSettings(app, this.plugin.manifest.id); }); return; }
    const edited = new Date(f.stat.mtime), days = daysBetween(f.stat.mtime, now.getTime());
    const since = days < 60 ? (days ? `edited ${plural(days, 'day')} ago` : 'edited today') : `not edited since ${edited.toLocaleDateString(undefined, { month: 'long', ...(edited.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })}`;
    noteWindow(parent, this, title, f.basename, since, (e) => this.openFile(f, e));
  }

  private switches(parent: HTMLElement): void {
    const { app } = this.plugin;
    switches(parent, this, this.plugin.options.switches.commands.filter(Boolean).map((id) => {
      const c = findCommand(app, id), long = c?.name ?? id, name = SHORT[id] ?? long.replace(/^[^:]{1,40}:\s*/, '');
      return { name: name.charAt(0).toUpperCase() + name.slice(1), hotkey: c ? hotkeyFor(app, id) : '', run: c ? (e: Press) => this.command(id, e) : null };
    }));
  }
  private command(id: string, e: Press): void { this.plugin.app.workspace.setActiveLeaf(this.leaf, { focus: true }); runCommand(this.plugin.app, id, e); }

  private list(title: string, items: Parameters<typeof ListModal.show>[2], kind: LampKind): void {
    const empty = { tasks: 'No open tasks.', unlinked: 'Every note has a link to it.', broken: 'No broken links.', folder: 'Nothing in this folder.', tag: 'No notes with this tag.' }[kind];
    ListModal.show(this.plugin.app, title, items, empty, (i, e) => void this.open(i.file.path, e, i.line === undefined ? {} : { line: i.line }));
  }
}
const SHORT: Record<string, string> = { 'file-explorer:new-file': 'New note', 'bases:new-file': 'New base', 'canvas:new-file': 'New canvas', 'switcher:open': 'Go to file', 'global-search:open': 'Search', 'graph:open': 'Graph view', 'command-palette:open': 'Commands', 'daily-notes': 'Daily note' };
