// Noticing that the files on disk are a newer build than the one Chrome is running. No chrome.* here so it is unit-testable.
//
// Chrome never updates an unpacked extension, and keeps running the old worker (even across a restart) when the files
// in its folder change. The updater (installer/) writes `build.json` last, so once its id differs from the id compiled
// into the running worker, every new file is in place and one `chrome.runtime.reload()` switches over.

/** The build id in the text of `build.json`, or undefined for anything else (missing, half written, edited). */
export function buildIdOf(text: string): string | undefined {
  try {
    const id = (JSON.parse(text) as { build?: unknown } | null)?.build;
    return typeof id === "string" && /^[0-9a-f]{12}$/.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

/** Reload only for another build, and only once for each: a reload that did not take must never become a loop. */
export const shouldReload = (running: string, onDisk: string | undefined, lastTried: unknown): onDisk is string =>
  onDisk !== undefined && onDisk !== running && onDisk !== lastTried;
