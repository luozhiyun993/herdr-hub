// The panel: search box, tree, preview and downloads, following the focused pane's folder.
import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { theme, settings, props, window, shared, watchFolder, nextCommand, checking } from "herdr";
import { basename, dirname, join, fileIcon, search } from "./lib.js";
import { Downloads } from "./download.js";
import { location, list, status, allFiles, openFile, short } from "./host.js";
import { Preview, icon, iconButton } from "./preview.js";
import { openMenu } from "./menu.js";
import { fixLanguage, learnLanguage, w } from "./text.js";

const ROW = 26, STEP = 16, HEADER = 32, SEARCH = 38, MAX_ROWS = 20000, REMEMBERED = 60, POLL = 10000;

let claimed = null; // the last download a panel took from the menu, so two panels don't both start it

const store = {
  read(key, otherwise) { try { return JSON.parse(localStorage.getItem(key)) ?? otherwise; } catch { return otherwise; } },
  write(key, value) { localStorage.setItem(key, JSON.stringify(value)); },
};

export class Panel {
  init(cx) {
    this.kept = new Map(); // the previewed file of each place, by key
    this.place = null; // { root, on, space, key }: what the tree shows
    this.size = { width: 380, height: 700 };
    this.rows = []; this.stale = true;
    this.preview = new Preview(cx); this.downloads = new Downloads(cx);
    this.split = store.read("split", 0.42); this.full = false; this.drag = false;
    this.selected = null; this.query = ""; this.hits = null; this.pressed = { key: null, at: 0 };
    this.scroll = VirtualListScrollHandle.new();
    this.handle = cx.focus_handle();
    fixLanguage(props()?.lang);
    this.makeInput();
    if (checking()) return;
    this.seen = shared("files-media.changed"); this.askedAt = shared("files-media.download")?.at;
    cx.spawn(async (cx) => { await learnLanguage(); if (!this.typing && !this.query) this.makeInput(cx); cx.notify(); });
    cx.timer.every(1000, (cx) => this.tick(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "focus") this.handle.focus();
        else if (command === "search") { this.full = false; this.input.focus(); }
        else if (command === "collapse") this.collapse(cx);
        cx.notify();
      }
    });
    this.follow(cx);
  }

  close() { this.place?.watch?.cancel(); return this.preview.close(); }

  /** Made again when the language turns out to be another: a placeholder can't be changed. */
  makeInput(cx) {
    const old = this.input, placeholder = w("search");
    if (old && this.placeholder === placeholder) return;
    // What is on screen still uses the old one until the next redraw.
    if (old) cx.timer.after(1000, () => old.release());
    this.placeholder = placeholder;
    this.input = InputState.new({ placeholder });
    this.input.on("change", (_e, cx) => this.find(cx));
    this.input.on("submit", (_e, cx) => { if (this.selected) this.activate(this.selected, cx); });
    this.input.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
  }

  // --- following the focused pane, and keeping up with the disk

  follow(cx) {
    const at = location(this.place);
    if (!at) return;
    const key = JSON.stringify([at.on, at.root]);
    if (this.place?.key === key) { this.place.space = at.space; return; }
    this.place?.watch?.cancel();
    // A sound isn't kept: it would start again by itself.
    if (this.place) this.kept.set(this.place.key, this.preview.kind === "audio" ? null : this.preview.path);
    const place = this.place = { ...at, key, folders: new Set(), entries: new Map(), real: at.root, repo: null, git: null, dirty: false, busy: false, gitCost: 0, looked: 0, error: null, files: null };
    for (const folder of store.read("open", {})[key] ?? []) place.folders.add(folder);
    this.selected = null; this.stale = true; this.full = false;
    this.preview.clear();
    this.input.set_value(""); this.query = ""; this.hits = null;
    if (!at.root) return;
    const file = this.kept.get(key);
    if (file) { this.preview.load(file, at.on, cx); this.selected = this.shownPath(); }
    this.look(cx);
    if (!at.on) this.watch(place, cx);
  }

  watch(place, cx) {
    cx.spawn(async (cx) => {
      while (this.place === place) {
        let paths;
        try { place.watch = watchFolder(place.root); paths = await place.watch; }
        catch { place.watch = null; return; } // too many folders to watch: tick() looks now and then
        if (this.place !== place || !paths.length) return;
        const file = this.preview.path;
        if (file && paths.some((p) => p === file || p.endsWith(`/${basename(file)}`))) place.again = true;
        // Outside a repository, only what's listed can change what's drawn.
        const listed = (p) => { const d = dirname(p); return d === place.real || place.entries.has(d.slice(place.real.length + 1)); };
        if (place.repo || paths.some((p) => p === place.real || p === place.root || listed(p))) place.dirty = true;
        await cx.sleep(250);
        this.tick(cx);
      }
    });
  }

  tick(cx) {
    this.follow(cx);
    const place = this.place, win = window();
    if (!place?.root || place.busy || win?.visible === false || win?.active === false) return;
    const now = Date.now(), rest = Math.max(800, 5 * place.gitCost);
    // A watch misses a commit whose .git is elsewhere (a worktree, a folder inside a repository).
    if (place.dirty ? now - place.looked > rest : (!place.watch || place.repo) && now - place.looked > Math.max(POLL, rest)) this.look(cx);
  }

  /** Lists every open folder again, then asks Git. */
  look(cx) {
    const place = this.place;
    if (!place?.root || place.busy) { if (place) place.dirty = true; return; }
    const changed = place.dirty;
    place.busy = true; place.dirty = false;
    cx.spawn(async (cx) => {
      try {
        this.take(place, await list(place.root, ["", ...place.folders], place.on));
        cx.notify();
        if (place.again && this.place === place) { place.again = false; if (this.preview.path) this.preview.load(this.preview.path, place.on, cx); }
        const start = Date.now();
        try { place.git = place.repo ? await status(place.repo, place.real, place.on) : null; }
        finally { place.gitCost = Date.now() - start; }
        place.files = null;
        place.error = null;
      } catch (e) { place.error = String(e?.message ?? e); }
      place.busy = false; place.looked = Date.now(); this.stale = true;
      if (changed && this.query && this.place === place) this.find(cx, true);
      cx.notify();
    });
  }

  take(place, listing) {
    place.real = listing.real; place.repo = listing.repo; place.noShell = listing.noShell;
    for (const [folder, found] of listing.folders) {
      if (found) place.entries.set(folder, found);
      else { place.entries.delete(folder); place.folders.delete(folder); }
    }
    this.stale = true;
  }

  // --- the tree

  toggle(path, cx) {
    const place = this.place;
    if (place.folders.has(path)) place.folders.delete(path);
    else {
      place.folders.add(path);
      cx.spawn(async (cx) => {
        try { this.take(place, await list(place.root, [path], place.on)); } catch (e) { place.error = String(e?.message ?? e); }
        cx.notify();
      });
    }
    this.remember(); this.stale = true;
    cx.notify();
  }

  collapse(cx) { this.place?.folders.clear(); this.remember(); this.stale = true; cx.notify(); }

  remember() {
    const all = store.read("open", {}), { key, folders } = this.place;
    delete all[key]; // last used goes last, the oldest are dropped
    if (folders.size) all[key] = [...folders].slice(0, 200);
    store.write("open", Object.fromEntries(Object.entries(all).slice(-REMEMBERED)));
  }

  visible() {
    if (this.hits) return this.hits;
    if (!this.stale) return this.rows;
    const out = [], place = this.place;
    const add = (folder, depth, faded) => {
      const found = place.entries.get(folder);
      for (const e of found?.entries ?? []) {
        if (out.length >= MAX_ROWS) return;
        const path = folder ? `${folder}/${e.name}` : e.name, open = e.dir && place.folders.has(path);
        out.push({ path, name: e.name, dir: e.dir, link: e.link, depth, open, faded: faded || e.ignored });
        if (open) add(path, depth + 1, faded || e.ignored);
      }
      if (found?.more) out.push({ path: `${folder}/\0more`, note: w("more"), depth });
    };
    if (place) add("", 0, false);
    this.rows = out; this.stale = false;
    return out;
  }

  // --- search

  /** `again`: the files changed, not the words, so the selection stays where it can. */
  find(cx, again = false) {
    this.query = this.input.value().trim();
    if (!this.query) { this.hits = null; this.selected = this.shownPath(); cx.notify(); return; }
    const place = this.place, query = this.query;
    if (!place?.root) return;
    if (place.noShell) { this.hits = [{ path: "\0failed", note: w("noSearch"), depth: 0 }]; this.selected = null; cx.notify(); return; }
    cx.spawn(async (cx) => {
      await cx.sleep(80); // let the typing settle
      if (query !== this.query) return;
      try { place.files ??= await (place.finding ??= allFiles(place.real, place.on).finally(() => { place.finding = null; })); }
      catch { place.files = null; if (this.place === place && query === this.query) { this.hits = [{ path: "\0failed", note: w("searchFailed"), depth: 0 }]; cx.notify(); } return; }
      if (this.place !== place || query !== this.query) return;
      this.hits = search(place.files, query).map((path) => ({ path, name: basename(path), where: dirname(path), dir: false, depth: 0 }));
      if (!this.hits.length) this.hits = [{ path: "\0none", note: w("noMatch"), depth: 0 }];
      if (again && this.hits.some((h) => h.path === this.selected)) { cx.notify(); return; }
      this.selected = this.hits[0].note ? null : this.hits[0].path;
      this.scroll.scroll_to_item(0);
      cx.notify();
    });
  }

  // --- acting on a row

  absolute(path) { return join(this.place.real, path); }
  shownPath() { const p = this.preview.path, root = this.place?.real; return p && root && p.startsWith(join(root, "x").slice(0, -1)) ? p.slice(join(root, "x").length - 1) : null; }
  row(path) { return this.visible().find((r) => r.path === path && !r.note); }

  activate(path, cx) {
    const row = this.row(path);
    if (!row) return;
    this.selected = path;
    if (row.dir) this.toggle(path, cx);
    else this.preview.load(this.absolute(path), this.place.on, cx);
    cx.notify();
  }

  press(path, cx) {
    const now = Date.now(), twice = this.pressed.key === path && now - this.pressed.at < 350;
    this.pressed = { key: twice ? null : path, at: now };
    const row = this.row(path);
    if (twice && row && !row.dir) { if (!this.place.on) { if (this.preview.kind === "audio") this.preview.clear(); openFile(this.absolute(path)); } return; }
    this.activate(path, cx);
  }

  menu(path, cx) {
    const row = path === "" ? { dir: true } : this.row(path), { on, space, noShell } = this.place ?? {};
    if (!row || !this.place?.root) return;
    if (path) this.selected = path;
    openMenu({ path: this.absolute(path), relative: path, dir: row.dir, on, space, noShell, root: path === "" });
    cx.notify();
  }

  key(e, cx) {
    const rows = this.visible().filter((r) => !r.note), i = rows.findIndex((r) => r.path === this.selected), row = rows[i];
    const go = (n) => {
      const next = rows[Math.max(0, Math.min(rows.length - 1, n))];
      if (!next) return;
      this.selected = next.path;
      this.scroll.scroll_to_item(this.visible().indexOf(next), "center");
    };
    if (e.key === "down") go(i + 1);
    else if (e.key === "up") go(i < 0 ? 0 : i - 1);
    else if (e.key === "escape") {
      if (this.query) { this.input.set_value(""); this.find(cx); } else if (this.preview.path) { this.preview.clear(); this.full = false; } else return;
    }
    else if (this.typing) return; // the rest belongs to the search box
    else if (e.key === "right" && row?.dir) { if (row.open) go(i + 1); else this.toggle(row.path, cx); }
    else if (e.key === "left" && row) { if (row.open) this.toggle(row.path, cx); else { const up = rows.findIndex((r) => r.path === dirname(row.path)); if (up >= 0) go(up); } }
    else if ((e.key === "enter" || e.key === "space") && row) this.activate(row.path, cx);
    else return;
    cx.stop_propagation(); cx.notify();
  }

  // --- drawing

  drawRow(row, t) {
    const base = h_flex().h(ROW).w_full().flex_none().pl(8).pr(10).gap(6).items_center().text_size(13);
    if (row.note) return base.child(div().pl(row.depth * STEP).truncate().text_size(12).text_color(t.dim).child(row.note));
    const abs = this.absolute(row.path), git = this.place.git, mark = git?.mark(abs), changed = !mark && row.dir && git?.changed(abs);
    const color = mark === "A" ? t.ansi2 : mark === "D" || mark === "U" ? t.ansi1 : mark || changed ? t.ansi3 : null;
    const [name, tint] = row.dir ? [row.open ? "folder-open" : "folder", "ansi4"] : fileIcon(row.name);
    return base.id(`x-${row.path}`).rounded(6).cursor_pointer().hover((s) => s.bg(t.hover)).when(row.path === this.selected, (el) => el.bg(t.selected))
      .when(!/[\x00-\x1f\x7f]/.test(abs), (el) => el.drag_paths([abs], { on: this.place.on })) // Herdr rejects those
      .when(row.depth > 0, (el) => el.child(h_flex().h_full().flex_none().children(Array.from({ length: row.depth }, () => h_flex().w(STEP).h_full().flex_none().child(div().ml(5).w(1).h_full().bg(t.border))))))
      .when(!this.hits, (el) => el.child(row.dir ? icon(row.open ? "chevron-down" : "chevron-right", 12, t.dim) : div().w(12).flex_none()))
      .child(icon(name, 14, row.faded ? t.dim : t[tint]))
      .child(div().when(!row.where, (el) => el.flex_1()).min_w(0).truncate().text_color(row.faded ? t.dim : color ?? t.foreground).child(row.name))
      .when(row.link, (el) => el.child(icon("link", 10, t.dim)))
      .when(Boolean(row.where), (el) => el.child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(row.where)))
      .when(Boolean(mark), (el) => el.child(div().flex_none().text_size(11).text_color(color).child(mark)))
      .when(Boolean(changed), (el) => el.child(div().size(6).mr(2).flex_none().rounded(3).bg(color)));
  }

  tree(t, height) {
    const rows = this.visible(), place = this.place, box = div().relative().w_full().h(height).flex_none().min_h(0).overflow_hidden();
    if (!rows.length) {
      const words = !place?.root ? w("noFolder") : place.error ?? (place.entries.has("") ? w("empty") : w("loading"));
      return box.px(14).pt(6).text_size(12.5).text_color(t.dim).child(words);
    }
    return box.id("files-tree")
      .child(v_virtual_list("files-rows", rows.length, ROW, (i) => rows[i].path, (range) => rows.slice(range.start, range.end).map((row) => this.drawRow(row, t)))
        .track_scroll(this.scroll).size_full().px(6)
        .on_item_click((path, cx) => this.press(path, cx))
        .on_item_secondary_click((path, _e, cx) => this.menu(path, cx)))
      .child(Scrollbar.vertical("files-rows").absolute().inset_0());
  }

  render(cx) {
    if (!checking()) {
      this.follow(cx);
      const mark = shared("files-media.changed"), asked = shared("files-media.download");
      if (mark !== this.seen) { this.seen = mark; if (this.place) this.place.dirty = true; }
      if (asked && asked.at !== this.askedAt) { 
        this.askedAt = asked.at;
        if (claimed !== asked.at) { claimed = asked.at; cx.spawn(async (cx) => this.downloads.download(asked.on, asked.path, cx)); }
      }
    }
    const t = theme(), zoom = settings().zoom || 1, bare = props()?.bare === true, place = this.place;
    const width = this.size.width / zoom, room = Math.max(80, this.size.height / zoom), hidden = this.preview.hidden();
    const open = Boolean(this.preview.path), wide = width >= 640;
    const full = open && this.full;
    const share = Math.max(0.15, Math.min(0.85, this.split));
    const treeWidth = open && wide ? Math.round(width * share) : width;
    const treeHeight = open && !wide ? Math.round(room * share) : room;

    const top = h_flex().h(HEADER).flex_none().pl(14).pr(6).gap(7).items_center()
      .on_mouse_down("right", (_e, cx) => this.menu("", cx))
      .child(div().flex_none().text_size(12.5).font_medium().child(!place?.root ? "Files" : place.noShell ? place.real.split(/[\\/]/).filter(Boolean).pop() : basename(place.real)))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(place?.root ? `${place.on ? `${place.on}:` : ""}${place.noShell ? place.real : short(dirname(place.real))}` : ""))
      .child(iconButton("x-collapse", "copy-minus", w("collapse"), (_e, cx) => this.collapse(cx), t));
    const box = h_flex().h(28).mx(10).mb(10).px(8).gap(6).flex_none().items_center().rounded(7).border_1().border_color(this.typing ? t.accent : t.border).bg(t.surface)
      .child(icon("search", 12, t.dim))
      .child(Input.new(this.input).flex_1().min_w(0).h(26).text_size(12.5).text_color(t.foreground))
      .when(Boolean(this.query), (el) => el.child(iconButton("x-clear", "x", "Esc", (_e, cx) => { this.input.set_value(""); this.find(cx); }, t)));
    const files = v_flex().w(treeWidth).h(treeHeight).flex_none().min_h(0).child(box).child(this.tree(t, Math.max(30, treeHeight - SEARCH)));

    const buttons = [
      ...(open && this.preview.on ? [this.downloads.button(this.preview.on, this.preview.path)] : []),
      iconButton("pv-full", full ? "minimize-2" : "maximize-2", w(full ? "shrink" : "expand"), (_e, cx) => { this.full = !this.full; cx.notify(); }, t),
      iconButton("pv-close", "x", w("close"), (_e, cx) => { this.preview.clear(); this.full = false; cx.notify(); }, t),
    ];
    const shownWidth = full || !wide ? width : width - treeWidth - 1, shownHeight = full || wide ? room : room - treeHeight - 1;
    const shown = () => v_flex().w(shownWidth).h(shownHeight).flex_none().min_h(0).overflow_hidden().child(this.preview.header(t, buttons)).child(this.preview.view(t, shownWidth, Math.max(30, shownHeight - HEADER), cx));
    const grip = () => div().id("x-grip").flex_none().relative().bg(this.drag ? t.accent : t.border).when(wide, (el) => el.w(1).h(room)).when(!wide, (el) => el.h(1).w(width))
      .child(div().id("x-grab").absolute().when(wide, (el) => el.left(-4).top(0).w(9).h(room).cursor_col_resize()).when(!wide, (el) => el.top(-4).left(0).h(9).w(width).cursor_row_resize())
        .on_mouse_down("left", (_e, cx) => { this.drag = true; cx.stop_propagation(); cx.notify(); }));

    const body = (wide ? h_flex().items_start() : v_flex()).id("x-body").w(width).h(room).flex_none().min_h(0)
      .when(this.drag, (el) => el
        .on_window_mouse_move((e, cx) => {
          if (e.pressed_button !== "left") { this.drag = false; cx.notify(); return; }
          const at = wide ? e.local_position.x / zoom / width : e.local_position.y / zoom / room;
          this.split = Math.max(0.15, Math.min(0.85, at)); cx.notify();
        })
        .on_window_mouse_up("left", (_e, cx) => { this.drag = false; store.write("split", this.split); cx.notify(); }))
      .when(!full, (el) => el.child(files)).when(open && !full, (el) => el.child(grip())).when(open, (el) => el.child(shown()));

    return v_flex().id("files").relative().track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx)).size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .when(!bare, (el) => el.rounded(10).bg(t.background).border_1().border_color(t.border))
      .when(Boolean(hidden), (el) => el.child(hidden))
      .child(top)
      // Its size is what the downloads leave, and everything in it is measured from that.
      .child(div().id("files-room").w_full().flex_1().min_h(0).overflow_hidden().on_size_change((size, cx) => { this.size = size; cx.notify(); }).child(body))
      .when(this.downloads.jobs.length > 0, (el) => el.child(this.downloads.list()));
  }
}
