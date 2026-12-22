// The Agents list of Herdr's default sidebar, grouped by machine.
// Modified from Herdr's `sheet-side` mod (Apache-2.0); see NOTICE.

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, layout, run, setShared, shared, theme, window } from "herdr";
import { AgentList, groupedBySpace } from "./agents.js";

const DEFAULT_WIDTH = 268;
const NARROW = 160;

function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

// Back to the open width: the default sidebar remembers it per layout. A new clone has none yet
// and takes its source's.
function expandSidebar() {
  const key = name => JSON.stringify(["sidebar.width", name]);
  const source = layout()?.cloned_from?.name;
  const width = [shared(key(shared("layout"))), source ? shared(key(source)) : null, shared("sidebar.width")]
    .find(px => typeof px === "number" && px >= NARROW);
  run("layout.resize", { id: "sidebar", px: width ?? DEFAULT_WIDTH });
}

export default class MachineAgents extends View {
  init(_props, cx) {
    this.list = new AgentList();
    // Ages ("11m") move on their own.
    if (!checking()) cx.timer.every(30000, cx => { if (window()?.visible && agents().length) cx.notify(); });
  }

  heading(t) {
    const list = agents();
    const grouped = groupedBySpace();
    const needs = grouped ? list.filter(a => a.status === "blocked").length : 0;
    return h_flex().h(30).mx(8).mt(6).px(8).flex_none().items_center().justify_between()
      .text_size(11.5).font_medium().text_color(t.dim)
      .child(h_flex().gap(6).items_center().child("Agents")
        .when(list.length > 0, el => el.child(div().opacity(0.8).child(String(list.length))))
        .when(needs > 0, el => el.child(div().text_color(t.blocked).child(`${needs} ${needs === 1 ? "needs" : "need"} you`))))
      .child(h_flex().id("machine-agents-sort").size(26).flex_none().items_center().justify_center().rounded(7)
        .hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
        .tooltip(`Sort agents: ${grouped ? "Grouped by machine and space" : "Priority"}`)
        .on_click(() => setShared("agents.sort", grouped ? "priority" : "grouped"))
        .child(svg(`mods/workspace-chrome/${grouped ? "layers" : "clock"}.svg`).size(15)));
  }

  render() {
    const t = theme();
    const width = findNode(layout(), "sidebar")?.size?.px ?? DEFAULT_WIDTH;
    const narrow = width < NARROW;
    return v_flex().size_full().min_h(0).text_size(13)
      .when(!narrow, el => el.child(this.heading(t)))
      .when(!narrow && agents().length === 0, el => el.child(div().px(16).text_size(12).line_height("18px").text_color(t.dim)
        .child("Agents show up here once they report their status.")))
      .child(v_flex().id("machine-agents-list").flex_1().min_h(0).px(narrow ? 0 : 8)
        .overflow_y_scrollbar().mode("hover").children(this.list.rows(t, narrow, width)))
      .when(narrow, el => el.child(h_flex().h(28).flex_none().items_center().justify_center()
        .child(div().id("machine-agents-expand").text_color(t.dim).cursor_pointer().hover(s => s.text_color(t.foreground))
          .tooltip("Expand sidebar").on_click(expandSidebar).child("»"))));
  }
}
