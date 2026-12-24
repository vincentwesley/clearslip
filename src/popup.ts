import { LISTS } from "./compiler/types.ts";
import { loadMaps } from "./lib/maps";
import { groupMatches, type Maps } from "./lib/matched";
import { hostFromUrl, siteIsOff } from "./lib/site";
import { isVideoSite } from "./lib/ytads";
import { browserName, buildDiagnostics } from "./lib/diagnostics";
import { cleanChoice, describeChoice } from "./lib/ytchoice";
import { readYoutube, YOUTUBE_TEXT, youtubeState, type YoutubeState } from "./lib/ytstatus";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

try {
  if (localStorage.getItem("theme") === "light") document.documentElement.dataset.theme = "light";
} catch {
  /* dark default */
}

// `?url=` and `?tabId=` let e2e builds point the popup at a page; compiled out of release builds (scripts/build.mjs).
const params = new URLSearchParams(location.search);

async function currentTab(): Promise<{ id?: number; url?: string; windowId?: number; incognito?: boolean }> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = (__E2E__ ? params.get("url") : null) ?? tab?.url;
  const id = __E2E__ && params.has("tabId") ? Number(params.get("tabId")) : tab?.id;
  return { id: Number.isInteger(id) ? id : undefined, url, windowId: tab?.windowId, incognito: tab?.incognito };
}

async function loadMatched(tabId: number) {
  try {
    const { rulesMatchedInfo } = await chrome.declarativeNetRequest.getMatchedRules({ tabId });
    const matches = rulesMatchedInfo.filter((m) => !m.rule.rulesetId.startsWith("_"));
    return { matches, maps: await loadMaps([...new Set(matches.map((m) => m.rule.rulesetId))]) };
  } catch (e) {
    console.warn("Clearslip: could not read matched rules", e);
    return null;
  }
}

function renderGroups(maps: Maps, matches: chrome.declarativeNetRequest.MatchedRuleInfo[]): void {
  const { total, groups } = groupMatches(matches, maps);
  $("total").textContent = String(total);
  $("empty").hidden = total > 0;
  const ul = $("groups");
  ul.replaceChildren(
    ...groups.map((g) => {
      const li = document.createElement("li");
      const name = Object.assign(document.createElement("span"), { className: "name", textContent: g.label });
      const count = Object.assign(document.createElement("span"), { className: "count", textContent: String(g.count) });
      const list = Object.assign(document.createElement("span"), { className: "list", textContent: LISTS[g.list].name });
      li.append(name, count, list);
      return li;
    }),
  );
}

async function describeEngine(): Promise<string | undefined> {
  try {
    const choice = cleanChoice((await chrome.storage.local.get("youtube")).youtube);
    const from = (await (await fetch(chrome.runtime.getURL("ubo/SOURCES.json"))).json()) as { lists?: { date?: string } }; // a packaged file
    const strong = __STRONG__ ? `, Strong mode: ${(await chrome.storage.local.get("strong")).strong === true ? "on" : "off"}` : "";
    return describeChoice(choice, from.lists?.date) + strong;
  } catch {
    return undefined;
  }
}

// ---- Report a problem. User click only: copies a short text for the person to send to Vin. Nothing is sent or opened. ----
let youtube: YoutubeState | undefined;
function setupReport(pageUrl: string | undefined): void {
  const btn = $("report");
  const state = $("report-state");
  btn.addEventListener("click", async () => {
    const mode = ((await chrome.storage.local.get("mode").catch(() => ({}))) as { mode?: string }).mode;
    const engine = youtube && (await describeEngine());
    const text = buildDiagnostics({
      version: chrome.runtime.getManifest().version,
      mode,
      paused: $("toggle").getAttribute("aria-checked") === "true",
      browser: browserName(navigator as Parameters<typeof browserName>[0]),
      pageUrl,
      blocked: Number($("total").textContent) || 0,
      hosts: $("groups").children.length,
      youtube,
      engine,
    });
    try {
      await navigator.clipboard.writeText(text);
      state.textContent = "Copied. Paste it in a message to Vin and say what went wrong. Nothing was sent.";
    } catch {
      const box = $<HTMLTextAreaElement>("report-text");
      box.value = text;
      box.hidden = false;
      box.select();
      state.textContent = "Copy the text below and send it to Vin with what went wrong. Nothing was sent.";
    }
  });
}

// ---- YouTube status. Read from YouTube's own player when the popup opens, then every second while it stays open. ----
function watchYoutube(tabId: number, paused: () => boolean): () => void {
  let waited = 0;
  const show = async (): Promise<void> => {
    const seen = paused()
      ? undefined
      : await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: readYoutube }).then(([r]) => r?.result, () => undefined);
    waited = seen?.waiting ? waited + 1 : 0;
    youtube = seen ? youtubeState(seen, waited) : undefined;
    $("yt").hidden = youtube === undefined;
    if (!youtube) return;
    if ($("yt-text").textContent !== YOUTUBE_TEXT[youtube]) $("yt-text").textContent = YOUTUBE_TEXT[youtube]; // a status line: only speak on a change
    $("yt-pause").hidden = youtube !== "refused" && youtube !== "unplayable";
  };
  void show();
  setInterval(() => void show(), 1000);
  return () => void show();
}

async function main(): Promise<void> {
  const { id, url, windowId, incognito } = await currentTab();
  const host = hostFromUrl(url);
  setupReport(url);
  $("version").textContent = `Version ${chrome.runtime.getManifest().version}`;
  $("about").addEventListener("click", () => {
    const opts = windowId === undefined ? {} : { windowId };
    void chrome.sidePanel.open(opts as { windowId: number }).then(() => window.close(), console.error);
  });
  if (!host) {
    $("host").textContent = "This page";
    $("unsupported").hidden = false;
    return;
  }
  $("host").textContent = host;

  const toggle = $<HTMLButtonElement>("toggle");
  const error = $("error");
  const fail = (msg: string): void => {
    error.textContent = msg;
    error.hidden = false;
  };
  const showPaused = (paused: boolean): void => {
    toggle.setAttribute("aria-checked", String(paused)); // switch on = Clearslip paused here
    $("state").textContent = paused ? `Paused on ${host}` : "Clearslip is on";
    $("zap").hidden = paused || !!incognito; // nothing to hide while paused; zaps are never saved from private windows
  };
  const matched = id === undefined ? Promise.resolve(null) : loadMatched(id); // starts now, in parallel with getState
  let state: { ok?: boolean; off?: string[] } | undefined;
  try {
    state = (await chrome.runtime.sendMessage({ type: "getState" })) as typeof state;
  } catch {
    state = undefined;
  }
  if (!state?.ok) {
    fail("Clearslip could not load its settings. Close this popup and open it again.");
    return; // controls stay hidden: no unlabeled live switch
  }
  showPaused(siteIsOff(state.off ?? [], host));
  $("controls").hidden = false;
  toggle.addEventListener("click", async () => {
    const wasPaused = toggle.getAttribute("aria-checked") === "true";
    toggle.disabled = true;
    error.hidden = true;
    try {
      const res = (await chrome.runtime.sendMessage({ type: "setSiteOff", host, off: !wasPaused })) as { ok?: boolean; reason?: string } | undefined;
      if (res?.ok) {
        showPaused(!wasPaused);
        if (id !== undefined) await chrome.tabs.reload(id).catch(console.warn); // apply now
      } else {
        showPaused(wasPaused);
        fail(res?.reason === "limit" ? "Too many sites are switched off (limit 1,000). Turn Clearslip back on for one first." : "Could not change this site. Try again.");
      }
    } catch {
      showPaused(wasPaused);
      fail("Could not change this site. Try again.");
    } finally {
      toggle.disabled = false;
      toggle.focus();
    }
  });
  if (isVideoSite(host) && id !== undefined) {
    const refresh = watchYoutube(id, () => toggle.getAttribute("aria-checked") === "true");
    toggle.addEventListener("click", refresh);
  }
  $("yt-pause").addEventListener("click", () => {
    $("yt").hidden = true;
    toggle.click(); // same path as the switch: pauses this host and reloads the tab
  });
  $("zap").addEventListener("click", async () => {
    if (id === undefined) return;
    const res = (await chrome.runtime.sendMessage({ type: "startPicker", tabId: id }).catch(() => undefined)) as { ok?: boolean } | undefined;
    if (res?.ok) window.close();
    else fail("Could not start the picker on this page. Try reloading it.");
  });
  const data = await matched; // loadMatched never rejects; null = could not read
  if (data) renderGroups(data.maps, data.matches);
  else if (id !== undefined) {
    const empty = $("empty");
    empty.textContent = "Could not read what was blocked on this page.";
    empty.hidden = false;
  }
}

main().catch(() => {
  const e = $("error");
  e.textContent = "Clearslip could not start. Close this popup and open it again.";
  e.hidden = false;
});

