// Builds the "uBlock Origin" YouTube engine from vendor/ubo/ into dist/ubo/. Clearslip's own code here only picks which
// of uBlock Origin's scriptlets a page runs; the scriptlets' source text goes in as it is, so everything written to
// dist/ubo/ is GPL-3.0 (its own LICENSE and SOURCES.json go in beside it).
import { transform } from "esbuild";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { compile } from "../src/compiler/emit.ts";
import { UBO_SURROGATES } from "../src/compiler/surrogates.ts";
import type { SiteIndex } from "../src/lib/sitescripts.ts";
import { UBO_LISTS, uboText } from "./ubo-lists.ts";
import { asksAgain, parseRule, YT_HOSTS, type Rule } from "./ubo-lib.ts";

export interface Scriptlet { name: string; aliases?: string[]; fn: { name: string; toString(): string }; world?: string; dependencies?: string[] }
interface Arglist { nextArg(s: string, at: number): Arglist; normalizeArg(s: string): string; transform: boolean; argBeg: number; argEnd: number; separatorEnd: number }

const vendor = new URL("../vendor/ubo/", import.meta.url);
const list = readFileSync(new URL("youtube.txt", vendor), "utf8").split("\n").filter((l) => l && !l.startsWith("!"));
const { builtinScriptlets } = (await import(new URL("uBlock/src/js/resources/scriptlets.js", vendor).href)) as { builtinScriptlets: Scriptlet[] };
const { ArglistParser } = (await import(new URL("uBlock/src/js/arglist-parser.js", vendor).href)) as { ArglistParser: new () => Arglist };

export const byName = new Map<string, Scriptlet>();
for (const s of builtinScriptlets) for (const n of [s.name, ...(s.aliases ?? [])]) byName.set(n, s);

/** `rpnt, script, /a\,b/` -> ["rpnt", "script", "/a,b/"], with uBlock Origin's own parser. */
export function args(raw: string): string[] {
  const p = new ArglistParser();
  const out: string[] = [];
  for (let at = 0; at < raw.length; at = p.separatorEnd) {
    p.nextArg(raw, at);
    const a = raw.slice(p.argBeg, p.argEnd);
    out.push(p.transform ? p.normalizeArg(a) : a);
  }
  return out;
}

export interface Call { hosts: string[]; world: "MAIN" | "ISOLATED"; asks: boolean; fn: Scriptlet; args: string[] }

/** Every scriptlet call for a YouTube page, minus the ones an exception takes away. */
export function calls(lines: readonly string[] = list): Call[] {
  const rules = lines.map(parseRule).filter((r): r is Rule => !!r?.scriptlet);
  const off = new Set(rules.filter((r) => r.except).flatMap((r) => r.hosts.map((h) => `${h} ${r.scriptlet}`)));
  return rules.filter((r) => !r.except).flatMap((r) => {
    const hosts = r.hosts.filter((h) => YT_HOSTS.some((y) => h === y || h.endsWith(`.${y}`)) && !off.has(`${h} ${r.scriptlet}`));
    if (!hosts.length) return [];
    const [name, ...rest] = args(r.scriptlet as string);
    const fn = byName.get(`${name}.js`);
    if (!fn) throw new Error(`vendor/ubo has no scriptlet "${name}"`);
    return [{ hosts, world: fn.world === "ISOLATED" ? "ISOLATED" as const : "MAIN" as const, asks: asksAgain(r), fn, args: rest }];
  });
}

/** The source of some scriptlet functions, each once, with what they depend on. */
export function sources(fns: readonly Scriptlet[]): string {
  const out = new Map<string, string>();
  const todo = [...fns];
  for (let s = todo.shift(); s; s = todo.shift()) {
    if (out.has(s.name)) continue;
    out.set(s.name, s.fn.toString());
    for (const d of s.dependencies ?? []) {
      const dep = byName.get(d);
      if (!dep) throw new Error(`vendor/ubo: ${s.name} needs ${d}, which is missing`);
      todo.push(dep);
    }
  }
  return [...out.values()].join("\n");
}

export const BANNER = "/*! From uBlock Origin (https://github.com/gorhill/uBlock) and its filters (https://github.com/uBlockOrigin/uAssets), (C) Raymond Hill and the uBlock Origin contributors. GPL-3.0, no warranty: see LICENSE and SOURCES.json beside this file. */\n";
/**
 * Clearslip's own addition for the rules that rewrite an inline script before it runs. uBlock Origin's scriptlet looks at
 * a <script> when it appears; now and then Chrome's parser pauses between the tag and its text, so there is nothing to
 * see yet and the rule misses. This runs the rules once more when the text arrives, which is still before the script
 * does. The rules skip a script they have already changed.
 */
const LATE_TEXT = `let left = 50;
const late = new MutationObserver((ms) => {
  const s = ms.map((m) => (m.type === "characterData" ? m.target : [...m.addedNodes].find((n) => n.nodeType === 3))?.parentNode).find((p) => p?.nodeName === "SCRIPT");
  if (s && s.textContent.length < 200000 && left-- > 0) all();
});
late.observe(document, { childList: true, characterData: true, subtree: true });
document.addEventListener("DOMContentLoaded", () => late.disconnect(), { once: true });`;
async function script(cs: readonly Call[], extra = ""): Promise<string> {
  const code = `(() => {
const scriptletGlobals = {};
${sources(cs.map((c) => c.fn))}
const host = location.hostname || (() => { try { return new URL(self.origin).hostname; } catch { return ""; } })(); // about:blank frames take their parent's origin
const run = (hosts, fn, args) => { if (hosts.some((h) => host === h || host.endsWith("." + h))) try { fn(...args); } catch {} };
const all = () => {
${cs.map((c) => `run(${JSON.stringify(c.hosts)}, ${c.fn.fn.name}, ${JSON.stringify(c.args)});`).join("\n")}
};
all();
${extra}
})();`;
  const min = (await transform(code, { minify: true, target: "chrome121", legalComments: "none" })).code;
  return `${BANNER}${min}//# sourceURL=<anonymous>\n`;
}

/**
 * Request rules, through Clearslip's own compiler. What Chrome can't do (rewriting an answer) is what the scriptlets are for.
 * Left out on purpose: the rule on `videoplayback?expire=<time>`. It lists the times that look wrong today, so it needs
 * uBlock Origin's daily updates: this copy would block every video once Unix time reaches 1800000000 (15 January 2027).
 */
export function requests(lines: readonly string[] = list) {
  const net = compile([{ id: "clearslip-sg", text: lines.filter((l) => !parseRule(l) && !l.includes("expire=")).join("\n") }], { generatedAt: "", sources: [] });
  return net.rulesets["detail-clearslip-sg"].filter((r) => r.action.type === "block");
}

export async function buildUbo(out: URL): Promise<void> {
  mkdirSync(out, { recursive: true });
  const all = calls();
  for (const world of ["MAIN", "ISOLATED"] as const) {
    const cs = all.filter((c) => c.world === world);
    const quiet = cs.filter((c) => !c.asks);
    if (!cs.length || quiet.length === cs.length) throw new Error(`vendor/ubo: no ${world} rule asks YouTube again any more; look at asksAgain() in scripts/ubo-lib.ts`);
    const name = world === "MAIN" ? "page" : "dom";
    const extra = world === "MAIN" ? "" : LATE_TEXT;
    writeFileSync(new URL(`${name}.js`, out), await script(cs, extra));
    writeFileSync(new URL(`${name}-once.js`, out), await script(quiet, extra));
  }
  const pages = list.map(parseRule).filter((r): r is Rule => !!r?.selector && !r.except && !/:has-text\(|\+js/.test(r.selector) && r.hosts.some((h) => h !== "tv.youtube.com"));
  writeFileSync(new URL("page.css", out), `${BANNER}${pages.map((r) => `${r.selector}{display:none!important}`).join("\n")}\n`);
  const blocks = requests();
  writeFileSync(new URL("requests.json", out), JSON.stringify(blocks));
  mkdirSync(new URL("res/", out), { recursive: true });
  for (const f of Object.keys(UBO_SURROGATES)) {
    const from = new URL(`uBlock/src/web_accessible_resources/${f}`, vendor);
    // One line added at the end of a script: without it, a page that imports the script as a module can read Clearslip's id in an error.
    if (f.endsWith(".js")) writeFileSync(new URL(`res/${f}`, out), `${readFileSync(from, "utf8")}\n//# sourceURL=<anonymous>\n`);
    else cpSync(from, new URL(`res/${f}`, out));
  }
  await buildSites(out);
  for (const f of ["LICENSE", "SOURCES.json"]) cpSync(new URL(f, vendor), new URL(f, out));
  console.log(`YouTube: ${all.length} of uBlock Origin's page rules (${all.filter((c) => c.asks).length} ask again), ${pages.length} hiding, ${blocks.length} request`);
}

// ---- Every other site ----

/** uBlock Origin's stand-in files that its lists also run by name (`+js(nofab)`), as scriptlets. */
const FILES: Record<string, string> = { noeval: "noeval.js", "google-ima": "google-ima.js", nofab: "nofab.js", "popads.net": "popads.js", "popads-dummy": "popads-dummy.js", fingerprint2: "fingerprint2.js" };
const fileScriptlet = (name: string): Scriptlet | undefined => {
  if (!Object.hasOwn(FILES, name)) return undefined;
  const text = readFileSync(new URL(`uBlock/src/web_accessible_resources/${FILES[name]}`, vendor), "utf8");
  const fn = `file_${name.replace(/\W/g, "_")}`;
  return { name: `file-${name}`, fn: { name: fn, toString: () => `function ${fn}() {\n${text}\n}` } };
};

/** One scriptlet with every call other sites make to it. `name.*` hosts stay as they are: the script itself works them out. */
export interface SiteScript {
  fn: Scriptlet;
  world: "MAIN" | "ISOLATED";
  args: string[][];
  /** host or `name.*` -> indexes into `args` */
  on: Record<string, number[]>;
  /** the same for exceptions; -1 = every call of this scriptlet */
  not: Record<string, number[]>;
}

export function siteScripts(lines: readonly string[]): SiteScript[] {
  const out = new Map<string, SiteScript>();
  const index = new Map<string, number>();
  const get = (raw: string): [SiteScript, number] => {
    const [name, ...rest] = args(raw);
    const fn = byName.get(`${name}.js`) ?? fileScriptlet(name);
    if (!fn) throw new Error(`vendor/ubo has no scriptlet "${name}"`);
    let s = out.get(fn.name);
    if (!s) out.set(fn.name, (s = { fn, world: fn.world === "ISOLATED" ? "ISOLATED" : "MAIN", args: [], on: {}, not: {} }));
    const key = `${fn.name}\0${JSON.stringify(rest)}`;
    if (!index.has(key)) index.set(key, s.args.push(rest) - 1);
    return [s, index.get(key) as number];
  };
  const rules = lines.map(parseRule).filter((r): r is Rule => r?.scriptlet !== undefined);
  const add = (m: Record<string, number[]>, h: string, i: number) => {
    const a = (m[h] ??= []);
    if (!a.includes(i)) a.push(i);
  };
  for (const r of rules) {
    if (r.scriptlet === "") continue; // `host#@#+js()`, handled below
    const hosts = r.hosts.filter((h) => /^~?[a-z0-9][a-z0-9._-]*(?:\.\*|>>)?$/.test(h)); // no path or pattern hosts
    if (!hosts.length) continue;
    const [s, i] = get(r.scriptlet as string);
    for (const h of hosts) {
      if (h.startsWith("~")) add(s.not, h.slice(1), i);
      else add(r.except ? s.not : s.on, h, i);
    }
  }
  for (const r of rules) if (r.scriptlet === "" && r.except) for (const h of r.hosts) for (const s of out.values()) add(s.not, h, -1);
  return [...out.values()].filter((s) => Object.keys(s.on).length).sort((a, b) => (a.fn.name < b.fn.name ? -1 : 1));
}

async function buildSites(out: URL): Promise<void> {
  mkdirSync(new URL("sites/", out), { recursive: true });
  const index: SiteIndex = { files: [], hosts: {} };
  let n = 0;
  for (const list of Object.keys(UBO_LISTS) as (keyof typeof UBO_LISTS)[]) {
    for (const s of siteScripts(uboText(list).split("\n"))) {
      const name = `${list}-${s.fn.name.replace(/\.(js|fn)$/, "")}`;
      const code = `(() => {
const scriptletGlobals = {};
${sources([s.fn])}
const args = ${JSON.stringify(s.args)};
const on = ${JSON.stringify(s.on)};
const not = ${JSON.stringify(s.not)};
const host = location.hostname || (() => { try { return new URL(self.origin).hostname; } catch { return ""; } })();
const parts = host.split(".");
const names = [];
for (let i = 0; i < parts.length; i++) {
  names.push(parts.slice(i).join("."));
  if (i < parts.length - 1) names.push(parts.slice(i, -1).join(".") + ".*");
  if (i < parts.length - 2 && parts[parts.length - 2].length < 4) names.push(parts.slice(i, -2).join(".") + ".*");
}
for (const o of [host, ...[...(location.ancestorOrigins ?? [])].map((a) => { try { return new URL(a).hostname; } catch { return ""; } })])
  o.split(".").forEach((_, i, p) => names.push(p.slice(i).join(".") + ">>"));
const of = (m) => new Set(names.flatMap((n) => (Object.hasOwn(m, n) ? m[n] : [])));
const off = of(not);
if (!off.has(-1)) for (const i of of(on)) if (!off.has(i)) try { ${s.fn.fn.name}(...args[i]); } catch {}
})();`;
      const min = (await transform(code, { minify: true, target: "chrome121", legalComments: "none" })).code;
      writeFileSync(new URL(`sites/${name}.js`, out), `${BANNER}${min}//# sourceURL=<anonymous>\n`);
      n += Object.values(s.on).reduce((a, b) => a + b.length, 0);
      const at = index.files.push({ js: `ubo/sites/${name}.js`, world: s.world, list }) - 1;
      for (const h of Object.keys(s.on)) (index.hosts[h] ??= []).push(at);
    }
  }
  writeFileSync(new URL("ran.js", out), "globalThis.clearslipRan = true;\n"); // MARK_FILE in src/lib/sitescripts.ts
  writeFileSync(new URL("sites.json", out), JSON.stringify(index));
  console.log(`other sites: ${index.files.length} scriptlets for ${Object.keys(index.hosts).length} hosts, ${n} calls`);
}

if (process.argv[1]?.endsWith("ubo-build.ts")) await buildUbo(new URL(`../${process.env.CLEARSLIP_OUT ?? "dist"}/ubo/`, import.meta.url));
