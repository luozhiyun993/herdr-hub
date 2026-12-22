#!/bin/sh
# Draws the made-up agents in the running Herdr window for a moment and saves a screenshot
# outside this repo. It shows your whole window: crop it to the preview before sharing it.
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
mod=$(mktemp -d "${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/machine-agents-preview-XXXXXX")
trap 'rm -rf "$mod"' EXIT
name=$(basename "$mod")
out=$(mktemp -d)/window.png
cp "$root/mods/machine-agents/machines.js" "$root/dev/fake.js" "$mod/"
sed 's/from "herdr"/from ".\/fake.js"/' "$root/mods/machine-agents/agents.js" > "$mod/agents.js"
sed 's/from "herdr"/from ".\/fake.js"/' "$root/mods/machine-agents/main.js" > "$mod/panel.js"
cp "$root/dev/preview.js" "$mod/main.js"
echo '{ "place": "none", "overlay": { "kind": "dialog", "width": 704, "height": 560 } }' > "$mod/mod.json"
herdr-app check "$mod"
sleep 2
herdr-app do mod.open --name "$name"
sleep 2
herdr-app shot "$out"
herdr-app do mod.open --name "$name"
