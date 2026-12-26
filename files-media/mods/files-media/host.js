// What the panel asks of the machine: folders, Git, previews, and the menu's actions.
import { exec, home, focused, spaces, panes, terminals, readTextFile, run, notify, window, setShared } from "herdr";
import * as S from "./scripts.js";
import { parseListing, parseStatus, compareEntries, textKind, basename, dirname, join } from "./lib.js";
import { LABEL } from "./player.js";
import { w } from "./text.js";

const sh = (script, args, options = {}) => exec("sh", ["-c", script, "files-media", ...args], options);
const mac = () => window()?.platform === "macos";

/** The folder the focused pane is in, on its machine. Null to stay at `last`: while a preview tab or
 *  the video window (its terminal has a label) has the focus in the same space. */
export function location(last) {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const ours = pane && !pane.terminal || f?.terminal && terminals().some((k) => k.address === f.terminal && k.labels?.[LABEL]);
  if (ours && last?.root && last.space === (space?.id ?? null)) return null;
  const on = !ours && f?.pane === null && f.terminal ? (f.terminal.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { root: (!ours && (pane?.cwd || f?.cwd)) || space?.folder || null, on, space: space?.id ?? null };
}

// A Windows machine has no sh: list its folders one by one, without Git. Links keep directory attributes even when
// dangling, so check their target; other reparse points (OneDrive's folders) have no LinkType and are folders.
const noShell = (on, e) => Boolean(on) && String(e).includes("cannot start sh: program not found");
async function listWindows(root, folders, on) {
  const found = new Map();
  for (const folder of folders) {
    // PowerShell reads curly single quotes as quotes too, so they're doubled like '.
    const r = await exec("powershell", ["-NoProfile", "-Command", "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); & { param($p) @(Get-ChildItem -LiteralPath $p -Force -ErrorAction Stop | Where-Object Name -ne '.git' | Select-Object -First 1001 | ForEach-Object { @{ name=$_.Name; dir=($_.PSIsContainer -and (-not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -or -not $_.LinkType -or ($_.Target -and [IO.Directory]::Exists(([IO.Path]::Combine([IO.Path]::GetDirectoryName($_.FullName), $_.Target[0])))))) } }) | ConvertTo-Json -Compress } '" + join(root, folder).replace(/['‘’‚‛]/g, "$&$&") + "'"], { on });
    if (r.code !== 0) { if (!folder) throw new Error(r.stderr.trim() || w("noFolder")); found.set(folder, null); continue; }
    const entries = [JSON.parse(r.stdout || "[]")].flat();
    found.set(folder, { entries: entries.slice(0, 1000).map((e) => ({ ...e, link: false, ignored: false })).sort(compareEntries), more: entries.length > 1000 });
  }
  return { real: root, repo: null, noShell: true, folders: found };
}

export async function list(root, folders, on) {
  let r;
  try { r = await sh(S.LIST, [root, ...folders], { on }); }
  catch (e) { if (noShell(on, e)) return listWindows(root, folders, on); throw e; }
  if (r.code !== 0) throw new Error(r.stderr.trim() || w("noFolder"));
  return parseListing(r.stdout);
}

export async function status(top, root, on) {
  const r = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--no-renames"], { cwd: top, on, timeout: 60000 });
  return r.code === 0 ? parseStatus(r.stdout, top, root) : null;
}

export async function allFiles(root, on) {
  const [r, gone] = await Promise.all([sh(S.FILES, [root], { on, timeout: 20000 }),
    // Git still lists tracked files that were deleted or renamed.
    exec("git", ["ls-files", "-d", "-z"], { cwd: root, on, timeout: 20000 }).catch(() => null)]);
  const files = r.stdout.split("\0"), deleted = new Set(gone?.code === 0 ? gone.stdout.split("\0") : []);
  files.pop(); // the last one ends with a NUL, or was cut off
  return [...new Set(files.map((f) => f.replace(/^\.\//, "")))].filter((f) => !deleted.has(f));
}

const TEXT_LIMIT = 400000;

/** What a preview shows of a file that isn't media: { kind: "markdown" | "text" | "info", ... }. */
export async function preview(path, on) {
  const kind = textKind(path);
  if (kind === "info") return facts(path, on);
  let r;
  try { r = await sh(S.HEAD, [path, String(TEXT_LIMIT)], { on }); }
  catch (e) {
    if (!noShell(on, e)) throw e;
    const text = await readTextFile(path, { on });
    if (text === null) return { kind: "info", note: w("gone"), gone: true };
    return text.includes("\0") ? { kind: "info", note: w("noPreview") } : { kind, text: text.length > TEXT_LIMIT ? `${text.slice(0, TEXT_LIMIT)}\n${w("truncated")}` : text };
  }
  if (r.code === 4) return { kind: "info", note: w("gone"), gone: true };
  const cut = r.stdout.indexOf("\0");
  if (r.code !== 0 || cut < 0) throw new Error(r.stderr.trim() || w("noPreview"));
  const size = Number(r.stdout.slice(0, cut));
  let text = r.stdout.slice(cut + 1);
  if (text.includes("\0")) return facts(path, on);
  if (size > TEXT_LIMIT) text = `${text.replace(/\uFFFD+$/, "")}\n${w("truncated")}`;
  return { kind, text, size };
}

async function facts(path, on) {
  let r;
  try { r = await sh(S.FACTS, [path], { on }); }
  catch (e) { if (noShell(on, e)) return { kind: "info", note: w("noPreview") }; throw e; }
  if (r.code === 4) return { kind: "info", note: w("gone"), gone: true };
  const [numbers, about] = r.stdout.split("\n");
  const [size, time] = (numbers ?? "").split(" ").map(Number);
  return { kind: "info", size, time: time ? time * 1000 : null, about: about ?? "", note: w("noPreview") };
}

const failed = (e) => notify({ title: w("failed"), body: String(e?.message ?? e).slice(0, 300), level: "error" });
async function must(promise) {
  const r = await promise;
  if (r.code !== 0) throw new Error(r.stderr.trim() || `exit ${r.code}`);
}
/** Tells every panel to look again: a watch only covers this computer. */
export const changed = () => setShared("files-media.changed", Date.now());

export const openFile = (path) => must(exec(mac() ? "open" : "xdg-open", [path])).catch(failed);
export const reveal = (path) => must(mac() ? exec("open", ["-R", path]) : exec("xdg-open", [dirname(path)])).catch(failed);
export const openTab = (path, on) => run("tab.new", { mod: "files-media", name: basename(path), props: { part: "file", path, on: on ?? null } });
export const openTerminal = (folder, space) => run("tab.new", { folder, ...(space ? { space } : {}) });
export const trash = (path) => must(sh(S.TRASH, [path]))
  .then(() => { changed(); notify({ title: w("trashed"), body: basename(path), level: "info" }); }).catch(failed);

/** The menu closes before a download is done, so a panel starts it. */
export const askDownload = (path, on) => setShared("files-media.download", { path, on, at: Date.now() });

/** Resolves with null, or with what's wrong with the name. */
export async function rename(path, name, on) {
  if (!name.trim() || name.includes("/") || name === "." || name === "..") return w("badName");
  if (name === basename(path)) return null;
  const r = await sh(S.RENAME, [path, `${dirname(path).replace(/\/$/, "")}/${name}`], { on }).catch((e) => ({ code: 1, stderr: String(e) }));
  if (r.code === 17) return w("taken");
  if (r.code !== 0) return r.stderr.trim() || w("failed");
  changed();
  return null;
}

export const short = (path) => { const h = home(); return path === h ? "~" : path.startsWith(`${h}/`) ? `~${path.slice(h.length)}` : path; };
export const isMac = mac;
