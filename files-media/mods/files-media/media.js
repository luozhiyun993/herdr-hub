// Turns a media file, here or on another machine, into small local files the panel can show.
// image() only draws files under the app home, and at most 16 MiB; originals stay untouched.
import { createHash } from "crypto";
import { mkdir } from "fs/promises";
import { appHome, exec, readTextFile } from "herdr";
import { extension } from "./lib.js";
import { say } from "./text.js";

const DRAWABLE = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico"]);
const PLAYABLE = new Set(["mp3", "m4a", "wav", "aac", "flac", "aiff", "aif", "caf"]); // what AVAudioPlayer opens

const MAX_ENCODED = 16 * 1024 * 1024, MAX_SIDE = 2560;
const CHUNK = 1000000;            // hc exec cuts one output at 8 MB; small chunks keep progress moving
const REMOTE_ORIGINAL = 3000000;  // bigger remote files are shrunk there first
const REMOTE_CAP = 50000000;      // when they can't be
const REMOTE_AUDIO = 600, REMOTE_VIDEO = 120; // seconds of a shrunk remote file
const CACHE_FILES = 200, CACHE_BYTES = 1000000000;

// For scripts here and there. GNU stat first: its -f means something else.
export const SHELL = 'bytes() { stat -L -c %s "$1" 2>/dev/null || stat -L -f %z "$1"; }; version() { stat -L -c "%s %Y" "$1" 2>/dev/null || stat -L -f "%z %m" "$1"; }; ';

const dataDir = () => `${appHome()}/data/files-media`;
const cacheDir = () => `${dataDir()}/cache`;

class Cancelled extends Error {}
export const cancelled = error => error instanceof Cancelled;

async function must(command, args, options, message) {
  const r = await exec(command, args, { timeout: 600000, ...options });
  if (r.code !== 0) throw new Error(message ?? (r.stderr.trim().split("\n").pop() || `${command} failed`));
  return r.stdout;
}

async function size(path) {
  const r = await exec("sh", ["-c", `${SHELL}bytes "$1"`, "size", path]);
  return r.code === 0 ? Number(r.stdout) : -1;
}

const programs = new Map();
async function has(program, on) {
  const key = `${on ?? ""}/${program}`;
  if (!programs.has(key)) {
    const r = await exec("sh", ["-c", 'command -v "$1"', "has", program], { on });
    if (r.code !== 0) return null; // not remembered: it may be installed later
    programs.set(key, r.stdout.trim());
  }
  return programs.get(key);
}

// Copies a remote file here in chunks. The part file is this fetch's own.
async function fetchFile(on, path, total, dest, job) {
  const part = `${dest}.${Date.now()}.part`;
  try {
    let got = 0;
    await must("sh", ["-c", ': > "$1"', "part", part]);
    for (let i = 0; got < total; i++) {
      if (!job.alive()) throw new Cancelled();
      job.progress(say("Transferring", "传输中"), got, total);
      await must("sh", ["-c", 'hc exec --on "$1" dd if="$2" bs="$3" skip="$4" count=1 status=none >> "$5"', "fetch", on, path, String(CHUNK), String(i), part]);
      const now = await size(part);
      if (now <= got) break;
      got = now;
    }
    if (got !== total) throw new Error(say("The transfer was cut short, try again", "传输不完整，请重试"));
    await must("mv", ["-f", part, dest]);
  } finally {
    await exec("rm", ["-f", part]);
  }
}

// Runs `argv <output>` where the file is and leaves the output at dest here.
async function produce(source, dest, argv, job) {
  if (!source.on) {
    const temp = dest.replace(/(\.\w+)$/, `.${Date.now()}$1`);
    try {
      await must(argv[0], [...argv.slice(1), temp]);
      await must("mv", ["-f", temp, dest]);
    } finally { await exec("rm", ["-f", temp]); }
    return;
  }
  const script = SHELL + 'd=$(mktemp -d "${TMPDIR:-/tmp}/files-media.XXXXXX") || exit 1; o="$d/out.$1"; shift; if "$@" "$o" >/dev/null 2>"$d/err" && [ -s "$o" ]; then bytes "$o"; echo "$d"; else tail -3 "$d/err" >&2; rm -rf "$d"; exit 1; fi';
  const out = await must("sh", ["-c", script, "produce", extension(dest), ...argv], { on: source.on });
  const [bytes, dir] = out.trim().split("\n");
  if (!/\/files-media\.\w+$/.test(dir ?? "")) throw new Error(say("Converting on the other machine failed", "远端转换失败"));
  try { await fetchFile(source.on, `${dir}/out.${extension(dest)}`, Number(bytes), dest, job); }
  finally { await exec("rm", ["-rf", dir], { on: source.on }); }
}

// One cache file per version of the source. `make(dest)` fills it when it isn't there, or `again`.
async function cached(source, name, make, again = false) {
  const dest = `${cacheDir()}/${source.id}.${name}`;
  if (!again && await size(dest) > 0) { await exec("touch", [dest]); return dest; }
  await mkdir(cacheDir(), { recursive: true });
  await make(dest);
  await prune();
  return dest;
}

// Oldest first, only files this mod named.
async function prune() {
  const r = await exec("sh", ["-c", `${SHELL}cd "$1" && ls -t | while read -r f; do printf "%s %s\\n" "$(bytes "$f")" "$f"; done`, "prune", cacheDir()]);
  let files = 0, bytes = 0;
  const old = [];
  for (const line of r.stdout.split("\n")) {
    const m = /^(\d+) ([0-9a-f]{32}\.\S+)$/.exec(line);
    if (!m) continue;
    files += 1; bytes += Number(m[1]);
    if (files > 1 && (files > CACHE_FILES || bytes > CACHE_BYTES)) old.push(`${cacheDir()}/${m[2]}`);
  }
  if (old.length) await exec("rm", ["-f", ...old]);
}

// { on, path, size, version, id }; version and id change when the file does.
export async function locate(on, path) {
  const r = await exec("sh", ["-c", `${SHELL}version "$1"`, "locate", path], { on });
  const version = r.stdout.trim();
  if (r.code !== 0 || !/^\d+ \d+$/.test(version)) throw new Error(say("This file is missing or can't be read", "文件不存在或无法读取"));
  const id = createHash("sha256").update([on ?? "", path, version].join("\0")).digest("hex").slice(0, 32);
  return { on: on ?? null, path, size: Number(version.split(" ")[0]), version, id };
}

// The file itself: in place here, a cached copy from another machine.
function original(source, job) {
  if (!source.on) return source.path;
  if (source.size > REMOTE_CAP) throw new Error(say(`Over ${REMOTE_CAP / 1e6} MB, and the other machine has no tool to shrink it`, `远端文件超过 ${REMOTE_CAP / 1e6} MB，且远端没有可用的转换工具`));
  return cached(source, `src.${extension(source.path)}`, dest => fetchFile(source.on, source.path, source.size, dest, job));
}

// As drawn: image() turns a photo taken sideways, sips gives the size before turning.
async function dimensions(path) {
  const r = await exec("sh", ["-c", 'sips -g pixelWidth -g pixelHeight "$1"; file -b "$1"', "dimensions", path]).catch(() => null);
  const get = key => Number(new RegExp(`${key}: (\\d+)`).exec(r?.stdout ?? "")?.[1]) || 0;
  const width = get("pixelWidth"), height = get("pixelHeight");
  return /orientation=(upper-right|lower-left|\[\*[57])/.test(r?.stdout ?? "") ? { width: height, height: width } : { width, height };
}

// { path, width, height, full }: a picture image() can draw, and the original's size.
export async function loadImage(source, job) {
  const ext = extension(source.path);
  const lossless = !["jpg", "jpeg", "heic", "heif"].includes(ext); // PNG keeps transparency
  const shrink = side => ["sips", "-Z", String(side), "-s", "format", lossless ? "png" : "jpeg", source.path, "--out"];
  if (source.on && source.size > REMOTE_ORIGINAL && ext !== "svg" && ext !== "gif" && await has("sips", source.on)) {
    job.progress(say("Shrinking on the other machine", "远端压缩中"));
    const path = await cached(source, lossless ? "small.png" : "small.jpg", dest => produce(source, dest, shrink(lossless ? 1200 : 1600), job));
    return { path, ...await dimensions(path), note: say("shrunk", "已压缩") };
  }
  const file = await original(source, job);
  if (ext === "svg") return { path: file, width: 0, height: 0 };
  const full = await dimensions(file);
  if (DRAWABLE.has(ext) && source.size <= MAX_ENCODED && (ext === "gif" || Math.max(full.width, full.height) <= MAX_SIDE)) return { path: file, ...full };
  const here = { ...source, on: null, path: file };
  const argv = ["sips", "-Z", String(Math.min(MAX_SIDE, Math.max(full.width, full.height) || MAX_SIDE)), "-s", "format", lossless ? "png" : "jpeg", file, "--out"];
  const path = await cached(source, lossless ? "view.png" : "view.jpg", dest => produce(here, dest, argv, job));
  return { path, ...full };
}

// { path, width, height }: the first page, as Quick Look draws it, or a picture only sips or ffmpeg can read.
// Quick Look never ends on some damaged files, so it gets 10 seconds.
const PAGE = `d=$(mktemp -d "\${TMPDIR:-/tmp}/files-media.XXXXXX") || exit 1
perl -e 'alarm 10; exec @ARGV' qlmanage -t -s 1800 -o "$d" "$1" >/dev/null 2>&1
for p in "$d"/*.png; do [ -s "$p" ] && mv "$p" "$2" && break; done
rm -rf "$d"
[ -s "$2" ] || sips -s format png -Z 1800 "$1" --out "$2" >/dev/null 2>&1
[ -s "$2" ] || ffmpeg -v error -nostdin -y -i "$1" -frames:v 1 "$2" >/dev/null 2>&1
[ -s "$2" ]`;
export async function loadDocument(source, job) {
  const file = await original(source, job);
  const path = await cached(source, "page.png", async dest => {
    try { await produce({ on: null }, dest, ["sh", "-c", PAGE, "page", file], job); }
    catch { throw new Error(say("No preview for this file", "这个文件没有预览")); }
  });
  return { path, ...await dimensions(path) };
}

// { path, width, height, page, note }: an HTML page as wide as the panel, drawn by page.jxa. A page here is drawn
// again each time, as the styles and pictures beside it may have changed.
export async function loadPage(source, job, room) {
  const file = await original(source, job);
  if (!job.alive()) throw new Cancelled(); // before its scripts run
  const path = await cached(source, `page-${room.width}x${room.height}.jpg`, dest => produce({ on: null }, dest, ["sh", "-c",
    'perl -e "alarm 25; exec @ARGV" osascript -l JavaScript "$1" "$2" "$3" "$4" "$6" && mv -f "$6.json" "$5.json"',
    "page", `${appHome()}/mods/files-media/page.jxa`, file, String(room.width), String(room.height), dest], job), !source.on);
  // The size comes from the picture: another panel may just have drawn the page anew, or prune() taken the notes.
  const { cut, net, files } = JSON.parse(await readTextFile(`${path}.json`) ?? "{}");
  const note = [cut && say("Only the beginning is shown", "只显示了开头"), net && say("Nothing was loaded from the network", "没有加载网络上的资源"),
    source.on && files && say("Other files it uses stayed on the other machine", "没有加载远端的其他文件")].filter(Boolean).join(" · ");
  return { path, ...await dimensions(path), page: true, note: note || null };
}

async function probe(source) {
  const ffprobe = await has("ffprobe", source.on);
  if (!ffprobe) throw new Error(source.on ? say(`${source.on} has no ffmpeg`, `${source.on} 上没有 ffmpeg，无法预览`) : say("Needs ffmpeg: brew install ffmpeg", "需要 ffmpeg：brew install ffmpeg"));
  const out = await must(ffprobe, ["-v", "error", "-show_streams", "-show_format", "-of", "json", source.path], { on: source.on }, say("Can't read this file, it may be damaged", "无法解析这个文件（可能已损坏）"));
  const { streams = [], format = {} } = JSON.parse(out);
  const video = streams.find(s => s.codec_type === "video" && !s.disposition?.attached_pic);
  const [n, d] = (video?.avg_frame_rate ?? "0/1").split("/").map(Number);
  const turn = Number(video?.side_data_list?.find(s => s.rotation != null)?.rotation ?? video?.tags?.rotate ?? 0);
  const [width, height] = Math.abs(turn) % 180 === 90 ? [video?.height, video?.width] : [video?.width, video?.height];
  return { duration: Number(format.duration) || 0, video: Boolean(video), audio: streams.some(s => s.codec_type === "audio"), width, height, fps: d && n ? n / d : 30 };
}

const ffmpeg = async on => [await has("ffmpeg", on), "-v", "error", "-nostdin", "-y"];

// { path, note }: something AVAudioPlayer opens.
export async function loadAudio(source, job) {
  const ext = extension(source.path);
  if (source.on && source.size > REMOTE_ORIGINAL && await has("ffmpeg", source.on)) {
    const info = await probe(source);
    job.progress(say("Converting on the other machine", "远端转码中"));
    const argv = [...await ffmpeg(source.on), "-i", source.path, "-t", String(REMOTE_AUDIO), "-vn", "-map", "0:a:0", "-c:a", "aac", "-b:a", "128k"];
    const path = await cached(source, "small.m4a", dest => produce(source, dest, argv, job));
    return { path, note: info.duration > REMOTE_AUDIO ? say(`first ${REMOTE_AUDIO / 60} minutes`, `远端预览：前 ${REMOTE_AUDIO / 60} 分钟`) : say("shrunk", "已压缩") };
  }
  const file = await original(source, job);
  if (PLAYABLE.has(ext)) return { path: file };
  if (!await has("ffmpeg")) throw new Error(say("This format needs ffmpeg: brew install ffmpeg", "这种格式需要 ffmpeg：brew install ffmpeg"));
  job.progress(say("Converting", "转码中"));
  return { path: await cached(source, "view.m4a", async dest => produce({ on: null }, dest, [...await ffmpeg(), "-i", file, "-vn", "-map", "0:a:0", "-c:a", "aac", "-b:a", "160k"], job)) };
}

// { path (poster), width, height, duration, note, info }
export async function loadVideo(source, job) {
  const info = await probe(source);
  if (!info.video) throw new Error(say("No picture in this file", "文件里没有视频画面"));
  const argv = [...await ffmpeg(source.on), "-ss", String(Math.min(1, info.duration / 10)), "-i", source.path, "-frames:v", "1", "-vf", "scale='min(1280,iw)':-2", "-q:v", "4"];
  const path = await cached(source, "poster.jpg", dest => produce(source, dest, argv, job));
  return { path, info, width: info.width, height: info.height, duration: info.duration };
}

// What video.py needs: { ffmpeg, file, audio }. The sound track is its clock, so a silent video gets a silent one.
export async function videoTracks(source, info, job) {
  let file = source.path;
  if (source.on) {
    if (source.size <= REMOTE_ORIGINAL) file = await original(source, job);
    else {
      job.progress(say("Converting on the other machine", "远端转码中"));
      const encoder = await exec("sh", ["-c", '"$1" -hide_banner -encoders 2>/dev/null | grep -q h264_videotoolbox', "enc", await has("ffmpeg", source.on)], { on: source.on });
      const argv = [...await ffmpeg(source.on), "-i", source.path, "-t", String(REMOTE_VIDEO), "-map", "0:v:0", "-map", "0:a:0?",
        "-vf", "scale='if(gt(iw,ih),min(640,iw),-2)':'if(gt(iw,ih),-2,min(640,ih))',fps=" + Math.min(30, info.fps).toFixed(3), "-pix_fmt", "yuv420p",
        "-c:v", encoder.code === 0 ? "h264_videotoolbox" : "libx264", "-b:v", "700k", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart"];
      file = await cached(source, "small.mp4", dest => produce(source, dest, argv, job));
    }
  }
  job.progress(say("Preparing", "准备播放"));
  if (!await has("ffmpeg")) throw new Error(say("Needs ffmpeg: brew install ffmpeg", "需要 ffmpeg：brew install ffmpeg"));
  const base = await ffmpeg();
  const duration = source.on && source.size > REMOTE_ORIGINAL ? Math.min(REMOTE_VIDEO, info.duration) : info.duration;
  // As long as the picture, with silence where the sound starts late or ends early.
  const fill = duration ? ["-af", "aresample=async=1:first_pts=0,apad", "-t", String(duration)] : [];
  const audio = info.audio
    ? await cached(source, "clock.m4a", dest => produce({ on: null }, dest, [...base, "-i", file, "-vn", "-map", "0:a:0", ...fill, "-c:a", "aac", "-b:a", "160k"], job))
    : await cached(source, "silent.wav", dest => produce({ on: null }, dest, [...base, "-f", "lavfi", "-i", "anullsrc=r=8000:cl=mono", "-t", String(duration || 1), "-c:a", "pcm_u8"], job));
  return { ffmpeg: base[0], file, audio };
}

export function remoteVideoNote(source, info) {
  if (!source.on || source.size <= REMOTE_ORIGINAL) return null;
  return info.duration > REMOTE_VIDEO ? say(`plays the first ${REMOTE_VIDEO / 60} minutes, shrunk`, `远端预览：压缩后播放前 ${REMOTE_VIDEO / 60} 分钟`)
    : say("plays shrunk", "远端预览：压缩后播放");
}

// A fresh folder for one playback. Removing it ends the players that use it.
export async function playFolder() {
  const dir = `${dataDir()}/play/${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  await mkdir(dir, { recursive: true });
  return dir;
}
