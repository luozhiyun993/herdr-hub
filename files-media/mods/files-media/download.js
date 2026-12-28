// Saves files from other machines to ~/Downloads. download.sh does the copying on its own;
// this starts it, shows how far each one is, and cancels it by removing its folder.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, exec, notify, theme } from "herdr";
import { basename, fileSize } from "./lib.js";
import { SHELL, locate } from "./media.js";
import { say } from "./text.js";

// Seconds of the panel's timer (it rests while the Mac sleeps) before an answer counts as lost. Only the steps
// before download.sh runs are timed; the slow one asks the other machine and ends by itself within 30.
const GIVE_UP = 120;
const folder = () => `${appHome()}/data/files-media/downloads`;

// Every download: id, state, bytes so far, when and where this run began, message, meta.
// It runs as long as something holds its lock. A finished one is listed for a day.
const LIST = `${SHELL}cd "$1" 2>/dev/null || exit 0
for d in *; do
  case $d in *[!0-9a-f]*) continue ;; esac
  [ -f "$d/meta.json" ] || continue
  if [ -f "$d/saved" ]; then
    [ -z "$(find "$d/saved" -mtime +0)" ] || { rm -rf "$d"; continue; }
    state=saved
  elif perl -e 'open(F, "<", $ARGV[0]) or exit 1; exit(flock(F, 5) ? 1 : 0)' "$d/lock"; then state=running
  else state=error; fi
  printf '%s\\0' "$d" "$state" "$(bytes "$d/part" 2>/dev/null)" "$(cat "$d/begin" 2>/dev/null)"
  cat "$d/$state" 2>/dev/null; printf '\\0'
  cat "$d/meta.json"; printf '\\0'
done`;

// Returns once the script has its lock, or gave up because another one has it.
const START = `mkdir -p "$4" && printf %s "$5" > "$4/meta.json" || exit 1
sh "$0" "$1" "$2" "$3" "$4" "$HOME/Downloads" </dev/null >/dev/null 2>&1 &
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25; do
  [ "$(cat "$4/run" 2>/dev/null)" = $! ] && break
  kill -0 $! 2>/dev/null || break
  sleep 0.1
done`;

function reason(error) {
  const [code] = error.split(" ", 1), detail = error.slice(code.length + 1);
  switch (code) {
    case "changed": return say("The remote file changed", "远端文件已改变");
    case "lost": return say("Connection lost, or the file can't be read", "连接中断或文件无法读取");
    case "full": return say("Can't write, the disk may be full", "写入失败，磁盘可能已满");
    case "save": return say(`Can't save to Downloads: ${detail}`, `无法保存到“下载”：${detail}`);
    default: return say("Interrupted", "下载中断");
  }
}

// "380 KB/s · 12 min left", from this run's average.
function pace({ begin, bytes, meta }) {
  const [at, from] = begin.split(" ").map(Number), rate = (bytes - from) / (Date.now() / 1000 - at);
  if (!(rate > 0)) return null;
  const minutes = Math.ceil((meta.size - bytes) / rate / 60), h = Math.floor(minutes / 60), m = minutes % 60;
  return `${fileSize(rate)}/s · ${h ? say(`${h} h ${m} min left`, `剩 ${h} 小时 ${m} 分`) : say(`${m} min left`, `剩 ${m} 分钟`)}`;
}

function describe({ state, text, bytes, begin, meta }) {
  if (state === "saved") return `${say("Saved to Downloads", "已保存到“下载”")} · ${fileSize(meta.size)}`;
  if (state === "error") return reason(text);
  if (bytes >= meta.size) return say("Checking…", "校验中…");
  return [`${Math.floor(bytes / meta.size * 100)}%`, `${(bytes / 1e6).toFixed(1)} / ${(meta.size / 1e6).toFixed(1)} MB`, pace({ begin, bytes, meta })].filter(Boolean).join(" · ");
}

export class Downloads {
  constructor(cx) {
    this.jobs = []; this.asked = new Map(); this.reading = null; this.ticks = 0;
    // Another copy of the panel may have started one, so look now and then even when idle.
    cx.timer.every(1000, cx => {
      const tick = this.ticks++;
      this.giveUp(cx);
      if (!this.reading && (tick % 10 === 0 || this.jobs.some(job => job.state === "running"))) cx.spawn(cx => this.refresh(cx));
    });
  }

  async refresh(cx) {
    while (this.reading) await this.reading; // it may have looked too early
    const reading = this.reading = this.read(cx);
    this.readSince = this.ticks;
    try { await reading; } finally { if (this.reading === reading) this.reading = null; }
  }

  async read(cx) {
    const r = await exec("sh", ["-c", LIST, "downloads", folder()]);
    if (r.code !== 0 || r.stdout === this.last) return;
    const fields = r.stdout.split("\0"), jobs = [];
    for (let i = 0; i + 5 < fields.length; i += 6) {
      const [id, state, bytes, begin, text, meta] = fields.slice(i, i + 6);
      try { jobs.push({ id, state, bytes: Number(bytes), begin, text, meta: JSON.parse(meta) }); } catch { /* being written */ }
    }
    jobs.sort((a, b) => a.meta.at - b.meta.at);
    for (const job of jobs) {
      if (job.state === "running" || this.jobs.find(j => j.id === job.id)?.state !== "running") continue;
      const saved = job.state === "saved", name = basename(job.meta.path);
      notify(saved ? { title: say("Download finished", "下载完成"), body: name, level: "success" }
        : { title: say("Download stopped", "下载停止"), body: `${name}: ${reason(job.text)}`, level: "error" });
    }
    this.jobs = jobs; this.last = r.stdout;
    cx.notify();
  }

  // Runs one action at a time per key, then shows the result. After each wait the action asks alive():
  // once given up on, it must not go on, as it may have been asked for again.
  act(key, cx, action) {
    if (this.asked.has(key)) return;
    const ask = { since: this.ticks }, alive = () => this.asked.get(key) === ask;
    this.asked.set(key, ask);
    cx.notify();
    cx.spawn(async cx => {
      try { await action(cx, alive); }
      catch (error) { if (alive()) notify({ title: say("Can't download", "无法下载"), body: String(error?.message ?? error), level: "error" }); }
      try { await this.refresh(cx); }
      finally { if (alive()) this.asked.delete(key); cx.notify(); }
    });
  }

  // An answer that never comes must not keep a button busy, or the list still, for good.
  giveUp(cx) {
    const lost = since => this.ticks - since >= GIVE_UP;
    if (this.reading && lost(this.readSince)) this.reading = null;
    for (const [key, { since }] of this.asked) {
      if (!lost(since)) continue;
      this.asked.delete(key);
      notify({ title: say("No answer", "没有响应"), body: say("Try again", "请重试"), level: "error" });
      cx.notify();
    }
  }

  find(on, path, state) { return this.jobs.find(job => job.state === state && job.meta.on === on && job.meta.path === path); }

  // One folder per version of a file, so a stopped download of the same version continues.
  download(on, path, cx) {
    this.act(`${on}:${path}`, cx, async (cx, alive) => {
      await this.refresh(cx);
      if (!alive() || this.find(on, path, "running")) return;
      const { id, size, version } = await locate(on, path), stopped = this.find(on, path, "error");
      if (alive() && stopped && stopped.id !== id) await this.erase(stopped);
      if (!alive()) return;
      const r = await exec("sh", ["-c", START, `${appHome()}/mods/files-media/download.sh`, on, path, version, `${folder()}/${id}`, JSON.stringify({ on, path, size, at: Date.now() })]);
      if (r.code !== 0) throw new Error(r.stderr.trim());
    });
  }

  // The script may be writing there, so try twice.
  erase(job) { return exec("sh", ["-c", 'rm -rf "$1" || { sleep 1; rm -rf "$1"; }', "erase", `${folder()}/${job.id}`]); }

  async reveal(job) {
    const r = await exec("open", ["-R", job.text]);
    if (r.code !== 0) notify({ title: say("The file is no longer in Downloads", "文件已不在“下载”文件夹"), level: "error" });
  }

  button(on, path) {
    const t = theme(), busy = this.asked.has(`${on}:${path}`) || Boolean(this.find(on, path, "running")), color = busy ? t.dim : t.muted;
    return h_flex().id("file-download").flex_none().h(22).px(7).gap(4).items_center().rounded(6).text_size(11.5).text_color(color)
      .when(!busy, el => el.cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground))
        .tooltip(say("Save the original to Downloads", "保存原文件到“下载”文件夹")).on_click((_e, cx) => this.download(on, path, cx)))
      .child(svg("mods/files-media/icons/download.svg").size(13).text_color(color))
      .child(busy ? say("Downloading", "下载中") : say("Download", "下载"));
  }

  row(job) {
    const t = theme(), { id, state, bytes, meta } = job, saved = state === "saved";
    const link = (name, label, action) => div().id(`${name}-${id}`).flex_none().cursor_pointer().text_color(t.muted)
      .hover(s => s.text_color(t.foreground)).on_click((_e, cx) => action(cx)).child(label);
    return v_flex().flex_none().px(14).py(6).gap(3).text_size(11.5)
      .child(h_flex().gap(10).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(12).child(basename(saved ? job.text : meta.path)))
        .when(saved, el => el.child(link("reveal", say("Show in Finder", "在 Finder 中显示"), () => this.reveal(job))))
        .when(state === "error", el => el.child(link("resume", say("Continue", "继续"), cx => this.download(meta.on, meta.path, cx))))
        .child(link("remove", saved ? "✕" : say("Cancel", "取消"), cx => this.act(id, cx, () => this.erase(job)))))
      .child(div().truncate().text_color(state === "error" ? t.ansi1 : t.dim).child(describe(job)))
      .when(state === "running", el => el.child(div().w_full().h(3).rounded(2).bg(t.border).relative()
        .child(div().absolute().left(0).top(0).h(3).rounded(2).bg(t.accent).w(`${(meta.size ? Math.min(1, bytes / meta.size) * 100 : 100).toFixed(2)}%`))));
  }

  list() {
    return v_flex().id("downloads").flex_none().max_h(190).overflow_y_scrollbar().border_t(1).border_color(theme().border).children(this.jobs.map(job => this.row(job)));
  }
}
