// The rows: machine, then space, then agent; or one list by priority with a machine tag on each row.
// Modified from Herdr's `sheet-side` mod (Apache-2.0); see NOTICE.

import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, terminals, panes, focused, machines, spaces, run, shared, setAgentOrder, layoutOptions } from "herdr";
import { byMachine, machineColors, machineId, machineOf, machineTag, machineTitle } from "./machines.js";

const rank = { blocked: 4, done: 3, working: 2, idle: 1 };
// Narrower than this, a tag would leave no room for the title; the color bar and tooltip stay.
const ROOMY = 220;
const urgency = status => rank[status] ?? 0;
const sections = { blocked: "Needs you", done: "Done", working: "Working", idle: "Idle" };
export const groupedBySpace = () => shared("agents.sort") === "grouped";

// Keep the same title rules as the shipped Agents list.
const clean = s => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

function labelsFor(list) {
  const leads = new Map();
  for (const pane of panes()) {
    if (!pane.terminal) continue;
    const lead = leads.get(pane.tab);
    if (!lead || (!lead.program?.agent && (pane.program?.agent || (!lead.focused && pane.focused)))) leads.set(pane.tab, pane);
  }
  const tabs = new Map(spaces().flatMap(s => s.tabs).map(tab => [tab.id, tab]));
  const counts = new Map();
  for (const a of list) counts.set(a.tab, (counts.get(a.tab) ?? 0) + 1);
  const labels = new Map();
  const seen = new Map();
  for (const a of list) {
    const tab = tabs.get(a.tab);
    const many = counts.get(a.tab) > 1;
    const lead = many ? a : leads.get(a.tab);
    const program = lead?.program?.name;
    const live = clean(lead?.title);
    const path = /^[~/]|^[A-Za-z]:\\/.test((lead?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
    const telling = live && live !== (lead?.terminal ?? lead?.address) && live !== program && !path && !live.includes("@") && live.toLowerCase() !== lead?.program?.key;
    const label = tab ? ((tab.name === program || !tab.named || many) && telling ? live : tab.name) : a.title || a.program?.name || "";
    const detail = /^\d+$/.test(label) ? null : label;
    const key = JSON.stringify([a.space_name, detail]);
    seen.set(key, (seen.get(key) ?? 0) + 1);
    labels.set(a.address, { label, detail, key });
  }
  for (const entry of labels.values()) {
    if (entry.detail === null && seen.get(entry.key) > 1) entry.detail = entry.label;
  }
  return labels;
}

function age(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

function appIcon(program, size, t) {
  if (!program?.icon) return null;
  return program.tint
    ? svg(program.icon).size(size).flex_none().text_color(t.foreground)
    : image(program.icon).size(size).flex_none();
}

function mark(t, status, compact = false) {
  if (status === "blocked") return h_flex().h(18).px(compact ? 4 : 6).flex_none().items_center().justify_center().rounded(5)
    .bg(t.blocked + "26").text_color(t.blocked).text_size(10.5).font_semibold().child(compact ? "!" : "Needs you");
  const slot = h_flex().w(14).flex_none().items_center().justify_center();
  if (status === "working") return slot.child(svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900));
  const dot = div().size(7).rounded_full();
  if (status === "idle") return slot.child(dot.border(1.5).border_color(t.idle ?? t.dim));
  return status === "done" ? slot.child(dot.bg(t.done)) : slot;
}

// localStorage maps: agent address -> helpers folded, and machine id -> folded. Read fresh each
// time: copies of this mod share the store, and none may write over another's click.
function stored(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
// Names of machines and agents that are gone stay behind, so only the latest choices are kept.
const MAX_CHOICES = 200;
function store(key, name, value) {
  const { [name]: _old, ...rest } = stored(key);
  const entries = [...Object.entries(rest), [name, value]].slice(-MAX_CHOICES);
  localStorage.setItem(key, JSON.stringify(Object.fromEntries(entries)));
}

const mostUrgent = list => list.reduce((top, next) => urgency(next) > urgency(top) ? next : top, null);

// The machine's color down the row's left edge, so a long list still says where you are.
const stripe = (t, color, left = 1) => div().absolute().left(left).top(7).bottom(7).w(2).rounded(1)
  .when(Boolean(color), el => el.bg(t[color]));

// A tinted pill in the machine's color; this computer's is gray.
function tag(t, name, color) {
  const pill = div().flex_none().max_w(84).truncate().px(5).rounded(4).text_size(10).line_height("15px").font_medium();
  return (color ? pill.bg(t[color] + "26").text_color(t[color]) : pill.bg(t.hover).text_color(t.muted)).child(machineTag(name));
}

export class AgentList {
  constructor() {
    this.idleOpen = localStorage.getItem("idle.open") === "true";
    this.folded = new Set();
    this.pinning = new Map(); // address -> the pin click still waiting for the core
    this.seen = new Map(); // address -> its last status and when it changed here
  }

  // Until the core reports the pin, `pinned` is the old value: another click would repeat it.
  togglePin(a, cx) {
    const last = this.pinning.get(a.address);
    if (last && last.from === a.pinned && Date.now() - last.at < 4000) return;
    this.pinning.set(a.address, { from: a.pinned, at: Date.now() });
    run("terminal.pin", { terminal: a.address, pinned: !a.pinned });
    // The row moves away from under the pointer, and no hover-out comes.
    this.hovered = null;
    cx.notify();
  }

  // Older cores leave out `since`. For sorting, use the change seen here; 0 until there is one.
  observe(list, now) {
    const seen = new Map();
    for (const a of list) {
      const status = a.status === "done" ? "idle" : a.status;
      const last = this.seen.get(a.address);
      seen.set(a.address, last?.status === status ? last : { status, at: last ? now : 0 });
    }
    this.seen = seen;
  }

  row(t, a, { label, detail }, members, { now, byPriority, folded, forced, multi, color, roomy }) {
    const toggle = (_e, cx) => {
      cx.stop_propagation();
      store("helpers.folded", a.address, !folded);
      cx.notify();
    };
    const machine = machineOf(a.address);
    const pic = appIcon(a.program, 15, t);
    const full = byPriority || a.pinned;
    const title = full ? a.space_name || label : detail ?? (/^\d+$/.test(label) ? a.program?.name || label : label);
    const helperStatus = members.reduce((top, kid) => urgency(kid.status) > urgency(top) ? kid.status : top, null);
    return h_flex().id(`agent-${a.address}`).h(30).px(8).gap(7).rounded(7).flex_none().items_center()
      .when(a.focused, el => el.bg(t.selected))
      .hover(s => s.bg(t.hover)).cursor_pointer()
      .tooltip([a.space_name, detail, multi ? machineTitle(machine) : null].filter(Boolean).join(" · "))
      .relative().when(multi, el => el.child(stripe(t, color)))
      .on_hover((over, cx) => {
        if (over) this.hovered = a.address;
        else if (this.hovered === a.address) this.hovered = null;
        cx.notify();
      })
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .when(Boolean(pic), el => el.child(div().id(`agent-icon-${a.address}`).flex_none().child(pic)
        .when(members.length > 0 && !forced, icon => icon.on_click(toggle))))
      .child(h_flex().flex_1().min_w(0).items_center().gap(5)
        .child(div().min_w(0).max_w(full && detail ? 112 : 200).truncate().text_color(a.status === "idle" && !a.focused ? t.muted : t.foreground).child(title))
        .when(full && Boolean(detail), el => el.child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(`· ${detail}`))))
      // Under a machine header the machine goes without saying.
      .when(multi && full && roomy, el => el.child(tag(t, machine, color)))
      .when(members.length > 0, el => el.child(h_flex().id(`helper-fold-${a.address}`).gap(2).flex_none().items_center()
        .text_size(11.5).text_color(folded ? t[helperStatus] ?? t.dim : t.dim)
        .when(!forced, btn => btn.h(18).px(3).rounded(4).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click(toggle).tooltip(folded ? "Show helpers" : "Hide helpers"))
        .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11))
        .when(folded, btn => btn.child(String(members.length)))))
      .when(this.hovered === a.address, el => el.child(
        div().id(`pin-${a.address}`).p(2).rounded(4).flex_none().text_color(t.dim).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .tooltip(a.pinned ? "Unpin" : "Pin to the top")
          .on_click((_e, cx) => {
            cx.stop_propagation();
            this.togglePin(a, cx);
          })
          .child(svg(`mods/workspace-chrome/${a.pinned ? "pin-off" : "pin"}.svg`).size(13))))
      .when(this.hovered !== a.address && a.since != null, el => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(age(now - a.since))))
      .child(mark(t, a.status, byPriority && !a.pinned));
  }

  subRow(t, parent, { terminal: k, status, lines }, shown, listed, { byPriority, multi, color }) {
    const pic = appIcon(k.program, 14, t);
    return h_flex().id(`helper-${parent}-${k.address}`).h(26).pl(28).pr(8).rounded(7).flex_none().items_center()
      .relative().when(multi, el => el.child(stripe(t, color)))
      .when(k.address === shown, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
      .on_click(() => run(listed.has(k.address) ? "pane.focus" : "terminal.peek", { terminal: k.address }))
      .children(lines.map(line => div().self_start().mt(-4).w(9).h(17).mr(4).flex_none()
        .when(Boolean(line), el => el.border_l(1.5).border_color(t.input))
        .when(line === "└" || line === "├", el => el.border_b(1.5).rounded_bl(6))))
      .when(Boolean(pic), el => el.child(div().mr(8).child(pic)))
      .child(div().flex_1().min_w(0).truncate().text_color(k.address === shown ? t.foreground : t.muted).child(k.name || k.template || k.program?.name || k.address))
      .child(mark(t, status, byPriority));
  }

  rows(t, rail, width = Infinity) {
    const all = terminals();
    const list = agents();
    const listed = new Map(list.map(a => [a.address, a.status]));
    const families = new Map();
    for (const k of all) {
      if (!k.parent || k.state !== "live") continue;
      if (!families.has(k.parent)) families.set(k.parent, []);
      families.get(k.parent).push(k);
    }
    const tree = (parent, lead = []) => {
      const members = families.get(parent) ?? [];
      return members.flatMap((k, i) => {
        const last = i === members.length - 1;
        const status = listed.get(k.address) ?? (k.status === "error" ? "blocked" : k.status === "done" ? "idle" : k.status);
        return [{ terminal: k, status, lines: [...lead, last ? "└" : "├"] }, ...tree(k.address, [...lead, last ? "" : "│"])];
      });
    };
    const helpers = new Map(list.map(a => [a.address, tree(a.address)]));
    const nested = new Set([...helpers.values()].flatMap(ks => ks.map(k => k.terminal.address)));
    const status = a => [a.status, ...helpers.get(a.address).map(k => k.status === "done" ? "idle" : k.status)]
      .reduce((top, next) => urgency(next) > urgency(top) ? next : top, null);
    const now = Date.now();
    this.observe(list, now);
    const changed = a => a.since ?? this.seen.get(a.address).at;
    const top = list.filter(a => rail || a.pinned || !nested.has(a.address)).map(a => ({ agent: a, state: status(a) }));
    const byPriority = !groupedBySpace();
    if (byPriority) top.sort((a, b) => urgency(b.state) - urgency(a.state)
      || changed(b.agent) - changed(a.agent)
      || b.agent.seq - a.agent.seq);
    const pinned = top.filter(item => item.agent.pinned);
    const rest = top.filter(item => !item.agent.pinned);

    const nameOf = ({ agent }) => machineOf(agent.address);
    const known = [...machines().map(m => m.name), ...list.map(a => machineOf(a.address))];
    const colors = machineColors(known);
    // With only this computer reachable the list looks like Herdr's own.
    const multi = machines().some(m => m.name !== null && m.layout === "ready") || list.some(a => machineOf(a.address) !== null);
    const colorOf = a => colors.get(machineOf(a.address)) ?? null;
    const perMachine = byPriority ? [] : byMachine(rest, nameOf);
    const ordered = [...pinned, ...(byPriority ? rest : perMachine.flatMap(m => m.members))];
    // The order on screen, helpers under their agent. Folded rows keep their place in it.
    setAgentOrder([...new Set(ordered.flatMap(({ agent: a }) => rail ? [a.address]
      : [a.address, ...helpers.get(a.address).map(k => k.terminal.address).filter(k => listed.has(k))]))]);
    // A fixed cell centered in the rail: the rail is wider where window buttons sit above it.
    if (rail) return ordered.map(({ agent: a, state }, i) => h_flex().flex_none().justify_center().child(h_flex().id(`agent-${a.address}`).w(36).h(26).px(1).gap(3)
      .relative().when(multi, el => el.child(stripe(t, colorOf(a), -4)))
      .rounded(6).flex_none().items_center().when(a.focused, el => el.bg(t.selected)).hover(s => s.bg(t.hover))
      .tooltip([a.space_name, a.tab_name, multi ? machineTitle(machineOf(a.address)) : null].filter(Boolean).join(" · ")).on_click(() => run("pane.focus", { pane: a.pane }))
      .child(h_flex().flex_1().min_w(0).justify_end().child(appIcon(a.program, 15, t) ?? div().text_color(a.focused ? t.foreground : t.muted).child(String(i + 1))))
      // A helper has no row of its own here, so its agent's mark speaks for it.
      .child(mark(t, state, true))));

    const titles = labelsFor(ordered.map(({ agent }) => agent));
    const shown = focused()?.agent;
    const groupsOf = items => {
      const groups = [];
      for (const item of items) {
        const { agent, state } = item;
        const section = state ?? "idle";
        const id = byPriority ? `status-${section}` : `space-${agent.space}`;
        if (groups.at(-1)?.id === id) groups.at(-1).members.push(item);
        else groups.push({ id, label: byPriority ? sections[section] : agent.space_name, members: [item], state: byPriority ? section : null });
      }
      return groups;
    };
    const choices = stored("helpers.folded");
    const agentRows = ({ agent: a }) => {
      const kids = helpers.get(a.address);
      const forced = kids.some(k => k.status === "blocked");
      // Until the person chooses, the layout's option decides; a helper that needs you always shows.
      const folded = (choices[a.address] ?? layoutOptions().helpers === "folded") && !forced;
      const look = { now, byPriority, folded, forced, multi, color: colorOf(a), roomy: width >= ROOMY };
      return [this.row(t, a, titles.get(a.address), kids, look),
        ...(folded ? [] : kids.map(k => this.subRow(t, a.address, k, shown, listed, look)))];
    };
    const groupRows = group => {
      const open = group.state === "idle" ? this.idleOpen : !this.folded.has(group.id);
      return [this.groupHeader(t, group, open, byPriority), ...(open ? group.members.flatMap(agentRows) : [])];
    };

    const head = pinned.length ? groupRows({ id: "pinned", label: "Pinned", members: pinned }) : [];
    if (byPriority || !multi) return [...head, ...groupsOf(ordered.slice(pinned.length)).flatMap(groupRows)];
    const foldedMachines = stored("machines.folded");
    return [...head, ...perMachine.flatMap(({ name, members }) => {
      const open = !foldedMachines[machineId(name)];
      return [this.machineHeader(t, name, colors.get(name) ?? null, members, open),
        ...(open ? groupsOf(members).flatMap(groupRows) : [])];
    })];
  }

  machineHeader(t, name, color, members, open) {
    const id = machineId(name);
    const ink = t[color] ?? t.muted;
    const top = mostUrgent(members.map(m => m.state));
    return h_flex().id(`machine-${id}`).mt(6).h(28).px(8).gap(7).flex_none().items_center().rounded(7)
      .bg(color ? ink + "1a" : t.hover).cursor_pointer().hover(s => s.bg(color ? ink + "2e" : t.selected))
      .tooltip(open ? "Fold this machine" : "Show this machine's agents")
      .on_click((_e, cx) => { store("machines.folded", id, open); cx.notify(); })
      .child(svg(`mods/workspace-chrome/${name === null ? "monitor" : "server"}.svg`).size(14).flex_none().text_color(ink))
      .child(div().min_w(0).truncate().text_size(12).font_semibold().text_color(color ? ink : t.foreground).child(machineTitle(name)))
      .child(div().flex_none().text_size(11.5).text_color(t.dim).child(String(members.length)))
      .child(div().flex_1())
      .when(!open && Boolean(top) && top !== "idle", el => el.child(mark(t, top, true)))
      .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(12).flex_none().text_color(t.dim));
  }

  groupHeader(t, { id, label, members, state }, open, byPriority) {
    const idle = state === "idle";
    const top = mostUrgent(members.map(m => m.state));
    return h_flex().id(`agent-section-${id}`).mt(4).h(26).px(8).gap(7).flex_none().items_center().text_size(11.5)
      .text_color(idle ? t.muted : t[state] ?? t.dim).child(div().font_medium().truncate().child(label))
      .when(byPriority || !open, el => el.child(div().text_color(t.dim).child(String(members.length))))
      .rounded(7).hover(s => s.bg(t.hover)).cursor_pointer()
      .on_click((_e, cx) => {
        if (idle) {
          this.idleOpen = !open;
          localStorage.setItem("idle.open", String(this.idleOpen));
        } else if (open) this.folded.add(id);
        else this.folded.delete(id);
        cx.notify();
      })
      .child(div().flex_1())
      .when(!open && !byPriority && Boolean(top) && top !== "idle", el => el.child(mark(t, top, true)))
      .when(!open || idle, el => el.child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(13).text_color(t.dim)));
  }
}
