// The words on screen, in English and Chinese. `w` looks up the panel's; `say` takes both.
import { exec } from "herdr";

const WORDS = {
  search: ["Search files", "搜索文件"],
  collapse: ["Collapse all", "全部折叠"],
  empty: ["Empty folder", "空文件夹"],
  loading: ["Loading…", "加载中…"],
  noFolder: ["No folder", "没有文件夹"],
  noMatch: ["No matching files", "没有匹配的文件"],
  searchFailed: ["This folder is too big to search", "这个文件夹太大，搜不了"],
  noSearch: ["Search doesn't work on a Windows machine", "Windows 机器上不能搜索"],
  more: ["Only the first 1,000 entries of a folder are shown", "每个文件夹只显示前 1000 项"],
  gone: ["This file is no longer there", "文件已经不在了"],
  noPreview: ["No preview for this file", "这个文件没有预览"],
  truncated: ["… (only the beginning is shown)", "…（只显示了开头）"],
  source: ["Source", "源码"],
  rendered: ["Rendered", "排版"],
  open: ["Open with default app", "用默认应用打开"],
  reveal: ["Reveal in Finder", "在 Finder 中显示"],
  revealOther: ["Show in file manager", "在文件管理器中显示"],
  previewTab: ["Preview in a new tab", "在新标签页中预览"],
  terminal: ["Open terminal here", "在此处打开终端"],
  copyPath: ["Copy path", "复制路径"],
  copyRelative: ["Copy relative path", "复制相对路径"],
  rename: ["Rename…", "重命名…"],
  renameTitle: ["Rename", "重命名"],
  download: ["Download", "下载"],
  trash: ["Move to Trash", "移到废纸篓"],
  trashed: ["Moved to Trash", "已移到废纸篓"],
  failed: ["That didn't work", "操作失败"],
  taken: ["That name is already taken", "这个名字已经被占用"],
  badName: ["A name can't be empty or contain /", "名字不能为空，也不能包含 /"],
  save: ["Rename", "重命名"],
  cancel: ["Cancel", "取消"],
  expand: ["Fill the panel", "撑满面板"],
  shrink: ["Show the tree", "显示目录树"],
  close: ["Close preview", "关闭预览"],
};
let at = 0, fixed = null;
const setLanguage = name => { at = name === "zh" ? 1 : 0; };
export const w = key => WORDS[key][at];
export const say = (english, zh) => at ? zh : english;

// `lang` in the panel's props. Menus and tabs, which share the words, follow it.
export function fixLanguage(lang) { fixed = lang || null; if (fixed) setLanguage(fixed); }

// Otherwise Chinese when that is the Mac's first language.
export async function learnLanguage() {
  if (fixed) return;
  const r = await exec("defaults", ["read", "-g", "AppleLanguages"]).catch(() => null);
  if (!fixed) setLanguage(/^\(\s*"?zh/.test(r?.stdout ?? "") ? "zh" : "en");
}
