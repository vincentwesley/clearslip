// Runs uBlock Origin's page scripts on the sites its lists name, for the service worker. Telling Chrome about all 24,000 hosts in
// advance would make every page about 12 ms slower, so a host is looked up when its page is asked for and its scripts are
// registered while the answer is still on its way. If the page was faster than that, they run a moment late instead.
import { hostFromUrl, siteIsOff } from "./lib/site";
import { filesFor, hostOfId, MAX_READY, registrationsFor, SITE_PREFIX, type SiteIndex } from "./lib/sitescripts";

interface Deps {
  index(): Promise<SiteIndex>;
  /** Paused sites, and the lists that are on. */
  state(): Promise<{ off: string[]; lists: string[] }>;
  log(where: string, err: unknown): void;
}

export function siteScripts({ index, state, log }: Deps) {
  /** Hosts with registered scripts, oldest first. Read back from Chrome when the worker restarts. */
  let ready: Promise<Set<string>> | undefined;
  const known = () =>
    (ready ??= chrome.scripting.getRegisteredContentScripts().then((all) => new Set(all.flatMap((s) => hostOfId(s.id) ?? []))));
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  };
  const drop = async (hosts: readonly string[]): Promise<void> => {
    const have = await known();
    const ids = (await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id).filter((id) => id.startsWith(SITE_PREFIX) && hosts.includes(hostOfId(id) ?? ""));
    if (ids.length) await chrome.scripting.unregisterContentScripts({ ids });
    for (const h of hosts) have.delete(h);
  };

  async function prepare(url: string, tabId: number): Promise<void> {
    const host = hostFromUrl(url);
    if (!host) return;
    const [map, { off, lists }] = await Promise.all([index(), state()]);
    const files = filesFor(map, lists, host);
    if (!files.length || siteIsOff(off, host)) return;
    // A private window's sites are never kept, not even in memory: their scripts run a moment late instead.
    if ((await chrome.tabs.get(tabId).catch(() => undefined))?.incognito !== false) return;
    await serial(async () => {
      const have = await known();
      if (have.has(host)) return;
      if (have.size >= MAX_READY) await drop([...have].slice(0, Math.ceil(MAX_READY / 3)));
      await chrome.scripting.registerContentScripts(registrationsFor(host, files));
      have.add(host);
    });
  }

  return {
    /** Call once, while the worker starts. */
    listen(): void {
      chrome.webRequest.onBeforeRequest.addListener(
        (d) => {
          if (d.tabId < 0) return;
          void prepare(d.url, d.tabId).catch((e) => log("page scripts", e));
        },
        { urls: ["<all_urls>"], types: ["main_frame", "sub_frame"] },
      );
    },
    /** A frame has started: run what it needs, unless it was registered in time. */
    async frame(target: { tabId: number; documentIds: string[] }, host: string, site: string, lists: readonly string[]): Promise<void> {
      const files = filesFor(await index(), lists, host, [site]);
      if (!files.length) return;
      const [res] = await chrome.scripting.executeScript({
        target,
        injectImmediately: true,
        func: () => {
          const g = globalThis as { clearslipRan?: boolean };
          const ran = g.clearslipRan === true;
          g.clearslipRan = true;
          return ran;
        },
      });
      if (res?.result !== false) return;
      await Promise.all(
        (["MAIN", "ISOLATED"] as const).map((world) => {
          const js = files.filter((f) => f.world === world).map((f) => f.js);
          return js.length ? chrome.scripting.executeScript({ target, world, injectImmediately: true, files: js }) : undefined;
        }),
      );
    },
    /** Forgets every registered host: a pause or a switch changed, and the next page load looks again. */
    reset: () => serial(async () => drop([...(await known())])),
  };
}
