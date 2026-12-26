# Files with media

[中文](README.zh-CN.md)

A mod for the [Herdr](https://herdr.dev) desktop app on macOS. It is Herdr's Files panel,
and it also shows images, plays audio and video, and downloads files from your other machines.

![Files with media](preview.png)

| | |
|---|---|
| Images | png jpg gif webp bmp svg ico heic heif avif tiff, fitted to the panel |
| Audio | mp3 m4a wav aac flac aiff caf, and ogg opus wma through ffmpeg. Play, pause, click to seek |
| Video | A still in the panel; play opens a floating window with sound, up to 30 fps. Space pauses, ← → jump 5 s, q closes |
| Downloads | Open any file on another machine and press Download. The original goes to `~/Downloads`, never over another file |
| Anything else | As in Herdr's own panel |

Previews of files on other machines: up to 3 MB comes as it is. Bigger ones are shrunk
there first; a video plays its first 2 minutes, audio its first 10.

A download goes on when you open other files, switch layouts or quit Herdr. After a lost
connection it tries again, and Continue picks up where it stopped. The result is checked
against the original with SHA-256. One file at a time, no folders.

## Needs

- macOS
- [ffmpeg](https://ffmpeg.org) and python3 for video and some audio formats
  (`brew install ffmpeg`); for video on another machine, ffmpeg there too

## Install

```sh
git clone https://github.com/luozhiyun993/herdr-files-media
# Stops if you already have mods with these names.
cd herdr-files-media/mods && mkdir ~/.config/herdr-app/mods/files-media ~/.config/herdr-app/mods/files-media-slots &&
  cp files-media/* ~/.config/herdr-app/mods/files-media/ &&
  cp files-media-slots/* ~/.config/herdr-app/mods/files-media-slots/
herdr-app check ~/.config/herdr-app/mods/files-media
```

Then change one line in your own layout, `~/.config/herdr-app/layouts/<name>.json`: find the block
with `"id": "files"` and change its mod from `files` to `files-media`.

```json
"content": { "mod": "files-media", "props": { "bare": true } }
```

No layout of your own yet? Herdr restores the ones it ships, so make a copy first:

```sh
herdr-app do layout.clone '{"name":"main","as":"my-main"}'
herdr-app do layout.switch '{"name":"my-main"}'
```

To go back, change the line back to `files`.

## What it touches

It runs `sips`, `osascript`, `ffmpeg`, `python3`, `perl`, `open` and `hc` here, and `dd`, `stat`,
`sips`, `ffmpeg` and a SHA-256 tool on the other machine, where shrunk copies live in a temporary
folder until they are sent. It talks to no one but your own machines, through Herdr. Previews are cached in
`~/.config/herdr-app/data/files-media/cache`, at most 200 files or 1 GB.

## Develop

`dev/test-download.sh` tests the download script without another machine.

Apache-2.0. Based on Herdr's `files` mod; see [NOTICE](NOTICE).
