// Reading uBlock Origin's filter lists for the YouTube part only: which lines apply to a YouTube host in a Manifest V3
// Chrome, the way uBlock Origin Lite decides it. Clearslip's own code (MIT); the lists and scriptlets themselves are in
// vendor/ubo/ (GPL-3.0).

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** What uBlock Origin Lite's own build says about itself on Chrome (platform/mv3/make-rulesets.js). */
const ENV: Record<string, boolean> = {
  ext_ublock: true, ext_ubol: true, ext_devbuild: false, ext_abp: false,
  env_chromium: true, env_mv3: true,
  env_brave: false, env_edge: false, env_firefox: false, env_legacy: false, env_mobile: false, env_safari: false,
  cap_html_filtering: false, cap_ipaddress: false, cap_user_stylesheet: true,
  adguard: false, adguard_app_android: false, adguard_app_ios: false, adguard_app_mac: false, adguard_app_windows: false,
  adguard_ext_android_cb: false, adguard_ext_chromium: false, adguard_ext_edge: false, adguard_ext_firefox: false,
  adguard_ext_opera: false, adguard_ext_safari: false, adguard_ext_chromium_mv3: false, false: false,
};

/** `!#if` conditions: names, `!name`, joined by `&&` or `||` from left to right, as uBlock Origin reads them. */
export function condition(expr: string): boolean {
  const e = expr.trim().replace(/^\((.*)\)$/, "$1");
  const parts = e.split(/\s+/).filter(Boolean);
  const value = (t: string): boolean => {
    const not = t.startsWith("!");
    const name = not ? t.slice(1) : t;
    if (!Object.hasOwn(ENV, name)) throw new Error(`!#if ${expr}: "${name}" is new, decide what it means here (scripts/ubo-lib.ts)`);
    return ENV[name] !== not;
  };
  let out = value(parts[0]);
  for (let i = 1; i < parts.length; i += 2) {
    const next = value(parts[i + 1]);
    if (parts[i] === "&&") out = out && next;
    else if (parts[i] === "||") out = out || next;
    else throw new Error(`!#if ${expr}: "${parts[i]}" not understood`);
  }
  return out;
}

export const YT_HOSTS = ["youtube.com", "youtube-nocookie.com"];
const isYt = (d: string): boolean => YT_HOSTS.some((h) => d === h || d.endsWith(`.${h}`));

/** Lines of one list that concern YouTube pages, with the `!#if` parts that don't apply here left out. */
export function youtubeLines(text: string): { n: number; line: string }[] {
  const out: { n: number; line: string }[] = [];
  const stack: boolean[] = [];
  text.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    const dir = /^!#(if|else|endif)\b(.*)$/.exec(line);
    if (dir) {
      if (dir[1] === "if") stack.push(/^\s*$/.test(dir[2]) ? true : safeCondition(dir[2], stack));
      else if (dir[1] === "else") stack.push(!stack.pop());
      else stack.pop();
      return;
    }
    if (!line || line.startsWith("!") || stack.includes(false)) return;
    const rule = parseRule(line);
    if (rule ? rule.hosts.some(isYt) : isYoutubeRequest(line)) out.push({ n: i + 1, line });
  });
  return out;
}
/** Conditions inside a part that is already left out don't matter, so an unknown name there is no reason to stop. */
const safeCondition = (expr: string, stack: boolean[]): boolean => (stack.includes(false) ? false : condition(expr));

/** A request rule that only ever applies to YouTube's own pages or addresses. */
const isYoutubeRequest = (line: string): boolean => {
  const opts = /\$([^$]*)$/.exec(line)?.[1] ?? "";
  const domains = /(?:^|,)(?:domain|from)=([^,]+)/.exec(opts)?.[1].split("|") ?? [];
  if (domains.length) return domains.every((d) => isYt(d.replace(/^~/, "")));
  return /^(?:@@)?\|\|(?:[a-z0-9-]+\.)*(?:youtube\.com|youtube-nocookie\.com|googlevideo\.com)[/^]/.test(line);
};

/** The YouTube part of a uAssets checkout: the lists uBlock Origin Lite's default ruleset is made of (platform/mv3/rulesets.json), with the ones filters.txt includes. Each rule comes after a line that says where it stands. */
export function youtubeExtract(uAssets: string): string[] {
  const dir = join(uAssets, "filters");
  const names = ["quick-fixes.txt", "unbreak.txt", "filters.txt", ...readdirSync(dir).filter((f) => /^filters-(?:\d{4}|general)\.txt$/.test(f)).sort(), "privacy.txt", "ubol-filters.txt"];
  return names.flatMap((name) => youtubeLines(readFileSync(join(dir, name), "utf8")).flatMap(({ n, line }) => [`! filters/${name}:${n}`, line]));
}

/** What came and what went between two extracts, whatever moved around in between. */
export function ruleChanges(before: string, after: string): { added: string[]; removed: string[] } {
  const rules = (t: string) => new Set(t.split("\n").filter((l) => l && !l.startsWith("!")));
  const [a, b] = [rules(before), rules(after)];
  return { added: [...b].filter((l) => !a.has(l)), removed: [...a].filter((l) => !b.has(l)) };
}

export interface Rule {
  hosts: string[];
  /** `#@#`: an exception, which takes the same rule away again. */
  except: boolean;
  /** Text between `+js(` and the last `)`, or undefined for a hiding rule. */
  scriptlet?: string;
  selector?: string;
}

/** A page rule (`hosts##selector`, `hosts##+js(...)`, `hosts#@#...`); undefined for request rules. */
export function parseRule(line: string): Rule | undefined {
  const m = /^([^#$|/ ]*)#(@)?#(.+)$/.exec(line);
  if (!m) return undefined;
  const hosts = m[1].split(",").filter(Boolean);
  const js = /^\+js\((.*)\)$/.exec(m[3]);
  return { hosts, except: !!m[2], ...(js ? { scriptlet: js[1] } : { selector: m[3] }) };
}

/**
 * Rules whose job is to ask YouTube for the same video again after a refusal, or to change how a video is asked for.
 * They are the part with its own switch ("Ask YouTube again").
 */
export const asksAgain = (r: Rule): boolean =>
  r.scriptlet !== undefined && (/^trusted-edit-inbound-object, *JSON\.stringify,/.test(r.scriptlet) || (/^rpnt, *script,/.test(r.scriptlet) && r.scriptlet.includes("loadVideoById")));

/** One hash over every file in vendor/ubo/ except SOURCES.json, which holds it: a change by hand fails `npm test`. */
export function vendorHash(dir = "vendor/ubo"): string {
  const h = createHash("sha256");
  const names = (readdirSync(dir, { recursive: true, withFileTypes: true }))
    .filter((e) => e.isFile() && e.name !== "SOURCES.json")
    .map((e) => `${e.parentPath}/${e.name}`.replaceAll("\\", "/"))
    .sort();
  for (const f of names) h.update(`\0${f.slice(dir.length)}\0`).update(readFileSync(f));
  return h.digest("hex");
}
