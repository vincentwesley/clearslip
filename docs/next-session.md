# Next session

## Status
- Status: In review
- Updated: 2026-12-25
- This session: M2, M4, M5 and M6 of `docs/PLAN.md`, in the same draft as M1 (#10). **2.0.0:** uBlock Origin's YouTube rules in `vendor/ubo/` (GPL-3.0), on by default. **2.1.0:** the safety net (`src/ytnet.ts`) and Strong mode (`src/strong.ts`, only in a `--strong` build). **2.2.0:** uBlock Origin's lists and page scripts on every site (`docs/COMPILER-SPEC.md`, last chapter), "Also hide" switches for cookie notices and YouTube's Shorts and Premium offers. **2.3.0:** empty ad boxes and columns close (`src/boxes.ts`), exact receipt, "Hide something" on frames and by keyboard, redirect-rules only where something is blocked (`src/compiler/covered.ts`), lists of 24 Dec from EasyList's own repository, level with uBlock Origin Lite in `npm run bench:rules`. **2.4.0:** security review and its nine fixes (`docs/SECURITY-REVIEW.md`), hiding rules a third cheaper, `installer/Guide.html` for friends. 457 unit and installer tests, 94 browser tests, plus the update from 1.0.1, the zip and the strong build.
- Next step: Vin tries it on real YouTube and merges #10; then the download address (docs/INSTALLER.md, "Turning it on") once the repo is private. Then look at CNA and Mothership in a real Chrome: the empty columns should be gone; if one isn't, hide it with "Hide something" and the text takes its room. Only M3 is left (fix packs): it waits for Vin Steps 59, 60 and 1 January.
- Waiting on Vin: Vin Steps 59 (store listing down, repo private), 54 (try it, merge #10), then 60 (connect Cloudflare).

Continue work on **Clearslip** (folder `C:\Coding Projects\clearslip`; public repo github.com/vincentwesley/clearslip). **For Vin and his friends, loaded unpacked; coming off the Chrome Web Store (owner, 2026-12-11). Never publish it to a store.**

## Before anything
1. Read `CLAUDE.md`, `docs/PLAN.md`, `docs/COMPILER-SPEC.md`.
2. `npm ci --ignore-scripts`, then `npm run check && npm run build`.
3. Shipping a new version: follow `docs/RELEASING.md`.

## How to work here
- Orchestrate; builders (`vin-workflow:builder`) implement, the main model reviews diffs.
- Identity: `vincentwesley` noreply. No push, release or store upload without the owner's OK.
- Owner wants no check-ins and an install-and-use blocker: no sign-in, no setup, safe, proven to work.
- Builder prompts must say: PowerShell + `fnm env --use-on-cd | Out-String | Invoke-Expression; fnm use 24`; `git -C`; never write files with `Set-Content`/`Out-File`/`>` (adds a BOM); headless only.
- Do not rebuild `dist/` while a benchmark or real-site run is in progress. Any Playwright run wipes `test-results/` (copy screenshots out first).

## Testing in a cloud session (24 Dec 2026)
- The browser tests need full Chromium: run them in Playwright's own image (`mcr.microsoft.com/playwright:v1.65.1-noble`, `--network host --ipc=host --cap-add=SYS_ADMIN`). Google Chrome 159 for a last look: `selenium/standalone-chrome` with puppeteer-core (`pipe`, `installExtension`).
- PowerShell for the installer tests: `mcr.microsoft.com/powershell`, wrapped as `pwsh` on the PATH.
- Chrome switches an unpacked extension off on a reload while Developer mode is off, so a test of the self-reload turns it on first.

## Current state
- 2026-12-11: **Personal build only.** Vin is taking Clearslip off the Chrome Web Store to free the slot; it is built with `update.cmd` and loaded unpacked. **1.4.0 on `claude/personal-youtube-fix`** (branched from `v1.4/procedural`, so it includes the procedural hiding): YouTube refused videos with UNPLAYABLE + "Something went wrong" + help answer 3037019 (player error 282054944). New `src/lib/ytplay.ts` + `src/youtube.ts`: on a refusal, next variant (client screen CHANNEL, params eAFgAQ, params oAEBogYBLg) is applied to the player request in a `JSON.stringify` hook and the video is reloaded with `movie_player.loadVideoById`; variant kept per tab; max 6 reloads per video; `onAbnormalityDetected` promise callbacks swapped for a no-op; 17000 ms native-callback timer cut to 17 ms; 1 s player poll on watch/embed/live. Techniques from uBO Quick fixes (read only, GPL, nothing copied). Build keeps the previous `dist/` if it fails. Green in the cloud: check 331 unit, build. **Not run (no browser in the cloud container): test:e2e (new stand-in refusal test in youtube.spec.ts), test:yt, test:real.** Details: `docs/YOUTUBE.md`.
- 2026-12-06 (later): **1.4 in progress on branch `v1.4/procedural`** (pushed, not merged): EasyList `#?#` procedural hiding (`:has-text`, nested `:has`, `-abp-` aliases; 639 per-host rules on 386 hosts; plain `:has` emitted as CSS), isolated-world `procedural.js` injected only into frames whose host has rules, display:none only. Green: check 311 unit, e2e 50/50, test:real 7/7. Release it with the next store upload (minor bump to 1.4.0, normal review).
- 2026-12-06: **1.3.0** (plan from research: uBOL/AdGuard/CWS policy). YouTube hooks look native (toString/name/length via one toString Proxy + WeakMap), `Response.text()` pruned, `matchOriginAsFallback`; own MIT redirect surrogates (`static/surrogates/`) in a new always-on `transforms` ruleset (redirect + removeparam: "unsafe" rules kept out of `compact` so list refreshes stay skip-review if transforms.json is unchanged); entity domains (`google.*`) expanded; lists refreshed + sha256-checked; transactional pause with rollback, cached off-list, persisted pending map, one-shot picker token; `activeTab` dropped; popup test hooks only in `npm run build:e2e`. Green: check 300 unit, e2e 47, upgrade 1/1, test:zip, test:real 7/7, test:yt 6/6 (one timing flake on a first run), audit:popup. Code + security review clean. `extension.zip` sha256 3a1561f05970f744670d1f0ab0a3c83ded57bca14bcbe4f92385409947750b30.
- Skipped on purpose: hashed rule IDs (maps are dense arrays), registered generic CSS (would double the 35 ms style cost; author-origin loses to page `!important`).

- 2026-11-28: **1.2.0 on `release/1.2.0`**, merged from v1.2/a (reliability), v1.2/b (YouTube), v1.2/c (compiler/release checks), v1.2/d (report a problem, a11y, docs). Plan: `docs/ROADMAP-1.2.md`; what shipped: `CHANGELOG.md`. Release candidate verified (check, build, full e2e, test:zip, zip). Owner test + publish: `docs/RELEASING.md`.

- 2026-11-29 hardening round, merged on `release/1.2.0`:
  - The YouTube script fails open.
  - `npm run audit:popup` (Tranco top 10k; 7 popular link hosts allowed).
  - `npm run test:yt` covers real YouTube headless from this PC: 6/6, no ad keys, no `ad-showing`, no wall.
  - `npm run test:upgrade` (1.0.1 to 1.2.0 keeps state; the storage keys are unchanged).
  - Final: check 269 unit, e2e 41/41, test:zip 9/9, test:real 7/7. `extension.zip` sha256 0ed07223f34382f0dff4b65a1a1c852b36f8f1a22765b6ae9ea62501291db011. Pushed 2026-11-29: main = v1.2.0, tag v1.2.0, GitHub release with extension.zip. Owner: store upload (docs/RELEASING.md).

### History
- 2026-11-14: v1.0.1 shipped to the store.
- Green: 126 unit, 24 e2e, `test:real` 7/7. Code review and security review of 1.0.1 done; findings fixed.
- 1.0.1 over 1.0.0: back/forward-cache restore resets the receipt (content script `pageshow`, trusted events only); receipt's unmatched section says it may include another blocker's blocks.
- `extension.zip` itself tested headless on CNA/BBC/AsiaOne (receipt 29/24/41 blocked) and alongside uBOL (no errors, pages load).
- Benchmark at 03f01ce (`docs/benchmark/`, measured on 1.0.0): requests none 2421 / Clearslip 903 / uBOL 969 / AdGuard 1232.
- Release package: `extension.zip` (rebuild with `npm run zip`, also attached to the GitHub release), `docs/STORE-LISTING.md`, `docs/PRIVACY.md`, `docs/store/` (2 screenshots + 440x280 promo tile).

- 2026-11-16: Vin's Atelier draggable logo + sign-off at the bottom of the side panel (`src/brand/`, `static/logo-init.js`, `tests/e2e/logo.spec.ts`).

- 2026-11-21: v1.1.0: YouTube video ads (owner asked). `src/youtube.ts` runs in the MAIN world on youtube.com and youtube-nocookie.com, registered by `syncVideoAds` in `src/background.ts` (excluded for paused YouTube hosts), and deletes `adPlacements`/`adSlots`/`playerAds`/`adBreakHeartbeatParams` plus ad renderers (feed/search/sidebar/Shorts/masthead ads, Premium mealbar and banners, ads side panel) plus `enforcementMessageViewModel` (ad-blocker warning) via `ytInitialPlayerResponse` and `ytInitialData` setters, XHR `response` (responseType json), `JSON.parse` and `Response.json` on `/youtubei/`. Pure helpers in `src/lib/ytads.ts`. Tested against a stand-in page only (`tests/e2e/youtube.spec.ts`): YouTube serves automated browsers a captcha. Needs a real check in the owner's Chrome, then a store upload (normal review, not skip-review).

- 2026-11-21: lists refreshed (EasyList/EasyPrivacy 21 Nov 2026; compact 13,150 rules, cut 0). Code review of the YouTube change done; fixes: pause reports failure if the script update fails, script registers even if ruleset setup fails, privacy/README wording. E2E smoke/receipt pause tests flake intermittently in the cloud container on the old code too (not caused by 1.1.0).

- 2026-11-21: Edge: `npm run test:e2e:edge` (38/38) and real sites 7/7 pass on Edge 158 with the 1.1.0 build; tests take `E2E_CHANNEL` (default chromium). Edge Add-ons listing steps in `docs/RELEASING.md`.

- 2026-11-28: v1.1.1 on branch `fix/yt-enforcement` (local, not pushed), for two user reports on the 1.0.1 store build. (A) YouTube ad-blocker wall (Indonesia): 1.0.1 only blocks requests, so the player still schedules ads, its ad and probe requests fail (`||static.doubleclick.net^`, `||g.doubleclick.net^`, `||youtube.com/pagead/`, `/api/stats/ads`) and YouTube flags it. Fix = ship 1.1.0's `youtube.ts`, now also removing every `*EnforcementMessageViewModel` variant (e.g. `bkaEnforcementMessageViewModel`, also inside `openPopupAction`), plus `@@||static.doubleclick.net/instream/ad_status.js` on YouTube in `lists/clearslip-sg.txt`. (B) click pop-ups: the compiler skipped all 2,977 EasyList `$popup` filters; whole-host ones now compile to third-party `main_frame` blocks and `@@...$popup` to `main_frame` allows (non-host `$popup` patterns still skipped, `popup-pattern`). CHANGELOG.md added. Green: check 145+ unit, build, e2e youtube + differential.

## Known gaps
- Receipt undercount on very fast pages (seen in a test on a page served from the same PC, old code too): requests blocked before `tabs.onUpdated` reports the new page are counted for the old one and then dropped. M5's exact receipt replaces this path.
0. YouTube video ads: not yet confirmed on real YouTube. Expect breakage when YouTube changes its player data; fixes need a store review.
1. `webRequest` receipt not yet seen in the store-signed build: check once it is live.
2. Empty right-hand ad columns on CNA and Mothership: 2.3.0 closes such columns in general and widens the text, tested on stand-ins for the usual layouts. Not yet seen on the two real sites: cloud sessions can't open them.

## Later
- 1.4: own clean-room scriptlets (set-constant, json-prune) for non-YouTube sites; procedural `:has-text`; YouTube: delete-then-assign gap, cross-realm toString of Proxies.
- 1.3: generic cosmetic CSS costs ~35 ms style recalc on a 5k-element page (measured; split proposal in `docs/COMPILER-SPEC.md`, needs an owner decision on a DOM read).
- Picker inside iframes and with the keyboard; per-rule "this site is broken" toggle; own cookie-notice list; i18n.
- YouTube redefine guard does not cover a page-defined getter or delete-then-assign.

## Owner steps
1. Double-click `update.cmd` on the PR branch, load `dist/` unpacked, try YouTube. Store upload steps are retired (`docs/UPLOAD-GUIDE.md` kept for the record).

### Older notes
- 2026-11-17: logo spec waits for the --logo-x transition before measuring (15s polls).
- 2026-11-17: re-copied kit tokens.css per UPGRADING.md (credits.css still older kit; needs markup change).
- 2026-11-18: credits.css upgraded per UPGRADING.md step 6 (fireflies styled in CSS, inline styles removed).
