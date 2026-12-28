// page.jxa on its own: what it draws, and that a page reaches no network. The servers here stand in for the internet.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram'; import fs from 'node:fs'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';

const script = new URL('../../mods/files-media/page.jxa', import.meta.url).pathname;
let tmp;
before(() => { tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'files-media-page-'))); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

async function draw(name, html, width = 320, view = 240) {
  const file = path.join(tmp, `${name}.html`), out = path.join(tmp, `${name}.jpg`);
  if (html !== null) fs.writeFileSync(file, `<!doctype html><meta charset=utf-8><style>body{margin:0}</style>${html}`);
  const failed = await new Promise((done) => execFile('perl', ['-e', 'alarm 25; exec @ARGV', 'osascript', '-l', 'JavaScript', script, file, String(width), String(view), out], (e) => done(e)));
  if (failed) return { failed, out };
  const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', out], { encoding: 'utf8' }).trim().split(',').map(Number);
  // The color at a point of the page: "red", "blue" or "" for another.
  const color = (x, y) => { const p = execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-vf', `format=rgb24,crop=1:1:${x * 2}:${y * 2}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']); return p[0] > 200 && p[2] < 60 ? 'red' : p[2] > 200 && p[0] < 60 ? 'blue' : ''; };
  return { out, w, h, color, info: JSON.parse(fs.readFileSync(`${out}.json`, 'utf8')) };
}
const box = (color, height, more = '') => `<div style="height:${height}px;background:${color};${more}"></div>`;

test('drawing', { concurrency: 3 }, async (t) => {
  await Promise.all([
    t.test('a page that scrolls itself still starts at its top', async () => {
      const p = await draw('scrolled', box('red', 200) + box('blue', 900) + '<script>scrollTo(0, 300)</script>');
      assert.deepEqual([p.h, p.color(10, 10), p.color(10, 190), p.color(10, 210), p.color(10, 1090)], [2200, 'red', 'red', 'blue', 'blue']);
    }),
    t.test('a page a little taller than the view keeps its fixed header, once', async () => {
      const p = await draw('fixed', box('red', 70, 'position:fixed;top:0;width:100%') + box('blue', 260));
      assert.deepEqual([p.h, p.color(10, 5), p.color(10, 65), p.color(10, 80), p.color(10, 255)], [520, 'red', 'red', 'blue', 'blue']);
    }),
    t.test('a page that grows when scrolled is drawn as far as it grew', async () => {
      const p = await draw('grows', box('blue', 900) + `<script>addEventListener('scroll', () => { if (!window.more) { more = 1; document.body.insertAdjacentHTML('beforeend', '${box('red', 800)}'); } })</script>`);
      assert.deepEqual([p.h, p.color(10, 890), p.color(10, 1690), p.info.cut], [3400, 'blue', 'red', false]);
    }),
    t.test('100vh is one view, and a very long page is cut', async () => {
      const p = await draw('long', box('red', 0, 'height:100vh') + box('blue', 20000));
      assert.deepEqual([p.h, p.color(10, 235), p.color(10, 245), p.info.cut], [16000, 'red', 'blue', true]);
    }),
    t.test('noise that packs badly stays below what image() takes', async () => {
      const p = await draw('noise', `<canvas id=c width=3000 height=8000 style="width:1500px;height:4000px;display:block"></canvas><script>const x = c.getContext('2d'), d = x.createImageData(3000, 8000); for (let i = 0, s = 1; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : (s = s * 16807 % 2147483647) & 255; x.putImageData(d, 0, 0)</script>`, 1500, 800);
      assert.ok(!p.failed); assert.ok(fs.statSync(p.out).size < 16 * 1024 * 1024); assert.equal(p.h, 8000);
    }),
    t.test('a file that is gone, or a script that never ends, is an error and leaves no picture', async () => {
      const [gone, loop] = await Promise.all([draw('gone', null), draw('loop', '<script>for (;;);</script>')]);
      for (const p of [gone, loop]) { assert.ok(p.failed); assert.ok(!fs.existsSync(p.out)); }
    }),
  ]);
});

test('a page reaches no network', async (t) => {
  const hits = [], servers = [], url = {};
  for (const name of ['img', 'css', 'fetch', 'beacon', 'ws', 'iframe', 'refresh', 'redirect', 'preconnect', 'prefetch', 'download', 'form', 'worker', 'turn']) {
    const s = net.createServer((c) => { hits.push(name); c.on('error', () => {}); c.destroy(); }); await new Promise((r) => s.listen(0, '127.0.0.1', r)); servers.push(s); url[name] = `127.0.0.1:${s.address().port}`;
  }
  const udp = dgram.createSocket('udp4'); udp.on('message', () => hits.push('stun')); await new Promise((r) => udp.bind(0, '127.0.0.1', r));
  t.after(() => { for (const s of servers) s.close(); udp.close(); });
  const all = `<link rel=preconnect href="http://${url.preconnect}"><link rel=prefetch href="http://${url.prefetch}"><link rel=stylesheet href="http://${url.css}/x.css"><img src="http://${url.img}/x"><iframe src="http://${url.iframe}"></iframe>
    <a id=a download href="http://${url.download}/x">x</a><form id=f action="http://${url.form}" target=t></form><iframe name=t></iframe><p id=rtc>
    <script>const go = (f) => { try { f(); } catch {} }; go(() => fetch('http://${url.fetch}', { mode: 'no-cors' }).catch(() => 0)); go(() => navigator.sendBeacon('http://${url.beacon}', 'x')); go(() => new WebSocket('ws://${url.ws}'));
    go(() => a.click()); go(() => f.submit()); go(() => new Worker(URL.createObjectURL(new Blob(["fetch('http://${url.worker}', { mode: 'no-cors' })"]))));
    for (const w of [window, document.body.appendChild(document.createElement('iframe')).contentWindow]) go(() => { const p = new w.RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${udp.address().port}' }, { urls: 'turn:${url.turn}?transport=tcp', username: 'a', credential: 'b' }] }); p.createDataChannel('x'); p.createOffer().then((o) => p.setLocalDescription(o)); });</script>`;
  const pages = await Promise.all([draw('net', all), draw('refresh', `<meta http-equiv=refresh content="0;url=http://${url.refresh}">`), draw('redirect', `<script>location.href = 'http://${url.redirect}'</script>`)]);
  assert.ok(!pages[0].failed); assert.ok(pages[0].info.net >= 3);
  await new Promise((r) => setTimeout(r, 500)); assert.deepEqual(hits, []);
});
