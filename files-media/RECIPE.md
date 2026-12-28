# Files with media

A Files panel with search, Git marks and a right-click menu. Beside the tree it shows pictures, documents,
Markdown and code and plays audio; video plays in a floating window with sound, and any file on another
machine can be saved to Downloads with its progress at the bottom of the panel.

![Files with media](preview.png)

## What you see

- **Header**, 32px: the folder's name (12.5px, medium), its parent path in `dim`, a collapse-all button.
- **Search box**, 28px high, 10px from the sides, `surface` with a `border` line (`accent` while typing).
- **Tree**, 26px rows, 13px text, 16px per level with a 1px `border` guide line: chevron, a 14px icon tinted by
  file type, the name, `M` (`ansi3`), `A` (`ansi2`), `D` or `U` (`ansi1`). A folder with changes inside gets a
  6px `ansi3` dot. Ignored files are `dim`.
- **Preview**, under the tree, or to its right from 640px. A 32px header: icon, name, `1280 × 720 · 1.0 MB`, then
  for a file on another machine a 22px Download button ("Downloading" while it runs), and buttons for Markdown
  source, the default app, filling the panel and closing.
- **Document**: its first page, drawn like an image.
- **HTML**: the page at the panel's width, edge to edge, scrolling. The header has the source button, as for Markdown.
- **Image**: centered, never bigger than its own size. A note under it, 11.5px dim, when it was shrunk.
- **Audio**: a 48px note icon, the name, then the controls: 28px round play button, time, a 4px bar
  in the accent color, length.
- **Video**: a still from the first second with a 44px round play button in the middle. Playing
  opens a floating window: 32px title bar with ✕, the picture, 44px controls.
- **Downloads**: a list at the bottom of the panel, at most 190px high, over the tree and any file.
  Each has its name, a detail line and, while it runs, a 3px bar:
  `16% · 4.0 / 24.0 MB · 222 KB/s · 2 min left`, "Checking…", "Saved to Downloads · 2.3 MB", or the
  reason it stopped in `ansi1`.
- Text the mod adds is Chinese when that is the Mac's first language, English otherwise.

## How it behaves

- Agent statuses don't show here. The panel follows the focused pane's folder and machine.
- Click a folder to open it, a file to preview it; double-click a file for the default app. Drag a row onto a
  terminal to paste its path. Drag the line between tree and preview to resize. Open folders are remembered.
- Opening another file stops the audio and drops a preview still on its way.
- Right-click: open, show in Finder, preview in a new tab, open a terminal here, copy path, copy relative path,
  rename, move to Trash. On another machine, Download takes the place of open, show and Trash.
- Search needs every word to match the path; matches in the name come first. Up, Down, Enter, Escape work.
- With the keyboard on the panel (`pane.go`): arrows move, Left and Right fold, Enter previews.
- Changes on disk show by themselves. An open picture stays until its new version is ready; playing audio goes on.
- An HTML page is laid out again when the panel's size has changed for 0.4 s. If it can't be drawn, its source shows.
- Audio: the button plays and pauses, clicking the bar seeks. Video: the same, and in the picture
  space pauses, ← and → jump 5 s, q closes. Closing the window ends the player.
- A remote file up to 3 MB is copied as it is. A bigger one is shrunk on its machine first: images
  with `sips`, audio to its first 10 minutes, video to its first 2 minutes at 640px and 30 fps.
- Download saves the original to `~/Downloads`; a taken name gets ` (1)`. It keeps going when the
  panel closes or Herdr quits. Cancel removes it. A lost connection is retried 20 times, 5 s apart,
  then the row offers Continue, which goes on from the last whole chunk.
- A finished download offers Show in Finder and ✕, and leaves the list after a day. Finishing and
  stopping each post a notification.

## Built from

- Two mods, both `"place": "none"`. `files-media` replaces `files` in the layout's `files` block
  with the same props (`bare`). `files-media-slots` draws nothing; it holds the shown picture's files.
- `main.js` picks a part by props: none (the panel, `panel.js`), `part: "file"` (a preview as a tab), `"menu"`,
  `"rename"` (`menu.js`), `role: "video"`. `host.js` and `scripts.js`: folders, Git, search, the menu's actions.
  `lib.js`: file kinds, icons, sorting. `preview.js`: Markdown, code and facts. `media-view.js`: the rest.
  `media.js`: file kinds, remote copies, conversions, cache. `viewer.js`: the picture. `player.js`:
  audio control and the video window. `download.js` and `download.sh`: downloads. `text.js`: language.
- The video window is `openOverlay({ kind: "window", layout })`: this mod's title bar, a terminal
  running `video.py`, this mod's controls (`props.role: "video"`, `part: "title" | "controls"`).
- `audio.jxa` runs under `osascript` with AVAudioPlayer. It reads `cmd.json`, writes `state.json`
  every 0.1 s, and ends when its folder goes or `hb` is 5 s old.
- `page.jxa` runs under `osascript`: an offscreen WKWebView the size of the preview, no network (see below), snapshots
  one view after another into one JPEG at 2x, under 15 MB.
- `video.py` decodes with ffmpeg and draws Kitty graphics, two images in turn, on the audio's clock.
- `download.sh <machine> <path> <"bytes mtime"> <job folder> <folder>` reads 1,000,000-byte chunks
  with `hc exec --on <machine> dd`, compares SHA-256, then hard-links the file into place.
- `herdr`: `spaces`, `panes`, `focused`, `terminals`, `exec`, `readTextFile`, `watchFolder`, `theme`,
  `settings`, `window`, `props`, `notify`, `appHome`, `openOverlay`, `closeOverlay`,
  `nextCommand`, `run`, `shared` (`files-media.changed`, `files-media.download`).
- Icons: Lucide (ISC), in `icons/`. The tree and menu started as kadaliao/herdr-mods' `explorer` (MIT).
- Programs here: `sh`, `sips`, `qlmanage`, `trash`, `file`, `osascript`, `ffmpeg`, `ffprobe`, `python3`, `perl`, `shasum`, `open`,
  `defaults`, `git`, `hc`. On the other machine: `sh`, `dd`, `stat`, `sha256sum` or `shasum`, and
  `sips` and `ffmpeg` if there.

## Watch out

- `image()` draws only files under the app home, at most 16 MiB, and keeps every path it drew decoded
  until Herdr quits. So pictures go through two fixed files per panel or tab, rewritten in turn and used again after it closes, and both are
  always drawn. Writing them into the mod's own folder would reload the mod: hence the second mod.
- A folder watch misses a commit when `.git` is elsewhere (a worktree, a folder inside a repository): also ask
  Git every 10 s, less often when it is slow.
- Before a rename, compare inodes, not `-ef`: that follows links, and a link renamed to its target's name would
  replace the target.
- `qlmanage` never ends on some damaged files: give it 10 seconds.
- Quick Look draws HTML without running its scripts, so many pages come out empty. WebKit runs them.
- A content rule list that blocks all but `file`, `data`, `blob` and `about` still lets out a clicked download link and
  WebRTC. Also set `allowedNetworkHosts` to an empty set on the configuration and `peerConnectionEnabled` to false on
  its preferences, by key. If a key is unknown, show the source instead.
- Don't make the web view as tall as the page to get it in one snapshot: everything sized in `vh` grows with it.
  Scroll, and hide `position: fixed` elements after the first view, or they repeat. Read the position after waiting,
  add only what is still missing, and ask for the page's height each time.
- In JXA, waiting on the run loop resets the current graphics context: set it again before each drawing.
- `image()` turns sideways photos by itself, but `sips` reports the size before turning. Swap the two.
- Virtual list rows take no handlers: use `on_item_click` and `on_item_secondary_click` on the list.
- Closing a menu cancels what it still waits for. Let Trash finish first, and let the panel start a download.
- Limits: 1,000 entries per folder, 400 KB of text. A Windows machine shows the tree and text only, without search and rename.
- Clicking the video window focuses its terminal. The panel must keep its place then (the terminal
  has the label `herdr.media`), or it jumps to the player's folder.
- The terminal reports no pixel size; ask for the cell size with `CSI 16 t`, or video is squashed.
- The video follows its sound track. Pad that with silence to the picture's length, or a video whose
  sound ends early stops there.
- `stat -f` is a format on macOS and something else on Linux, where it prints to stdout before it
  fails. Try `stat -c` first.
- One `hc exec` output ends at 8 MB, so read in chunks.
- A download may be started twice, killed, or cancelled and started again while an old read still
  runs. A lock held on an open file says whether it runs; a pid file doesn't. Children must not
  inherit the lock, and each chunk needs a new file.
- Same size and time doesn't mean same content: compare a hash before saving.
- macOS may ask once whether Herdr may use the Downloads folder.
- Not there: folder downloads, more than one page of a document, zoom, a page you can click, the files beside a remote page. Bigger remote files without `sips` or `ffmpeg` there show only
  under 50 MB. Linux as the other machine is tested with GNU tools, not on a real one.

## Done when

- A png, heic, svg, pdf and docx show in the panel; an HTML page made by a script too, and it reaches no server; Markdown is laid out; code opens as text.
- Editing a tracked file marks it `M` and its folders with a dot, without a click.
- Renaming onto an existing name is refused. Open folders are still open after a restart.
- An m4a plays, pauses and seeks; opening another file stops it.
- A 6 s video with 2 s of sound plays to 0:06. After q, no `osascript` or `video.py` is left.
- A file on another machine downloads with the same SHA-256; again, it gets ` (1)`.
- Quit Herdr during a download: it goes on, and shows when Herdr is back.
- `dev/test.sh` passes; `dev/test-download.sh` prints only `ok`, also with `GNU=` set to a folder of GNU tools.
- `herdr-app check` passes for both mods.
