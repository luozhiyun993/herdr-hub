// A stand-in for the "herdr" module: exec really runs, the rest records or returns `world`.
import fs from 'node:fs';
import { spawn } from 'node:child_process';

export const world = globalThis.__world ??= { appHome: '', cwd: null, on: null, props: {}, runs: [], notices: [], overlays: [], closed: [], shared: {}, watches: [] };
export async function exec(cmd, args = [], options = {}) {
  await world.hold?.(cmd, args); // a test can delay a program, or lose it
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: options.cwd, env: process.env });
    const out = [], err = [];
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => err.push(d));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') }));
  });
}
export const appHome = () => world.appHome;
export const home = () => process.env.HOME;
export const checking = () => false;
export const props = () => world.props;
export const window = () => ({ visible: world.visible ?? true, active: true, platform: process.platform === 'darwin' ? 'macos' : 'linux' });
export const theme = () => new Proxy({}, { get: (_t, name) => String(name) });
export const layout = () => world.layout ?? null;
export const settings = () => ({ zoom: 1, font_family: 'Mono', font_size: 14 });
export const spaces = () => world.spaces ?? [{ id: 's1', active: true, machine: world.on, folder: world.cwd }];
export const focused = () => ({ space: 's1', pane: 'p1', terminal: 't1', cwd: world.cwd });
export const readTextFile = async (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
export const terminals = () => world.terminals ?? [];
export const machines = () => [{ name: null, layout: 'ready' }];
export const hc = async () => ({ code: 0, stdout: world.screen ?? '', stderr: '' });
export const panes = () => world.panes ?? [{ pane: 'p1', terminal: 't1', cwd: world.cwd }];
export const run = (name, args) => { world.runs.push({ name, args }); world.onRun?.(name, args); };
export const notify = (n) => { world.notices.push(n); };
export const openOverlay = (spec) => { world.overlays.push(spec); return 'o1'; };
export const closeOverlay = (id) => { world.closed.push(id); };
export const shared = (key) => world.shared[key];
export const setShared = (key, value) => { world.shared[key] = value; };
export const nextCommand = () => new Promise(() => {});
export const watchFolder = (dir) => { let done; const p = new Promise((r) => { done = r; }); p.cancel = () => done([]); world.watches.push({ dir, fire: done }); return p; };
