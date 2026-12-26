// What the panel shows for an image, audio or video file.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, notify, theme, window } from "herdr";
import { cancelled, fileSize, loadAudio, loadImage, loadVideo, locate, remoteVideoNote, videoTracks } from "./media.js";
import { Playback, clock, follow, openVideo } from "./player.js";
import { say } from "./text.js";
import { Viewer } from "./viewer.js";

export class Preview {
  constructor(cx) {
    this.viewer = new Viewer(); this.playback = new Playback();
    this.media = null; this.request = 0;
    follow(cx, () => this.playback);
  }

  clear() {
    this.media = null; this.request += 1;
    return this.playback.dir ? this.playback.stop() : null;
  }

  // Runs a task for the shown file. `media.busy` is what the panel says meanwhile.
  work(cx, task, failed) {
    const media = this.media, request = this.request, alive = () => this.request === request;
    cx.spawn(async cx => {
      const progress = (label, got, total) => {
        if (!alive()) return;
        media.busy = total ? `${label} ${(got / 1e6).toFixed(1)} / ${(total / 1e6).toFixed(1)} MB` : label;
        cx.notify();
      };
      try { await task({ alive, progress }, media, cx); }
      catch (error) { if (alive() && !cancelled(error)) failed(String(error?.message ?? error)); }
      finally { media.busy = null; if (alive()) cx.notify(); }
    });
  }

  open(kind, on, path, cx) {
    this.clear();
    const opened = this.media = { kind, name: path.split("/").pop(), busy: say("Loading", "加载中") };
    this.work(cx, async (job, media, cx) => {
      const source = media.source = await locate(on, path);
      if (kind === "audio") {
        const audio = await loadAudio(source, job);
        media.note = audio.note;
        if (job.alive()) await this.playback.startAudio(audio.path, job.alive);
      } else {
        const picture = media.picture = await (kind === "image" ? loadImage : loadVideo)(source, job);
        media.note = picture.note ?? (picture.info && remoteVideoNote(source, picture.info));
        if (job.alive()) await this.viewer.load(picture, cx, job.alive);
      }
      media.ready = true;
    }, message => { opened.error = message; });
  }

  play(cx) {
    if (!this.media?.ready || this.media.busy) return;
    this.media.busy = say("Preparing", "准备播放");
    cx.notify();
    this.work(cx, async (job, { source, picture, name }) => {
      const tracks = await videoTracks(source, picture.info, job);
      if (job.alive()) await openVideo(tracks, picture.info, name);
    }, body => notify({ title: say("Can't play this video", "无法播放视频"), body, level: "error" }));
  }

  async openOutside() {
    const r = await exec("open", [this.media.source.path]);
    if (r.code !== 0) notify({ title: say("Can't open", "无法打开"), body: r.stderr.trim(), level: "error" });
  }

  // The picture's slots, drawn out of sight while no picture shows (see viewer.js).
  hidden() { return this.media?.ready && this.media.kind !== "audio" ? null : this.viewer.hidden(); }

  render() {
    const t = theme(), { kind, name, picture, source, busy, ready, note, error } = this.media;
    const message = text => div().p(12).text_color(t.dim).child(text);
    if (error) return message(error);
    if (!ready) return message(`${busy ?? say("Loading", "加载中")}…`);
    if (kind === "audio" && this.playback.state?.error) return message(say("Can't play this audio", "无法播放这个音频"));
    const facts = [picture?.width ? `${picture.width} × ${picture.height}` : null, picture?.duration ? clock(picture.duration) : null, fileSize(source.size), note];
    return v_flex().flex_1().min_h(0)
      .child(kind === "audio" ? this.audio(t, name) : this.picture(t, kind, busy))
      .child(h_flex().h(30).flex_none().px(14).gap(8).items_center().text_size(11.5).text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().child(facts.filter(Boolean).join(" · ")))
        .when(!source.on && window()?.platform === "macos", el => el.child(div().id("media-open").flex_none().cursor_pointer().text_color(t.muted)
          .hover(s => s.text_color(t.foreground)).on_click(() => this.openOutside()).child(say("Open", "用默认应用打开")))));
  }

  audio(t, name) {
    return v_flex().flex_1().min_h(0).items_center().justify_center().gap(20).px(16)
      .child(svg("mods/files-media/music.svg").size(48).text_color(t.muted))
      .child(div().max_w_full().truncate().child(name))
      .child(div().w_full().max_w(460).child(this.playback.controls()));
  }

  picture(t, kind, busy) {
    return v_flex().flex_1().min_h(0).p(8).relative().child(this.viewer.render())
      .when(kind === "video", el => el.child(h_flex().absolute().inset_0().items_center().justify_center()
        .child(h_flex().id("video-play").h(44).px(busy ? 16 : 0).when(!busy, b => b.w(44)).items_center().justify_center().rounded_full().bg(t.solid).text_color(t.solid_foreground)
          .when(!busy, b => b.cursor_pointer().hover(s => s.opacity(0.85)).on_click((_e, cx) => this.play(cx)))
          .child(busy ? `${busy}…` : svg("mods/files-media/play.svg").size(18).text_color(t.solid_foreground)))));
  }
}
