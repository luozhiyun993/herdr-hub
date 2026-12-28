// Downloads that lose an answer on the way. download.sh has its own tests (test-download.sh); here a stand-in counts runs.
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { world } from 'herdr';
import { Downloads } from '../../mods/files-media/download.js';

const never = new Promise(() => {}), rest = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, ok) => { for (let i = 0; i < 200; i++) { if (ok()) return; await rest(25); } assert.fail(`never happened: ${what}`); };
let tmp, file, runs, kept;
before(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'files-media-dl-'))); file = path.join(tmp, 'a.html'); runs = path.join(tmp, 'runs');
  fs.writeFileSync(file, 'hello'); kept = world.appHome; world.appHome = path.join(tmp, 'app');
  fs.mkdirSync(path.join(world.appHome, 'mods/files-media'), { recursive: true });
  fs.writeFileSync(path.join(world.appHome, 'mods/files-media/download.sh'), `echo x >> '${runs}'; echo $$ > "$4/run"; printf %s "$2" > "$4/saved"\n`);
});
beforeEach(() => { world.hold = null; world.notices.length = 0; fs.rmSync(runs, { force: true }); fs.rmSync(path.join(world.appHome, 'data'), { recursive: true, force: true }); });
after(() => { world.hold = null; world.appHome = kept; fs.rmSync(tmp, { recursive: true, force: true }); });

const started = () => fs.existsSync(runs) ? fs.readFileSync(runs, 'utf8').length / 2 : 0;
const isList = (args) => args[2] === 'downloads', isLocate = (args) => args[2] === 'locate';
const errors = () => world.notices.filter((n) => n.level === 'error').length;
// As in Herdr: what a click gets is only good until the click is handled; a task's lasts.
function make() {
  let tick;
  const task = { notify() {}, spawn: (fn) => { fn(task); }, timer: { every: (_ms, fn) => { tick = () => fn(task); } } };
  const d = new Downloads(task);
  const click = () => { let over = false; const use = () => { if (over) throw new Error('stale context'); }; d.download('mm', file, { notify: use, spawn: (fn) => { use(); fn(task); } }); over = true; };
  return { d, click, busy: () => d.asked.size === 1, seconds: (n) => { for (let i = 0; i < n; i++) tick(); } };
}

test('a click on a fresh panel downloads: its context is not used after a wait', async () => {
  const { d, click, busy } = make(); click();
  await until('saved', () => d.jobs[0]?.state === 'saved' && !busy()); assert.deepEqual([started(), errors()], [1, 0]);
});

test('a lost answer frees the button, once, and trying again works', async () => {
  const { d, click, busy, seconds } = make(); world.hold = (_c, args) => isLocate(args) ? never : null;
  click(); await rest(200); seconds(119); assert.ok(busy()); assert.equal(errors(), 0);
  seconds(5); assert.ok(!busy()); assert.equal(errors(), 1);
  world.hold = null; click(); await until('saved', () => d.jobs[0]?.state === 'saved' && !busy()); assert.equal(started(), 1);
});

test('an answer that comes after giving up starts nothing and says nothing', async () => {
  for (const late of ['right', 'wrong']) {
    const { click, busy, seconds } = make(); let answer; world.notices.length = 0;
    world.hold = (_c, args) => isLocate(args) ? new Promise((ok, no) => { answer = late === 'right' ? ok : () => no(new Error('timeout')); }) : null;
    click(); await until('asked', () => answer); seconds(125); assert.ok(!busy());
    answer(); await rest(300); assert.deepEqual([started(), errors()], [0, 1]);
  }
});

test('a lost look at the downloads does not stop later ones', async () => {
  const { d, click, busy, seconds } = make(); world.hold = (_c, args) => isList(args) ? never : null;
  seconds(1); await rest(20); assert.ok(d.reading); world.hold = null;
  click(); await rest(200); assert.ok(busy()); seconds(125); assert.ok(!busy());
  click(); await until('saved', () => d.jobs[0]?.state === 'saved' && !busy()); assert.equal(started(), 1);
});
