#!/bin/sh
# Shows the panel with a made-up project in the running Herdr window for a few seconds and saves
# a screenshot outside this repo. It shows your whole window: crop it before sharing it.
# Installs the mod for that time, so it stops if you already have one with its name.
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
mods=${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods
for m in files-media files-media-slots files-media-demo; do
  [ ! -e "$mods/$m" ] || { echo "$mods/$m exists" >&2; exit 1; }
done
work=$(mktemp -d) && project=$work/trail-atlas
trap 'herdr-app do overlay.close >/dev/null 2>&1 || true; rm -rf "$mods/files-media" "$mods/files-media-slots" "$mods/files-media-demo" "$project"' EXIT

mkdir -p "$project/photos" "$project/docs" "$project/src/lib" "$project/node_modules"
cd "$project"
printf '# Trail Atlas\n\nMaps and **photos** of the walks.\n\n- `src/` the app\n- `photos/` the pictures\n\n| Walk | km |\n|---|---|\n| Pine Pass | 12 |\n| North Ridge | 8 |\n' > README.md
echo 'node_modules' > .gitignore
echo 'export const km = (a, b) => Math.abs(a - b);' > src/lib/distance.ts
echo 'export default {};' > src/App.tsx
ffmpeg -v error -f lavfi -i 'gradients=s=1200x800:c0=0x2b3a67:c1=0xf6ae6d:x0=600:y0=0:x1=600:y1=800' -frames:v 1 photos/dawn.png
ffmpeg -v error -f lavfi -i 'gradients=s=640x360:c0=0x14342b:c1=0x60935d:d=3' -f lavfi -i 'sine=d=3' -shortest photos/walk.mp4
textutil -convert docx README.md -output docs/packing-list.docx
git init -q . && git add . && git -c user.name=demo -c user.email=demo@example.com commit -qm demo
echo '// changed' >> src/lib/distance.ts
cp photos/dawn.png photos/ridge.png

mkdir "$mods/files-media-slots" "$mods/files-media-demo" "$work/files-media"
cp "$root"/mods/files-media-slots/main.js "$root"/mods/files-media-slots/mod.json "$mods/files-media-slots/"
cp -R "$root/mods/files-media/." "$work/files-media/"
cd "$work/files-media"
# The panel shows the made-up project, with the folders and the file its props name.
sed -i '' 's|^export function location(last) {|&\n  if (props()?.demo) return { root: props().demo, on: null, space: null };|; s|^import { exec, home|import { props, exec, home|; s|^export const short = (path) => {|& if (props()?.demo) return "~/projects";|' host.js
sed -i '' 's|this.part.init(cx);|&\n    const demo = props(); if (demo?.demo) cx.timer.after(1500, cx => { for (const f of demo.open ?? []) if (!this.part.place.folders.has(f)) this.part.toggle(f, cx); cx.timer.after(700, cx => this.part.activate(demo.file, cx)); });|' main.js
mv "$work/files-media" "$mods/files-media"
echo '{ "place": "none", "overlay": { "kind": "popup", "width": 10, "height": 10 } }' > "$mods/files-media-demo/mod.json"
cat > "$mods/files-media-demo/main.js" <<J
import { View, div } from "gpui-kit";
import { openOverlay, closeOverlay, props, checking } from "herdr";
const block = (px, more) => ({ type: "block", size: px ? { px } : undefined, content: { mod: "files-media", props: { demo: "$project", lang: "${LANGUAGE_SHOWN:-en}", ...more } } });
const folders = ["photos", "docs", "src", "src/lib"];
export default class Demo extends View {
  init(_p, cx) {
    if (checking()) return;
    cx.timer.after(100, () => {
      openOverlay({ kind: "dialog", width: 1120, height: 640, layout: { type: "row", background: "background", children: [
        block(700, { open: folders, file: "photos/dawn.png" }), block(0, { open: ["photos"], file: "${SECOND:-photos/walk.mp4}" })] } });
      closeOverlay(props().overlay);
    });
  }
  render() { return div(); }
}
J
sleep 2
herdr-app do mod.open --name files-media-demo
sleep 6
herdr-app shot "$work/window.png"
herdr-app status | sed -n '/errors/,$p'
echo "$work/window.png"
