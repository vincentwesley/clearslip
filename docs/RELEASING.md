# Releasing a new version

A release is a merge into `main`: Cloudflare then builds the unlisted download from it (`npm run site`, see [INSTALLER.md](INSTALLER.md)), and every PC with the daily check has it within a day. So nothing is merged that hasn't passed all of this.

1. Bump the version in `static/manifest.json` and `package.json` (`npm version <x.y.z> --no-git-tag-version --ignore-scripts`) and add it to `CHANGELOG.md`. A list refresh (`npm run lists:update`, read the printed diff) is a patch version; anything else at least a minor one.
2. `npm run check`, `npm run test:e2e`, `npm run test:upgrade`, `npm run test:zip`. `npm run check` also fails when the versions differ or the ruleset budgets or file set break. On a PC that can open YouTube, also `npm run test:yt` and `npm run test:real`.
3. Code review; a security review too if messages, storage, permissions, the installer or the download changed.
4. Draft pull request with the results. Vin tries it (his checklist is in Vin Steps) and merges.

## Rules that keep updates safe
- **The version always goes up.** The updater never installs an equal or lower version.
- **No new permission or host access without the owner's explicit OK.** People agreed to the list they saw.
- **User data is a contract.** Never rename the `off` (paused sites) and `zaps` (hidden items) keys in `chrome.storage.local`. Keep their readers (`cleanOff` and `cleanZaps`) tolerant of older shapes. If a format must change, migrate it in `init()` in `src/background.ts`, which runs on every install and update through `runtime.onInstalled`.
- **Rollback:** revert the merge, bump the version above the bad one, merge. The updater only goes forward.
- **Dependabot PRs** touch dev tools only. Merge them in batches. They need no release unless the built zip changes.
