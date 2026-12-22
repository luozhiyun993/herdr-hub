# Agents by machine

The sidebar's Agents list, arranged so you can tell which machine every agent is
on: a header per machine, a color per remote machine, and a tag on each row when
the list is sorted by priority.

![Agents by machine](preview.png)

## What you see

- **Heading**, 30px: "Agents", the count, "1 needs you" in the blocked color when
  grouped, and a 26px sort button on the right (layers: grouped, clock: priority).
- **Grouped:** this computer first, then remote machines by name. A machine
  header is 28px, radius 7, 12px semibold: icon (monitor here, server remote),
  name, agent count, chevron. Remote headers use the machine's color for text and
  at `1a` alpha behind it; this computer's is neutral. Below come 26px space
  headers and 30px agent rows: program icon, title, age, status.
- **Priority:** sections Needs you, Done, Working, Idle. Each row reads
  "space · title" and has a 10px tag with the machine's name, "local" for this
  computer. Helper rows have only the bar. Under 220px the tag is left out.
- **Pinned** agents come first in both, with the tag.
- Every remote row has a 2px bar in its machine's color at the left edge.
- **Narrow sidebar** (under 160px): 26px cells with icon, status and the bar.

## How it behaves

- Working: a ring turning every 900 ms. Blocked: a "Needs you" pill, or "!" when
  narrow or by priority (pinned rows keep the pill). Done: a filled dot. Idle: a hollow dot.
- Click a row to go to its pane. Hover shows a pin in place of the age.
- Click a machine header to fold it; this is remembered. A folded machine shows
  its most urgent status, unless that is idle.
- Click a space or status header to fold it. Idle starts folded.
- Helper terminals nest under their agent and fold; one that needs you
  unfolds its agent, though not a folded space or machine. The narrow view shows the
  most urgent status of an agent and its helpers.
- `agent.next` and `agent.prev` follow the order on screen; folded agents keep
  their place in it.
- With no remote machine connected, there are no machine headers, tags or bars.

## Built from

- One mod, `machine-agents`, in the layout's `agents` block, no props.
  `main.js`: heading and scroll area. `agents.js`: rows. `machines.js`: machine
  names, colors and grouping.
- Colors are `ansi4`, `ansi5`, `ansi6`, `ansi2`, `ansi3` from the theme, picked by
  a hash of the machine's name; a clash takes the next free one.
- Icons from the shipped `workspace-chrome` mod.
- `herdr`: `agents`, `terminals`, `panes`, `spaces`, `machines`, `focused`,
  `layout`, `layoutOptions`, `shared`, `setShared`, `setAgentOrder`, `theme`,
  `window`, `checking`. Commands: `pane.focus`,
  `terminal.peek`, `terminal.pin`, `layout.resize`.
- Sorting is the shared key `agents.sort` (`grouped` or `priority`), the same one
  Herdr's own list uses. No programs, network or files.

## Watch out

- A remote agent's address is `machine/t7`; one on this computer has no slash.
- `sheet-side` draws four sidebar blocks. Replace only the one with id `agents`.
- Shipped layouts are restored on every start: change a clone.
- Five colors: from the sixth remote machine on, colors repeat.
- Adding a machine whose color clashes can change another machine's color.
- The narrow view reads the width of the layout node with id `sidebar`.
- `since` can be null for agents on older cores: show no age then, and
  sort by the change this window saw.
- Folds are kept by machine name, so a renamed machine starts open.
- `pinned` changes only once the core answers: ignore a second click until then.

## Done when

- `herdr-app check` passes and `herdr-app status` lists no errors.
- With a remote machine connected, its agents sit under its own colored header.
- The sort button switches to priority, and, at 220px or wider, every agent row
  that is not a helper has a machine tag.
- A folded machine stays folded after Herdr restarts.
- Below 160px, remote agents show a colored bar.
