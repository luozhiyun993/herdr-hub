import { El, el } from './element.mjs';

export const v_flex = el('v_flex');
export const h_flex = el('h_flex');
class FieldState {
  constructor(options = {}) { this.options = options; this.text = options.value ?? ''; this.listeners = {}; this.focused = false; }
  static new(options) { return new this(options); }
  on(event, fn) { this.listeners[event] = fn; }
  value() { return this.text; }
  set_value(v) { this.text = String(v); }
  set_selected_range(range) { this.range = range; }
  focus() { this.focused = true; }
  release() {}
}
export class InputState extends FieldState {}
export class EditorState extends FieldState {}
export const Input = { new: (state) => new El('input', [state]) };
export const Editor = { new: (state) => new El('editor', [state]) };
export const TextView = { markdown: (id, source) => new El('markdown', [id, source]) };
export const Scrollbar = { vertical: el('scrollbar') };
export const VirtualListScrollHandle = { new: () => ({ scroll_to_item() {} }) };
// Draws every row, and like the real one allows no handlers on them.
export const v_virtual_list = (id, count, _size, key, render) => {
  const rows = render({ start: 0, end: count });
  for (const row of rows) for (const name of Object.keys(row.handlers)) throw new Error(`${name} inside a virtual list`);
  const keys = rows.map((_r, i) => key(i));
  if (new Set(keys).size !== keys.length) throw new Error('duplicate row keys');
  return el('list')().id(id).children(rows);
};
