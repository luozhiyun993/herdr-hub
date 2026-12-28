// Pure helpers of the panel. No Herdr calls here.

export const basename = (p) => p.replace(/\/+$/, "").split("/").pop() || "/";
export const dirname = (p) => { const i = p.replace(/\/+$/, "").lastIndexOf("/"); return i < 0 ? "" : p.slice(0, i) || "/"; };
export const join = (root, rel) => (!rel ? root : root.endsWith("/") ? root + rel : `${root}/${rel}`);
export const extension = (p) => { const n = basename(p), i = n.lastIndexOf("."); return i > 0 ? n.slice(i + 1).toLowerCase() : ""; };

// How long the name is without its extension: what a rename should select.
export const stemLength = (name) => { const i = name.lastIndexOf("."); return i > 0 ? i : name.length; };

const set = (words) => new Set(words.split(" "));
const IMAGE = set("png jpg jpeg jpe gif webp bmp svg ico heic heif avif tif tiff");
const DOCUMENT = set("pdf doc docx xls xlsx ppt pptx pages numbers key rtf rtfd odt epub psd icns jp2 tga"); // Quick Look draws these
const VIDEO = set("mp4 mov m4v mkv webm avi mpg mpeg wmv flv 3gp");
const AUDIO = set("mp3 m4a wav aac flac aiff aif caf ogg oga opus wma");
const PAGE = set("html htm xhtml");
const ARCHIVE = set("zip tar gz tgz bz2 xz zst 7z rar dmg pkg jar iso");
const OPAQUE = set("exe dll so dylib a o class pyc wasm bin dat sqlite sqlite3 db ttf otf woff woff2 eot");

/** What media.js makes of a file, or null. */
export function mediaKind(path) {
  const ext = extension(path);
  return IMAGE.has(ext) ? "image" : AUDIO.has(ext) ? "audio" : VIDEO.has(ext) ? "video" : DOCUMENT.has(ext) ? "document" : PAGE.has(ext) ? "page" : null;
}

/** How any other file is previewed: markdown, info (facts only) or text. */
export function textKind(path) {
  const ext = extension(path);
  if (ext === "md" || ext === "markdown" || ext === "mdx") return "markdown";
  return ARCHIVE.has(ext) || OPAQUE.has(ext) ? "info" : "text";
}

const CODE = set("js mjs cjs jsx ts tsx mts cts py rb rs go java kt swift c h cc cpp hpp m mm cs php lua pl r scala dart ex exs erl hs ml clj zig nim vue svelte sql graphql proto");
const CONFIG = set("toml yaml yml ini conf cfg env properties plist editorconfig gitignore gitattributes gitmodules dockerignore npmrc nvmrc");

/** [icon, theme color] for a file. */
export function fileIcon(path) {
  const name = basename(path).toLowerCase(), ext = extension(path) || (name.startsWith(".") ? name.slice(1) : "");
  if (IMAGE.has(ext) || /^(psd|icns|jp2|tga)$/.test(ext)) return ["image", "ansi5"];
  if (VIDEO.has(ext)) return ["film", "ansi5"];
  if (AUDIO.has(ext)) return ["music", "ansi5"];
  if (ARCHIVE.has(ext)) return ["archive", "ansi3"];
  if (ext === "md" || ext === "markdown" || ext === "mdx" || /^(readme|license|changelog|notice)/.test(name)) return ["book-open", "ansi4"];
  if (/^(lock|pem|key|crt|cer|gpg|asc)$/.test(ext) || name.endsWith("-lock.json") || name === "go.sum") return ["lock", "dim"];
  if (ext === "json" || ext === "jsonc" || ext === "jsonl") return ["braces", "ansi3"];
  if (PAGE.has(ext) || ext === "xml") return ["code", "ansi1"];
  if (ext === "css" || ext === "scss" || ext === "sass" || ext === "less") return ["palette", "ansi4"];
  if (/^(sh|bash|zsh|fish|ps1|bat|command)$/.test(ext) || /^(makefile|justfile|dockerfile)/.test(name)) return ["terminal", "ansi2"];
  if (/^(csv|tsv|xls|xlsx|numbers)$/.test(ext)) return ["table", "ansi2"];
  if (/^(db|sqlite|sqlite3)$/.test(ext)) return ["database", "ansi6"];
  if (CODE.has(ext)) return ["file-code", "ansi6"];
  if (CONFIG.has(ext)) return ["cog", "muted"];
  if (DOCUMENT.has(ext) || ext === "txt" || ext === "log") return ["file-text", "muted"];
  return ["file", "muted"];
}

const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", cjs: "js", toml: "yaml", yml: "yaml", jsonc: "json", jsonl: "json", svelte: "html", vue: "html", htm: "html", xhtml: "html", xml: "html", zsh: "sh", bash: "sh", fish: "sh", h: "c", hpp: "cpp", cc: "cpp" };
export const language = (path) => { const ext = extension(path) || "txt"; return LANG[ext] ?? ext; };

/** Folders first, then names the way people count: file2 before file10. */
export function compareEntries(a, b) {
  if (a.dir !== b.dir) return a.dir ? -1 : 1;
  const x = a.name.toLowerCase().match(/\d+|\D+/g) ?? [], y = b.name.toLowerCase().match(/\d+|\D+/g) ?? [];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    const m = /^\d/.test(x[i]), n = /^\d/.test(y[i]);
    if (m && n && Number(x[i]) !== Number(y[i])) return Number(x[i]) - Number(y[i]);
    return x[i] < y[i] ? -1 : 1;
  }
  return x.length - y.length || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

/** Reads LIST_SCRIPT's output: { real, repo, folders: Map(rel -> entries | null when gone) }. */
export function parseListing(stdout) {
  const f = stdout.split("\0"), folders = new Map();
  let i = 2, current = null, byName = null;
  for (; i + 1 < f.length; i += 2) {
    const tag = f[i], value = f[i + 1];
    if (tag === "@") { current = { entries: [], more: false }; byName = new Map(); folders.set(value, current); }
    else if (tag === "!") folders.set(value, null);
    else if (tag === "+") current.more = true;
    else if (tag === "i") { const e = byName.get(value.replace(/^\.\//, "")); if (e) e.ignored = true; }
    else { const e = { name: value, dir: tag[0] === "d", link: tag[1] === "l", ignored: false }; current.entries.push(e); byName.set(value, e); }
  }
  for (const folder of folders.values()) folder?.entries.sort(compareEntries);
  return { real: f[0] ?? "", repo: f[1] || null, folders };
}

/** `git status --porcelain=v1 -z --no-renames` -> marks by absolute path, and the folders above them. */
export function parseStatus(stdout, top, root) {
  const marks = new Map(), above = new Set(), wholly = [];
  for (const line of stdout.split("\0")) {
    if (line.length < 4) continue;
    const xy = line.slice(0, 2), path = join(top, line.slice(3)).replace(/\/$/, "");
    const mark = xy === "??" || xy.includes("A") && !xy.includes("U") ? "A" : xy.includes("U") ? "U" : xy.includes("D") ? "D" : "M";
    marks.set(path, mark);
    if (line.endsWith("/")) wholly.push(`${path}/`);
    for (let d = dirname(path); d.length > root.length; d = dirname(d)) { if (above.has(d)) break; above.add(d); }
  }
  return { mark: (path) => marks.get(path) ?? (wholly.some((d) => path.startsWith(d)) ? "A" : null), changed: (dir) => above.has(dir), size: marks.size };
}

const subsequence = (needle, hay) => { let i = 0; for (const c of hay) if (c === needle[i]) i++; return i === needle.length; };

/** Files matching every word of the query, best first. */
export function search(files, query, limit = 300) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits = [];
  for (const path of files) {
    const low = path.toLowerCase(), name = low.slice(low.lastIndexOf("/") + 1);
    let score = 0;
    for (const w of words) {
      const s = name === w ? 0 : name.startsWith(w) ? 1 : name.includes(w) ? 2 : low.includes(w) ? 3 : w.length > 2 && subsequence(w, name) ? 5 : -1;
      if (s < 0) { score = -1; break; }
      score += s;
    }
    if (score >= 0) hits.push([score, path.length, path]);
  }
  hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : 1));
  return hits.slice(0, limit).map((h) => h[2]);
}

export function fileSize(bytes) {
  if (!Number.isFinite(bytes)) return "";
  if (bytes < 1e3) return `${Math.round(bytes)} B`;
  if (bytes < 1e6) return `${Math.round(bytes / 1e3)} KB`;
  return bytes < 1e9 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e9).toFixed(1)} GB`;
}
