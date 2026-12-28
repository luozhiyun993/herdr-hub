# Files with media

[中文](README.zh-CN.md)

A mod for the [Herdr](https://herdr.dev) desktop app on macOS. It replaces the Files panel with a
tree that has search, Git marks and a right-click menu. Beside the tree it shows pictures, documents,
HTML pages, Markdown and code, plays audio and video, and downloads files from your other machines.

![Files with media](preview.png)

| | |
|---|---|
| Tree | `M` changed, `A` new, a dot on folders with changes inside, ignored files dimmed. Open folders are remembered |
| Search | Type part of a name or path. ↑ ↓ choose, Enter previews, Esc clears |
| Click | A folder opens, a file previews; double-click opens the default app. Drag a file onto a terminal to paste its path |
| Right-click | Open, show in Finder, preview in a new tab, open a terminal here, copy path, rename, move to Trash; download for files on other machines |
| Images | png jpg gif webp bmp svg ico heic heif avif tiff, fitted to the panel |
| Documents | The first page of pdf, Word, Excel, PowerPoint, Pages, Numbers, Keynote, rtf, epub, psd |
| HTML | The page as Safari draws it, as wide as the panel, with its scripts run; it scrolls but doesn't react to clicks. One button shows the source, and then the scripts don't run. Click the file again to draw it anew |
| Text | Markdown laid out or as source, code in color |
| Audio | mp3 m4a wav aac flac aiff caf, and ogg opus wma through ffmpeg. Play, pause, click to seek |
| Video | A still in the panel; play opens a floating window with sound, up to 30 fps. Space pauses, ← → jump 5 s, q closes |
| Downloads | Open any file on another machine and press Download, or right-click it. The original goes to `~/Downloads`, never over another file |

The preview is under the tree, or to its right from 640 px. Drag the line between them to resize.

Previews of files on other machines: up to 3 MB comes as it is. Bigger pictures, audio and
video are shrunk there first; a video plays its first 2 minutes, audio its first 10. Documents, svg and gif
come whole, up to 50 MB. So does an HTML file, without the styles and pictures in other files next to it.

A download goes on when you open other files, switch layouts or quit Herdr. After a lost
connection it tries again, and Continue picks up where it stopped. The result is checked
against the original with SHA-256. One file at a time, no folders.

## Needs

- macOS
- [ffmpeg](https://ffmpeg.org) and python3 for video and some audio formats
  (`brew install ffmpeg`); for video on another machine, ffmpeg there too

## Install

```sh
git clone https://github.com/luozhiyun993/herdr-hub
# Stops if you already have mods with these names.
cd herdr-hub/files-media/mods && mkdir ~/.config/herdr-app/mods/files-media ~/.config/herdr-app/mods/files-media-slots &&
  cp -R files-media/. ~/.config/herdr-app/mods/files-media/ &&
  cp files-media-slots/* ~/.config/herdr-app/mods/files-media-slots/
herdr-app check ~/.config/herdr-app/mods/files-media
```

Then change one line in your own layout, `~/.config/herdr-app/layouts/<name>.json`: find the block
with `"id": "files"` and change its mod from `files` to `files-media`.

```json
"content": { "mod": "files-media", "props": { "bare": true } }
```

Words are Chinese when that is the Mac's first language; `"lang": "en"` or `"zh"` in `props` fixes it.

No layout of your own yet? Herdr restores the ones it ships, so make a copy first:

```sh
herdr-app do layout.clone '{"name":"main","as":"my-main"}'
herdr-app do layout.switch '{"name":"my-main"}'
```

To update, `git pull`, then in `herdr-hub/files-media/mods`:

```sh
cp -R files-media/. ~/.config/herdr-app/mods/files-media/ && cp files-media-slots/* ~/.config/herdr-app/mods/files-media-slots/
```

To go back, change the line back to `files`.

## What it touches

It runs `git`, `sips`, `qlmanage`, `osascript`, `ffmpeg`, `python3`, `perl`, `open`, `file`, `defaults`, `trash` and `hc` here, and `git`,
`dd`, `stat`, `sips`, `ffmpeg` and a SHA-256 tool on the other machine. Only Rename and Move to Trash change your
files. An HTML page's scripts run when you preview it, with WebKit's network access shut off; `dev/test/page.test.mjs`
lists what is tried. It can show files on this Mac but has no way to send them. On the other machine, shrunk copies live in a temporary folder until they are sent. It talks to no one but your own machines, through Herdr. Previews are cached in
`~/.config/herdr-app/data/files-media/cache`, at most 200 files or 1 GB.

## Develop

`dev/test.sh` runs all tests, without Herdr or another machine. `dev/preview.sh` shows the panel with a
made-up project in the running Herdr window and saves a screenshot.

Apache-2.0. The tree, search and menu come from
[kadaliao/herdr-mods](https://github.com/kadaliao/herdr-mods) (MIT), other parts from Herdr's `files` mod; see [NOTICE](NOTICE).
