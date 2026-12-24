# Research

## 2026-12-24: YouTube, Chrome and private distribution (for PLAN.md)

"Shown" means a source or our own test says it. "Inferred" is our reading. Web pages were read as copies saved between late October and 23 December 2026, some undated; the filter lists and git histories were read live on 24 December. YouTube itself couldn't be opened: this cloud is refused.

### How often YouTube fixes go stale (measured)
From the git history of uBlock Origin's urgent list, `filters/quick-fixes.txt` in https://github.com/uBlockOrigin/uAssets (head de73911, 24 Dec 2026), counting commits since 1 June that add or remove a line naming YouTube or googlevideo:
- 41 commits on 33 different days. By month: June 2, July 2, August 7, September 9, October 14, November 7 (last on the 29th), December 0.
- Time from each commit to the next packaged uBlock Origin Lite build in https://github.com/uBlockOrigin/uBOL-home: median 2.7 days, longest 7.6. Store review comes on top and isn't measured here.
- Counting method limits: a commit can hold several fixes, and some are reverts of the one before.

### What YouTube does now
- Shown: a refusal, "Something went wrong" with error 282054944, linking to help answer 3037019. Handled in uBlock Origin's list and in our PR #4.
- Shown: "fake buffering", 4 to 24 seconds before a video starts. A maintainer: "Those fake buffering issues are account-based, nothing we can do further" (25 Oct 2026, https://github.com/uBlockOrigin/uAssets/issues/30158, uBO Lite thread). Reporters there say it goes away when signed out.
- Shown: an inline script at the top of the page that stops later scripts from wrapping the browser's functions. Maintainer, 9 Dec 2026: "Declarative MV3 extensions doesn't require it" (the workaround), and they no longer know whether YouTube still does it (https://github.com/uBlockOrigin/uAssets/issues/30157).
- Shown: detection is mostly rolled out as A/B tests, so two people can see different things on the same day (same thread).
- Shown: a small blocker removed its page hooks because they "triggered YouTube's integrity & anti-adblock checks" (https://github.com/marsel-hash/yt-skip-pro/releases/tag/v1.4.3). One developer's account, not confirmed elsewhere.
- Server-side ads (stitched into the video): tested since 2024. AdGuard, page updated 13 Aug 2026: "Currently, there is no foolproof remedy" (https://adguard.com/en/blog/youtube-server-side-ad-insertion.html). We found no reliable figure for how many viewers get them in 2026; blog posts disagree and give no evidence.
- Shown in uBlock Origin's current rules: when YouTube's player labels the playing part "SSAP, AD", the rule seeks to its end. So **our docs are wrong to say nothing can be done** about stitched ads; labelled ones can be skipped. Whether every stitched ad is labelled is unknown.
- Inferred: the server can see a play with no ad shown, whatever happens in the page. That can't be hidden without faking ad views.

### What the maintained blockers do on YouTube
uBlock Origin's and AdGuard's lists, read to learn the approach; no code copied. The core is the same in both.
1. Remove `adPlacements`, `adSlots` and `playerAds` from page data and from fetch, XHR and JSON results.
2. Ask for playback in a form with no ads: client screen `CHANNEL`, or `params` `oAEBogYBLg` or `eAFgAQ` (embeds: `CHANNEL`, then `eAFgAQ`), move to the next on a refusal or a stall, and reload with `loadVideoById`.
3. Neutralise the `onAbnormalityDetected` callback and shorten a 17-second timer.
4. Leave Premium accounts and captchas alone, and put a playlist back after a reload.

PR #4 has 1, 3 and most of 2. **Missing from PR #4:** stall ("fake buffering") detection, the Premium check, a separate order for embeds, playlist repair, marking a repeated request, and the labelled stitched-ad skip.
- uBlock Origin Lite ships these too: its package 2026.1223.54 holds the request forms in the page-world file and the reload logic in the isolated-world file.
- AdGuard's list also rewrites YouTube's player file in flight. Chrome's Manifest V3 can't do that.
- AdGuard says of itself that "no third-party method can guarantee 100% uninterrupted blocking forever" (https://adguard.com/en/article/how-to-block-ads-on-youtube.html, updated 14 Aug 2026).

### Browsers
| Browser | Today |
|---|---|
| Chrome | Manifest V2 is gone; its store removed the last such extensions on 31 Aug 2026, uBlock Origin included. uBlock Origin Lite is the MV3 version |
| Edge | Consumer move away from Manifest V2 is due to finish by the end of 2026 |
| Firefox | Full uBlock Origin, which its author says "works best on Firefox" |

Sources: https://github.com/gorhill/uBlock (README, 24 Dec 2026), https://allaboutcookies.org/ublock-origin-not-working-chrome (28 Aug 2026).

### Chrome, off the store
- Off-store installs by policy need a PC joined to a Windows domain (https://support.google.com/chrome/a/answer/7532015). So for friends it's Developer mode and Load unpacked. Since Chrome 137, branded Chrome also ignores `--load-extension` (https://groups.google.com/a/chromium.org/g/chromium-extensions/c/1-g8EFx2BBY).
- `chrome.userScripts` runs code given as text, in the page's world if asked. Since Chrome 138 each user turns on "Allow User Scripts" per extension. Registered scripts are cleared when the extension updates (https://developer.chrome.com/docs/extensions/reference/api/userScripts).

**Our test, 24 Dec 2026, Google Chrome 159.0.8154.58 on Linux, headless, a throwaway unpacked extension:**
| Question | Result |
|---|---|
| Can it see that newer files are on disk? | Yes: reading its own `manifest.json` gives the new version while the old one runs |
| Does `runtime.reload()` then load the new version, manifest included? | Yes, 1.0.0 became 2.0.0 with no click, stayed enabled and kept its saved data |
| Do its page scripts run before the page's first inline script? | Yes, both the registered script and the `userScripts` one |
| Without "Allow User Scripts"? | `chrome.userScripts` is undefined; the switch stays on after a reload, but the scripts must be registered again |
| With Developer mode turned off afterwards? | The extension is disabled |

Not tested: Windows, Edge, and the same on a machine where Chrome has run for days.

**Second test the same day: `chrome.debugger` as a "Strong mode".** Same Chrome, with a window this time, a stand-in page of 0.9 MB with an ad list in its first inline script and in a later JSON answer. The extension attached to the tab, paused each answer (`Fetch.enable` at the response stage), cut the ad list and let it through.
| Question | Result |
|---|---|
| Is the ad list gone from later JSON answers? | Yes, every time |
| Is it gone from the page itself? | Yes after a reload, **no on the first page of a new tab**, whether it attached when the tab was made or when it started loading. The page wins that race |
| Cost | 0.12 to 0.21 seconds per 0.9 MB answer in this cloud |
| What the person sees | A bar on every tab: "started debugging this browser", with a Cancel button |
| Can the bar be avoided? | Yes, when Chrome is started with `--silent-debugger-extension-api`. That hides it for every extension |

Chrome's documentation adds that opening DevTools on the tab, or pressing Cancel, ends it, and that `Fetch` is one of the allowed domains (https://developer.chrome.com/docs/extensions/reference/api/debugger). Not tested: real YouTube, and what YouTube makes of the delay.

### Public or private repo (GitHub, read 24 Dec)
- On a personal account "collaborators can't have read-only access", so adding friends would let them change the code (https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/repository-access-and-collaboration/permission-levels-for-a-personal-account-repository).
- The free plan gives private repos $12 of run time a month in total (https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions). At $0.006 a Linux minute that is the 2,000 minutes its plans page names; Windows is $0.010. Public repos are free. No GitHub Pages for private repos (https://docs.github.com/en/get-started/learning-about-github/githubs-plans).
- Going private: stars and watchers are erased, public forks stay public and are cut loose, Dependabot alerts stay (https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility). Secret scanning and push protection are listed as free for public repos only (https://docs.github.com/en/code-security/getting-started/github-security-features). That releases follow the repo's visibility isn't stated on that page; it's our reading.
- Cloudflare's free plan: 3,000 build minutes a month, one build at a time. Connecting: Workers & Pages, Create application, GitHub, pick the repo, Save and Deploy. The name there must match the one in the repo's Wrangler file. Preview builds are switched off under Settings, Build, Branch control (https://developers.cloudflare.com/workers/ci-cd/builds/, /limits-and-pricing/ and /build-branches/).
- This repo on 24 Dec: public, 0 forks, 0 stars, 4 downloads of its three releases.

### Licences
| What | Licence | Meaning for us |
|---|---|---|
| uBlock Origin code and scriptlets, uAssets lists | GPLv3 | Allowed in a private-use build given to friends if that build is GPLv3 and they can get its source. Can't go into an MIT-only build |
| AdGuard's lists and code | GPLv3 | Not needed; uBlock Origin's cover it |
| EasyList, EasyPrivacy | GPLv3 or CC BY-SA 3.0 | Fits either way |
| Clearslip's own code | MIT | Can be part of a GPLv3 build and stays MIT on its own |
| Vin's Atelier logo | All rights reserved | Check in M2 that the notice keeps the logo clearly separate from the GPL parts |

### Terms and law
Moved to [legal-notes.md](legal-notes.md).

---

## 2026-11-11: first research (1.0)

Items marked **unverified** came from prior knowledge, not a checked source. Re-check before relying on them.

## Chrome limits and APIs
Source unless noted: https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest
- 30,000 static rules guaranteed per extension; extra enabled rules draw on a pool of 300,000 shared by all extensions (https://developer.chrome.com/docs/extensions/develop/concepts/content-filtering). Check `getAvailableStaticRuleCount()` at runtime.
- 100 static rulesets, 50 enabled (Chrome 120+).
- 30,000 dynamic rules (Chrome 121+), of which 5,000 may be redirect or modifyHeaders. 5,000 session rules.
- 1,000 regex rules (static and dynamic counted separately); each compiled regex under 2 KB; RE2 syntax, ASCII only.
- Block, allow and allowAllRequests rules need no host permission. Redirect does.
- `getMatchedRules`: needs `declarativeNetRequestFeedback` or `activeTab`; returns rule and tab, not the URL; 20 calls per 10 minutes unless called from a user gesture; matches without an active document expire after 5 minutes.
- `onRuleMatchedDebug` and `testMatchOutcome`: unpacked extensions only. Useful for tests and the benchmark, not for the shipped UI.
- Badge count: `setExtensionActionOptions({ displayActionCountAsBadgeText: true })`.
- Chrome 145 added `topDomains` / `excludedTopDomains` rule conditions.
- **Verified (2026-11-12, Chrome for Testing via Playwright, MV3, non-blocking listener, `webRequest` + `<all_urls>`):** a request blocked by our declarativeNetRequest rules fires `webRequest.onErrorOccurred` with `error: "net::ERR_BLOCKED_BY_CLIENT"` and carries `url` (full, including query and fragment), `type`, `tabId`, `initiator`, `frameId`, `method`. Used for the privacy receipt. Not tested in a Web Store build; the API is not restricted to unpacked extensions.
- No API exposes blocked responses, so bytes or time saved cannot be measured inside the extension.
- Side panel: `chrome.sidePanel` since Chrome 114 (https://developer.chrome.com/docs/extensions/reference/api/sidePanel).

## Chrome Web Store
- Remote code is banned; remote data without logic is allowed (https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements).
- Single purpose (https://developer.chrome.com/docs/webstore/program-policies/quality-guidelines).
- Updates that change only files listed in `rule_resources`, without adding or removing rulesets, can skip review and go live in minutes (https://developer.chrome.com/docs/webstore/skip-review).
- Privacy tab fields (checked 2026-11-14): single purpose, permission justifications, remote code, data usage (https://developer.chrome.com/docs/webstore/cws-dashboard-privacy). Exact form wording is only visible in the dashboard; answers are in `STORE-LISTING.md`.
- Images (checked 2026-11-14, https://developer.chrome.com/docs/webstore/images): 128x128 icon and 1-5 screenshots (1280x800) required; 440x280 small promo tile optional, but items without one rank behind those with one, so we ship it.
- Categories (checked 2026-11-14, https://developer.chrome.com/docs/webstore/best-practices): "Privacy & Security" exists; we use it.
- Skip review also requires `declarativeNetRequest` as a required permission, no listing edits, and a bumped `version`.

## Filter lists
- https://easylist.to/easylist/easylist.txt and https://easylist.to/easylist/easyprivacy.txt
- Licence: GPLv3 or later, or CC BY-SA 3.0 or later, at the user's choice; credit "The EasyList authors (https://easylist.to/)" (https://easylist.to/pages/licence.html). We take CC BY-SA 3.0 for the list data and keep code MIT. Not legal advice.
- List sizes: superseded by the compiler report (`dist/rulesets/report.json`, written by `npm run build`), which gives the real numbers.
- No Singapore-specific list was found (https://github.com/uBlockOrigin/uBlock-issues/wiki/Dashboard:-Filter-lists, https://www.petsymposium.org/popets/2025/popets-2025-0063.pdf).

## Prior art (licences as each repo states them; studied only, no code or fixtures copied, so they impose nothing on us)
- uBlock Origin Lite: https://github.com/uBlockOrigin/uBOL-home (GPLv3). Build-time conversion, no background filtering.
- AdGuard: https://github.com/AdguardTeam/AdGuardBrowserExtension, https://github.com/AdguardTeam/tsurlfilter (GPL-3.0). Converter keeps a source map from rules to filters, the idea behind our `map-*.json`.
- Ghostery adblocker: https://github.com/ghostery/adblocker (MPL-2.0, confirmed from npm). Used as the test oracle, devDependency only.
- Brave adblock-rust: https://github.com/brave/adblock-rust (MPL-2.0).
- eyeo abp2dnr: https://github.com/kzar/abp2dnr (GPL-3.0).
- Selector generation for the zapper: https://github.com/antonmedv/finder (MIT).

## Tracker-to-company data (checked 2026-11-12): not used
- DuckDuckGo Tracker Radar (https://github.com/duckduckgo/tracker-radar), Ghostery TrackerDB (https://github.com/ghostery/trackerdb) and Disconnect (https://github.com/disconnectme/disconnect-tracking-protection) are all CC BY-NC-SA 4.0: NonCommercial and ShareAlike, not bundled.
- whotracks.me (https://github.com/whotracksme/whotracks.me) content is CC BY 4.0, but its company metadata is maintained in TrackerDB (NC-SA); provenance of names in its data dump is unverified.
- Decision: the receipt groups by tracker host and by list (Ads = EasyList, Trackers = EasyPrivacy). No company names unless a cleanly licensed source appears.

## Testing and benchmark
- Playwright loads MV3 extensions headless with `launchPersistentContext`, `channel: 'chromium'`, `--disable-extensions-except` and `--load-extension`; branded Chrome no longer accepts side-loading flags (https://playwright.dev/docs/chrome-extensions).
- Ghostery's old performance study link (whotracks.me/blog/adblockers_performance_study.html) is dead as of 2026-11-14; our method is in `docs/benchmark/README.md`.

## Tooling
Nothing new to install: `modern-web-guidance:chrome-extensions`, context7, Playwright MCP, typescript-lsp and the `vin-workflow` plugin cover it.
