// Unpacks Clearslip.zip into a temp dir, checks the installer and the manifest's files are all there, then runs the smoke e2e against its extension/ folder.
import { unzipSync } from "fflate";
import { SURROGATES } from "../src/compiler/surrogates.ts";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "clearslip-zip-"));
try {
  const files = unzipSync(readFileSync("Clearslip.zip"));
  for (const [name, data] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), data);
  }
  const m = JSON.parse(new TextDecoder().decode(files["Clearslip/extension/manifest.json"]));
  const refs = new Set<string>([
    ...Object.values<string>(m.icons ?? {}),
    ...Object.values<string>(m.action?.default_icon ?? {}),
    m.action?.default_popup, m.side_panel?.default_path, m.background?.service_worker,
    ...(m.content_scripts ?? []).flatMap((c: { js?: string[] }) => c.js ?? []),
    ...m.declarative_net_request.rule_resources.map((r: { path: string }) => r.path),
  ].filter(Boolean));
  for (const f of Object.keys(SURROGATES)) refs.add(`surrogates/${f}`); // web_accessible_resources glob
  for (const f of ["ytnet", "youtube", "youtube-once", "ubo/page", "ubo/page-once", "ubo/dom", "ubo/dom-once"]) refs.add(`${f}.js`); // registered at run time
  for (const f of ["page.css", "requests.json", "LICENSE", "SOURCES.json"]) refs.add(`ubo/${f}`);
  const missing = [...refs].filter((p) => !(`Clearslip/extension/${p}` in files));
  if (missing.length) throw new Error(`zip is missing files named in manifest.json: ${missing.join(", ")}`);
  for (const f of ["Install Clearslip.cmd", "Update Clearslip.cmd", "Uninstall Clearslip.cmd", "READ ME FIRST.txt", "Guide.html", "PRIVACY.txt", "LICENSES.txt", "setup/clearslip.ps1", "setup/download.json"])
    if (!files[`Clearslip/${f}`]) throw new Error(`zip is missing ${f}`);
  console.log(`zip ok: ${Object.keys(files).length} files, ${refs.size} manifest refs present`);
  const r = spawnSync("npx", ["playwright", "test", "smoke.spec.ts"], {
    stdio: "inherit", shell: true, env: { ...process.env, CLEARSLIP_DIST: join(dir, "Clearslip/extension") },
  });
  if (r.status !== 0) throw new Error(`smoke e2e against the zip failed (${r.status})`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
