// The smaller instruments. Each function draws one part into its parent.
import { setTooltip } from 'obsidian';

export interface Ctx {
  /** Makes an element act as a button, for mouse and keyboard. */
  press(el: Element, label: string, run: (e: MouseEvent | KeyboardEvent) => void): void;
}
type Attrs = Record<string, string | number>;
const n1 = (n: number): string => n.toFixed(1);
export const num = (n: number): string => n.toLocaleString();

export const svg = (parent: Element, box: string, cls = 'hfc-ov'): SVGSVGElement => parent.createSvg('svg', { cls, attr: { viewBox: box, 'aria-hidden': 'true' } });
export function shape<K extends keyof SVGElementTagNameMap>(parent: Element, tag: K, attr: Attrs, text?: string): SVGElementTagNameMap[K] {
  const el = parent.createSvg(tag, { attr });
  if (text !== undefined) el.textContent = text;
  return el;
}
/** A point on a circle, with 0 degrees at the top. */
export const at = (r: number, deg: number, cx: number, cy = cx): [number, number] => [cx + r * Math.sin(deg * Math.PI / 180), cy - r * Math.cos(deg * Math.PI / 180)];
export function line(parent: Element, deg: number, r1: number, r2: number, color: string, width: number, c: number): void {
  const [x1, y1] = at(r1, deg, c), [x2, y2] = at(r2, deg, c);
  shape(parent, 'line', { x1: n1(x1), y1: n1(y1), x2: n1(x2), y2: n1(y2), stroke: color, 'stroke-width': width });
}
export const arc = (r: number, a: number, b: number, c: number): string => { const [x, y] = at(r, a, c), [p, q] = at(r, b, c); return `M${n1(x)} ${n1(y)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${n1(p)} ${n1(q)}`; };
const digits = (parent: Element, x: number, y: number, size: number, color: string, text: string): void => { shape(parent, 'text', { x: n1(x), y: n1(y), 'font-size': size, 'font-weight': 600, 'text-anchor': 'middle', fill: color }, text); };

const PRINT = 'var(--hfc-print)', DIM = 'var(--hfc-print-2)', FM = 'var(--hfc-fm)', AM = 'var(--hfc-am)', RED = 'var(--hfc-red)';

function label(parent: HTMLElement, title: string, sub?: string): { title: HTMLElement; sub: HTMLElement | null } {
  const l = parent.createSpan('hfc-lab');
  return { title: l.createSpan({ cls: 'hfc-lab-title', text: title }), sub: sub === undefined ? null : l.createSpan({ cls: 'hfc-lab-sub', text: sub }) };
}
function bracket(parent: HTMLElement, text: string): HTMLElement { return parent.createSpan('hfc-brk').createSpan({ text }); }
function hub(face: SVGSVGElement, text: string, r: number): void {
  shape(face, 'circle', { cx: 100, cy: 100, r, fill: '#211f1c', stroke: '#000' });
  digits(face, 100, text.length > 3 ? 107 : 110, text.length > 3 ? 21 : 28, PRINT, text);
}
const part = (parent: HTMLElement, name: string): HTMLElement => parent.createDiv(`hfc-inst hfc-p-${name}`);

/* ---------- small dials ---------- */
export interface Gauge { value: number; max: number; red: number; low?: boolean; title: string; sub: string }
export function gauge(parent: HTMLElement, name: string, g: Gauge): HTMLElement {
  const el = part(parent, name), face = svg(el.createSpan('hfc-small'), '0 0 200 200');
  const a = (v: number): number => -135 + Math.max(0, Math.min(g.max, v)) * 270 / g.max, step = g.max / 14;
  const red = (v: number): boolean => (g.low ? v < g.red - .01 : v > g.red + .01);
  for (let i = 0; i <= 14; i++) line(face, a(i * step), i % 7 ? 86 : 80, 92, red(i * step) ? RED : PRINT, i % 7 ? 1.6 : 2.4, 100);
  for (const v of [0, g.max / 2, g.max]) { const [x, y] = at(String(Math.round(v)).length > 2 ? 60 : 66, a(v), 100); digits(face, x, y + 6, 18, red(v) ? RED : FM, String(Math.round(v))); }
  if (g.value > 0) shape(face, 'path', { d: arc(75, a(0), a(g.value), 100), fill: 'none', stroke: FM, 'stroke-width': 4 });
  line(face, a(g.value), 30, 90, '#fff', 2.2, 100);
  hub(face, num(g.value), 30);
  label(el, g.title, g.sub);
  return el;
}

export interface Dot { name: string; days: number; when: string; open: (e: MouseEvent | KeyboardEvent) => void }
/** A light for each note, placed by its last edit. The pointer goes to the one under the mouse. */
export function folderDial(parent: HTMLElement, name: string, ctx: Ctx, title: string, sub: string, dots: Dot[], total: number): HTMLElement {
  const el = part(parent, name), face = svg(el.createSpan('hfc-small'), '0 0 200 200');
  face.removeAttribute('aria-hidden');
  const a = (d: number): number => -150 + Math.min(30, d) * 10;
  for (let i = 0; i <= 30; i++) line(face, a(i), i % 10 ? 87 : 82, 92, PRINT, i % 10 ? 1.4 : 2.2, 100);
  const pointer = shape(face, 'g', {});
  line(pointer, 0, 34, 66, '#fff', 2.2, 100);
  const l = label(el, title, sub);
  const point = (d?: Dot): void => { pointer.setAttribute('transform', `rotate(${a(d ? d.days : dots[0]?.days ?? 0)} 100 100)`); l.title.setText(d ? d.name : title); l.sub?.setText(d ? d.when : sub); };
  let ring = 0, last = -99;
  for (const d of dots) {
    ring = d.days - last < .8 ? (ring + 1) % 3 : 0; last = d.days;
    const [x, y] = at(72 - ring * 12, a(d.days), 100);
    const c = shape(face, 'circle', { class: 'hfc-dot', cx: n1(x), cy: n1(y), r: 5.6, fill: AM, opacity: (1 - d.days / 48).toFixed(2), stroke: 'transparent', 'stroke-width': 7 });
    ctx.press(c, `${d.name}, ${d.when}`, d.open);
    for (const t of ['mouseenter', 'focus']) c.addEventListener(t, () => point(d));
    for (const t of ['mouseleave', 'blur']) c.addEventListener(t, () => point());
  }
  hub(face, num(total), 33);
  point();
  return el;
}

export function monthDial(parent: HTMLElement, name: string, title: string, sub: string, days: number, today: number, lit: (d: number) => boolean): HTMLElement {
  const el = part(parent, name), face = svg(el.createSpan('hfc-small'), '0 0 200 200'), a = (d: number): number => (d - 1) * 360 / days;
  for (let d = 1; d <= days; d++) { const [x, y] = at(84, a(d), 100); shape(face, 'circle', { cx: n1(x), cy: n1(y), r: 3.6, fill: lit(d) ? AM : '#4a4741' }); }
  for (const d of [1, 8, 15, 22, 29].filter((d) => d <= days && (d < 29 || days > 30))) { const [x, y] = at(64, a(d), 100); digits(face, x, y + 5.5, 16, DIM, String(d)); }
  line(face, a(today), 34, 78, '#fff', 2.2, 100);
  hub(face, String(today), 33);
  label(el, title, sub);
  return el;
}

/* ---------- the tuning meter ---------- */
export function meter(parent: HTMLElement, title: string, value: number, goal: number): HTMLElement {
  const el = part(parent, 'meter'), face = svg(el.createSpan('hfc-meter'), '0 0 176 74', 'hfc-fill'), hit = value >= goal;
  const p = (r: number, t: number): [number, number] => at(r, -48 + t * 96, 88, 104), c = ([x, y]: [number, number]): string => `${n1(x)} ${n1(y)}`;
  shape(face, 'path', { d: `M${c(p(82, 0))}A82 82 0 0 1 ${c(p(82, .8))}`, fill: 'none', stroke: PRINT, 'stroke-width': 1.4 });
  shape(face, 'path', { d: `M${c(p(82, .8))}A82 82 0 0 1 ${c(p(82, 1))}`, fill: 'none', stroke: RED, 'stroke-width': 3.4 });
  for (const t of [0, .16, .32, .48, .64, .8, 1]) { const [x1, y1] = p(80, t), [x2, y2] = p(88, t); shape(face, 'line', { x1: n1(x1), y1: n1(y1), x2: n1(x2), y2: n1(y2), stroke: t > .8 ? RED : PRINT, 'stroke-width': 1.4 }); }
  if (hit) shape(face, 'circle', { cx: 154, cy: 58, r: 9, fill: RED, opacity: .28 });
  shape(face, 'circle', { cx: 154, cy: 58, r: 4.5, fill: hit ? RED : '#4b1c15', stroke: '#000' });
  shape(face, 'text', { x: 16, y: 64, 'font-size': 15, 'font-weight': 600, fill: DIM }, num(value));
  const [x, y] = p(90, Math.min(1, value / goal * .8));
  shape(face, 'line', { x1: 88, y1: 104, x2: n1(x), y2: n1(y), stroke: '#fff', 'stroke-width': 1.8 });
  label(el, title, `the lamp lights at ${num(goal)}`);
  return el;
}

/* ---------- the faders ---------- */
export interface Fader { letter: string; day: string; value: number | null }
export function faders(parent: HTMLElement, title: string, unit: string, days: Fader[], floor: number): HTMLElement {
  const el = part(parent, 'faders'), head = bracket(el, title), row = el.createDiv('hfc-row'), top = Math.max(floor, ...days.map((d) => d.value ?? 0));
  days.forEach((d, i) => {
    const says = d.value === null ? `${d.day}: not counted` : `${d.day}: ${num(d.value)} ${unit}`;
    const f = row.createDiv({ cls: `hfc-fader${i === days.length - 1 ? ' is-today' : ''}${d.value === null ? ' is-empty' : ''}`, attr: { tabindex: 0, role: 'img', 'aria-label': says, 'data-tooltip-position': 'none' } });
    f.style.setProperty('--hfc-v', String((d.value ?? 0) / top));
    f.createSpan('hfc-slot'); f.createSpan({ text: d.letter });
    for (const t of ['mouseenter', 'focus']) f.addEventListener(t, () => head.setText(says));
    for (const t of ['mouseleave', 'blur']) f.addEventListener(t, () => head.setText(title));
  });
  return el;
}

/* ---------- the lamps ---------- */
export interface Lamp { label: string; count: number; color: string; open(): void }
export function lamps(parent: HTMLElement, ctx: Ctx, list: Lamp[]): HTMLElement {
  const el = part(parent, 'lamps'); bracket(el, 'To look at');
  const row = el.createDiv('hfc-row');
  for (const l of list) {
    const b = row.createDiv(`hfc-lamp mod-${l.color}${l.count ? '' : ' is-off'}`);
    b.createSpan('hfc-bulb'); b.createSpan({ cls: 'hfc-count', text: num(l.count) }); b.createSpan({ cls: 'hfc-lamp-name', text: l.label });
    ctx.press(b, `${l.label}: ${num(l.count)}`, () => l.open());
  }
  return el;
}

/* ---------- the note window ---------- */
export function noteWindow(parent: HTMLElement, ctx: Ctx, title: string, name: string, sub: string, open: (e: MouseEvent | KeyboardEvent) => void): HTMLElement {
  const el = part(parent, 'note'), w = el.createDiv('hfc-window');
  w.createSpan({ cls: 'hfc-window-name', text: name }); w.createSpan({ cls: 'hfc-window-sub', text: sub });
  ctx.press(w, `${name}, ${sub}`, open);
  label(el, title);
  return el;
}

/* ---------- the switches ---------- */
export interface Switch { name: string; hotkey: string; run: ((e: MouseEvent | KeyboardEvent) => void) | null }
export function switches(parent: HTMLElement, ctx: Ctx, list: Switch[]): HTMLElement {
  const el = parent.createDiv('hfc-switches');
  for (const s of list) {
    const b = el.createDiv(`hfc-rock${s.run ? '' : ' is-disabled'}`);
    b.createSpan('hfc-rocker'); b.createSpan({ cls: 'hfc-rock-name', text: s.name }); b.createSpan({ cls: 'hfc-hotkey', text: s.hotkey });
    if (s.run) ctx.press(b, s.name, s.run); else setTooltip(b, 'This command isn\'t available right now');
  }
  return el;
}
