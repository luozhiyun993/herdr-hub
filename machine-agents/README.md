# Agents by machine

A mod for the [Herdr](https://herdr.dev) desktop app. It replaces the sidebar's
Agents list with one that shows at a glance which machine each agent runs on.

![Agents by machine](preview.png)

- **Grouped:** machine, then space, then agent. Click a machine to fold it.
- **By priority:** one list, with a colored machine tag on every row.
- **Narrow sidebar:** a colored bar beside each remote agent.
- With no other machine connected, the list looks like Herdr's own list.

It runs no programs, makes no network requests and reads no files.

## Install

```sh
git clone https://github.com/luozhiyun993/herdr-machine-agents
# Stops if you already have a mod with this name: then pick another name here and below.
mkdir ~/.config/herdr-app/mods/machine-agents &&
  cp herdr-machine-agents/mods/machine-agents/*.js* ~/.config/herdr-app/mods/machine-agents/
herdr-app check ~/.config/herdr-app/mods/machine-agents
herdr-app do layout.clone '{"name":"main","as":"main-machines"}'
```

Then open `~/.config/herdr-app/layouts/main-machines.json`, find the block with
`"id": "agents"` and set its content to:

```json
"content": { "mod": "machine-agents" }
```

To go back: `herdr-app do layout.switch --name main`.

## Develop

`dev/preview.sh` draws the mod with made-up agents in the running Herdr window and
saves a screenshot to a new temporary folder. It shows your whole window, so crop
it before copying it here.

Apache-2.0. Based on Herdr's `sheet-side` mod; see [NOTICE](NOTICE).
