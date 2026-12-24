# Files with media

Herdr's Files panel, plus the things it can't open: images show in the panel, audio plays in it,
video plays in a floating window with sound, and any file on another machine can be saved to
Downloads with its progress at the bottom of the panel.

![Files with media](preview.png)

## What you see

- **Header**, 32px in the `bare` role (42px and a bottom border otherwise): ← back while a file is
  open, "Files", the file's path in dim text. For a file on another machine, a 22px button at the
  right end: 13px download icon and "Download", dim "Downloading" while it runs.
- **Tree**: 28px rows, chevron, folder or file icon, name, git mark. Same as the shipped panel.
- **Image**: centered, never bigger than its own size. Under it a 30px line, 11.5px dim:
  `1280 × 720 · 1.0 MB`, and "Open" for a file on this computer.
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
- Click a file to open it. Opening another one stops the audio and drops a preview still on its way.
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
- `main.js`: the shipped `files` mod with four hooks. `preview.js`: image, audio and video bodies.
  `media.js`: file kinds, remote copies, conversions, cache. `viewer.js`: the picture. `player.js`:
  audio control and the video window. `download.js` and `download.sh`: downloads. `text.js`: language.
- The video window is `openOverlay({ kind: "window", layout })`: this mod's title bar, a terminal
  running `video.py`, this mod's controls (`props.role: "video"`, `part: "title" | "controls"`).
- `audio.jxa` runs under `osascript` with AVAudioPlayer. It reads `cmd.json`, writes `state.json`
  every 0.1 s, and ends when its folder goes or `hb` is 5 s old.
- `video.py` decodes with ffmpeg and draws Kitty graphics, two images in turn, on the audio's clock.
- `download.sh <machine> <path> <"bytes mtime"> <job folder> <folder>` reads 1,000,000-byte chunks
  with `hc exec --on <machine> dd`, compares SHA-256, then hard-links the file into place.
- `herdr`: `spaces`, `panes`, `focused`, `terminals`, `exec`, `readTextFile`, `watchFolder`, `theme`,
  `settings`, `window`, `props`, `notify`, `appHome`, `openOverlay`, `closeOverlay`.
- Programs here: `sh`, `sips`, `osascript`, `ffmpeg`, `ffprobe`, `python3`, `perl`, `shasum`, `open`,
  `defaults`, `git`, `hc`. On the other machine: `sh`, `dd`, `stat`, `sha256sum` or `shasum`, and
  `sips` and `ffmpeg` if there.

## Watch out

- `image()` draws only files under the app home, at most 16 MiB, and keeps every path it drew decoded
  until Herdr quits. So pictures go through two fixed files per panel, rewritten in turn, and both are
  always drawn. Writing them into the mod's own folder would reload the mod: hence the second mod.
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
- Not there: folders, PDF, zoom. Bigger remote files without `sips` or `ffmpeg` there show only
  under 50 MB. Linux as the other machine is tested with GNU tools, not on a real one.

## Done when

- A png, heic and svg show in the panel; code still opens as text.
- An m4a plays, pauses and seeks; opening another file stops it.
- A 6 s video with 2 s of sound plays to 0:06. After q, no `osascript` or `video.py` is left.
- A file on another machine downloads with the same SHA-256; again, it gets ` (1)`.
- Quit Herdr during a download: it goes on, and shows when Herdr is back.
- `dev/test-download.sh` prints only `ok`, also with `GNU=` set to a folder of GNU tools.
- `herdr-app check` passes for both mods.
