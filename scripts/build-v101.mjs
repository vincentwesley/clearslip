// Builds the Web Store release (git tag v1.0.1) into <tmp>/clearslip-upgrade/v1.0.1-dist for the upgrade e2e.
// Uses a throwaway git worktree; local only, nothing is pushed. `--if-missing` skips when already built.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const out = join(tmpdir(), "clearslip-upgrade", "v1.0.1-dist");
if (process.argv.includes("--if-missing") && existsSync(join(out, "manifest.json"))) process.exit(0);

const run = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed`);
};
const wt = mkdtempSync(join(tmpdir(), "clearslip-v101-"));
rmSync(wt, { recursive: true });
run("git", ["worktree", "add", "--detach", wt, "v1.0.1"]);
try {
  run("npm", ["ci", "--ignore-scripts"], wt);
  run("npm", ["run", "build"], wt);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, ".."), { recursive: true });
  cpSync(join(wt, "dist"), out, { recursive: true });
} finally {
  spawnSync("git", ["worktree", "remove", "--force", wt], { stdio: "inherit" });
}
console.log("built", out);
