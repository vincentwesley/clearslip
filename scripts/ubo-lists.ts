// uBlock Origin's filter lists (vendor/ubo/lists/, GPL-3.0, unchanged) as text for Clearslip's compiler: the parts that apply
// to a Manifest V3 Chrome, without what Clearslip leaves alone on purpose. Clearslip's own code (MIT).
import { existsSync, readFileSync } from "node:fs";
import { MAIN_LISTS, type ListInput } from "../src/compiler/types.ts";
import { condition, parseRule, YT_HOSTS } from "./ubo-lib.ts";

const LISTS = new URL("../vendor/ubo/lists/", import.meta.url);

/** What each of Clearslip's lists is made of, as uBlock Origin Lite groups them (platform/mv3/rulesets.json). */
export const UBO_LISTS = {
  ublock: ["quick-fixes.txt", "unbreak.txt", "filters.txt", "privacy.txt", "ubol-filters.txt", "badware.txt"],
  cookies: ["easylist-cookies.txt", "annoyances-cookies.txt"],
} as const;

/** One list file with its `!#include`s put in and the `!#if` parts that don't apply left out. */
export function expand(name: string, dir: URL = LISTS): string[] {
  const out: string[] = [];
  const stack: boolean[] = [];
  for (const raw of readFileSync(new URL(name, dir), "utf8").split("\n")) {
    const line = raw.trim();
    const m = /^!#(if|else|endif|include)\b(.*)$/.exec(line);
    if (m) {
      if (m[1] === "if") stack.push(stack.includes(false) ? false : condition(m[2]));
      else if (m[1] === "else") stack.push(!stack.pop());
      else if (m[1] === "endif") stack.pop();
      else if (!stack.includes(false)) out.push(...expand(m[2].trim(), dir));
    } else if (line && !line.startsWith("!") && !line.startsWith("[") && !stack.includes(false)) out.push(line);
  }
  if (stack.length) throw new Error(`${name}: an !#if is never closed`);
  return out;
}

/** The files a list pulls in, so the vendor script copies exactly those. */
export function filesOf(name: string, dir: URL): string[] {
  const text = readFileSync(new URL(name, dir), "utf8");
  const inner = [...text.matchAll(/^!#include (\S+)/gm)].map((m) => m[1]).filter((f) => existsSync(new URL(f, dir)));
  return [name, ...inner.flatMap((f) => filesOf(f, dir))];
}

/**
 * What Clearslip never touches (docs/legal-notes.md, rule 3): paywalls, sign-in, paid plans, age checks, captchas. Any rule whose
 * own text speaks of one of those is left out, even a harmless one: losing it costs an ad box, keeping it could cost more.
 */
const NEVER =
  /pay-?wall|meter(?:ed|ing)|piano\b|tinypass|premium|subscri(?:be|ption|ber)|captcha|age[-_ ]?(?:gate|verif|check|confirm|restrict)|over-?18|log-?in|log-?ged-?in|sign-?in\b|sign-?up|regist(?:er|ration)-?(?:gate|wall|modal|overlay)|reg-?wall|article-?limit|truncateContent|is_?(?:member|vip)|unlock_?chapter|censored|drm\b|widevine/i;
/** For request rules only the companies and files that run a paywall: blocking a fake captcha or a scam's login page is what we want. */
const NEVER_REQUEST = /pay-?wall|metering|piano\.io|tinypass|premium|subscri(?:be|ption|ber)|reg-?wall|widevine/i;
const isYt = (h: string): boolean => YT_HOSTS.some((y) => h === y || h.endsWith(`.${y}`));

/** Why a line is left out, or undefined to keep it. YouTube has its own engine and switch (scripts/ubo-build.ts). */
export function leftOut(line: string): "never" | "youtube" | "dated" | undefined {
  const rule = parseRule(line);
  if (rule) {
    if (NEVER.test(rule.scriptlet ?? rule.selector ?? "")) return "never";
    return rule.hosts.length && rule.hosts.every((h) => isYt(h.replace(/^~/, ""))) ? "youtube" : undefined;
  }
  if (/[$,]badfilter\b/.test(line) || line.startsWith("@@")) return isYtRequest(line) ? "youtube" : undefined; // allowing is always fine
  if (/\bexpire=/.test(line)) return "dated"; // true today, wrong later
  if (isYtRequest(line)) return "youtube";
  return NEVER_REQUEST.test(line.replace(/[$,](?:domain|from|to|denyallow)=[^,]+/g, "")) ? "never" : undefined;
}
const isYtRequest = (line: string): boolean =>
  /^(?:@@)?\|\|(?:[a-z0-9-]+\.)*(?:youtube(?:-nocookie)?\.com|googlevideo\.com)[/^]/.test(line) ||
  (/[$,](?:domain|from)=([^,]+)/.exec(line)?.[1].split("|").every((d) => isYt(d.replace(/^~/, ""))) ?? false);

/** `youtube.com,a.example##x` -> `a.example##x`: only one engine may work on YouTube's pages, and it brings its own rules. */
export const withoutYoutube = (line: string): string => {
  const hosts = parseRule(line)?.hosts;
  if (!hosts?.some(isYt)) return line;
  return hosts.filter((h) => !isYt(h)).join(",") + line.slice(line.indexOf("#"));
};

/** One of the lists above as the compiler wants it. */
export function uboText(id: keyof typeof UBO_LISTS, dir: URL = LISTS): string {
  return UBO_LISTS[id].flatMap((f) => expand(f, dir)).filter((l) => !leftOut(l)).map(withoutYoutube).join("\n");
}

/** The four lists that are always on, as the compiler wants them. */
export const mainLists = (): ListInput[] =>
  MAIN_LISTS.map((id) => ({ id, text: id === "ublock" ? uboText("ublock") : readFileSync(new URL(`../lists/${id}.txt`, import.meta.url), "utf8") }));
