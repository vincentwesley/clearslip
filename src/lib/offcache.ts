// In-memory copy of the paused-sites list for the service worker. Pure (no chrome.*): unit-testable.
// Loaded lazily (a restarted worker starts empty), kept current by storage.onChanged and by explicit set().
export interface OffCache {
  get(): Promise<string[]>;
  set(v: unknown): void;
  onChanged(changes: Record<string, { newValue?: unknown }>, area: string): void;
}

export function offCache(load: () => Promise<unknown>, clean: (v: unknown) => string[]): OffCache {
  let p: Promise<string[]> | undefined;
  const set = (v: unknown): void => void (p = Promise.resolve(clean(v)));
  return {
    // A failed load is not cached, so the next call retries.
    get: () =>
      (p ??= load().then(clean, (e) => {
        p = undefined;
        throw e;
      })),
    set,
    onChanged: (changes, area) => {
      if (area === "local" && changes.off) set(changes.off.newValue);
    },
  };
}
