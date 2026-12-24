import { build } from "esbuild";
import { cpSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { buildId } from "./build-id.mjs";

// Test-only popup hooks (`?url=`, `?tabId=`) exist only in e2e builds: `npm run build:e2e` or CLEARSLIP_E2E=1. Release builds compile them out.
const e2e = process.env.CLEARSLIP_E2E === "1" || process.argv.includes("--e2e");

// `--no-artwork`: a copy without the logo and character art, which are all rights reserved (NOTICE.md). Everything else is free software.
const plain = process.argv.includes("--no-artwork");

// `--strong`: with Strong mode (src/strong.ts), an experiment that needs the powerful "debugger" permission. The ordinary
// build has neither the code nor the permission, and the installer is only ever made from the ordinary build.
const strong = process.argv.includes("--strong");

const id = buildId((e2e ? "e2e" : "") + (plain ? "plain" : "") + (strong ? "strong" : ""));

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
    define: { __E2E__: String(e2e), __STRONG__: String(strong), __BUILD__: JSON.stringify(id) },
    loader: { ".woff2": "file", ".webp": "file" },
    assetNames: "assets/[name]-[hash]",
  });
  // Injected with executeScript({ files }) or registerContentScripts, so classic scripts, not modules.
  const classic = { outdir: "dist", bundle: true, format: "iife", target: "chrome121", minify: true };
  await build({ ...classic, entryPoints: ["src/picker.ts", "src/procedural.ts", "src/boxes.ts"] });
  // youtube.js runs in the page's own world, so its file address (with the extension's id) would show up in the stack of
  // every error that passes through a hook. This names it the way Chrome names code without an address.
  for (const [name, from, ask] of [["youtube", "youtube", "true"], ["youtube-once", "youtube", "false"], ["ytnet", "ytnet", "false"]]) {
    await build({ ...classic, entryPoints: { [name]: `src/${from}.ts` }, define: { __ASK__: ask }, footer: { js: "//# sourceURL=<anonymous>" } });
  }
  cpSync("static", "dist", { recursive: true }); // static/ has no rulesets/, so compile output is untouched
  if (strong) {
    const m = JSON.parse(readFileSync("dist/manifest.json", "utf8"));
    writeFileSync("dist/manifest.json", `${JSON.stringify({ ...m, name: `${m.name} (Strong mode test)`, permissions: [...m.permissions, "debugger"] }, null, 2)}\n`);
  } else {
    const page = readFileSync("dist/sidepanel.html", "utf8");
    writeFileSync("dist/sidepanel.html", page.replace(/[ \t]*<!-- strong:[^]*?<!-- \/strong -->\r?\n/g, ""));
  }
  if (plain) {
    const page = readFileSync("dist/sidepanel.html", "utf8");
    writeFileSync("dist/sidepanel.html", page.replace(/[ \t]*<!-- artwork:[^]*?<!-- \/artwork -->\r?\n/g, ""));
    rmSync("dist/creator.webp");
  }
} catch (e) {
  fail(e instanceof Error ? e.message : e);
}

for (const step of ["scripts/compile.ts", "scripts/ubo-build.ts"]) {
  const r = spawnSync(process.execPath, [step], { stdio: "inherit" });
  if (r.status !== 0) fail(step, "exited with", r.status);
}
// Last: a running Clearslip that sees a new id here takes it as "every file is in place" and reloads itself.
writeFileSync("dist/build.json", `${JSON.stringify({ version: JSON.parse(readFileSync("static/manifest.json", "utf8")).version, build: id })}\n`);
rmSync(PREV, { recursive: true, force: true });
console.log(`built dist/ (${id})`);
