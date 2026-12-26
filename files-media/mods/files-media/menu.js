// The right-click menu (a popup) and the rename dialog. Both act and close themselves.
import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { props, theme, closeOverlay, openOverlay, checking } from "herdr";
import { basename, dirname, stemLength } from "./lib.js";
import { askDownload, openFile, reveal, openTab, openTerminal, trash, rename, isMac } from "./host.js";
import { icon } from "./preview.js";
import { w } from "./text.js";

const ROW = 29, RULE = 9, PAD = 5;

/** What can be done to one item: [icon, words, action(cx), wait?], null for a rule. `wait`: it still has
 *  something to say when its program ends, and closing the menu cancels that. */
export function items({ path, relative, dir, on, space, root, noShell }) {
  const here = !on;
  return [
    ...(here ? [["external-link", w("open"), () => openFile(path), true], ["app-window", w(isMac() ? "reveal" : "revealOther"), () => reveal(path), true]] : []),
    ...(dir ? [] : [["eye", w("previewTab"), () => openTab(path, on)]]),
    ...(dir || here ? [] : [["download", w("download"), () => askDownload(path, on)]]),
    ["terminal", w("terminal"), () => openTerminal(dir ? path : dirname(path), space)],
    null,
    ["copy", w("copyPath"), (cx) => cx.write_to_clipboard(path)],
    ...(root ? [] : [["copy", w("copyRelative"), (cx) => cx.write_to_clipboard(relative)]]),
    ...(root || noShell ? [] : [null, ["pencil", w("rename"), () => openOverlay({ mod: "files-media", kind: "dialog", width: 420, height: 172, props: { part: "rename", path, on } })]]),
    ...(root || !here ? [] : [["trash-2", w("trash"), () => trash(path), true]]),
  ];
}

export function openMenu(target) {
  const list = items(target);
  const height = list.reduce((h, it) => h + (it ? ROW : RULE), PAD * 2 + 2);
  openOverlay({ mod: "files-media", kind: "popup", width: 236, height, props: { part: "menu", ...target } });
}

export class Menu {
  init(cx) {
    this.at = -1;
    this.handle = cx.focus_handle();
    if (!checking()) this.handle.focus();
    this.list = items(props() ?? {});
  }

  choose(i, cx) {
    const it = this.list[i];
    if (!it || this.chosen) return;
    this.chosen = true;
    const { overlay } = props();
    if (it[3]) cx.spawn(async (cx) => { try { await it[2](cx); } finally { closeOverlay(overlay); } });
    else { closeOverlay(overlay); it[2](cx); }
  }

  move(by) {
    const n = this.list.length;
    let i = this.at < 0 && by < 0 ? 0 : this.at;
    do i = (i + by + n) % n; while (!this.list[i]);
    this.at = i;
  }

  render() {
    const t = theme();
    return v_flex().id("files-menu").track_focus(this.handle).w_full().min_h(0).p(PAD).bg(t.popover).text_size(12.8).text_color(t.foreground)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.move(1);
        else if (e.key === "up") this.move(-1);
        else if (e.key === "enter") return this.choose(this.at, cx);
        else if (e.key === "escape") return closeOverlay(props().overlay);
        else return;
        cx.notify();
      })
      .children(this.list.map((it, i) => !it
        ? div().h(1).mx(7).my(4).flex_none().bg(t.border)
        : h_flex().id(`mi-${i}`).h(ROW).flex_none().px(8).gap(9).items_center().rounded(7).cursor_pointer()
          .when(i === this.at, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.choose(i, cx))
          .child(icon(it[0], 14, it[0] === "trash-2" ? t.ansi1 : t.muted))
          .child(div().flex_1().min_w(0).truncate().when(it[0] === "trash-2", (el) => el.text_color(t.ansi1)).child(it[1]))));
  }
}

export class Rename {
  init(cx) {
    const name = basename(props()?.path ?? "/");
    this.error = null;
    this.input = InputState.new({ value: name });
    this.input.set_selected_range({ start: 0, end: stemLength(name) });
    this.input.on("submit", (_e, cx) => this.save(cx));
    this.input.on("change", (_e, cx) => { if (this.error) { this.error = null; cx.notify(); } });
    if (!checking()) this.input.focus();
  }

  save(cx) {
    if (this.busy) return;
    this.busy = true;
    const { path, on, overlay } = props();
    cx.spawn(async (cx) => {
      this.error = await rename(path, this.input.value(), on);
      this.busy = false;
      if (this.error) cx.notify(); else closeOverlay(overlay);
    });
  }

  render() {
    const t = theme();
    const button = (id, label, primary, action) => h_flex().id(id).h(32).px(14).items_center().rounded(8).border_1().text_size(12.5).font_medium().cursor_pointer()
      .border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised).text_color(primary ? t.solid_foreground : t.foreground)
      .hover((s) => s.opacity(0.88)).on_click(action).child(label);
    const close = () => closeOverlay(props().overlay);
    return v_flex().id("files-rename").w_full().min_h(0).p(18).bg(t.popover).text_color(t.foreground)
      .on_key_down((e, cx) => { if (e.key === "escape") { close(); cx.stop_propagation(); } })
      .child(div().text_size(15).font_semibold().child(w("renameTitle")))
      .child(div().pt(12).child(Input.new(this.input).h(36).px(10).rounded(9).border_1().border_color(this.error ? t.ansi1 : t.accent).bg(t.background).text_size(12.8).text_color(t.foreground)))
      .child(div().h(20).pt(4).text_size(11.5).text_color(t.ansi1).child(this.error ?? ""))
      .child(h_flex().pt(6).gap(8).justify_end().child(button("rn-cancel", w("cancel"), false, close)).child(button("rn-save", w("save"), true, (_e, cx) => this.save(cx))));
  }
}
