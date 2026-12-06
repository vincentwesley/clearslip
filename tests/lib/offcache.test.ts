import { describe, expect, it, vi } from "vitest";
import { offCache } from "../../src/lib/offcache";

const clean = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);

describe("off cache", () => {
  it("loads once, lazily, and serves from memory", async () => {
    const load = vi.fn(async () => ["a.test"]);
    const c = offCache(load, clean);
    expect(load).not.toHaveBeenCalled();
    expect(await c.get()).toEqual(["a.test"]);
    expect(await c.get()).toEqual(["a.test"]);
    expect(load).toHaveBeenCalledTimes(1);
  });
  it("refreshes on local `off` changes only, tolerating junk and removal", async () => {
    const c = offCache(async () => ["a.test"], clean);
    await c.get();
    c.onChanged({ off: { newValue: ["b.test", 5] } }, "sync");
    expect(await c.get()).toEqual(["a.test"]);
    c.onChanged({ zaps: { newValue: {} } }, "local");
    expect(await c.get()).toEqual(["a.test"]);
    c.onChanged({ off: { newValue: ["b.test", 5] } }, "local");
    expect(await c.get()).toEqual(["b.test"]);
    c.onChanged({ off: {} }, "local");
    expect(await c.get()).toEqual([]);
  });
  it("set() wins over a stale load and a failed load is retried", async () => {
    let fail = true;
    const c = offCache(async () => {
      if (fail) throw new Error("boom");
      return ["x.test"];
    }, clean);
    await expect(c.get()).rejects.toThrow("boom");
    fail = false;
    expect(await c.get()).toEqual(["x.test"]);
    c.set(["y.test"]);
    expect(await c.get()).toEqual(["y.test"]);
  });
});
