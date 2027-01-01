import { build } from "esbuild";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { buildId, flagsOf } from "./build-id.mjs";
import { putInPlace } from "./put-in-place.mjs";

// Test-only popup hooks (`?url=`, `?tabId=`) exist only in e2e builds: `npm run build:e2e` or CLEARSLIP_E2E=1. Release builds compile them out.
const e2e = process.env.CLEARSLIP_E2E === "1" || process.argv.includes("--e2e");

// `--no-artwork`: a copy without the logo and character art, which are all rights reserved (NOTICE.md). Everything else is free software.
const plain = process.argv.includes("--no-artwork");

// `--strong`: with Strong mode (src/strong.ts), an experiment that needs the powerful "debugger" permission. The ordinary
// build has neither the code nor the permission, and the installer is only ever made from the ordinary build.
const strong = process.argv.includes("--strong");

const id = buildId(flagsOf({ e2e, plain, strong }));

// dist/ is the folder Chrome loads, and the daily update builds while Chrome is open. So the build happens next to it, and only
// a finished one is copied in, file by file: dist/ is never missing, and a failed build changes nothing.
const OUT = "dist-next";
rmSync(OUT, { recursive: true, force: true });
function fail(...msg) {
  console.error("build failed:", ...msg);
  rmSync(OUT, { recursive: true, force: true });
  console.error("dist/ is as it was");
  process.exit(1);
}

try {
  await build({
    entryPoints: ["src/background.ts", "src/content.ts", "src/sidepanel.ts", "src/sidepanel.css", "src/popup.ts", "src/popup.css"],
    outdir: OUT,
    bundle: true,
    format: "esm",
    target: "chrome121",
    minify: true,
    define: { __E2E__: String(e2e), __STRONG__: String(strong), __BUILD__: JSON.stringify(id) },
    loader: { ".woff2": "file", ".webp": "file" },
    assetNames: "assets/[name]-[hash]",
  });
  // Injected with executeScript({ files }) or registerContentScripts, so classic scripts, not modules.
  const classic = { outdir: OUT, bundle: true, format: "iife", target: "chrome121", minify: true };
  await build({ ...classic, entryPoints: ["src/picker.ts", "src/procedural.ts", "src/boxes.ts"] });
  // youtube.js runs in the page's own world, so its file address (with the extension's id) would show up in the stack of
  // every error that passes through a hook. This names it the way Chrome names code without an address.
  for (const [name, from, ask] of [["youtube", "youtube", "true"], ["youtube-once", "youtube", "false"], ["ytnet", "ytnet", "false"]]) {
    await build({ ...classic, entryPoints: { [name]: `src/${from}.ts` }, define: { __ASK__: ask }, footer: { js: "//# sourceURL=<anonymous>" } });
  }
  cpSync("static", OUT, { recursive: true }); // static/ has no rulesets/, so the compile output is untouched
  if (strong) {
    const m = JSON.parse(readFileSync(`${OUT}/manifest.json`, "utf8"));
    writeFileSync(`${OUT}/manifest.json`, `${JSON.stringify({ ...m, name: `${m.name} (Strong mode test)`, permissions: [...m.permissions, "debugger"] }, null, 2)}\n`);
  } else {
    const page = readFileSync(`${OUT}/sidepanel.html`, "utf8");
    writeFileSync(`${OUT}/sidepanel.html`, page.replace(/[ \t]*<!-- strong:[^]*?<!-- \/strong -->\r?\n/g, ""));
  }
  if (plain) {
    const page = readFileSync(`${OUT}/sidepanel.html`, "utf8");
    writeFileSync(`${OUT}/sidepanel.html`, page.replace(/[ \t]*<!-- artwork:[^]*?<!-- \/artwork -->\r?\n/g, ""));
    rmSync(`${OUT}/creator.webp`);
  }
} catch (e) {
  fail(e instanceof Error ? e.message : e);
}

for (const step of ["scripts/compile.ts", "scripts/ubo-build.ts"]) {
  const r = spawnSync(process.execPath, [step], { stdio: "inherit", env: { ...process.env, CLEARSLIP_OUT: OUT } });
  if (r.status !== 0) fail(step, "exited with", r.status);
}
writeFileSync(`${OUT}/build.json`, `${JSON.stringify({ version: JSON.parse(readFileSync("static/manifest.json", "utf8")).version, build: id })}\n`);
try {
  putInPlace(OUT, "dist");
} catch (e) {
  fail("could not copy the new build into dist/:", e instanceof Error ? e.message : e);
}
console.log(`built dist/ (${id})`);
