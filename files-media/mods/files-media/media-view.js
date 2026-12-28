// What a preview shows for an image, document, audio or video file.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { notify, theme } from "herdr";
import { basename, fileSize } from "./lib.js";
import { cancelled, loadAudio, loadDocument, loadImage, loadPage, loadVideo, locate, remoteVideoNote, videoTracks } from "./media.js";
import { Playback, clock, follow, openVideo } from "./player.js";
import { say } from "./text.js";
import { Viewer } from "./viewer.js";

const PICTURES = { image: loadImage, document: loadDocument, video: loadVideo, page: loadPage };
const same = (a, b) => a?.width === b?.width && a?.height === b?.height;

export class MediaView {
  constructor(cx) {
    this.viewer = new Viewer(); this.playback = new Playback();
    this.media = null; this.request = 0;
    this.room = null; // what there is to draw a page in
    follow(cx, () => this.playback);
  }

  clear() {
    this.media = null; this.request += 1;
    return this.playback.dir ? this.playback.stop() : null;
  }

  close() { const stopped = this.clear(); this.viewer.close(); return stopped; }

  // Runs a task for `media`. `media.busy` is what the panel says meanwhile.
  work(media, cx, task, failed) {
    const request = this.request, alive = () => this.request === request;
    cx.spawn(async cx => {
      const progress = (label, got, total) => {
        if (!alive()) return;
        media.busy = total ? `${label} ${(got / 1e6).toFixed(1)} / ${(total / 1e6).toFixed(1)} MB` : label;
        cx.notify();
      };
      try { await task({ alive, progress }, cx); }
      catch (error) { if (alive() && !cancelled(error)) failed(String(error?.message ?? error)); }
      finally {
        media.busy = null;
        if (alive()) { cx.notify(); if (media.again) { media.again = false; this.reload(cx); } }
      }
    });
  }

  // `quiet` keeps what is shown until the new picture is ready.
  open(kind, on, path, cx, quiet = false) {
    if (!quiet) this.clear();
    const media = { kind, on, path, busy: say("Loading", "加载中") };
    const show = () => { this.media = media; };
    if (quiet) this.request += 1; else show();
    this.loading = media;
    this.work(media, cx, async (job, cx) => {
      const source = media.source = await locate(on, path);
      if (kind === "audio") {
        const audio = await loadAudio(source, job);
        media.note = audio.note;
        if (job.alive()) await this.playback.startAudio(audio.path, job.alive);
      } else {
        while (kind === "page" && !this.room && job.alive()) await cx.sleep(50); // known once the panel is drawn
        media.room = this.room;
        const picture = media.picture = await PICTURES[kind](source, job, media.room);
        media.note = picture.note ?? (picture.info && remoteVideoNote(source, picture.info));
        if (job.alive()) await this.viewer.load(picture, cx, job.alive);
      }
      if (!job.alive()) return;
      media.ready = true;
      show();
    }, message => { media.error = message; show(); });
  }

  // The file may have changed. A sound that plays goes on.
  reload(cx) {
    const media = this.loading;
    if (!this.media) return;
    if (media.busy) { media.again = true; return; }
    cx.spawn(async cx => {
      const source = await locate(media.on, media.path).catch(() => null);
      if (this.loading !== media || !this.media || media.busy) return;
      // The same version again: only worth it after an error, or for a page here, whose styles may have changed.
      if (source && source.id === media.source?.id && !media.error && !(media.kind === "page" && !media.on)) return;
      if (media.kind === "audio" && this.playback.state?.playing) return;
      this.open(media.kind, media.on, media.path, cx, media.kind !== "audio");
    });
  }

  // Tells how big the preview is. A page is laid out again for a new size, once that stays the same for a moment.
  fit(width, height, cx) {
    this.room = { width: Math.max(200, Math.round(width)), height: Math.max(240, Math.round(height)) };
    const media = this.loading, shown = () => this.media === media && media.ready && !media.busy;
    if (media?.kind !== "page" || this.fitting || !shown() || same(media.room, this.room)) return;
    this.fitting = true;
    cx.spawn(async cx => {
      try { for (let last; !same(last, this.room);) { last = this.room; await cx.sleep(400); } }
      finally { this.fitting = false; }
      if (this.loading === media && shown() && !same(media.room, this.room)) this.open(media.kind, media.on, media.path, cx, true);
    });
  }

  play(cx) {
    const media = this.media;
    if (!media?.ready || media.busy) return;
    media.busy = say("Preparing", "准备播放");
    cx.notify();
    this.work(media, cx, async job => {
      const { source, picture, path } = media;
      const tracks = await videoTracks(source, picture.info, job);
      if (job.alive()) await openVideo(tracks, picture.info, basename(path));
    }, body => notify({ title: say("Can't play this video", "无法播放视频"), body, level: "error" }));
  }

  // The picture's slots, drawn out of sight while no picture shows (see viewer.js).
  hidden(covered) { return !covered && this.media?.ready && this.media.kind !== "audio" ? null : this.viewer.hidden(); }

  // What the header says after the name.
  facts() {
    const { kind, picture, source } = this.media ?? {};
    if (!source) return "";
    return [picture?.width && kind !== "document" && kind !== "page" ? `${picture.width} × ${picture.height}` : null, picture?.duration ? clock(picture.duration) : null, fileSize(source.size)].filter(Boolean).join(" · ");
  }

  render() {
    const t = theme(), { kind, path, busy, ready, note, error } = this.media;
    const message = text => div().p(14).text_size(12.5).text_color(t.dim).child(text);
    if (error) return message(error);
    if (!ready) return message(`${busy ?? say("Loading", "加载中")}…`);
    if (kind === "audio" && this.playback.state?.error) return message(say("Can't play this audio", "无法播放这个音频"));
    return v_flex().flex_1().min_h(0)
      .child(kind === "audio" ? this.audio(t, basename(path)) : this.picture(t, kind, busy))
      .when(Boolean(note), el => el.child(div().flex_none().px(14).pb(8).truncate().text_size(11.5).text_color(t.dim).child(note)));
  }

  audio(t, name) {
    return v_flex().flex_1().min_h(0).items_center().justify_center().gap(20).px(16)
      .child(svg("mods/files-media/music.svg").size(48).text_color(t.muted))
      .child(div().max_w_full().truncate().child(name))
      .child(div().w_full().max_w(460).child(this.playback.controls()));
  }

  picture(t, kind, busy) {
    return v_flex().flex_1().min_h(0).p(kind === "page" ? 0 : 8).relative().child(this.viewer.render())
      .when(kind === "video", el => el.child(h_flex().absolute().inset_0().items_center().justify_center()
        .child(h_flex().id("video-play").h(44).px(busy ? 16 : 0).when(!busy, b => b.w(44)).items_center().justify_center().rounded_full().bg(t.solid).text_color(t.solid_foreground)
          .when(!busy, b => b.cursor_pointer().hover(s => s.opacity(0.85)).on_click((_e, cx) => this.play(cx)))
          .child(busy ? `${busy}…` : svg("mods/files-media/play.svg").size(18).text_color(t.solid_foreground)))));
  }
}
