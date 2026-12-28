// The panel's picture. image() keeps every path it ever drew decoded until Herdr quits, so
// pictures go through two fixed slot files: the next one loads in the hidden slot, then they swap.
// Both slots are always drawn, or a rewritten one would come back with its old picture.
import { div, image } from "gpui-kit";
import { mkdir } from "fs/promises";
import { appHome, exec, settings } from "herdr";
import { extension } from "./lib.js";
import { say } from "./text.js";

const SLOTS = "mods/files-media-slots";
const RELOAD_MS = 300; // a rewritten file shows blank for a moment
let copies = 0;
const free = []; // slots of closed panels and tabs, to be used again

export class Viewer {
  constructor() {
    const last = free.pop();
    this.slot = last?.slot ?? copies++; this.layers = last?.layers ?? [null, null]; this.front = last?.front ?? 0; this.box = null;
    this.used = Boolean(last);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    free.push({ slot: this.slot, layers: this.layers, front: this.front });
  }

  async load(picture, cx, alive) {
    const back = 1 - this.front, name = `s${this.slot}${"ab"[back]}.${extension(picture.path)}`, dir = `${appHome()}/${SLOTS}`;
    await mkdir(dir, { recursive: true });
    // The last owner's pictures must be on screen again (out of sight) before they are rewritten.
    if (this.used) { this.used = false; cx.notify(); await cx.sleep(RELOAD_MS); if (!alive()) return; }
    const r = await exec("sh", ["-c", 'cp -f "$1" "$2/.$3" && mv -f "$2/.$3" "$2/$3"', "slot", picture.path, dir, name]);
    if (r.code !== 0) throw new Error(r.stderr.trim() || say("Can't show this picture", "无法显示图片"));
    if (!alive()) return;
    this.layers[back] = { path: `${SLOTS}/${name}`, width: picture.width, height: picture.height, page: picture.page };
    cx.notify();
    await cx.sleep(RELOAD_MS);
    if (alive()) this.front = back;
  }

  layer(i, visible) {
    const layer = this.layers[i];
    if (!layer) return null;
    const el = image(layer.path).absolute();
    if (!visible || !this.box) return el.left(0).top(0).w(1).h(1).opacity(0);
    const { width: bw, height: bh } = this.box;
    if (layer.page) { // as wide as the panel, and scrolls
      const h = layer.height * bw / layer.width;
      return div().id("media-page").absolute().inset_0().overflow_y_scrollbar().child(div().relative().flex_none().w(bw).h(h).child(el.left(0).top(0).w(bw).h(h)));
    }
    const w = layer.width || bw, h = layer.height || bh;
    const k = layer.width ? Math.min(bw / w, bh / h, 1) : 1;
    return el.left((bw - w * k) / 2).top((bh - h * k) / 2).w(w * k).h(h * k);
  }

  hidden() {
    return div().absolute().left(0).top(0).w(1).h(1).overflow_hidden().children([this.layer(0, false), this.layer(1, false)].filter(Boolean));
  }

  render() {
    return div().id("media-picture").flex_1().min_h(0).w_full().relative().overflow_hidden()
      .on_size_change((size, cx) => {
        const zoom = settings()?.zoom || 1, width = Math.floor(size.width / zoom), height = Math.floor(size.height / zoom);
        if (this.box?.width === width && this.box?.height === height) return;
        this.box = { width, height };
        cx.spawn(async cx => { cx.notify(); });
      })
      .children([this.layer(1 - this.front, false), this.layer(this.front, true)].filter(Boolean));
  }
}
