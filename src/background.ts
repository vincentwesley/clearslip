// Service worker. Local-only: reads its own packaged files and chrome.storage, makes no network calls.
import { COOKIE_RULESET, DETAIL_IDS, RULESET_IDS, type Report } from "./compiler/types.ts";
import { toCss, type Specific } from "./compiler/cosmetic.ts";
import { planCosmetic } from "./lib/cosmetic";
import { planProcedural } from "./lib/procedural";
import type { PRule, Procedural } from "./compiler/procedural.ts";
import { offCache } from "./lib/offcache";
import { issueToken, PICKER_TOKEN_KEY, tokenValid, type Tokens } from "./lib/pickertoken";
import { pickMode, type Mode } from "./lib/mode";
import { beginPage, blockingRule, commitsPage, pendingFromJson, pendingToJson, recordBlock, restorePage, saveReceipts, setPending, type Quiet, type Receipts } from "./lib/receipt";
import { buildIdOf, shouldReload } from "./lib/selfupdate";
import { cleanOff, exportText, mergeSettings, readSettings } from "./lib/settings";
import { hostFromUrl, isValidHost, siteIsOff, siteRules, withSite } from "./lib/site";
import { cleanExtras, siteLists, type Extras } from "./lib/extras";
import type { SiteIndex } from "./lib/sitescripts";
import { siteScripts } from "./sitescripts";
import { startStrong } from "./strong";
import { clutterScripts, CLUTTER_SCRIPT_ID, VIDEO_SCRIPT_IDS, videoAdScripts, isVideoSite } from "./lib/ytads";
import { cleanChoice, type YoutubeChoice } from "./lib/ytchoice";
import { addZap, cleanZaps, narrowZaps, removeZap, validSelector, zapCss, zapsFor, type Zaps } from "./lib/zaps";

const DETAIL: string[] = [...DETAIL_IDS];

// Paused sites and hidden things say something about the person, so only this extension's own pages may read them, not the small
// part of Clearslip that runs inside every web page.
void chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).catch(console.error);

async function ruleCounts(): Promise<Record<string, number>> {
  try {
    // Packaged extension file, not a network request.
    const report = (await (await fetch(chrome.runtime.getURL("rulesets/report.json"))).json()) as Report;
    return Object.fromEntries(RULESET_IDS.map((id) => [id, Number(report?.rulesets?.[id]?.rules) || 0]));
  } catch {
    return {};
  }
}

const plan = (mode: Mode) =>
  mode === "detail"
    ? { enableRulesetIds: DETAIL, disableRulesetIds: ["compact"] }
    : { enableRulesetIds: ["compact"], disableRulesetIds: DETAIL };
const apply = (mode: Mode) => chrome.declarativeNetRequest.updateEnabledRulesets(plan(mode));

async function chooseMode(): Promise<Mode> {
  const [counts, enabled, free] = await Promise.all([
    ruleCounts(),
    chrome.declarativeNetRequest.getEnabledRulesets(),
    chrome.declarativeNetRequest.getAvailableStaticRuleCount(),
  ]);
  let mode = pickMode(counts, enabled, free);
  const { enableRulesetIds: wanted, disableRulesetIds: unwanted } = plan(mode);
  if (wanted.some((id) => !enabled.includes(id)) || unwanted.some((id) => enabled.includes(id))) {
    try {
      await apply(mode);
    } catch (e) {
      console.warn("Clearslip: could not switch rulesets, using compact", e);
      mode = "compact";
      await apply(mode).catch(console.error);
    }
  }
  return mode;
}

// Failures we deliberately carry on from: debug console only (no network, no storage).
const logDebug = (where: string, err: unknown): void => console.debug(`Clearslip: ${where}`, err);

// Paused sites, cached for the worker's lifetime (lazy: a restart reloads it) and kept current by storage.onChanged.
const offs = offCache(async () => (await chrome.storage.local.get("off")).off, cleanOff);
const readOff = offs.get;
chrome.storage.onChanged.addListener(offs.onChanged);
async function persistOff(off: string[]): Promise<void> {
  await chrome.storage.local.set({ off });
  offs.set(off); // don't wait for onChanged
}
const readZaps = async (): Promise<Zaps> => cleanZaps((await chrome.storage.local.get("zaps")).zaps);

// Replace all dynamic rules with those for `off` in one atomic call: idempotent, no drift.
async function reconcile(off: string[]): Promise<void> {
  const want = siteRules(off);
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const key = (rs: { id: number; condition: chrome.declarativeNetRequest.RuleCondition }[]) =>
    JSON.stringify(rs.map((r) => [r.id, r.condition.requestDomains, r.condition.initiatorDomains]).sort((a, b) => Number(a[0]) - Number(b[0])));
  const wanted = want as chrome.declarativeNetRequest.Rule[];
  if (key(existing) === key(wanted)) return;
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((r) => r.id),
    addRules: wanted,
  });
}
const readChoice = async (): Promise<YoutubeChoice> => cleanChoice((await chrome.storage.local.get("youtube")).youtube);
// Keep the chosen YouTube engine registered everywhere except the YouTube hosts the user switched off.
async function syncVideoAds(off: string[], choice?: YoutubeChoice): Promise<void> {
  const yt = choice ?? (await readChoice());
  const want = videoAdScripts(off, yt);
  const have = (await chrome.scripting.getRegisteredContentScripts({ ids: [...VIDEO_SCRIPT_IDS] })).map((s) => s.id);
  const gone = have.filter((id) => !want.some((w) => w.id === id));
  if (gone.length) await chrome.scripting.unregisterContentScripts({ ids: gone }); // first, so two engines never run in one page
  const [old, fresh] = [want.filter((w) => have.includes(w.id)), want.filter((w) => !have.includes(w.id))];
  if (old.length) await chrome.scripting.updateContentScripts(old.map((w) => ({ excludeMatches: [], ...w })));
  if (fresh.length) await chrome.scripting.registerContentScripts(fresh);
  await syncVideoRequests(yt.engine === "ubo");
}
// uBlock Origin's few request rules for YouTube, as session rules (Chrome drops them when it closes; init puts them back).
// A paused site's own rule outranks them, like every other block.
async function syncVideoRequests(on: boolean): Promise<void> {
  const have = await chrome.declarativeNetRequest.getSessionRules();
  const want = on ? await loadVideoRequests() : [];
  if (!have.length && !want.length) return;
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: have.map((r) => r.id), addRules: want });
}

// The optional parts (src/lib/extras.ts), kept for the worker's lifetime because every frame asks.
let extrasNow: Promise<Extras> | undefined;
const readExtras = (): Promise<Extras> => (extrasNow ??= chrome.storage.local.get("extras").then((s) => cleanExtras(s.extras)));
async function syncExtras(off: string[], x: Extras): Promise<void> {
  const enabled = await chrome.declarativeNetRequest.getEnabledRulesets();
  if (enabled.includes(COOKIE_RULESET) !== x.cookies)
    await chrome.declarativeNetRequest.updateEnabledRulesets(x.cookies ? { enableRulesetIds: [COOKIE_RULESET] } : { disableRulesetIds: [COOKIE_RULESET] });
  const have = (await chrome.scripting.getRegisteredContentScripts({ ids: [CLUTTER_SCRIPT_ID] })).length > 0;
  if (have) await chrome.scripting.unregisterContentScripts({ ids: [CLUTTER_SCRIPT_ID] });
  if (x.clutter) await chrome.scripting.registerContentScripts(clutterScripts(off));
}
const sites = siteScripts({
  index: () => loadSites(),
  state: async () => ({ off: await readOff(), lists: siteLists(await readExtras()) }),
  log: (where, e) => logDebug(where, e),
});
sites.listen();

const all = async (steps: Promise<unknown>[]): Promise<void> => {
  const failed = (await Promise.allSettled(steps)).find((s) => s.status === "rejected");
  if (failed) throw (failed as PromiseRejectedResult).reason;
};

/** Moves from the paused sites `cur` to `next`, or throws with `cur` still in force. */
async function applyOff(cur: string[], next: string[]): Promise<void> {
  const applyAll = async (off: string[]) => all([reconcile(off), syncVideoAds(off), syncExtras(off, await readExtras()), sites.reset()]);
  try {
    await applyAll(next); // effects first: `off` is persisted only once every one of them took
    await persistOff(next);
  } catch (e) {
    await applyAll(cur).catch((e2) => logDebug("restore after a failed change", e2)); // best effort back to the stored state
    throw e;
  }
}

let queue: Promise<unknown> = Promise.resolve();
const serial = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
};

// Picker tokens (session storage: the worker may sleep while the picker is open).
const readTokens = async (): Promise<Tokens> => ((await chrome.storage.session.get("picker")).picker ?? {}) as Tokens;

async function init(): Promise<void> {
  await chrome.declarativeNetRequest.setExtensionActionOptions({ displayActionCountAsBadgeText: true });
  const off = await readOff();
  // Independent steps: a ruleset failure must not leave YouTube unregistered or the site rules stale.
  const steps = await Promise.allSettled([
    syncVideoAds(off),
    chooseMode().then((mode) => chrome.storage.local.set({ mode })),
    reconcile(off),
    readExtras().then((x) => syncExtras(off, x)),
  ]);
  await persistOff(off);
  const failed = steps.find((s) => s.status === "rejected");
  if (failed) throw (failed as PromiseRejectedResult).reason;
}

chrome.runtime.onInstalled.addListener(() => void serial(init).catch(console.error));
chrome.runtime.onStartup.addListener(() => void serial(init).catch(console.error));
// Every worker start: cheap check that the dynamic rules match storage (reconcile is a no-op when they do).
void serial(async () => {
  const off = await readOff();
  await reconcile(off);
}).catch(console.error);

// Newer files in this folder (the updater put them there): switch over to them. Waits while the popup is open, tries each
// build once, and touches no saved data. Looked at on every worker start, and at most every few minutes while it stays awake.
const LOOK_EVERY = __E2E__ ? 500 : 5 * 60_000;
let lookedAt = 0;
async function switchToNewerBuild(): Promise<void> {
  if (Date.now() - lookedAt < LOOK_EVERY) return;
  lookedAt = Date.now();
  // This extension's own file on this PC, not a network request.
  const onDisk = await fetch(chrome.runtime.getURL("build.json"), { cache: "no-store" }).then((r) => r.text()).then(buildIdOf, () => undefined);
  if (!shouldReload(__BUILD__, onDisk, (await chrome.storage.local.get("reloadedFor")).reloadedFor)) return;
  if ((await chrome.runtime.getContexts({ contextTypes: ["POPUP" as chrome.runtime.ContextType] })).length) return;
  await writeNow();
  await serial(() => chrome.storage.local.set({ reloadedFor: onDisk })); // after any change still being saved
  chrome.runtime.reload();
}
const lookForNewerBuild = (): void => void switchToNewerBuild().catch((e) => logDebug("newer build", e));

// Packaged files, read lazily (the worker may have slept) and cached for its lifetime.
const once = <T>(name: string) => {
  let p: Promise<T> | undefined;
  return () =>
    (p ??= fetch(chrome.runtime.getURL(`${name}.json`)).then(
      (r) => r.json() as Promise<T>,
      (e) => {
        p = undefined;
        throw e;
      },
    ));
};
const loadVideoRequests = once<chrome.declarativeNetRequest.Rule[]>("ubo/requests");
const loadSites = once<SiteIndex>("ubo/sites");
/** A set of hiding rules: the main lists, or the cookie notices. */
const hidingRules = (name: "cosmetic" | "cookies") => {
  const generic = once<string[]>(`rulesets/${name}-generic`); // only needed when a frame has generic exceptions
  const minus = new Map<string, Promise<string>>(); // generic exceptions (joined) -> CSS of generic minus them
  return {
    file: `rulesets/${name}-generic.css`,
    specific: once<Specific>(`rulesets/${name}-specific`),
    procedural: once<Procedural>(`rulesets/${name}-procedural`),
    genericMinus(off: readonly string[]): Promise<string> {
      const key = off.join("\n");
      let css = minus.get(key);
      if (!css) {
        const skip = new Set(off);
        css = generic().then((g) => toCss(g.filter((s) => !skip.has(s))));
        minus.set(key, css);
        css.catch(() => minus.delete(key));
      }
      return css;
    },
  };
};
const mainHiding = hidingRules("cosmetic");
const cookieHiding = hidingRules("cookies");

/** The very document that asked, not the frame: by the time a script or a style gets there, the frame may show another page. */
type Frame = { tabId: number; documentIds: string[] };

// A saved zap that now matches many elements (the page changed) would hide too much: once the DOM is ready, count the
// matches (read-only) and swap the sheet for one without the broad selectors. They stay stored.
async function skipBroadZaps(target: Frame, sels: string[], css: string): Promise<void> {
  const [res] = await chrome.scripting.executeScript({
    target,
    args: [sels],
    func: (list: string[]) =>
      new Promise<number[]>((done) => {
        const count = () => done(list.map((s) => { try { return document.querySelectorAll(s).length; } catch { return 0; } }));
        if (document.readyState === "loading") addEventListener("DOMContentLoaded", count, { once: true });
        else count();
      }),
  });
  const keep = narrowZaps(sels, (res?.result as number[] | undefined) ?? []);
  if (keep.length === sels.length) return;
  await chrome.scripting.removeCSS({ target, origin: "USER", css });
  if (keep.length) await chrome.scripting.insertCSS({ target, origin: "USER", css: toCss(keep) });
}

// Procedural rules (text matching): inject the isolated-world matcher, then hand it this frame's rules. Same world, so the global persists between calls.
async function runProcedural(target: Frame, rules: PRule[]): Promise<void> {
  await chrome.scripting.executeScript({ target, files: ["procedural.js"] });
  await chrome.scripting.executeScript({
    target,
    args: [rules],
    func: (r: PRule[]) => (globalThis as { clearslipProcedural?: (x: PRule[]) => void }).clearslipProcedural?.(r),
  });
}

/** Once the page has settled: close the boxes ads left behind, and let text use the room of a column the person hid (src/boxes.ts). */
async function tidyBoxes(target: Frame | { tabId: number }, zaps: string[], auto: boolean): Promise<void> {
  await chrome.scripting.executeScript({ target, files: ["boxes.js"] }); // waits for the document to be ready
  await chrome.scripting.executeScript({ target, args: [zaps, auto], func: (z: string[], a: boolean) => (globalThis as { clearslipBoxes?: (z: string[], a: boolean) => void }).clearslipBoxes?.(z, a) });
}

/** Boxes for the page in front of the person: not for frames, and not for a page Chrome only loads ahead. */
async function boxesFor(target: Frame, site: string): Promise<void> {
  const [off, zaps, extras] = await Promise.all([readOff(), readZaps(), readExtras()]);
  if (isVideoSite(site) || siteIsOff(off, site) || !(extras.boxes || zapsFor(zaps, site).length)) return;
  await tidyBoxes(target, zapsFor(zaps, site), extras.boxes && !siteIsOff((await mainHiding.specific()).noCosmetic, site));
}

async function injectCosmetic(sender: chrome.runtime.MessageSender, page: unknown): Promise<void> {
  const tabId = sender.tab?.id;
  // While a page loads ahead of a click, its tab still shows the page before it: then only the page itself knows its site.
  const site = hostFromUrl(sender.documentLifecycle === "prerender" ? page : sender.tab?.url);
  if (tabId === undefined || !sender.documentId || !site) return;
  const frame = hostFromUrl(sender.url) ?? site; // about:blank / srcdoc frames inherit the site
  const [off, zaps, extras] = await Promise.all([readOff(), readZaps(), readExtras()]);
  if (siteIsOff(off, site)) return;
  const target = { tabId, documentIds: [sender.documentId] };
  const insert = (o: { files: string[] } | { css: string }) => chrome.scripting.insertCSS({ target, origin: "USER", ...o });
  const calls: Promise<unknown>[] = [sites.frame(target, frame, site, siteLists(extras)).catch((e) => logDebug("page scripts", e))]; // first: every moment counts
  const mine = zapCss(zaps, site); // the user's own rules apply even where a list says noCosmetic
  if (mine) calls.push(insert({ css: mine }).then(() => skipBroadZaps(target, zapsFor(zaps, site), mine)).catch((e) => logDebug("zap sheet", e)));
  const on = extras.cookies ? [mainHiding, cookieHiding] : [mainHiding];
  const text: PRule[][] = await Promise.all(on.map(async (lists) => {
    const [specific, proc] = await Promise.all([lists.specific(), lists.procedural()]);
    const plan = planCosmetic(site, frame, specific);
    if (plan?.file) calls.push(insert({ files: [lists.file] }));
    else if (plan?.genericOff.length) calls.push(lists.genericMinus(plan.genericOff).then((css) => insert({ css })));
    if (plan?.css) calls.push(insert({ css: plan.css }));
    return planProcedural(site, frame, proc, specific.noCosmetic);
  }));
  const rules = text.flat();
  if (rules.length) calls.push(runProcedural(target, rules).catch((e) => logDebug("procedural", e)));
  if (sender.frameId === 0) calls.push(boxesFor(target, site).catch((e) => logDebug("boxes", e)));
  await Promise.all(calls);
}

// Privacy receipt: blocked requests per tab, in memory-only session storage. Observed locally, never sent anywhere.
// A committed navigation resets the tab (webRequest + tabs.onUpdated, no extra permission); other extensions' blocks look the same and are counted too.
let receipts: Promise<Receipts> | undefined;
const loadReceipts = () => (receipts ??= chrome.storage.session.get("receipts").then((s) => (s.receipts ?? {}) as Receipts));
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let dirty: Receipts | undefined;
const writeNow = (): Promise<void> => {
  clearTimeout(flushTimer);
  const r = dirty;
  dirty = undefined;
  return r ? saveReceipts((v) => chrome.storage.session.set(v), r).catch(console.warn) : Promise.resolve();
};
const flush = (r: Receipts): void => {
  dirty = r;
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => void writeNow(), 150);
};
chrome.runtime.onSuspend?.addListener(() => void writeNow()); // don't lose the last write when the worker is stopped
let recQueue: Promise<unknown> = Promise.resolve();
const record = (fn: (r: Receipts) => Promise<void>): void => {
  recQueue = recQueue.then(async () => {
    const r = await loadReceipts();
    await fn(r);
    flush(r);
  }).catch((e) => logDebug("receipt update", e));
};

// A main-frame request alone is not a new page (204s, downloads and prerenders never show), so it only marks the
// tab as pending; the receipt resets when tabs.onUpdated reports that URL loading. See docs/COMPILER-SPEC.md "Receipt reset".
// Kept in session storage too, so a same-host navigation that wakes a restarted worker still resets the receipt.
let pending = new Map<number, string>();
const pendingLoaded = chrome.storage.session.get("pending").then(
  (s) => void (pending = pendingFromJson(s.pending)),
  (e) => logDebug("load pending", e),
);
const savePending = (): Promise<void> => chrome.storage.session.set({ pending: pendingToJson(pending) }).catch((e) => logDebug("save pending", e));
chrome.webRequest.onBeforeRequest.addListener(
  (d) => {
    if (d.tabId < 0 || d.documentLifecycle !== "active" || d.frameType !== "outermost_frame") return;
    void pendingLoaded.then(() => {
      setPending(pending, d.tabId, d.url);
      return savePending();
    });
  },
  { urls: ["<all_urls>"], types: ["main_frame"] },
);
// A fast page asks for its first files a moment before Chrome says that the page is there. What is blocked between the answer to a
// page's own request and that moment belongs to the new page, so it waits here.
const early = new Map<number, Blocked[]>();
const takeEarly = (tabId: number): Blocked[] => {
  const list = early.get(tabId) ?? [];
  early.delete(tabId);
  return list;
};
chrome.webRequest.onResponseStarted.addListener(
  (d) => {
    if (d.tabId < 0 || d.documentLifecycle !== "active" || d.frameType !== "outermost_frame" || early.has(d.tabId)) return;
    early.set(d.tabId, []);
    setTimeout(() => takeEarly(d.tabId).forEach(count), 3000); // no page came of it, such as a download: they were the old page's
  },
  { urls: ["<all_urls>"], types: ["main_frame"] },
);
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  lookForNewerBuild();
  const url = tab.url;
  if (change.status !== "loading" || !url) return;
  const waiting = takeEarly(tabId);
  record(async (r) => {
    await pendingLoaded;
    const had = pending.has(tabId);
    const commits = commitsPage(pending, r[tabId], tabId, url);
    if (had && !pending.has(tabId)) await savePending();
    if (!commits) return;
    const site = hostFromUrl(url);
    if (!site) return void delete r[tabId];
    beginPage(r, tabId, site, Date.now(), tab.incognito);
  });
  waiting.forEach(count);
});
// Chrome names the exact rule it applied to each request, though only to an extension loaded from a folder, which is the only way
// Clearslip is installed.
let quiet: Promise<Quiet> | undefined;
const readQuiet = (): Promise<Quiet> => (quiet ??= fetch(chrome.runtime.getURL("rulesets/quiet.json")).then((x) => x.json() as Promise<Quiet>));
type Blocked = chrome.declarativeNetRequest.MatchedRuleInfoDebug;
function count({ request: d, rule: matched }: Blocked): void {
  record(async (r) => {
    const rule = blockingRule(matched, await readQuiet());
    if (!rule) return;
    if (!r[d.tabId]) {
      // Worker woke mid-page: adopt the tab's current page.
      const tab = await chrome.tabs.get(d.tabId).catch(() => undefined);
      const site = hostFromUrl(tab?.url);
      if (!tab || !site) return;
      beginPage(r, d.tabId, site, Date.now(), tab.incognito);
    }
    recordBlock(r, d.tabId, { url: d.url, type: d.type, rule }, Date.now(), siteIsOff(await readOff(), r[d.tabId].site));
  });
}
/** What was blocked on a page Chrome loads ahead of a click, until the person opens it. In this worker's memory only. */
const ahead = new Map<number, Blocked[]>();
function shown(tabId: number, site: string, incognito: boolean): void {
  record(async (r) => beginPage(r, tabId, site, Date.now(), incognito));
  ahead.get(tabId)?.forEach(count);
  ahead.delete(tabId);
}
chrome.declarativeNetRequest.onRuleMatchedDebug?.addListener((m) => {
  if (m.request.tabId < 0 || m.request.type === "main_frame") return;
  if (m.request.documentLifecycle === "prerender") {
    const list = ahead.get(m.request.tabId) ?? [];
    if (list.length < 500) ahead.set(m.request.tabId, [...list, m]);
    return;
  }
  const held = early.get(m.request.tabId);
  if (held) held.push(m);
  else count(m);
});
chrome.tabs.onRemoved.addListener((tabId) => {
  ahead.delete(tabId);
  void pendingLoaded.then(() => {
    if (pending.delete(tabId)) return savePending();
  });
  void serial(async () => {
    const t = await readTokens();
    if (delete t[tabId]) await chrome.storage.session.set({ picker: t });
  }).catch((e) => logDebug("picker token cleanup", e));
  record(async (r) => void delete r[tabId]);
});

chrome.runtime.onMessage.addListener((msg: unknown, sender, sendResponse) => {
  // The content script: trust only `sender`, never the message body.
  if ((msg as { type?: unknown } | null)?.type === "cosmetic") {
    if (sender.tab && sender.id === chrome.runtime.id) void injectCosmetic(sender, (msg as { page?: unknown }).page).catch((e) => logDebug("cosmetic", e));
    return false;
  }
  // A page that was loaded ahead is now the one in front.
  if ((msg as { type?: unknown } | null)?.type === "shown") {
    const tabId = sender.tab?.id;
    const site = hostFromUrl(sender.url);
    if (tabId === undefined || sender.frameId !== 0 || sender.id !== chrome.runtime.id || !site || !sender.documentId) return false;
    shown(tabId, site, sender.tab?.incognito === true);
    void boxesFor({ tabId, documentIds: [sender.documentId] }, site).catch((e) => logDebug("boxes", e));
    return false;
  }
  // bfcache restore: top frame only, and the claimed URL must be on the tab's own site.
  if ((msg as { type?: unknown } | null)?.type === "bfcacheRestore") {
    const tab = sender.tab;
    const url = (msg as { url?: unknown }).url;
    const site = typeof url === "string" ? hostFromUrl(url) : null;
    if (tab?.id === undefined || sender.frameId !== 0 || sender.id !== chrome.runtime.id || !site || site !== hostFromUrl(tab.url)) return false;
    const tabId = tab.id;
    record(async (r) => restorePage(r, tabId, site, Date.now(), tab.incognito));
    return false;
  }
  // The element picker (injected on an explicit click): top frame of a tab only, selector re-validated here.
  if ((msg as { type?: unknown } | null)?.type === "zap") {
    const tab = sender.tab;
    if (!tab?.id || sender.frameId !== 0 || sender.id !== chrome.runtime.id) return false;
    if (tab.incognito) {
      sendResponse({ ok: false, reason: "incognito" }); // never write a private-window hostname to disk
      return false;
    }
    const tabId = tab.id;
    const site = hostFromUrl(tab.url);
    const selector = (msg as { selector?: unknown }).selector;
    if (!site || !validSelector(selector)) {
      sendResponse({ ok: false, reason: "invalid" });
      return false;
    }
    const token = (msg as { token?: unknown }).token;
    void serial(async () => {
      const tokens = await readTokens();
      if (!tokenValid(tokens, tabId, token)) return sendResponse({ ok: false, reason: "invalid" }); // not started by the popup
      if (siteIsOff(await readOff(), site)) return sendResponse({ ok: false, reason: "unsupported" });
      const r = addZap(await readZaps(), site, selector);
      if (!r.ok) return sendResponse({ ok: false, reason: r.reason });
      await chrome.storage.local.set({ zaps: r.zaps });
      delete tokens[tabId]; // one-shot: the picker closes after a saved zap
      await chrome.storage.session.set({ picker: tokens }).catch((e) => logDebug("clear picker token", e));
      // Saved: a failed injection (tab gone, navigated) must not report failure; the rule applies on next load.
      await chrome.scripting.insertCSS({ target: { tabId, allFrames: true }, origin: "USER", css: zapCss(r.zaps, site) }).catch((e) => logDebug("zap inject", e));
      const extras = await readExtras();
      void tidyBoxes({ tabId }, zapsFor(r.zaps, site), extras.boxes).catch((e) => logDebug("boxes", e));
      sendResponse({ ok: true });
    }).catch(() => sendResponse({ ok: false, reason: "error" }));
    return true;
  }
  // Only this extension's own pages (popup, side panel).
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(""))) return false;
  const m = msg as { type?: unknown; host?: unknown; off?: unknown; tabId?: unknown; selector?: unknown } | null;
  if (m?.type === "startPicker" && Number.isInteger(m.tabId)) {
    const tabId = m.tabId as number;
    void (async () => {
      const tab = await chrome.tabs.get(tabId);
      const site = hostFromUrl(tab.url);
      if (!site || siteIsOff(await readOff(), site)) return sendResponse({ ok: false, reason: "unsupported" });
      const token = crypto.randomUUID();
      await serial(async () => {
        const tokens = await readTokens();
        issueToken(tokens, tabId, token);
        await chrome.storage.session.set({ picker: tokens });
      });
      // Same isolated world as picker.js; the page cannot read it. A picker that is already open picks up the new token.
      await chrome.scripting.executeScript({ target: { tabId }, args: [PICKER_TOKEN_KEY, token], func: (k: string, t: string) => void ((globalThis as Record<string, unknown>)[k] = t) });
      await chrome.scripting.executeScript({ target: { tabId }, files: ["picker.js"] }); // top frame only
      sendResponse({ ok: true });
    })().catch(() => sendResponse({ ok: false, reason: "error" }));
    return true;
  }
  if (m?.type === "getZaps" && isValidHost(m.host)) {
    const host = m.host;
    void readZaps().then((z) => sendResponse({ ok: true, selectors: zapsFor(z, host) }), () => sendResponse({ ok: false }));
    return true;
  }
  if ((m?.type === "removeZap" || m?.type === "clearZaps") && isValidHost(m.host) && (m.type === "clearZaps" || validSelector(m.selector))) {
    const { host, selector } = m as { host: string; selector?: string };
    void serial(async () => {
      const z = removeZap(await readZaps(), host, m.type === "clearZaps" ? undefined : selector);
      await chrome.storage.local.set({ zaps: z });
      sendResponse({ ok: true });
    }).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (m?.type === "getState") {
    void (async () => {
      const { mode, off } = await chrome.storage.local.get(["mode", "off"]);
      sendResponse({ ok: true, mode: mode === "detail" ? "detail" : "compact", off: cleanOff(off) });
    })().catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (m?.type === "getYoutube") {
    void readChoice().then((choice) => sendResponse({ ok: true, choice }), () => sendResponse({ ok: false }));
    return true;
  }
  if (m?.type === "setYoutube") {
    const next = cleanChoice((m as { choice?: unknown }).choice);
    void serial(async () => {
      const [off, cur] = [await readOff(), await readChoice()];
      try {
        await syncVideoAds(off, next); // in force first, saved only once it took
        await chrome.storage.local.set({ youtube: next });
      } catch (e) {
        await syncVideoAds(off, cur).catch((e2) => logDebug("restore the YouTube choice", e2));
        throw e;
      }
      sendResponse({ ok: true, choice: next });
    }).catch((e) => {
      logDebug("setYoutube", e);
      sendResponse({ ok: false });
    });
    return true;
  }
  if (m?.type === "getExtras") {
    void readExtras().then((extras) => sendResponse({ ok: true, extras }), () => sendResponse({ ok: false }));
    return true;
  }
  if (m?.type === "setExtras") {
    const next = cleanExtras((m as { extras?: unknown }).extras);
    void serial(async () => {
      const [off, cur] = [await readOff(), await readExtras()];
      try {
        await syncExtras(off, next); // in force first, saved only once it took
        await chrome.storage.local.set({ extras: next });
        extrasNow = Promise.resolve(next);
        await sites.reset();
      } catch (e) {
        await syncExtras(off, cur).catch((e2) => logDebug("restore the optional parts", e2));
        throw e;
      }
      sendResponse({ ok: true, extras: next });
    }).catch((e) => {
      logDebug("setExtras", e);
      sendResponse({ ok: false });
    });
    return true;
  }
  if (m?.type === "exportSettings") {
    void Promise.all([readOff(), readZaps()]).then(
      ([off, zaps]) => sendResponse({ ok: true, text: exportText({ off, zaps }), sites: off.length, rules: Object.values(zaps).flat().length }),
      () => sendResponse({ ok: false }),
    );
    return true;
  }
  if (m?.type === "importSettings") {
    const read = readSettings((m as { text?: unknown }).text);
    if (!read.ok) {
      sendResponse(read);
      return false;
    }
    void serial(async () => {
      const cur = { off: await readOff(), zaps: await readZaps() };
      const next = mergeSettings(cur, read.settings);
      await applyOff(cur.off, next.off);
      await chrome.storage.local.set({ zaps: next.zaps });
      sendResponse({ ok: true, sites: next.addedSites, rules: next.addedRules, skipped: next.skipped });
    }).catch((e) => {
      logDebug("importSettings", e);
      sendResponse({ ok: false, reason: "error" });
    });
    return true;
  }
  if (m?.type === "setSiteOff" && isValidHost(m.host) && typeof m.off === "boolean") {
    const { host, off: isOff } = m;
    void serial(async () => {
      const cur = await readOff();
      const r = withSite(cur, host, isOff);
      if (r.limit) return sendResponse({ ok: false, reason: "limit" });
      await applyOff(cur, r.off);
      sendResponse({ ok: true, off: r.off });
    }).catch((e) => {
      logDebug("setSiteOff", e);
      sendResponse({ ok: false });
    });
    return true;
  }
  return false;
});

if (__STRONG__) startStrong(readOff, logDebug);
lookForNewerBuild(); // last, so everything it uses is set up
