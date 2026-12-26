// Play, pause and seek for one playback folder (see audio.jxa), for the panel's audio
// and for the video window, whose title and control bars are copies of this mod too.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { writeFile } from "fs/promises";
import { appHome, closeOverlay, exec, openOverlay, props, readTextFile, theme } from "herdr";
import { playFolder } from "./media.js";
import { say } from "./text.js";

const HOME = () => `${appHome()}/mods/files-media`;
export const LABEL = "herdr.media";

export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0)), h = Math.floor(s / 3600), two = n => String(n).padStart(2, "0");
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

export class Playback {
  constructor(dir = null) { this.dir = dir; this.state = null; this.seq = 0; }

  async startAudio(file, alive) {
    const dir = await playFolder();
    await writeFile(`${dir}/hb`, "");
    if (!alive()) { await exec("rm", ["-rf", dir]); return; }
    this.dir = dir; this.state = null;
    await exec("sh", ["-c", 'osascript -l JavaScript "$1" "$2" "$3" </dev/null >/dev/null 2>&1 &', "audio", `${HOME()}/audio.jxa`, file, dir]);
  }

  async stop() {
    const dir = this.dir;
    this.dir = null; this.state = null;
    if (dir) await exec("rm", ["-rf", dir]);
  }

  // Keeps the player alive; true when what is shown changed, null when it ended.
  async poll() {
    const dir = this.dir;
    if (!dir) return false;
    let next = null;
    try {
      const text = await readTextFile(`${dir}/state.json`);
      if (text !== null) next = JSON.parse(text);
      else if (this.state) return null;
      await writeFile(`${dir}/hb`, "");
    } catch { return this.state ? null : false; }
    if (this.dir !== dir || !next) return false;
    const last = this.state, asked = this.asked;
    // Until the player has read the last command, show what was asked.
    if (asked && next.seq !== asked.seq && Date.now() - asked.at < 1500) next = { ...next, ...asked.view };
    this.state = next;
    return !last || last.playing !== next.playing || last.error !== next.error || Math.floor(last.t * 2) !== Math.floor(next.t * 2);
  }

  send(op, view, cx) {
    const dir = this.dir, seq = `p${Date.now()}-${++this.seq}`;
    this.asked = { seq, at: Date.now(), view };
    this.state = { ...this.state, ...view };
    cx.spawn(async () => { await writeFile(`${dir}/cmd.json`, JSON.stringify({ seq, op, ...("t" in view ? { t: view.t } : {}) })); });
    cx.notify();
  }

  toggle(cx) {
    if (this.dir && this.state?.dur) this.send(this.state.playing ? "pause" : "play", { playing: !this.state.playing }, cx);
  }

  seek(event, cx) {
    if (this.dir && this.state?.dur && event.bounds?.width) this.send("seek", { t: Math.max(0, Math.min(1, event.local_position.x / event.bounds.width)) * this.state.dur }, cx);
  }

  controls() {
    const t = theme(), s = this.state, ready = Boolean(s?.dur);
    const stop = (_e, cx) => cx.stop_propagation(); // or the press would drag the video window
    const time = text => div().w(40).flex_none().text_size(11).text_color(t.muted).child(text);
    return h_flex().w_full().gap(8).items_center()
      .child(div().id("media-toggle").size(28).flex_none().flex().items_center().justify_center().rounded_full().bg(ready ? t.solid : t.raised)
        .on_mouse_down("left", stop)
        .when(ready, el => el.cursor_pointer().hover(h => h.opacity(0.85)).on_click((_e, cx) => this.toggle(cx)))
        .child(svg(`mods/files-media/${s?.playing ? "pause" : "play"}.svg`).size(13).text_color(ready ? t.solid_foreground : t.dim)))
      .child(time(clock(s?.t)).text_right())
      .child(div().id("media-seek").flex_1().min_w(0).h(20).flex().items_center().cursor_pointer()
        .on_mouse_down("left", (event, cx) => { cx.stop_propagation(); this.seek(event, cx); })
        .child(div().w_full().h(4).rounded(2).bg(t.border).relative()
          .child(div().absolute().left(0).top(0).h(4).rounded(2).bg(t.accent).w(`${(ready ? Math.min(1, s.t / s.dur) * 100 : 0).toFixed(2)}%`))))
      .child(time(ready ? clock(s.dur) : "–:––"));
  }
}

// Polls while `playback()` has a folder. Redraws only when something shown changed.
export function follow(cx, playback, ended) {
  let busy = false;
  cx.timer.every(250, cx => {
    const p = playback();
    if (busy || !p?.dir) return;
    busy = true;
    cx.spawn(async cx => {
      try {
        const changed = await p.poll();
        if (changed === null) ended?.(cx); else if (changed) cx.notify();
      } finally { busy = false; }
    });
  });
}

// Opens the video window and starts playing. Resolves with { dir, overlay }.
export async function openVideo(tracks, info, name) {
  const dir = await playFolder();
  await writeFile(`${dir}/hb`, "");
  await writeFile(`${dir}/cmd.json`, JSON.stringify({ seq: "start", op: "play" }));
  const r = await exec("hc", ["run", "--json", "--bg", "--rm", "--no-parent", "--no-notify", "--outlive-parent", "--label", `${LABEL}=1`, "--cwd", dir, "--",
    "python3", "-B", `${HOME()}/video.py`, "--ffmpeg", tracks.ffmpeg, "--file", tracks.file, "--audio", tracks.audio, "--dir", dir, "--size", `${info.width}x${info.height}`, "--fps", String(info.fps)]);
  if (r.code !== 0) { await exec("rm", ["-rf", dir]); throw new Error(r.stderr.trim() || say("Can't start the player", "无法启动播放器")); }
  const terminal = JSON.parse(r.stdout).address, k = Math.min(760 / info.width, 560 / info.height);
  const bar = (part, px) => ({ type: "block", size: { px }, content: { mod: "files-media", props: { role: "video", part, dir, name } } });
  const overlay = openOverlay({ kind: "window", key: "files-media-video", width: Math.max(320, Math.round(info.width * k)) + 36, height: Math.round(info.height * k) + 32 + 44 + 24,
    layout: { type: "column", background: "background", resizable: false, terminal_padding: [0, 0], children: [bar("title", 32), { type: "block", content: { terminal } }, bar("controls", 44)] } });
  return { dir, overlay };
}

export class VideoBar extends View {
  init(_props, cx) {
    const { part, dir } = props();
    if (part !== "controls") return;
    this.playback = new Playback(dir);
    follow(cx, () => this.playback, () => closeOverlay(props().overlay));
  }

  async close() { await this.playback?.stop(); }

  render() {
    const t = theme(), { part, name, overlay } = props();
    if (part === "controls") return v_flex().size_full().px(12).justify_center().bg(t.background).child(this.playback.controls());
    return h_flex().size_full().px(12).gap(8).items_center().bg(t.chrome).text_color(t.foreground).text_size(12.5)
      .child(div().flex_1().min_w(0).truncate().child(name))
      .child(div().id("video-close").size(20).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.muted).cursor_pointer()
        .hover(s => s.bg(t.hover)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => closeOverlay(overlay)).child("✕"));
  }
}
