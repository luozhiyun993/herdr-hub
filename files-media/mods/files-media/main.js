// Herdr's Files panel with a better tree, search, previews, playback and downloads. By props:
//   (none)  the panel                         part: "file"    one preview, as a tab
//   part: "menu"  the right-click menu        part: "rename"  the rename dialog
//   role: "video"  a bar of the video window (see player.js)
import { View } from "gpui-kit";
import { props } from "herdr";
import { Menu, Rename } from "./menu.js";
import { Panel } from "./panel.js";
import { VideoBar } from "./player.js";
import { FilePane } from "./preview.js";

const PARTS = { file: FilePane, menu: Menu, rename: Rename };

export default class Files extends View {
  init(_props, cx) {
    const { role, part } = props() ?? {};
    this.part = new (role === "video" ? VideoBar : PARTS[part] ?? Panel)();
    this.part.init(cx);
  }

  render(cx) { return this.part.render(cx); }

  async close() { await this.part.close?.(); }
}
