// Builds the earlier versions that the update tests start from, into <tmp>/clearslip-upgrade/<name>-dist: 1.0.1 (the last one in the
// Chrome Web Store that kept its settings elsewhere), 1.4.0 (before Clearslip could switch to new files by itself) and 2.4.0.
// Uses throwaway git worktrees; nothing is pushed. What is already built is skipped.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const OLD = [["v1.0.1", "v1.0.1", "build"], ["v1.4.0", "124ae51", "build"], ["v2.4.0", "db7f582", "build:e2e"]]; // build:e2e looks at its folder more often

const run = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed`);
};
for (const [name, ref, build] of OLD) {
  const out = join(tmpdir(), "clearslip-upgrade", `${name}-dist`);
  if (existsSync(join(out, "manifest.json"))) continue;
  const wt = mkdtempSync(join(tmpdir(), "clearslip-old-"));
  rmSync(wt, { recursive: true });
  run("git", ["worktree", "add", "--detach", wt, ref]);
  try {
    run("npm", ["ci", "--ignore-scripts"], wt);
    run("npm", ["run", build], wt);
    mkdirSync(join(out, ".."), { recursive: true });
    cpSync(join(wt, "dist"), out, { recursive: true });
  } finally {
    spawnSync("git", ["worktree", "remove", "--force", wt], { stdio: "inherit" });
  }
  console.log("built", out);
}
