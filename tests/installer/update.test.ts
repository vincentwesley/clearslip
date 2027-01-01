// Runs the real scripts/update.ps1 in a small stand-in copy of this repo, with a second folder playing GitHub.
// On Windows it uses Windows PowerShell 5.1, update.cmd and a real daily task; elsewhere PowerShell 7 if it is there.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const win = process.platform === "win32";
const shell = win ? "powershell.exe" : "pwsh";
const env: NodeJS.ProcessEnv = { ...process.env, GIT_CONFIG_NOSYSTEM: "1" };
// As update.cmd does: a PowerShell 7 around the tests would hand 5.1 its own module folders.
if (win) for (const k of Object.keys(env)) if (k.toLowerCase() === "psmodulepath") delete env[k];
const have = spawnSync(shell, ["-NoProfile", "-Command", "exit 0"], { timeout: 60000, env }).status === 0;
const TASK = `Clearslip update test ${process.pid}`;

let tmp: string;
let github: string; // plays the repo on GitHub
let pc: string; // the folder on Vin's PC
let n = 0;

const git = (cwd: string, ...a: string[]): string => {
  const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", ...a], { cwd, env, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${a.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};
const put = (dir: string, files: Record<string, string>): void => {
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), text);
  }
};
const manifest = (version: string) => ({ "static/manifest.json": JSON.stringify({ version, permissions: ["storage"] }) });
/** A new version on GitHub. */
const release = (version: string, more: Record<string, string> = {}): void => {
  put(github, { ...manifest(version), ...more });
  git(github, "add", "-A");
  git(github, "commit", "-qm", version);
};
const BUILD = `
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { buildId, flagsOf } from "./build-id.mjs";
import { putInPlace } from "./put-in-place.mjs";
if (existsSync("static/broken")) { console.error("the lists are broken"); process.exit(1); }
const strong = process.argv.includes("--strong");
const m = JSON.parse(readFileSync("static/manifest.json", "utf8"));
if (strong) m.permissions.push("debugger");
mkdirSync("dist-next");
writeFileSync("dist-next/manifest.json", JSON.stringify(m));
writeFileSync("dist-next/build.json", JSON.stringify({ version: m.version, build: buildId(flagsOf({ strong })) }));
putInPlace("dist-next", "dist");
`;
const run = (...args: string[]) => runWith(env, ...args);
function runWith(env: NodeJS.ProcessEnv, ...args: string[]): { code: number | null; out: string } {
  const r = spawnSync(shell, ["-NoLogo", "-NoProfile", ...(win ? ["-ExecutionPolicy", "Bypass"] : []), "-File", path.join(pc, "scripts/update.ps1"), ...args, "-TaskName", TASK, "-Yes"], { env, encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
}
const inDist = (f: string) => JSON.parse(fs.readFileSync(path.join(pc, "dist", f), "utf8")) as { version: string; permissions?: string[] };
const lastCheck = () => fs.readFileSync(path.join(pc, ".local/last-check.txt"), "utf8");

describe.skipIf(!have)("update.cmd", { timeout: 180_000 }, () => {
  beforeAll(() => {
    tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-update-"))); // not Windows' short form (RUNNER~1)
    env.GIT_CONFIG_GLOBAL = path.join(tmp, "gitconfig"); // an empty one: git on Windows can't read NUL as a file
    fs.writeFileSync(env.GIT_CONFIG_GLOBAL, "");
  });
  afterAll(() => {
    if (pc && win) run("daily-off");
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
  });
  beforeEach(() => {
    github = path.join(tmp, `github ${++n}`);
    pc = path.join(tmp, `Coding Projects ${n}`, "clearslip");
    fs.mkdirSync(github);
    for (const f of ["update.cmd", "update-strong.cmd", ".gitattributes", ".gitignore", "scripts/update.ps1", "scripts/build-id.mjs", "scripts/is-current.mjs", "scripts/put-in-place.mjs"]) {
      fs.mkdirSync(path.dirname(path.join(github, f)), { recursive: true });
      fs.copyFileSync(f, path.join(github, f));
    }
    const inputs = ["src/a.ts", "lists/a.txt", "vendor/a.txt", "scripts/compile.ts", "scripts/ubo-build.ts", "scripts/ubo-lib.ts", "scripts/ubo-lists.ts"];
    put(github, Object.fromEntries(inputs.map((f) => [f, "//\n"])));
    put(github, {
      "scripts/build.mjs": BUILD,
      "package.json": JSON.stringify({ name: "x", version: "1.0.0", scripts: { build: "node scripts/build.mjs" } }),
      "package-lock.json": JSON.stringify({ name: "x", version: "1.0.0", lockfileVersion: 3, packages: { "": { name: "x", version: "1.0.0" } } }),
    });
    git(github, "init", "-q", "-b", "main");
    release("2.5.0");
    git(tmp, "clone", "-q", github, pc);
  });

  it("builds the first time, and shows the folder to load", () => {
    const r = run();
    expect(r.out).toContain("Clearslip 2.5.0 is built.");
    expect(r.out).toContain("Load unpacked");
    expect(r.out).toContain(path.join(pc, "dist"));
    expect(r.code).toBe(0);
    expect(inDist("build.json").version).toBe("2.5.0");
  });

  it("fetches a newer version and keeps the folder Chrome loads, with Chrome's own files in it", () => {
    run();
    put(pc, { "dist/_metadata/x": "chrome", "dist/gone.js": "old" });
    const folder = fs.statSync(path.join(pc, "dist")).ino;
    release("2.5.1");
    const r = run();
    expect(r.out).toContain("Updated Clearslip from 2.5.0 to 2.5.1.");
    expect(r.out).not.toContain("Load unpacked");
    expect(inDist("manifest.json").version).toBe("2.5.1");
    expect(fs.statSync(path.join(pc, "dist")).ino).toBe(folder);
    expect(fs.readdirSync(path.join(pc, "dist")).sort()).toEqual(["_metadata", "build.json", "manifest.json"]);
    expect(git(pc, "status", "--porcelain")).toBe("");
  });

  it("says which click it takes to leave a version that can't switch by itself", () => {
    release("1.4.0");
    run();
    release("2.5.1");
    expect(run().out).toContain("Updated Clearslip from 1.4.0 to 2.5.1. One last click");
  });

  it("does nothing when there is nothing new", () => {
    run();
    const r = run();
    expect(r.out).toContain("You have the newest Clearslip (2.5.0).");
    expect(r.out).not.toContain("Building");
  });

  it("the daily check works with nobody there, and writes down how it went", () => {
    run();
    let r = run("daily");
    expect(r).toEqual({ code: 0, out: "" });
    expect(lastCheck()).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d {2}You have the newest Clearslip \(2\.5\.0\)\.$/);
    release("2.5.1");
    r = run("daily");
    expect(r).toEqual({ code: 0, out: "" });
    expect(lastCheck()).toContain("Updated Clearslip from 2.5.0 to 2.5.1.");
    expect(run().out).toContain("Last daily check: ");
  });

  it("the daily check finds the Node of the last double-click when Windows hands it an older one", () => {
    run();
    const old = path.join(tmp, "old-node");
    put(old, { "node": "#!/bin/sh\necho v22.0.0\n", "node.cmd": "@echo v22.0.0\r\n" });
    fs.chmodSync(path.join(old, "node"), 0o755);
    release("2.5.1");
    const PATH = Object.keys(env).find((k) => k.toLowerCase() === "path")!;
    runWith({ ...env, [PATH]: old + path.delimiter + env[PATH] }, "daily");
    expect(lastCheck()).toContain("Updated Clearslip from 2.5.0 to 2.5.1.");
  });

  it("a build that fails leaves the working Clearslip alone, and the next one puts it right", () => {
    run();
    release("2.5.1", { "static/broken": "x" });
    let r = run("daily");
    expect(r.code).toBe(1);
    expect(lastCheck()).toContain("The build did not finish.");
    expect(lastCheck()).toContain("the lists are broken");
    expect(inDist("build.json").version).toBe("2.5.0");
    r = run();
    expect(r.code).toBe(1);
    expect(r.out).toContain("the Clearslip you have keeps working");
    fs.rmSync(path.join(github, "static/broken"));
    release("2.5.2");
    expect(run("daily").code).toBe(0);
    expect(inDist("build.json").version).toBe("2.5.2");
  });

  it("without internet it builds what is here, and the daily check says so", () => {
    fs.renameSync(github, `${github} gone`);
    const r = run();
    expect(r.out).toContain("GitHub could not be reached, so this builds what is already here.");
    expect(r.code).toBe(0);
    expect(inDist("build.json").version).toBe("2.5.0");
    expect(run("daily").code).toBe(1);
    expect(lastCheck()).toContain("It did not work: GitHub could not be reached");
  });

  it("changes of Vin's own are never overwritten", () => {
    run();
    release("2.5.1");
    put(pc, { "static/manifest.json": JSON.stringify({ version: "9.9.9", permissions: [] }) });
    const r = run();
    expect(r.out).toContain("The newest files could not be put in place");
    expect(fs.readFileSync(path.join(pc, "static/manifest.json"), "utf8")).toContain("9.9.9");
    expect(run("daily").code).toBe(1);
  });

  it("a draft tried here goes back to main by itself once it is merged, and not before", () => {
    git(github, "switch", "-qc", "draft");
    release("2.6.0");
    git(pc, "fetch", "-q");
    git(pc, "switch", "-q", "draft");
    expect(run().out).toContain("Clearslip 2.6.0 is built.");
    expect(git(pc, "branch", "--show-current")).toBe("draft");
    git(github, "switch", "-q", "main");
    git(github, "merge", "-q", "--no-ff", "-m", "merge", "draft");
    release("2.6.1");
    const r = run();
    expect(r.out).toContain("is merged, so this folder is back on main.");
    expect(git(pc, "branch", "--show-current")).toBe("main");
    expect(inDist("build.json").version).toBe("2.6.1");
  });

  it("the daily check keeps Strong mode, and a plain update takes it out", () => {
    run("strong");
    expect(inDist("manifest.json").permissions).toContain("debugger");
    release("2.5.1");
    run("daily");
    expect(inDist("manifest.json")).toEqual({ version: "2.5.1", permissions: ["storage", "debugger"] });
    run();
    expect(inDist("manifest.json").permissions).toEqual(["storage"]);
  });

  it.runIf(win)("makes one daily task of this account, asks only once, and takes it away again", () => {
    const task = () => spawnSync(shell, ["-NoProfile", "-Command", `(Get-ScheduledTask -TaskName '${TASK}' -ErrorAction SilentlyContinue).Actions[0].Arguments`], { env, encoding: "utf8" }).stdout.trim();
    expect(run().out).toContain("Done: once a day");
    expect(task()).toContain(`-File "${path.join(pc, "scripts", "update.ps1")}" daily`);
    expect(run().out).not.toContain("Done: once a day");
    // The real thing: Windows starts it, hidden.
    release("2.5.1");
    spawnSync(shell, ["-NoProfile", "-Command", `Start-ScheduledTask -TaskName '${TASK}'; while ((Get-ScheduledTask -TaskName '${TASK}').State -ne 'Ready' -or -not (Test-Path '${path.join(pc, ".local", "last-check.txt")}')) { Start-Sleep 1 }`], { env, timeout: 120_000 });
    expect(lastCheck()).toContain("Updated Clearslip from 2.5.0 to 2.5.1.");
    expect(run("daily-off").out).toContain("The daily check is off.");
    expect(task()).toBe("");
    expect(run().out).not.toContain("Done: once a day");
  });

  it.runIf(win)("works as a double-click, also when the update replaces update.cmd itself", () => {
    const click = (file: string) => spawnSync("cmd.exe", ["/d", "/c", path.join(pc, file)], { env, encoding: "utf8", input: "n\n\n\n\n\n", timeout: 120_000 });
    expect(click("update.cmd").stdout).toContain("Clearslip 2.5.0 is built.");
    release("2.5.1", { "update.cmd": `@echo off\r\n${"echo WRONG PLACE\r\n".repeat(200)}` });
    const r = click("update.cmd");
    expect(r.stdout).toContain("Updated Clearslip from 2.5.0 to 2.5.1.");
    expect(r.stdout).not.toContain("WRONG PLACE");
  });
});
