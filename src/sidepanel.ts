import "./credits/credits.js";
import "./brand/logo-resize";
import { nextTheme, type Theme } from "./theme";

const root = document.documentElement;
const btn = document.querySelector<HTMLButtonElement>("#theme")!;
const KEY = "theme";

function read(): Theme {
  try {
    return localStorage.getItem(KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}
function show(t: Theme): void {
  root.dataset.theme = t;
  btn.setAttribute("aria-pressed", String(t === "light"));
  btn.textContent = t === "light" ? "Dark theme" : "Light theme";
}
show(read());
btn.addEventListener("click", () => {
  const t = nextTheme(read());
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* not persisted */
  }
  show(t);
});
// ---- Privacy receipt. All page data (hosts, paths, filters) is untrusted: textContent only. ----
import { loadMaps } from "./lib/maps";
import { hostCount, listIndex, receiptText, sections, type ListInfo, type TabReceipt, type Receipts } from "./lib/receipt";
import { MAX_SETTINGS_TEXT } from "./lib/settings";
import { hostFromUrl, siteIsOff } from "./lib/site";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const el = (tag: string, cls?: string, text?: string): HTMLElement => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const params = new URLSearchParams(location.search); // `?tabId=` lets tests aim the panel at a tab

async function pickTab(): Promise<chrome.tabs.Tab | undefined> {
  try {
    if (params.has("tabId")) return await chrome.tabs.get(Number(params.get("tabId")));
    return (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  } catch {
    return undefined;
  }
}

// Which list blocks which host comes from getMatchedRules, throttled to stay inside its quota.
let index = new Map<string, ListInfo>();
let indexKey = "";
let lastResolve = 0;
let retry: ReturnType<typeof setTimeout> | undefined;
async function resolveLists(tabId: number, tab: TabReceipt, key: string): Promise<void> {
  if (key !== indexKey) {
    index = new Map();
    indexKey = key;
    lastResolve = 0;
  }
  const unknown = Object.keys(tab.hosts).some((h) => ![...index.keys()].some((k) => h === k || h.endsWith(`.${k}`)));
  if (!unknown) return;
  const wait = lastResolve + 30000 - Date.now();
  if (wait > 0) {
    clearTimeout(retry);
    retry = setTimeout(() => void refresh(), wait);
    return;
  }
  lastResolve = Date.now();
  try {
    const { rulesMatchedInfo } = await chrome.declarativeNetRequest.getMatchedRules({ tabId });
    const matches = rulesMatchedInfo.filter((m) => !m.rule.rulesetId.startsWith("_"));
    index = listIndex(matches, await loadMaps([...new Set(matches.map((m) => m.rule.rulesetId))]));
  } catch {
    /* rows stay under "Other" */
  }
}

function row(r: ReturnType<typeof sections>[number]["rows"][number], open: boolean): HTMLDetailsElement {
  const d = el("details", "row") as HTMLDetailsElement;
  d.open = open;
  const s = el("summary");
  s.append(el("span", "name mono", r.host), el("span", "count mono", String(r.count)));
  const chips = el("span", "chips");
  for (const [t, n] of Object.entries(r.types)) chips.append(el("span", "chip", n > 1 ? `${t} x${n}` : t));
  s.append(chips);
  const paths = el("ul", "paths mono");
  for (const p of r.paths) paths.append(el("li", undefined, p));
  d.append(s, paths, el("p", "hint mono", r.info ? `Filter: ${r.info.filter}` : "Filter: not identified"));
  return d;
}

let current: { text: string } | undefined;
function render(note: string | null, site: string, tab?: TabReceipt): void {
  $("r-site").textContent = site;
  $("r-time").textContent = tab ? `Page loaded ${new Date(tab.loadedAt).toLocaleString()}` : "";
  $("r-note").textContent = note ?? "";
  $("r-note").hidden = note === null;
  $("r-body").hidden = !tab;
  current = undefined;
  if (!tab) return;
  $("r-blocked").textContent = String(tab.blocked);
  $("r-hosts").textContent = hostCount(tab);
  const open = new Set([...document.querySelectorAll("#r-sections details[open] .name")].map((n) => n.textContent));
  $("r-sections").replaceChildren(
    ...sections(tab, index).map((s) => {
      const sec = el("section", "group");
      sec.append(el("h3", undefined, `${s.title} (${s.rows.length})`));
      for (const r of s.rows) sec.append(row(r, open.has(r.host)));
      return sec;
    }),
  );
  current = { text: receiptText(tab, index) };
}

// ---- Selectors the user hid with the zapper (saved per exact host by the service worker). ----
let zapTarget: { tabId: number; host: string } | undefined;
function renderZaps(selectors: string[]): void {
  $("z-section").hidden = selectors.length === 0;
  $("z-list").replaceChildren(
    ...selectors.map((s) => {
      const li = el("li");
      const btn = el("button", "hs-btn", "Show again") as HTMLButtonElement;
      btn.type = "button";
      btn.setAttribute("aria-label", `Show again: ${s}`);
      btn.addEventListener("click", () => void changeZaps({ type: "removeZap", host: zapTarget?.host, selector: s }));
      li.append(el("code", undefined, s), btn);
      return li;
    }),
  );
}
async function changeZaps(msg: object): Promise<void> {
  const t = zapTarget;
  if (!t) return;
  const res = (await chrome.runtime.sendMessage(msg).catch(() => undefined)) as { ok?: boolean } | undefined;
  $("z-status").textContent = res?.ok ? "" : "Could not change this. Try again.";
  if (res?.ok) await chrome.tabs.reload(t.tabId).catch(() => undefined); // the stylesheet is gone only after a reload
}
async function loadZaps(tabId: number, host: string): Promise<void> {
  zapTarget = { tabId, host };
  const res = (await chrome.runtime.sendMessage({ type: "getZaps", host }).catch(() => undefined)) as { ok?: boolean; selectors?: string[] } | undefined;
  if (zapTarget?.host === host) renderZaps(res?.ok && Array.isArray(res.selectors) ? res.selectors : []);
}
$("z-clear").addEventListener("click", () => void changeZaps({ type: "clearZaps", host: zapTarget?.host }));

// ---- YouTube: which engine, and whether it asks again after a refusal (lib/ytchoice.ts). ----
import { cleanChoice, type YoutubeChoice } from "./lib/ytchoice";
const engines = [...document.querySelectorAll<HTMLInputElement>("input[name=yt-engine]")];
const ask = $<HTMLInputElement>("yt-ask");
const showChoice = (c: YoutubeChoice): void => {
  for (const r of engines) r.checked = r.value === c.engine;
  ask.checked = c.askAgain;
};
async function loadChoice(): Promise<void> {
  const res = (await chrome.runtime.sendMessage({ type: "getYoutube" }).catch(() => undefined)) as { ok?: boolean; choice?: unknown } | undefined;
  if (res?.ok) showChoice(cleanChoice(res.choice));
}
async function saveChoice(): Promise<void> {
  const choice = cleanChoice({ engine: engines.find((r) => r.checked)?.value, askAgain: ask.checked });
  const res = (await chrome.runtime.sendMessage({ type: "setYoutube", choice }).catch(() => undefined)) as { ok?: boolean } | undefined;
  $("yt-status").textContent = res?.ok ? "Saved. Reload any YouTube tab that is already open." : "Could not change this. Nothing was changed. Try again.";
  if (!res?.ok) await loadChoice();
}
for (const i of [...engines, ask]) i.addEventListener("change", () => void saveChoice());
void loadChoice();
if (__STRONG__) {
  const strong = $<HTMLInputElement>("yt-strong");
  const show = async () => (strong.checked = (await chrome.storage.local.get("strong")).strong === true);
  strong.addEventListener("change", () => void chrome.storage.local.set({ strong: strong.checked }));
  chrome.storage.onChanged.addListener((c) => c.strong && void show());
  void show();
}

// ---- The optional parts (lib/extras.ts). ----
import { cleanExtras, type Extras } from "./lib/extras";
const boxes: Record<keyof Extras, HTMLInputElement> = { cookies: $("x-cookies"), clutter: $("x-clutter") };
async function loadExtras(): Promise<void> {
  const res = (await chrome.runtime.sendMessage({ type: "getExtras" }).catch(() => undefined)) as { ok?: boolean; extras?: unknown } | undefined;
  const x = cleanExtras(res?.extras);
  if (res?.ok) for (const k of Object.keys(boxes) as (keyof Extras)[]) boxes[k].checked = x[k];
}
async function saveExtras(): Promise<void> {
  const extras: Extras = { cookies: boxes.cookies.checked, clutter: boxes.clutter.checked };
  const res = (await chrome.runtime.sendMessage({ type: "setExtras", extras }).catch(() => undefined)) as { ok?: boolean } | undefined;
  $("x-status").textContent = res?.ok ? "Saved. Reload a page that is already open to see it." : "Could not change this. Nothing was changed. Try again.";
  if (!res?.ok) await loadExtras();
}
for (const b of Object.values(boxes)) b.addEventListener("change", () => void saveExtras());
void loadExtras();

// ---- Export and import of the user's own settings (lib/settings.ts). The file is made and read on this PC. ----
const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const settingsStatus = (t: string): void => void ($("s-status").textContent = t);
$("s-export").addEventListener("click", async () => {
  const res = (await chrome.runtime.sendMessage({ type: "exportSettings" }).catch(() => undefined)) as
    | { ok?: boolean; text?: string; sites?: number; rules?: number }
    | undefined;
  if (!res?.ok || typeof res.text !== "string") return settingsStatus("Could not read your settings. Try again.");
  const url = URL.createObjectURL(new Blob([res.text], { type: "application/json" }));
  Object.assign(document.createElement("a"), { href: url, download: "clearslip-settings.json" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  settingsStatus(`Saved clearslip-settings.json to your downloads: ${count(res.sites ?? 0, "paused site", "paused sites")}, ${count(res.rules ?? 0, "hidden item", "hidden items")}.`);
});
const file = $<HTMLInputElement>("s-file");
$("s-import").addEventListener("click", () => file.click());
file.addEventListener("change", async () => {
  const picked = file.files?.[0];
  if (!picked) return;
  const text = picked.size > MAX_SETTINGS_TEXT ? "" : await picked.text().catch(() => "");
  file.value = ""; // so the same file can be picked again
  const res = (await chrome.runtime.sendMessage({ type: "importSettings", text }).catch(() => undefined)) as
    | { ok?: boolean; reason?: string; sites?: number; rules?: number; skipped?: number }
    | undefined;
  if (res?.ok) {
    const left = res.skipped ? ` ${count(res.skipped, "entry", "entries")} did not fit and stayed out.` : "";
    settingsStatus(`Added ${count(res.sites ?? 0, "paused site", "paused sites")} and ${count(res.rules ?? 0, "hidden item", "hidden items")}. Everything you had is still here.${left}`);
  } else if (res?.reason === "newer") settingsStatus("This file is from a newer Clearslip. Update Clearslip first. Nothing was changed.");
  else if (res?.reason === "not-settings") settingsStatus("This is not a Clearslip settings file. Nothing was changed.");
  else settingsStatus("Could not import this file. Nothing was changed.");
});

let seq = 0;
async function refresh(): Promise<void> {
  const mine = ++seq;
  const tab = await pickTab();
  const host = hostFromUrl(tab?.url);
  if (tab?.id === undefined || !host) {
    zapTarget = undefined;
    renderZaps([]);
    return render("Clearslip does not run on this page.", tab?.url ? "This page" : "No page");
  }
  void loadZaps(tab.id, host);
  const [state, stored] = await Promise.all([
    chrome.runtime.sendMessage({ type: "getState" }).catch(() => undefined) as Promise<{ ok?: boolean; off?: string[] } | undefined>,
    chrome.storage.session.get("receipts"),
  ]);
  if (mine !== seq) return;
  if (state?.ok && siteIsOff(state.off ?? [], host)) return render(`Paused on ${host}, nothing is blocked here.`, host);
  const rec = (stored.receipts as Receipts | undefined)?.[tab.id];
  if (!rec || rec.skip || rec.site !== host || rec.blocked === 0)
    return render(rec?.restored && !rec.skip && rec.site === host ? "This page was restored from history; requests blocked before it was restored are not listed." : "Nothing blocked on this page yet.", host);
  await resolveLists(tab.id, rec, `${tab.id}:${rec.loadedAt}`);
  if (mine === seq) render(null, host, rec);
}

$("copy").addEventListener("click", () => {
  if (!current) return;
  navigator.clipboard.writeText(current.text).then(
    () => ($("copy-status").textContent = "Copied."),
    () => ($("copy-status").textContent = "Could not copy."),
  );
});
chrome.storage.session.onChanged.addListener(() => void refresh());
chrome.storage.local.onChanged.addListener((c) => (c.off || c.zaps) && void refresh()); // pause switch or hidden list changed
chrome.tabs.onActivated.addListener(() => void refresh());
chrome.tabs.onUpdated.addListener((_id, c) => c.url && void refresh());
void refresh();
