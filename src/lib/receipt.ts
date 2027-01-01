// Privacy receipt store and formatting. Pure: no chrome.* so it is unit-testable.
import { LISTS, LIST_IDS, type ListId } from "../compiler/types.ts";
import type { Maps } from "./matched";
import { hostFromUrl, isValidHost } from "./site";

export const MAX_HOSTS = 200; // per tab, oldest host dropped
export const MAX_TABS = 50; // oldest tab dropped
export const MAX_PATHS = 5; // distinct paths kept per host
export const MAX_RULES = 5; // distinct rules kept per host
const MAX_PATH_LEN = 200;

export interface HostEntry {
  count: number;
  types: Record<string, number>;
  paths: string[]; // pathname only: no query, no fragment
  rules: string[]; // the rules that blocked it, as "ruleset#id", first one first
}
export interface TabReceipt {
  site: string;
  loadedAt: number;
  touched: number;
  blocked: number;
  skip?: true; // incognito: nothing is recorded
  capped?: true; // more than MAX_HOSTS hosts were blocked: the oldest were dropped, so the host list is incomplete
  restored?: true; // restored from the back/forward cache: blocks made before the restore are not listed
  hosts: Record<string, HostEntry>;
}
export type Receipts = Record<string, TabReceipt>;

/** Host and query-free path of a request URL, else null. */
export function splitUrl(url: unknown): { host: string; path: string } | null {
  let u: URL;
  try {
    u = new URL(String(url));
  } catch {
    return null;
  }
  if (!/^(https?|wss?):$/.test(u.protocol)) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!isValidHost(host)) return null; // page-controlled: also keeps `__proto__` and friends out of the lookups below
  return { host, path: u.pathname.slice(0, MAX_PATH_LEN) };
}

const noHash = (u: string): string => u.split("#")[0];

/**
 * Decides whether a tab's receipt starts over. `pending` holds the last main-frame request URL per tab
 * (set on webRequest.onBeforeRequest); a tabs.onUpdated "loading" for that same URL means the navigation
 * really committed. Requests that never commit (204, downloads, aborted) leave a stale entry that never
 * matches a later URL; pushState and #fragment changes have no request, so they never match either.
 * Fallback for pages swapped in without a request (prerender activation): no receipt yet, or the host changed.
 * A same-host back/forward-cache restore has no request and no tabs.onUpdated, so the content script's pageshow(persisted) message resets it via restorePage.
 */
export function commitsPage(pending: Map<number, string>, rec: TabReceipt | undefined, tabId: number, url: string): boolean {
  const want = pending.get(tabId);
  if (want !== undefined && noHash(want) === noHash(url)) {
    pending.delete(tabId);
    return true;
  }
  return !rec || hostFromUrl(url) !== rec.site;
}

const MAX_PENDING_URL = 2048; // longer URLs are not persisted (the receipt then resets via the host-change fallback)

/** Remember a tab's pending main-frame URL; bounded to MAX_TABS (oldest tab dropped). */
export function setPending(pending: Map<number, string>, tabId: number, url: string): void {
  pending.delete(tabId); // re-insert so Map order = most recent last
  if (url.length <= MAX_PENDING_URL) pending.set(tabId, url);
  while (pending.size > MAX_TABS) pending.delete(pending.keys().next().value as number);
}
export const pendingToJson = (pending: Map<number, string>): Record<string, string> => Object.fromEntries(pending);
/** Tolerant reader for what pendingToJson wrote (session storage can be empty or odd). */
export function pendingFromJson(v: unknown): Map<number, string> {
  const m = new Map<number, string>();
  if (typeof v !== "object" || v === null) return m;
  for (const [k, url] of Object.entries(v)) if (Number.isInteger(Number(k)) && typeof url === "string") setPending(m, Number(k), url);
  return m;
}

/** A new top-level page replaces whatever the tab had. */
export function beginPage(r: Receipts, tabId: number, site: string, now: number, skip = false): void {
  r[tabId] = { site, loadedAt: now, touched: now, blocked: 0, hosts: {}, ...(skip && { skip: true as const }) };
  const ids = Object.keys(r);
  if (ids.length > MAX_TABS) {
    const oldest = ids.reduce((a, b) => (r[a].touched <= r[b].touched ? a : b));
    delete r[oldest];
  }
}

/** A bfcache restore starts an empty receipt, flagged so the UI can say earlier blocks are missing. */
export function restorePage(r: Receipts, tabId: number, site: string, now: number, skip = false): void {
  beginPage(r, tabId, site, now, skip);
  r[tabId].restored = true;
}

/** Host count for display: "200+" once the cap dropped hosts. */
export const hostCount = (tab: TabReceipt): string => `${Object.keys(tab.hosts).length}${tab.capped ? "+" : ""}`;

/** Write receipts; on failure (session quota) drop the oldest half of the tabs from `r` and retry once. */
export async function saveReceipts(set: (v: { receipts: Receipts }) => Promise<void>, r: Receipts): Promise<void> {
  try {
    await set({ receipts: r });
  } catch {
    const ids = Object.keys(r).sort((a, b) => r[a].touched - r[b].touched);
    for (const id of ids.slice(0, Math.max(1, ids.length >> 1))) delete r[id];
    await set({ receipts: r });
  }
}

/** Count one blocked request. False when nothing was recorded (no page, incognito, paused, unusable URL). */
export function recordBlock(r: Receipts, tabId: number, req: { url: string; type: string; rule: string }, now: number, paused: boolean): boolean {
  const tab = r[tabId];
  const u = splitUrl(req.url);
  if (!tab || tab.skip || paused || !u) return false;
  let e = Object.hasOwn(tab.hosts, u.host) ? tab.hosts[u.host] : undefined; // "constructor" is a valid host
  if (!e) {
    const keys = Object.keys(tab.hosts);
    if (keys.length >= MAX_HOSTS) {
      delete tab.hosts[keys[0]]; // insertion order = first seen
      tab.capped = true;
    }
    e = tab.hosts[u.host] = { count: 0, types: {}, paths: [], rules: [] };
  }
  e.count++;
  e.types[req.type] = (Object.hasOwn(e.types, req.type) ? e.types[req.type] : 0) + 1;
  if (e.paths.length < MAX_PATHS && !e.paths.includes(u.path)) e.paths.push(u.path);
  if (e.rules.length < MAX_RULES && !e.rules.includes(req.rule)) e.rules.push(req.rule);
  tab.blocked++;
  tab.touched = now;
  return true;
}

export interface ListInfo {
  list: ListId;
  filter: string;
}
/** `rulesets/quiet.json`: the rules that block nothing (allow rules, and the ones that only tidy an address). */
export type Quiet = Record<string, number[]>;
/** "ruleset#id" of a rule Chrome says it applied, or null when that rule blocked nothing. Session rules are uBlock Origin's for YouTube; the dynamic ones are paused sites. */
export function blockingRule(rule: { rulesetId: string; ruleId: number }, quiet: Quiet): string | null {
  if (rule.rulesetId === "_dynamic" || quiet[rule.rulesetId]?.includes(rule.ruleId)) return null;
  return `${rule.rulesetId}#${rule.ruleId}`;
}
/** The rulesets named in a receipt, to load their maps. */
export const rulesetsOf = (tab: TabReceipt): string[] => [...new Set(Object.values(tab.hosts).flatMap((e) => e.rules.map((r) => r.split("#")[0])))];
/** The list and the filter text behind "ruleset#id". */
export function ruleInfo(ref: string, maps: Maps): ListInfo | undefined {
  const [set, id] = ref.split("#");
  if (set === "_session") return { list: "ublock", filter: "one of uBlock Origin's rules for YouTube" };
  const entry = maps[set]?.[Number(id)];
  if (!entry) return undefined;
  if (typeof entry === "string") return { list: set.slice("detail-".length) as ListId, filter: entry };
  const [list, n, filter] = entry;
  return { list: LIST_IDS[list], filter: n > 1 ? `${filter} (and ${n - 1} more like it)` : filter };
}

export interface Row extends HostEntry {
  host: string;
  info?: ListInfo;
}
export interface Section {
  key: "ads" | "trackers" | "ublock" | "sg" | "cookies" | "other";
  title: string;
  rows: Row[];
}
// uBlock Origin's lists mix the two, so its part says so instead of guessing (Google Analytics is not an ad).
const TITLES = { ads: "Ads", trackers: "Trackers", ublock: "Ads and trackers", sg: "Clearslip's own list", cookies: "Cookie notices", other: "Other" } as const;

const SECTION: Record<ListId, Section["key"]> = { easylist: "ads", ublock: "ublock", easyprivacy: "trackers", "clearslip-sg": "sg", cookies: "cookies" };
const LIST_OF: Partial<Record<Section["key"], ListId>> = { ads: "easylist", trackers: "easyprivacy", ublock: "ublock" };
/** Rows grouped by the list that blocks the host, busiest first. Empty sections are omitted. */
export function sections(tab: TabReceipt, maps: Maps): Section[] {
  const groups: Record<Section["key"], Row[]> = { ads: [], trackers: [], ublock: [], sg: [], cookies: [], other: [] };
  for (const [host, e] of Object.entries(tab.hosts)) {
    const info = e.rules.map((r) => ruleInfo(r, maps)).find(Boolean);
    groups[info ? SECTION[info.list] : "other"].push({ host, ...e, info });
  }
  return (Object.keys(groups) as Section["key"][])
    .filter((k) => groups[k].length)
    .map((key) => ({ key, title: TITLES[key], rows: groups[key].sort((a, b) => b.count - a.count || a.host.localeCompare(b.host)) }));
}

/** Plain-text receipt for the clipboard. */
export function receiptText(tab: TabReceipt, maps: Maps): string {
  const lines = [
    "Clearslip privacy receipt",
    `Site: ${tab.site}`,
    `Loaded: ${new Date(tab.loadedAt).toISOString()}`,
    `Requests blocked: ${tab.blocked}`,
    `Tracker hosts: ${hostCount(tab)}`,
  ];
  for (const s of sections(tab, maps)) {
    lines.push("", LIST_OF[s.key] ? `${s.title} (${LISTS[LIST_OF[s.key]!].name})` : s.title);
    for (const r of s.rows) lines.push(`${r.host}  ${r.count}`);
  }
  return lines.join("\n") + "\n";
}
