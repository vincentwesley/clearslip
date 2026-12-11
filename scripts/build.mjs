import { build } from "esbuild";
import { cpSync, existsSync, renameSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";

// Test-only popup hooks (`?url=`, `?tabId=`) exist only in e2e builds: `npm run build:e2e` or CLEARSLIP_E2E=1. Release builds compile them out.
const e2e = process.env.CLEARSLIP_E2E === "1" || process.argv.includes("--e2e");

// dist/ is the folder Chrome loads unpacked. The last good build is kept aside while building and put back if the
// build fails, so a failed update never leaves Chrome without its extension folder.
const PREV = "dist-prev";
rmSync(PREV, { recursive: true, force: true });
if (existsSync("dist")) renameSync("dist", PREV);
function fail(...msg) {
  console.error("build failed:", ...msg);
  rmSync("dist", { recursive: true, force: true });
  if (existsSync(PREV)) {
    renameSync(PREV, "dist");
    console.error("kept the previous build in dist/");
  }
  process.exit(1);
}

try {
  await build({
    entryPoints: ["src/background.ts", "src/content.ts", "src/sidepanel.ts", "src/sidepanel.css", "src/popup.ts", "src/popup.css"],
    outdir: "dist",
    bundle: true,
    format: "esm",
    target: "chrome121",
    minify: true,
    define: { __E2E__: String(e2e) },
    loader: { ".woff2": "file", ".webp": "file" },
    assetNames: "assets/[name]-[hash]",
  });
  // Injected with executeScript({ files }) or registerContentScripts, so classic scripts, not modules.
  await build({ entryPoints: ["src/picker.ts", "src/youtube.ts", "src/procedural.ts"], outdir: "dist", bundle: true, format: "iife", target: "chrome121", minify: true });
  cpSync("static", "dist", { recursive: true }); // static/ has no rulesets/, so compile output is untouched
} catch (e) {
  fail(e instanceof Error ? e.message : e);
}

const r = spawnSync(process.execPath, ["scripts/compile.ts"], { stdio: "inherit" });
if (r.status !== 0) fail("scripts/compile.ts exited with", r.status);
rmSync(PREV, { recursive: true, force: true });
console.log("built dist/");
