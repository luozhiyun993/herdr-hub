// One file's preview: media and HTML pages (media-view.js), rendered Markdown, code, or its facts when there's nothing to draw.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, TextView } from "gpui-base";
import { theme, settings, props, watchFolder, shared, checking } from "herdr";
import { basename, dirname, extension, fileIcon, fileSize, language, mediaKind } from "./lib.js";
import { preview, openFile, reveal, isMac } from "./host.js";
import { MediaView } from "./media-view.js";
import { learnLanguage, w } from "./text.js";

export const icon = (name, size, color) => svg(`mods/files-media/icons/${name}.svg`).size(size).flex_none().text_color(color);

export function iconButton(id, name, tip, action, t) {
  return h_flex().id(id).size(22).flex_none().items_center().justify_center().rounded(6).cursor_pointer()
    .hover((s) => s.bg(t.hover)).tooltip(tip).on_click(action).child(icon(name, 13, t.muted));
}

/** Holds what's shown for one path. The owner calls load() to show or refresh it, view() to draw it, and
 *  always draws hidden(). */
export class Preview {
  constructor(cx) { this.media = new MediaView(cx); this.path = null; this.on = null; this.kind = null; this.data = null; this.code = null; this.source = { markdown: false, page: false }; this.error = null; this.turn = 0; }

  clear() {
    this.turn++;
    this.code?.release();
    this.path = this.kind = this.data = this.code = this.error = null;
    return this.media.clear();
  }

  close() { this.clear(); return this.media.close(); }

  hidden() { return this.media.hidden(this.asCode()); }

  /** An HTML page shows its source when asked to, and then its scripts don't run, or when it can't be drawn. */
  asCode() { return this.kind === "page" && (this.source.page || Boolean(this.media.media?.error)); }

  toggleSource(cx) {
    const kind = this.kind ?? "markdown", source = this.source[kind] = !this.source[kind];
    if (kind === "page" && !source && !this.media.media) this.media.open("page", this.on, this.path, cx);
    cx.notify();
  }

  load(path, on, cx) {
    const again = path === this.path && on === this.on;
    if (again && this.kind) { this.media.reload(cx); if (this.kind !== "page") return; }
    if (!again) this.clear();
    const turn = ++this.turn;
    this.path = path; this.on = on;
    // A .key file is a Keynote document or a key in plain text.
    const unsure = extension(path) === "key", kind = mediaKind(path), openMedia = () => { this.kind = kind; if (!this.asCode()) this.media.open(kind, on, path, cx); };
    if (kind && !unsure && !(again && this.kind)) openMedia();
    if (kind && !unsure && kind !== "page") return;
    cx.spawn(async (cx) => {
      let data = null, error = null;
      try { data = await preview(path, on); } catch (e) { error = String(e?.message ?? e); }
      if (turn !== this.turn) return;
      if (unsure && data?.kind === "info" && !data.gone) return openMedia();
      this.data = data; this.error = error;
      if (data && data.kind !== "info") this.setCode(data.text);
      else { this.code?.release(); this.code = null; }
      cx.notify();
    });
  }

  setCode(text) {
    if (this.code) { if (this.code.value() !== text) this.code.set_value(text); return; }
    const t = theme();
    this.code = EditorState.new({
      language: language(this.path), readonly: true, value: text, font_family: settings().font_family,
      syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6, property: t.ansi4, heading: t.ansi4, link: t.ansi6 },
    });
  }

  /** What the header says after the name. */
  facts() {
    return this.kind && this.media.media ? this.media.facts() : fileSize(this.data?.size);
  }

  header(t, buttons) {
    const [name, color] = fileIcon(this.path), source = this.source[this.kind ?? "markdown"];
    return h_flex().h(32).flex_none().pl(12).pr(6).gap(7).items_center()
      .child(icon(name, 14, t[color]))
      .child(div().min_w(0).truncate().text_size(12.5).font_medium().child(basename(this.path)))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(this.facts()))
      .when(this.data?.kind === "markdown" || this.kind === "page" && !this.media.media?.error, (el) => el.child(iconButton("pv-source", source ? "eye" : "code", w(source ? "rendered" : "source"), (_e, cx) => this.toggleSource(cx), t)))
      .when(!this.on && !this.data?.gone, (el) => el.child(iconButton("pv-open", "external-link", w("open"), () => openFile(this.path), t)))
      .children(buttons);
  }

  /** The body, in a box of this size. */
  view(t, width, height, cx) {
    if (!this.asCode()) this.media.fit(width, height, cx);
    const box = v_flex().w_full().h(height).flex_none().min_h(0).overflow_hidden();
    if (this.kind && !this.asCode()) return box.child(this.media.render());
    const d = this.data;
    if (!d) return box.p(14).text_size(12.5).text_color(t.dim).child(this.error ?? w("loading"));
    if (d.kind === "markdown" && !this.source.markdown) {
      return box.child(div().size_full().px(16).pb(12).text_size(13.5).child(TextView.markdown(`md-${this.path}`, d.text).selectable(true).scrollable(true).raw_html(false).size_full()));
    }
    if (this.code) {
      const look = settings();
      return box.child(Editor.new(this.code).font_family(look.font_family).text_size(look.font_size).flex_1().min_h(0));
    }
    const [name, color] = fileIcon(this.path);
    const button = (id, label, action) => h_flex().id(id).h(28).px(12).items_center().rounded(7).border_1().border_color(t.input).bg(t.raised)
      .text_size(12).cursor_pointer().hover((s) => s.bg(t.hover)).on_click(action).child(label);
    return box.items_center().justify_center().gap(8).p(16)
      .child(icon(name, 34, t[color]))
      .child(div().text_size(12.5).text_color(t.muted).child(d.note))
      .when(Boolean(d.about), (el) => el.child(div().max_w(Math.min(420, width - 32)).text_center().text_size(11.5).text_color(t.dim).child(d.about)))
      .when(Boolean(d.time), (el) => el.child(div().text_size(11.5).text_color(t.dim).child(new Date(d.time).toLocaleString())))
      .when(!this.on && !d.gone, (el) => el.child(h_flex().pt(6).gap(8)
        .child(button("pv-go", w("open"), () => openFile(this.path)))
        .child(button("pv-reveal", w(isMac() ? "reveal" : "revealOther"), () => reveal(this.path)))));
  }
}

/** A preview as a pane or tab of its own: props { path, on }. */
export class FilePane {
  init(cx) {
    this.shown = new Preview(cx);
    this.size = { width: 800, height: 600 };
    const { path, on } = props() ?? {};
    if (!path || checking()) return;
    this.seen = shared("files-media.changed");
    cx.spawn(async (cx) => { await learnLanguage(); cx.notify(); });
    this.shown.load(path, on ?? null, cx);
    if (!on) cx.spawn(async (cx) => {
      for (;;) {
        let paths;
        try { this.watch = watchFolder(dirname(path)); paths = await this.watch; } catch { return; }
        if (!paths.length) return; // cancelled
        if (paths.some((p) => basename(p) === basename(path))) this.shown.load(path, null, cx);
        await cx.sleep(300);
      }
    });
  }

  close() { this.watch?.cancel(); return this.shown.close(); }

  render(cx) {
    const t = theme(), zoom = settings().zoom || 1;
    const root = v_flex().id("file-preview").size_full().relative().min_h(0).overflow_hidden().bg(t.background).text_color(t.foreground)
      .on_size_change((size, cx) => { this.size = size; cx.notify(); });
    const hidden = this.shown.hidden();
    if (!this.shown.path) return root.when(Boolean(hidden), (el) => el.child(hidden));
    return root.when(Boolean(hidden), (el) => el.child(hidden)).child(this.shown.header(t, [])).child(div().h(1).flex_none().bg(t.border))
      .child(this.shown.view(t, this.size.width / zoom, Math.max(40, this.size.height / zoom - 33), cx));
  }
}
