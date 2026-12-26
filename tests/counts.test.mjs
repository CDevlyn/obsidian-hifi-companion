import test from 'node:test'; import assert from 'node:assert/strict'; import { build } from 'esbuild';
const load = async (f) => { const r = await build({ entryPoints: [`src/${f}.ts`], bundle: true, format: 'esm', write: false }); return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64')); };
const { Counts, countWords, countDone, dayKey } = await load('counts'), { watchDaily } = await load('daily'), { defaults, withDefaults } = await load('options');
const fresh = () => ({ days: {}, today: {} }), W = (n) => 'word '.repeat(n);

test('words: properties, hyphens, apostrophes and Chinese', () => {
  assert.equal(countWords('---\ntitle: a b c\n---\nIt\'s a well-known fact.'), 4); assert.equal(countWords('漢字 and kana かな'), 6); assert.equal(countWords(''), 0); assert.equal(countWords('café 3.14 — ok'), 3);
});
test('finished tasks: only real, checked boxes', () => { assert.equal(countDone('- [x] a\n* [X] b\n1. [x] c\n> - [x] d\n- [ ] e\n- [/] f\ntext [x] g\n- [x]h'), 4); });
test('a day adds what was typed, never what was removed', () => {
  let t = new Date(2026, 11, 25, 10); const d = fresh(), c = new Counts(d, 'mac', () => t);
  c.start('a.md', W(100)); c.typed('a.md', W(150)); c.start('b.md', W(50)); c.typed('b.md', W(10));
  assert.deepEqual(c.on('2026-12-25'), { words: 50, edits: 2, tasks: 0 });
});
test('a sync into an open note adds no words, and later typing counts only itself', () => {
  const c = new Counts(fresh(), 'mac', () => new Date(2026, 11, 25, 10)), k = '2026-12-25';
  c.start('a.md', W(100)); c.changed('a.md', W(500)); assert.equal(c.on(k).words, 0); c.typed('a.md', W(505)); assert.equal(c.on(k).words, 5);
  c.typed('a.md', W(520)); c.changed('a.md', W(20)); assert.equal(c.on(k).words, 20);
});
test('ticking a box in reading view counts, unticking takes it back', () => {
  const c = new Counts(fresh(), 'mac', () => new Date(2026, 11, 25, 10)), k = '2026-12-25';
  c.start('a.md', '- [ ] x\n- [x] y'); c.changed('a.md', '- [x] x\n- [x] y'); assert.deepEqual(c.on(k), { words: 0, edits: 0, tasks: 1 }); c.changed('a.md', '- [ ] x\n- [x] y'); assert.equal(c.on(k).tasks, 0);
});
test('midnight starts a new day from where the note stands', () => {
  let t = new Date(2026, 11, 25, 23, 59); const c = new Counts(fresh(), 'mac', () => t);
  c.start('a.md', W(10)); c.typed('a.md', W(30)); t = new Date(2026, 11, 26, 0, 1); c.typed('a.md', W(37));
  assert.equal(c.on('2026-12-25').words, 20); assert.equal(c.on('2026-12-26').words, 7);
});
test('a restart on the same day carries on', () => {
  const d = fresh(), now = () => new Date(2026, 11, 25, 12), c = new Counts(d, 'mac', now); c.start('a.md', W(10)); c.typed('a.md', W(30));
  const again = new Counts(JSON.parse(JSON.stringify(d)), 'mac', now); again.start('a.md', W(30)); again.typed('a.md', W(35)); assert.equal(again.on('2026-12-25').words, 25);
});
test('two computers add up, and neither overwrites the other', () => {
  const now = () => new Date(2026, 11, 25, 12), a = fresh(), mac = new Counts(a, 'mac', now); mac.start('a.md', ''); mac.typed('a.md', W(10));
  const b = JSON.parse(JSON.stringify(a)), kde = new Counts(b, 'kde', now); kde.start('b.md', ''); kde.typed('b.md', W(5));
  mac.typed('a.md', W(20)); mac.merge(JSON.parse(JSON.stringify(b))); assert.equal(mac.on('2026-12-25').words, 25);
});
test('before the first day there is no count, after it a quiet day is zero', () => {
  let t = new Date(2026, 11, 20, 12); const c = new Counts(fresh(), 'mac', () => t); c.start('a.md', ''); c.typed('a.md', W(3)); t = new Date(2026, 11, 25, 12);
  assert.equal(c.on('2026-12-19'), null); assert.deepEqual(c.on('2026-12-23'), { words: 0, edits: 0, tasks: 0 });
});
test('a renamed note keeps its count', () => { const c = new Counts(fresh(), 'm', () => new Date(2026, 11, 25)); c.start('a.md', ''); c.typed('a.md', W(4)); c.rename('a.md', 'b.md'); c.typed('b.md', W(6)); assert.equal(c.on('2026-12-25').words, 6); });
test('the daily note starts over when emptied, not when trimmed, edited or replaced by a sync', () => {
  const s = { path: '', since: 0, peak: 0 }; watchDaily(s, 'D.md', W(200), 1000, 5000); assert.equal(s.since, 1000);
  watchDaily(s, 'D.md', W(300), 9000, 9000); assert.equal(s.since, 1000); watchDaily(s, 'D.md', W(250), 1, 9100); assert.equal(s.since, 1000);
  for (const n of [200, 160, 130]) watchDaily(s, 'D.md', W(n), 1, 9200); assert.equal(s.since, 1000); watchDaily(s, 'D.md', W(60), 1, 9300); assert.equal(s.since, 9300); assert.equal(s.peak, 60);
  watchDaily(s, 'Other.md', W(5), 77, 9400); assert.equal(s.since, 77);
});
test('saved settings from an older version fill in with defaults, and bad values are dropped', () => {
  const o = withDefaults(defaults(), { layout: 'pair', first: { show: 'tasks' }, meter: 5, switches: { commands: ['x', 3] } });
  assert.equal(o.layout, 'pair'); assert.equal(o.first.show, 'tasks'); assert.equal(o.first.dailyLimit, 7); assert.equal(o.meter.goals.words, 1000); assert.deepEqual(o.switches.commands, ['x', 'bases:new-file', 'canvas:new-file', 'switcher:open']);
});
test('day keys use local time', () => assert.equal(dayKey(new Date(2026, 0, 2, 0, 5)), '2026-01-02'));
