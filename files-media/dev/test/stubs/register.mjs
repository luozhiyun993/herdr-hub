// Resolves "herdr", "gpui-kit" and "gpui-base" to the stand-ins:  node --import ./test/stubs/register.mjs --test test/*.test.mjs (see dev/test.sh)
import { registerHooks } from 'node:module';
const STUBS = { herdr: './herdr.mjs', 'gpui-kit': './gpui-kit.mjs', 'gpui-base': './gpui-base.mjs' };
registerHooks({
  resolve: (name, context, next) => STUBS[name] ? { url: new URL(STUBS[name], import.meta.url).href, shortCircuit: true } : next(name, context),
  load: (url, context, next) => next(url, url.includes('/mods/') && url.endsWith('.js') ? { ...context, format: 'module' } : context),
});
const kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) };
