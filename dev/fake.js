// Made-up spaces and agents, so the preview shows nobody's real work.
export * from "herdr";

export const view = { sort: "grouped", width: 280 };
const MIN = 60000;
const claude = { key: "claude", name: "Claude Code", icon: "icons/claude.svg", tint: false, agent: true };
const codex = { key: "codex", name: "Codex", icon: "icons/codex.svg", tint: false, agent: true };
const at = Date.now();
const make = (address, space_name, title, status, minutes, program = claude, more = {}) => ({
  address, pane: `demo-${address}`, space: `${address.split("/").slice(0, -1).join("/")}/${space_name}`, space_name, tab: `tab-${address}`,
  tab_name: title, title, status, since: at - minutes * MIN, program, seq: 0, pinned: false, focused: false, ...more,
});
const AGENTS = [
  make("t1", "web", "Fix login redirect", "working", 3, claude, { focused: true }),
  make("t2", "web", "Upgrade Vite", "idle", 42, codex),
  make("t3", "notes", "Release notes", "done", 8),
  make("build-box/t1", "api", "Flaky payment tests", "blocked", 1),
  make("build-box/t2", "api", "Add rate limits", "working", 12, codex),
  make("home-mac/t1", "web", "Dark mode colors", "working", 6),
  make("home-mac/t2", "scripts", "Nightly backup", "idle", 190),
];
export const agents = () => AGENTS;
export const terminals = () => [];
export const panes = () => AGENTS.map(a => ({ pane: a.pane, terminal: a.address, tab: a.tab, title: a.title, program: a.program, focused: a.focused }));
export const spaces = () => [...new Set(AGENTS.map(a => a.space))].map(id => ({
  id, tabs: AGENTS.filter(a => a.space === id).map(a => ({ id: a.tab, name: a.tab_name, named: true })) }));
export const machines = () => [null, "build-box", "home-mac"].map(name => ({ name, layout: "ready" }));
export const focused = () => null;
export const shared = key => key === "agents.sort" ? view.sort : null;
export const setShared = () => null;
export const setAgentOrder = () => null;
export const run = () => null;
