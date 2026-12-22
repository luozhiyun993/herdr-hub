// Three states side by side: grouped, by priority, and the narrow rail.
import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme } from "herdr";
import { view } from "./fake.js";
import { AgentList } from "./agents.js";
import MachineAgents from "./panel.js";

export default class Preview extends View {
  init() { this.lists = [new AgentList(), new AgentList(), new AgentList()]; this.lists[1].idleOpen = true; }
  render() {
    const t = theme();
    const column = (i, sort, width) => {
      view.sort = sort;
      const rail = width < 160;
      return v_flex().w(width).h_full().flex_none().bg(t.chrome).rounded(10).border(1).border_color(t.border).text_size(13).pb(8)
        .when(!rail, el => el.child(MachineAgents.prototype.heading.call(this, t)))
        .child(v_flex().px(rail ? 0 : 8).pt(rail ? 12 : 0).children(this.lists[i].rows(t, rail)));
    };
    return h_flex().size_full().p(16).gap(16).items_start().bg(t.background)
      .children([column(0, "grouped", 280), column(1, "priority", 300), column(2, "grouped", 60)]);
  }
}
