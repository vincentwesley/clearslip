# Releasing a new version

> **Not used any more.** Clearslip is coming off the Chrome Web Store (Vin's decision, 11 Dec 2026) and is a personal build loaded unpacked (see README). Kept for the record only; do not upload.

Every release ends with the same owner step: in the Chrome Web Store dashboard, open **Package**, choose **Upload new package**, pick `extension.zip`, then **Submit for review**.

## 1. Filter list refresh (the common release: monthly, or when ads slip through)
1. Run `npm run lists:update` and review the printed diff.
2. Bump the patch version (for example 1.0.1 to 1.0.2) in `static/manifest.json` and `package.json`. For `package.json`, run `npm version <x.y.z> --no-git-tag-version --ignore-scripts`.
3. Run `npm run check`, `npm run test:e2e` and `npm run test:real`, then `npm run test:zip` (builds `extension.zip`, checks every file the manifest names is inside, unpacks it to a temp dir and runs the smoke e2e against that copy). `npm run check` also fails if the manifest, `package.json`, top `CHANGELOG.md` entry and `docs/STORE-LISTING.md` versions differ, or the ruleset budgets or file set break.
4. Check `dist/rulesets/report.json`. The compact ruleset must stay under Chrome's 30,000 guaranteed rules; `capCompact` in `src/compiler/optimise.ts` cuts the rest and reports what it dropped.
5. Commit, tag (`git tag -a vX.Y.Z -m "vX.Y.Z"`), push the tag (`git push origin vX.Y.Z`), and create a GitHub release with `extension.zip` attached (`gh release create vX.Y.Z extension.zip`).
6. Upload. This qualifies for **skip review**, so it goes live in minutes, if all of these hold (https://developer.chrome.com/docs/webstore/skip-review):
   - only files inside `rulesets/` changed;
   - `rulesets/transforms.json` is unchanged (its redirect rules count as "unsafe"; any change there needs a normal review). `git diff --stat` shows it;
   - no ruleset was added or removed (the set in the manifest is fixed on purpose);
   - `declarativeNetRequest` is still a required permission;
   - the store listing is not edited in the same submission.

## 2. Code or UI change
- Bump the minor version (for example 1.1.0).
- Run the full checks, then a code review, plus a security review if messaging, storage or permissions changed.
- Tag and release as in step 1.5 (`git tag -a v1.x.0 -m "v1.x.0"`, push the tag, GitHub release with `extension.zip`), and run `npm run test:zip` on the zip before uploading.
- Retake the store screenshots if the UI changed. Run them with `tests/store/`.
- The store reviews these normally, which usually takes hours to a few days.

## Microsoft Edge
The same `extension.zip` runs unchanged in Edge (tested on Edge 158: `npm run test:e2e:edge`, and `E2E_CHANNEL=msedge npm run test:real`; both need Edge installed). Edge users can install from the Chrome Web Store after allowing extensions from other stores. To list Clearslip in Edge Add-ons as well: in Microsoft Partner Center (https://partner.microsoft.com/dashboard/microsoftedge/overview), create a new extension, upload `extension.zip`, and reuse `docs/STORE-LISTING.md`, the screenshots and the privacy policy URL. Each later release is uploaded to both stores.

## Rules that keep updates safe
- **The version always goes up.** The store rejects an upload whose version is equal to or lower than the one already published.
- **No new permission or host access without the owner's explicit OK.** Chrome disables the extension for existing users until each user approves the new permission.
- **User data is a contract.** Never rename the `off` (paused sites) and `zaps` (hidden items) keys in `chrome.storage.local`. Keep their readers (`cleanOff` and `cleanZaps`) tolerant of older shapes. If a format must change, migrate it in `init()` in `src/background.ts`, which runs on every install and update through `runtime.onInstalled`.
- **Rollback:** the store has no revert button. Rebuild the previous version's code with a higher version number and upload that. Every tagged GitHub release keeps its zip.
- **Dependabot PRs** touch dev tools only. Merge them in batches. They need no store upload unless the built zip changes.
- **Not now:** automated publishing through the Chrome Web Store API from CI. It costs Actions minutes and needs a stored OAuth secret. Revisit if releases become frequent.
