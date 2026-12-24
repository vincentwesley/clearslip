import { describe, expect, it } from "vitest";
import { buildIdOf, shouldReload } from "../../src/lib/selfupdate";
import { buildId } from "../../scripts/build-id.mjs";

const A = "0123456789ab";
const B = "ba9876543210";

describe("self-reload", () => {
  it("reads only a whole, well-formed build file", () => {
    expect(buildIdOf(`{"version":"1.5.0","build":"${A}"}\n`)).toBe(A);
    for (const t of ["", "{", `{"build":"${A}`, "null", "{}", '{"build":5}', '{"build":"short"}', `{"build":"${A}zz"}`]) expect(buildIdOf(t)).toBeUndefined();
  });
  it("reloads for another build, once", () => {
    expect(shouldReload(A, B, undefined)).toBe(true);
    expect(shouldReload(A, B, "something older")).toBe(true);
    expect(shouldReload(A, B, B)).toBe(false); // tried already: never a loop
    expect(shouldReload(A, A, undefined)).toBe(false);
    expect(shouldReload(A, undefined, undefined)).toBe(false); // file missing or half written
  });
  it("the id is stable for the same sources and differs for a test build", () => {
    expect(buildId()).toMatch(/^[0-9a-f]{12}$/);
    expect(buildId()).toBe(buildId());
    expect(buildId("e2e")).not.toBe(buildId());
  });
});
