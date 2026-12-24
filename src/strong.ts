// Strong mode, the part that talks to Chrome: only in a build made with --strong (which adds the "debugger" permission),
// and even there off until it is switched on in the side panel. It attaches to YouTube tabs only, and lets go when a tab
// leaves YouTube, YouTube is paused, or the switch goes off. Any error passes YouTube's answer on unchanged.
import { siteIsOff } from "./lib/site";
import { cleanHtml, cleanJson, strongHost, STRONG_PATTERNS } from "./lib/strong";

type Tab = { tabId: number };
interface Paused {
  requestId: string;
  request: { url: string };
  responseErrorReason?: string;
  responseStatusCode?: number;
  responseHeaders?: { name: string; value: string }[];
}
const MAX_BYTES = 20e6;
const fromBase64 = (s: string) => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
function toBase64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}
/** The body as it is now, so its old length and packing no longer hold. */
const keepHeader = (h: { name: string }) => !/^(?:content-length|content-encoding|transfer-encoding)$/i.test(h.name);

export function startStrong(readOff: () => Promise<string[]>, log: (where: string, e: unknown) => void) {
  const isOn = async (): Promise<boolean> => (await chrome.storage.local.get("strong")).strong === true;
  const mine = new Set<number>(); // tabs Clearslip is attached to
  const remember = () => chrome.storage.session.set({ strongTabs: [...mine] });
  const ready = chrome.storage.session.get("strongTabs").then((v) => {
    for (const id of Array.isArray(v.strongTabs) ? (v.strongTabs as unknown[]) : []) if (typeof id === "number") mine.add(id);
  });

  async function check(tabId: number, url: string | undefined): Promise<void> {
    await ready;
    const host = strongHost(url);
    const want = host !== null && (await isOn()) && !siteIsOff(await readOff(), host);
    if (want === mine.has(tabId)) return;
    if (want) {
      await chrome.debugger.attach({ tabId }, "1.3"); // fails when another extension is debugging the tab: the normal mode does the work
      mine.add(tabId);
      await chrome.debugger.sendCommand({ tabId }, "Fetch.enable", { patterns: STRONG_PATTERNS });
    } else {
      mine.delete(tabId);
      await chrome.debugger.detach({ tabId });
    }
    await remember();
  }
  const checkSafely = (tabId: number, url: string | undefined) => void check(tabId, url).catch((e) => log("strong mode", e));

  async function answer(tab: Tab, p: Paused): Promise<void> {
    const go = () => chrome.debugger.sendCommand(tab, "Fetch.continueRequest", { requestId: p.requestId });
    try {
      const type = p.responseHeaders?.find((h) => /^content-type$/i.test(h.name))?.value ?? "";
      const clean = /\bjson\b/.test(type) ? cleanJson : /\bhtml\b/.test(type) ? cleanHtml : null;
      if (p.responseErrorReason || p.responseStatusCode !== 200 || !clean) return void (await go());
      const got = (await chrome.debugger.sendCommand(tab, "Fetch.getResponseBody", { requestId: p.requestId })) as { body: string; base64Encoded: boolean };
      const body = got.body.length > MAX_BYTES ? null : clean(got.base64Encoded ? fromBase64(got.body) : got.body);
      if (body === null) return void (await go());
      await chrome.debugger.sendCommand(tab, "Fetch.fulfillRequest", {
        requestId: p.requestId,
        responseCode: 200,
        responseHeaders: p.responseHeaders?.filter(keepHeader),
        body: toBase64(body),
      });
    } catch (e) {
      log("strong mode answer", e);
      await go().catch(() => undefined); // the tab may be gone, or the answer already given
    }
  }

  chrome.debugger.onEvent.addListener((source, method, params) => {
    if (method === "Fetch.requestPaused" && source.tabId !== undefined) void answer({ tabId: source.tabId }, params as unknown as Paused);
  });
  chrome.debugger.onDetach.addListener((source, reason) => {
    if (source.tabId === undefined) return;
    mine.delete(source.tabId);
    void remember();
    // Cancel on Chrome's bar means stop, not "stop until the next page".
    if (reason === "canceled_by_user") void chrome.storage.local.set({ strong: false });
  });
  chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
    if (change.status === "loading" || change.url) checkSafely(tabId, change.url ?? tab.url);
  });
  const checkAll = async () => {
    for (const t of await chrome.tabs.query({})) if (t.id !== undefined && (strongHost(t.url) || mine.has(t.id))) checkSafely(t.id, t.url);
  };
  chrome.storage.onChanged.addListener((c, area) => {
    if (area === "local" && (c.strong || c.off)) void checkAll().catch((e) => log("strong mode", e));
  });
  void checkAll().catch((e) => log("strong mode", e));
}
