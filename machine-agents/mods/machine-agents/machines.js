// Which machine an agent is on, and the color that machine keeps everywhere in the list.

const COLORS = ["ansi4", "ansi5", "ansi6", "ansi2", "ansi3"];

// Remote addresses read "machine/t7"; this computer's have no slash.
export const machineOf = address => address.includes("/") ? address.split("/")[0] : null;
export const machineId = name => name === null ? "local" : `remote-${name}`;
export const machineTitle = name => name ?? "This computer";
export const machineTag = name => name ?? "local";

function hash(text) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return h;
}

// Remote machine -> theme color name. The name picks the color; when two names pick the same
// one, the later name takes the next free color. This computer stays neutral.
export function machineColors(names) {
  const colors = new Map();
  const used = new Set();
  for (const name of [...new Set(names)].filter(n => n !== null).sort()) {
    if (used.size === COLORS.length) used.clear();
    let i = hash(name) % COLORS.length;
    while (used.has(i)) i = (i + 1) % COLORS.length;
    used.add(i);
    colors.set(name, COLORS[i]);
  }
  return colors;
}

// Keeps each machine's agents together: this computer first, then the others by name.
export function byMachine(items, nameOf) {
  const groups = new Map();
  for (const item of items) {
    const name = nameOf(item);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(item);
  }
  return [...groups].sort(([a], [b]) => a === b ? 0 : a === null ? -1 : b === null ? 1 : a < b ? -1 : 1)
    .map(([name, members]) => ({ name, members }));
}
