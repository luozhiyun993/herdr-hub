import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../../mods/files-media/lib.js';

test('paths', () => {
  assert.equal(L.join('/', 'a'), '/a'); assert.equal(L.join('/r', ''), '/r');
  assert.equal(L.dirname('a'), ''); assert.equal(L.dirname('/a'), '/'); assert.equal(L.dirname('a/b/c'), 'a/b');
  assert.equal(L.extension('.gitignore'), ''); assert.equal(L.extension('a.TAR.GZ'), 'gz');
  assert.equal(L.stemLength('photo.final.png'), 11); assert.equal(L.stemLength('.env'), 4);
});
test('kinds and icons', () => {
  for (const [name, kind] of [['/a/x.PNG', 'image'], ['x.heic', 'image'], ['x.pdf', 'document'], ['x.mp4', 'video'], ['x.opus', 'audio'], ['x.zip', null], ['Makefile', null]]) assert.equal(L.mediaKind(name), kind, name);
  assert.equal(L.textKind('README.md'), 'markdown'); assert.equal(L.textKind('x.zip'), 'info'); assert.equal(L.textKind('Makefile'), 'text');
  assert.equal(L.fileIcon('package-lock.json')[0], 'lock'); assert.equal(L.fileIcon('package.json')[0], 'braces'); assert.equal(L.fileIcon('.gitignore')[0], 'cog');
});
test('order: folders, then numbers by value', () => {
  const e = (name, dir = false) => ({ name, dir });
  assert.deepEqual([e('file10'), e('file2'), e('Beta', true), e('a'), e('alpha', true)].sort(L.compareEntries).map((x) => x.name), ['alpha', 'Beta', 'a', 'file2', 'file10']);
});
test('status', () => {
  const s = L.parseStatus(' M src/a/b.js\0?? new/\0D  gone.txt\0UU both.txt\0', '/r', '/r');
  assert.equal(s.mark('/r/src/a/b.js'), 'M'); assert.equal(s.mark('/r/new/deep/x'), 'A'); assert.equal(s.mark('/r/newer'), null);
  assert.equal(s.mark('/r/both.txt'), 'U'); assert.ok(s.changed('/r/src') && s.changed('/r/src/a')); assert.ok(!s.changed('/r/other'));
});
test('search ranks names over folders and needs every word', () => {
  const files = ['src/panel/index.js', 'src/panel.js', 'docs/panel-notes.md', 'src/other.js'];
  assert.deepEqual(L.search(files, 'panel'), ['src/panel.js', 'docs/panel-notes.md', 'src/panel/index.js']);
  assert.deepEqual(L.search(files, 'panel md'), ['docs/panel-notes.md']); assert.deepEqual(L.search(files, 'zzz'), []);
});
test('sizes', () => {
  assert.deepEqual([0, 999, 1536, 2.5e6, 3e9, NaN].map(L.fileSize), ['0 B', '999 B', '2 KB', '2.5 MB', '3.0 GB', '']);
});
