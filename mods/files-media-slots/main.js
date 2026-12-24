// Holds files-media's picture slots. image() only reloads a rewritten file under
// mods/, and a write inside mods/files-media would reload that mod. Draws nothing.
import { View, div } from "gpui-kit";

export default class Slots extends View {
  render() { return div(); }
}
