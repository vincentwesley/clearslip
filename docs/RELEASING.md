# Releasing a new version

A release is a merge into `main`: Vin's PC builds it from there within a day, or at once when he double-clicks `update.cmd`. So nothing is merged that hasn't passed all of this.

## New rules only
`.github/workflows/newest-rules.yml` does this by itself: every six hours it compares uBlock Origin's YouTube rules with the ones on `main` (and with the ones already on offer). When they differ, or when the lists are more than 14 days old, it brings all lists up to date, raises the last number of the version, adds a changelog line, runs `npm run check` and a whole build, and opens or updates one pull request. Vin reads the rules that came and went, and merges. To do the same by hand: `node scripts/refresh.ts make <uBlock> <uAssets> <easylist>` with fresh clones of the three repositories.

It can only open the pull request itself when Settings > Actions > General > "Allow GitHub Actions to create and approve pull requests" is ticked. Without it, it opens an issue with a link to the same button.

## Anything else

1. Bump the version in `static/manifest.json` and `package.json` (`npm version <x.y.z> --no-git-tag-version --ignore-scripts`) and add it to `CHANGELOG.md`. A list refresh (`npm run lists:update`, read the printed diff) is a patch version; anything else at least a minor one.
2. `npm run check`, `npm run test:e2e`, `npm run test:upgrade`, `npm run test:zip`. `npm run check` also fails when the versions differ or the ruleset budgets or file set break. On a PC that can open YouTube, also `npm run test:yt` and `npm run test:real`.
3. Code review; a security review too if messages, storage, permissions, the installer or the download changed.
4. Draft pull request with the results. Vin tries it (his checklist is in Vin Steps) and merges.

## Rules that keep updates safe
- **The version always goes up.** The zip's updater never installs an equal or lower version; `update.cmd` builds whatever `main` holds.
- **No new permission or host access without the owner's explicit OK.** People agreed to the list they saw.
- **User data is a contract.** Never rename the `off` (paused sites) and `zaps` (hidden items) keys in `chrome.storage.local`. Keep their readers (`cleanOff` and `cleanZaps`) tolerant of older shapes. If a format must change, migrate it in `init()` in `src/background.ts`, which runs on every install and update through `runtime.onInstalled`.
- **Rollback:** press Revert on the merged pull request and merge that, then double-click `update.cmd`. Meanwhile: side panel > YouTube > the other script, or pause Clearslip on YouTube.
- **Dependabot PRs** touch dev tools only. Merge them in batches. They need no release unless the built zip changes.
