// The panel, menu and dialog against a real folder: real sh, git, sips, ffmpeg and Quick Look.
// These tests and stubs/ started as those of kadaliao/herdr-mods (MIT, LICENSE-explorer.txt).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { world } from 'herdr';
import { find, text, walk } from './stubs/element.mjs';
import Files from '../../mods/files-media/main.js';
import * as media from '../../mods/files-media/media.js';
import * as host from '../../mods/files-media/host.js';
import { fixLanguage, w } from '../../mods/files-media/text.js';

const cx = { notify() {}, stop_propagation() {}, sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 5))), spawn: (fn) => { fn(cx); }, timer: { every() {}, after() {} }, focus_handle: () => ({ focus() {} }), write_to_clipboard: (t) => { world.clip = t; } };
const until = async (what, ok) => { for (let i = 0; i < 400; i++) { const v = await ok(); if (v) return v; await new Promise((r) => setTimeout(r, 25)); } assert.fail(`never happened: ${what}`); };
let tmp, repo;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

before(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'files-media-'))); repo = path.join(tmp, "it's a 仓库");
  world.appHome = path.join(tmp, 'app');
  const put = (p, data) => { fs.mkdirSync(path.dirname(path.join(repo, p)), { recursive: true }); fs.writeFileSync(path.join(repo, p), data); };
  put('src/a.js', 'let a = 1;\n'); put('src/deep/b.js', 'b\n'); put('README.md', '# Hello\n'); put('图 片.png', PNG); put('.gitignore', 'node_modules\n'); put('node_modules/x/i.js', '1'); put('-n', 'dash'); put('data.txt', 'a\0b');
  const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]);
  git('init', '-q'); git('add', '.'); git('commit', '-qm', 'x');
  put('src/a.js', 'let a = 2;\n'); put('new/one.txt', '1');
  world.cwd = repo; world.props = { bare: true, lang: 'en' };
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const panel = async () => { const v = new Files(); v.init({}, cx); await until('git marks', () => v.part.place.git); return v; };
const row = (v, name) => find(v.render(cx), `x-${name}`);

test('the tree: folders first, ignored faded, changes marked, folders open and are remembered', async () => {
  const v = await panel();
  assert.deepEqual(v.part.visible().map((r) => r.name), ['new', 'node_modules', 'src', '-n', '.gitignore', 'data.txt', 'README.md', '图 片.png']);
  assert.ok(v.part.visible().find((r) => r.name === 'node_modules').faded);
  assert.match(text(row(v, 'new')), /A/);
  v.part.press('src', cx);
  await until('src opened', () => row(v, 'src/a.js'));
  assert.match(text(row(v, 'src/a.js')), /M/);
  v.part.place = null;
  await until('reopened as it was', () => row(v, 'src/a.js'));
});

test('a fixed language: the search box stays the one on screen, and a preview tab keeps the language', async () => {
  const later = [], own = { ...cx, spawn: (fn) => { fn(own); }, timer: { every() {}, after: (_ms, fn) => later.push(fn) } };
  const v = new Files(); v.init({}, own); const first = v.part.input; let released = 0; first.release = () => { released++; };
  await until('git marks', () => v.part.place.git);
  assert.equal(v.part.input, first); assert.equal(w('rename'), 'Rename…');
  const props = world.props;
  world.props = { part: 'file', path: path.join(repo, 'README.md') };
  const tab = new Files(); tab.init({}, cx); await new Promise((r) => setTimeout(r, 150)); tab.close();
  assert.equal(w('rename'), 'Rename…');
  world.props = { ...props, lang: 'zh' };
  const zh = new Files(); zh.init({}, own); assert.equal(zh.part.input.options?.placeholder ?? '搜索文件', '搜索文件'); assert.notEqual(w('rename'), 'Rename…');
  // Another language found later: the old box is let go only after a redraw.
  zh.part.placeholder = 'Search files'; const old = zh.part.input; old.release = () => { released++; }; zh.part.makeInput(own);
  assert.notEqual(zh.part.input, old); assert.equal(released, 0); later.forEach((fn) => fn()); assert.equal(released, 1);
  world.props = props; fixLanguage('en');
});

const quiet = { alive: () => true, progress() {} };
const make = (name, ...args) => { const file = path.join(tmp, name); execFileSync('ffmpeg', ['-v', 'error', '-y', ...args, file]); return file; };

test('previews: code, Markdown, a picture, a binary, a file that went away', async () => {
  const v = await panel(), shown = v.part.preview, open = async (name) => { v.part.activate(name, cx); await until(name, () => shown.data ?? shown.media.media?.ready); return shown.data; };
  assert.equal((await open('-n')).text, 'dash');
  assert.equal((await open('README.md')).kind, 'markdown');
  assert.ok([...walk(v.render(cx))].some((n) => n.kind === 'markdown'));
  await open('图 片.png');
  assert.match(shown.facts(), /^1 × 1 · \d+ B$/);
  assert.ok(fs.existsSync(path.join(world.appHome, shown.media.viewer.layers[shown.media.viewer.front].path)));
  assert.equal((await open('data.txt')).kind, 'info');
  assert.equal(shown.media.media, null);
  fs.writeFileSync(path.join(repo, 'brief.txt'), 'x'); v.part.look(cx); await until('listed', () => row(v, 'brief.txt'));
  fs.rmSync(path.join(repo, 'brief.txt'));
  assert.equal((await open('brief.txt')).gone, true);
});

test('a picture that changed is swapped without a blank, an unchanged one is left alone', async () => {
  const file = make('swap.png', '-f', 'lavfi', '-i', 'color=red:s=40x20', '-frames:v', '1');
  const v = await panel(), { preview } = v.part, ready = () => preview.media.media?.ready;
  preview.load(file, null, cx); await until('first', ready);
  const first = preview.media.media;
  preview.load(file, null, cx); await new Promise((r) => setTimeout(r, 200)); assert.equal(preview.media.media, first);
  make('swap.png', '-f', 'lavfi', '-i', 'color=blue:s=60x30', '-frames:v', '1');
  preview.load(file, null, cx);
  await until('second', () => { assert.ok(ready()); return preview.media.media !== first; });
  assert.match(preview.facts(), /^60 × 30/);
});

test('documents become a picture; one that can\'t says so', async () => {
  execFileSync('textutil', ['-convert', 'docx', path.join(repo, 'README.md'), '-output', path.join(tmp, 'x.docx')]);
  const shot = await media.loadDocument(await media.locate(null, path.join(tmp, 'x.docx')), quiet);
  assert.ok(shot.width > 100 && shot.height > 100); assert.ok(fs.existsSync(shot.path));
  fs.writeFileSync(path.join(tmp, 'bad.psd'), 'not a picture');
  await assert.rejects(media.locate(null, path.join(tmp, 'bad.psd')).then((s) => media.loadDocument(s, quiet)), /No preview/);
});

test('an HTML page: scripts run, the network is out of reach, source on request', async (t) => {
  const hits = [], server = http.createServer((q, r) => { hits.push(q.url); r.end(); }); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.close(); server.closeAllConnections(); });
  const far = `http://127.0.0.1:${server.address().port}`, file = path.join(tmp, 'page.html'), link = path.join(world.appHome, 'mods/files-media/page.jxa');
  fs.mkdirSync(path.dirname(link), { recursive: true }); fs.copyFileSync(new URL('../../mods/files-media/page.jxa', import.meta.url), link);
  fs.writeFileSync(path.join(tmp, 'page.css'), 'body{margin:0;background:#f00}');
  fs.writeFileSync(file, `<link rel=stylesheet href=page.css><img src="${far}/img"><script>const d=document.createElement('div');d.style.height='3000px';document.body.append(d);fetch('${far}/fetch').catch(()=>{});new Image().src='${far}/beacon'</script>`);
  const v = await panel(), { preview } = v.part, shown = () => { v.render(cx); return preview.media.media?.ready && !preview.media.media.busy; };
  preview.load(file, null, cx); await until('drawn', shown);
  const { picture, room, note } = preview.media.media;
  assert.equal(picture.width, room.width * 2); assert.ok(picture.height >= 6000); assert.match(note, /network/); assert.deepEqual(hits, []);
  const pixel = execFileSync('ffmpeg', ['-v', 'error', '-i', picture.path, '-vf', `format=rgb24,crop=1:1:${room.width}:5000`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  assert.ok(pixel[0] > 240 && pixel[1] < 20, 'the style beside it is used, also far down');
  find(v.render(cx), 'media-picture').handlers.on_size_change(room, cx);
  assert.ok(find(v.render(cx), 'media-page')); await until('text', () => preview.code);
  find(v.render(cx), 'pv-source').handlers.on_click({}, cx); assert.ok(!find(v.render(cx), 'media-page')); assert.ok([...walk(v.render(cx))].some((n) => n.kind === 'editor'));
  find(v.render(cx), 'pv-source').handlers.on_click({}, cx); assert.ok(find(v.render(cx), 'media-page'));
  v.part.size = { width: 900, height: 700 }; const before = preview.media.media; v.render(cx);
  await until('laid out again', () => shown() && preview.media.media !== before); assert.ok(preview.media.media.picture.width > picture.width);
  const old = preview.media.media; preview.load(file, null, cx); await until('drawn again when chosen again', () => shown() && preview.media.media !== old);
  fs.renameSync(link, `${link}.off`); preview.clear(); preview.load(file, null, cx); await until('gives up', () => { v.render(cx); return preview.media.media?.error && preview.data; });
  assert.ok(!find(v.render(cx), 'media-page') && !find(v.render(cx), 'pv-source') && preview.asCode());
  fs.renameSync(`${link}.off`, link); preview.load(file, null, cx); await until('tries again', shown);
  // In source mode, and once something else is open, its scripts don't run.
  let ran = 0; world.hold = (_c, args) => { if (args.some((a) => String(a).endsWith('page.jxa'))) ran++; }; t.after(() => { world.hold = null; });
  preview.load(file, null, cx); preview.clear(); await new Promise((r) => setTimeout(r, 400)); assert.equal(ran, 0);
  preview.source.page = true; preview.load(file, null, cx); await until('source', () => preview.code); v.part.size = { width: 500, height: 700 }; v.render(cx); await new Promise((r) => setTimeout(r, 200));
  assert.equal(ran, 0); assert.match(preview.facts(), /B$/); assert.equal(preview.source.markdown, false);
  find(v.render(cx), 'pv-source').handlers.on_click({}, cx); await until('drawn on request', shown); assert.equal(ran, 1); preview.clear();
});

test('a sideways photo is measured the way it is drawn', async () => {
  const flat = path.join(tmp, 'flat.jpg'), photo = path.join(tmp, 'photo.jpg');
  execFileSync('sips', ['-s', 'format', 'jpeg', '-z', '50', '80', path.join(repo, '图 片.png'), '--out', flat], { stdio: 'ignore' });
  const jpeg = fs.readFileSync(flat), exif = Buffer.from('457869660000' + '4d4d002a00000008' + '0001' + '0112000300000001' + '00060000' + '00000000', 'hex');
  const length = Buffer.alloc(2); length.writeUInt16BE(exif.length + 2);
  fs.writeFileSync(photo, Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1]), length, exif, jpeg.subarray(2)]));
  const [a, b] = await Promise.all([flat, photo].map(async (p) => media.loadImage(await media.locate(null, p), quiet)));
  assert.deepEqual([a.width, a.height, b.width, b.height], [80, 50, 50, 80]);
});

test('the video window and a preview tab leave the tree where it is, until the space changes', async () => {
  const last = { root: '/x', on: null, space: 's1' };
  world.terminals = [{ address: 't1', labels: { 'herdr.media': '1' } }];
  assert.equal(host.location(last), null);
  assert.equal(host.location({ ...last, space: 's0' }).root, repo);
  world.terminals = undefined; world.panes = [{ pane: 'p1' }];
  assert.equal(host.location(last), null); assert.equal(host.location(null).root, repo);
  world.panes = undefined; assert.equal(host.location(last).root, repo);
});

test('Download in the menu of a remote file starts one download in the panel', async () => {
  const v = await panel(), asked = []; v.part.downloads.download = (on, file) => asked.push([on, file]);
  world.props = { path: '/far/a.bin', relative: 'a.bin', dir: false, on: 'mm', overlay: 'o2' };
  world.props.part = 'menu';
  const menu = new Files(); menu.init({}, cx);
  menu.part.choose(menu.part.list.findIndex((i) => i?.[0] === 'download'), cx);
  world.props = { bare: true, lang: 'en' };
  v.render(cx); v.render(cx); await until('asked', () => asked.length);
  assert.deepEqual(asked, [['mm', '/far/a.bin']]); assert.ok(world.closed.includes('o2'));
});

test('search finds tracked and new files, not ignored ones', async () => {
  const v = await panel(), type = async (q) => { v.part.input.set_value(q); v.part.find(cx); await until(q, () => v.part.hits); const h = v.part.hits; return h.map((r) => r.path); };
  assert.deepEqual(await type('one'), ['new/one.txt']);
  v.part.hits = null; assert.equal((await type('i.js'))[0], '\0none');
  v.render(cx); v.part.key({ key: 'escape' }, cx); assert.equal(v.part.hits, null);
});

test('the menu acts on the row, and only offers what works there', async () => {
  const v = await panel(); world.overlays.length = 0;
  find(v.render(cx), 'files-rows').handlers.on_item_secondary_click('README.md', {}, cx);
  world.props = { ...world.overlays[0].props, overlay: 'o1' };
  const menu = new Files(); menu.init({}, cx);
  const drawn = text(menu.render(cx));
  for (const label of ['Copy path', 'Rename…', 'Move to Trash', 'Open terminal here']) assert.ok(drawn.includes(label), label);
  const at = menu.part.list.findIndex((i) => i?.[1] === 'Copy path');
  find(menu.render(cx), `mi-${at}`).handlers.on_click({}, cx);
  assert.equal(world.clip, path.join(repo, 'README.md')); assert.ok(world.closed.includes('o1'));
  world.props = { ...world.props, on: 'mm' };
  const far = new Files(); far.init({}, cx);
  assert.ok(!/Trash|Finder|default app/.test(text(far.render(cx))));
  world.props = { bare: true, lang: 'en' };
});

test('renaming keeps other files safe', async () => {
  const p = path.join(repo, 'src/a.js');
  assert.match(await host.rename(p, 'deep', null), /taken/); assert.match(await host.rename(p, 'x/y', null), /can't/);
  assert.equal(await host.rename(p, 'c.js', null), null); assert.ok(fs.existsSync(path.join(repo, 'src/c.js')));
  assert.equal(await host.rename(path.join(repo, 'src/c.js'), 'C.js', null), null); assert.ok(fs.readdirSync(path.join(repo, 'src')).includes('C.js'));
});

test('a change on disk shows up by itself', async () => {
  const v = await panel(); fs.writeFileSync(path.join(repo, 'later.txt'), 'x');
  v.part.place.looked = 0; world.watches.at(-1).fire([path.join(repo, 'later.txt')]);
  await until('later.txt', () => row(v, 'later.txt'));
});

test('a link renamed to the name of its target leaves both alone', async () => {
  const at = (name) => path.join(tmp, name);
  fs.writeFileSync(at('config.prod'), 'keep me'); fs.symlinkSync('config.prod', at('config'));
  fs.mkdirSync(at('v2')); fs.symlinkSync('v2', at('current'));
  assert.match(await host.rename(at('config'), 'config.prod', null), /taken/); assert.match(await host.rename(at('current'), 'v2', null), /taken/);
  assert.equal(fs.readFileSync(at('config.prod'), 'utf8'), 'keep me'); assert.deepEqual(fs.readdirSync(at('v2')), []);
  assert.equal(await host.rename(at('config'), 'Config', null), null); assert.equal(fs.readlinkSync(at('Config')), 'config.prod');
  assert.equal(await host.rename(at('v2'), 'V2', null), null); assert.ok(fs.readdirSync(tmp).includes('V2'));
});

test('a commit the watch can\'t see clears the marks', async () => {
  const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]);
  fs.writeFileSync(path.join(repo, 'data.txt'), 'changed');
  const v = await panel(), { place } = v.part; assert.equal(place.git.mark(path.join(repo, 'data.txt')), 'M');
  git('add', '-A'); git('commit', '-qm', 'y');
  place.dirty = false; v.part.tick(cx); assert.equal(place.busy, false);
  place.looked -= 11000; v.part.tick(cx);
  await until('no marks', () => !place.git.mark(path.join(repo, 'data.txt')));
});

test('two panels start one download', async () => {
  const [a, b] = [await panel(), await panel()], asked = []; for (const v of [a, b]) v.part.downloads.download = (_on, file) => asked.push(file);
  host.askDownload('/far/b.bin', 'mm'); a.render(cx); b.render(cx); a.render(cx);
  await new Promise((r) => setTimeout(r, 50)); assert.deepEqual(asked, ['/far/b.bin']);
});

test('every icon exists', () => {
  const mods = new URL('../../mods/files-media/', import.meta.url), used = new Set();
  for (const name of fs.readdirSync(mods).filter((n) => n.endsWith('.js'))) {
    const code = fs.readFileSync(new URL(name, mods), 'utf8');
    for (const m of code.matchAll(/mods\/files-media\/([\w/-]+\.svg)/g)) used.add(m[1]);
    for (const m of code.matchAll(/(?:\bicon\(|\["|return \["|iconButton\("[\w-]+", )"?([a-z][a-z0-9-]*)"/g)) if (['menu.js', 'panel.js', 'preview.js', 'lib.js'].includes(name)) used.add(`icons/${m[1]}.svg`);
  }
  assert.ok(used.has('icons/download.svg') && used.size > 20);
  for (const file of used) assert.ok(fs.existsSync(new URL(file, mods)), file);
});

test('a preview comes back with its folder, and Escape ends a full one', async () => {
  const v = await panel(), { preview } = v.part;
  v.part.activate('README.md', cx); await until('open', () => preview.data);
  world.cwd = tmp; v.part.follow(cx); assert.equal(preview.path, null);
  world.cwd = repo; v.part.follow(cx); assert.equal(preview.path, path.join(repo, 'README.md')); assert.equal(v.part.selected, 'README.md');
  v.part.full = true; v.part.key({ key: 'escape' }, cx); assert.deepEqual([preview.path, v.part.full], [null, false]);
});

test('a key in plain text shows as text, a Keynote file as a document', async () => {
  const v = await panel(), { preview } = v.part;
  fs.writeFileSync(path.join(tmp, 'server.key'), '-----BEGIN-----\n'); fs.writeFileSync(path.join(tmp, 'talk.key'), 'PK\0\0');
  preview.load(path.join(tmp, 'server.key'), null, cx); await until('text', () => preview.data); assert.equal(preview.data.kind, 'text');
  preview.media.open = () => {}; // Quick Look would take its 10 seconds on this one
  preview.load(path.join(tmp, 'talk.key'), null, cx); await until('document', () => preview.kind); assert.equal(preview.kind, 'document');
  preview.clear();
});

test('a closed preview gives its picture slot back', async () => {
  const a = await panel(), slot = a.part.preview.media.viewer.slot; await a.close(); await a.close();
  const b = await panel(), c = await panel(); assert.equal(b.part.preview.media.viewer.slot, slot); assert.notEqual(c.part.preview.media.viewer.slot, slot);
});

test('search forgets a renamed file', async () => {
  const v = await panel(); v.part.input.set_value('README'); v.part.find(cx); await until('hits', () => v.part.hits);
  assert.equal(v.part.hits[0].path, 'README.md');
  assert.equal(await host.rename(path.join(repo, 'README.md'), 'README2.md', null), null);
  v.part.place.dirty = true; v.part.look(cx); // dirty as a watch or a rename leaves it
  await until('new name', () => v.part.hits.map((h) => h.path).join() === 'README2.md');
});
