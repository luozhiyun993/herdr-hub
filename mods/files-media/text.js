// English, or Chinese when that is the Mac's first language.
import { exec } from "herdr";

let chinese = false;
export const say = (english, zh) => chinese ? zh : english;

export async function learnLanguage() {
  const r = await exec("defaults", ["read", "-g", "AppleLanguages"]).catch(() => null);
  chinese = /^\(\s*"?zh/.test(r?.stdout ?? "");
}
