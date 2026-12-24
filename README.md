# Clearslip

Clearslip is a Chrome extension that blocks ads and trackers and shows you what it blocked. Click the toolbar icon to see how many requests were blocked on the current page, which tracker hosts they came from, and which list (EasyList, EasyPrivacy or uBlock Origin) blocked them. A "Pause on this site" switch pauses Clearslip (network blocking and element hiding) on the current site and its subdomains, for sites that refuse visitors with an ad blocker; the tab reloads so it applies at once.

**For Vin and his friends only, and never for money.** Clearslip is coming off the Chrome Web Store (Vin's decision, 11 Dec 2026) and is loaded unpacked. Its YouTube part gets past YouTube's ad-blocker checks, which goes against YouTube's Terms of Service, so it must never be published to a store. See [docs/YOUTUBE.md](docs/YOUTUBE.md) and [docs/legal-notes.md](docs/legal-notes.md).

**Live:** nowhere, on purpose: it's for Vin and friends, by a private link · **Stage:** building (2.3 is being tested)

![The full receipt: what Clearslip blocked, by tracker and by list](docs/store/2-receipt.png)

## Install (Windows, no developer tools)
With pictures: open `Guide.html` from the zip ([source](installer/Guide.html)).

1. Right-click `Clearslip.zip`, choose **Extract All**, and double-click **Install Clearslip.cmd** in the new folder. It copies Clearslip to `%LOCALAPPDATA%\Clearslip` (no administrator rights) and shows the steps in Chrome.
2. In `chrome://extensions`, turn on **Developer mode** and leave it on: Chrome switches unpacked extensions off without it. Press **Load unpacked** and paste the folder the installer copied.
3. **Update:** say yes to the daily check and there is nothing to do. Otherwise double-click `Update Clearslip.cmd` in that folder. Clearslip switches to new files by itself.
4. **Remove:** press Remove in `chrome://extensions`, then double-click `Uninstall Clearslip.cmd`.

`npm run zip` makes the zip. What each file does: [installer/](installer/), [docs/INSTALLER.md](docs/INSTALLER.md).

## Move your settings
Chrome ties the sites you paused and the things you hid to the folder Clearslip was loaded from. Before you switch to another folder, PC or Chrome profile: **Full receipt > Export settings** in the old one, **Import settings** in the new one, then remove the old one. Import only adds, so doing it twice changes nothing.

## Build from this folder (Windows, needs Node 24 and Git)
Double-click `update.cmd`: it pulls the latest version, builds into `dist\`, and keeps your current copy if anything fails. The first time, load `dist` as in step 2 above. After that, Clearslip switches to the new build by itself.

## What's new in 2.3
Empty ad boxes close and the text uses the room of an empty ad column. "Hide something" can hide a whole frame and works with the keyboard. The receipt names the exact rule behind every blocked request.

## What's new in 2.2
uBlock Origin's lists now work on every site: fewer ads, no pop-up tabs and fewer "turn off your ad blocker" walls. Two new switches in the side panel under "Also hide", both off until you want them: cookie notices, and YouTube's Shorts and Premium offers.

## What's new in 2.0
YouTube's ads are now removed by uBlock Origin's own rules, kept up by the people who do this daily. Clearslip's own script is one click away in the side panel, next to a switch for asking YouTube again when it refuses a video. See [CHANGELOG.md](CHANGELOG.md).

## Report a problem
Click the toolbar icon, then "Report a problem". Clearslip copies a short text (version, mode, paused or not, browser, the site's host name only, blocked counts and, on YouTube, how YouTube is doing). Paste it in a message to Vin and say what went wrong. Nothing is sent or opened by itself.

## Hide something yourself
Click the toolbar icon, then "Hide something on this page". Move the pointer over the page and click the box you want gone, or use the arrow keys and Enter. Up and Down change its size; then press "Hide" (Esc cancels). A frame, which most ads are, goes as a whole. When you hide a column beside the text, the text uses its room. Clearslip saves a CSS rule for that exact site and hides the element at once and on every later visit. The rule is stored only on your device (`chrome.storage.local`), applies to that exact site only (not its subdomains), and stops while Clearslip is paused there. To undo: open the side panel ("Full receipt"), find "Hidden by you on this site", and press "Show again" next to a rule or "Show all again"; the tab reloads. Up to 100 rules per site and 500 sites. The picker code runs on a page only after you click that button.

## What it blocks, and what it does not
- Blocks network requests to ad and tracker hosts using the EasyList, EasyPrivacy and uBlock Origin filter lists plus a small list of Clearslip's own (`lists/clearslip-sg.txt`), compiled at build time into Chrome's declarativeNetRequest rules.
- Counts shown are real: Chrome names the rule behind every blocked request. Nothing is estimated.
- Stops pop-up and pop-under ad tabs: a click that opens a tab on a known ad host (EasyList `$popup` hosts) is blocked, and Chrome shows its "blocked" page in that tab instead of the ad. Only whole ad hosts, and only when another site opens them. Pop-ups built from a site's own pages are not caught.
- Hides leftover ad boxes with the lists' hiding rules, including the ones that look at an element's text, style or neighbours, or take an overlay away. Hidden elements are not counted in the popup.
- Runs uBlock Origin's page scripts on the sites its lists name (`vendor/ubo/`): they stop pop-up tabs and ad-block walls. A site gets only the scripts it needs, and other sites get none.
- Blocks the scam and malware sites on uBlock Origin's list, the page itself included.
- Leaves out every rule about paywalls, sign-in, paid plans, age checks or captchas, on purpose.
- Closes the empty boxes blocked ads leave behind, and lets the text use the room of an empty ad column ("Empty ad boxes" in the side panel, on by default).
- Two extras, off until you switch them on in the side panel: **cookie notices** (hidden, and answered with no where the list knows how; on some sites the list can only say yes) and **Shorts and Premium offers** on YouTube.
- When a filter list blocks an ad script that a page's video player or layout depends on (Google's ad tag and IMA video-ad SDK, a few others), Clearslip answers with its own tiny stand-in file (`static/surrogates/`, written for Clearslip) so the page keeps working without the ad. Filter-list rules that strip tracking parameters from links are supported too (the current EasyList and EasyPrivacy have none). Nothing else in a URL is rewritten.
- Two scripts can remove YouTube's ads, one at a time: **uBlock Origin's rules** (the default) or **Clearslip's own**. Switch in the side panel under "YouTube" if videos stall or an ad gets through. The next two points hold for both, except where they say otherwise.
- When an ad plays anyway, mutes it, covers it with "Skipping an ad" and skips it, usually within a second. It never touches a video without YouTube's own ad mark on it.
- Keeps YouTube videos playing when YouTube refuses them with "Something went wrong" (error 282054944): it asks YouTube for the same video in a playback context without ads and reloads it, and stops the player's own ad-blocker check. This is the part YouTube's terms are clearest about, so it has its own switch ("Ask again when YouTube refuses a video"). Details and limits: [docs/YOUTUBE.md](docs/YOUTUBE.md).
- Removes YouTube's own video ads (the pre-roll and mid-roll ads with the yellow progress bar) on youtube.com (including m.youtube.com and music.youtube.com) and in youtube-nocookie.com embeds: a small script in the page deletes the ad schedule from the player's data before the player reads it. Clearslip's own script also drops feed, search, sidebar, Shorts and masthead ads and the YouTube Premium pop-up and banners from YouTube's page data before they are drawn, along with the "Ad blockers are not allowed" warning YouTube attaches to a video's data; with uBlock Origin's rules, those boxes are hidden on the page instead. It stores nothing and sends nothing. YouTube changes its ad delivery often, so ads can come back and this may break when YouTube changes; update first, and if videos still will not play, pause Clearslip on YouTube. It cannot remove sponsor segments a creator records into the video, or ads YouTube stitches into the video stream itself. Removed video ads are not counted in the popup. "Pause on this site" on YouTube turns it off there; pausing another site does not turn it off inside YouTube players embedded on that site. The popup on YouTube says how the video is doing, and offers "Pause on YouTube" when it is refused. Accounts with YouTube Premium see no ads, so there Clearslip leaves YouTube's data untouched.
- Filter features that declarativeNetRequest cannot express are skipped at build time; the build report lists every skip with a reason.

## Privacy
Clearslip collects nothing and sends nothing: no analytics, no remote rules, no remote code. The extension itself makes no network calls. The Windows updater, a separate script, downloads two files from one address: a version number and `Clearslip.zip`. Filter lists are fetched only on the developer's machine when rules are rebuilt. Stored locally in `chrome.storage.local`: the list of sites you paused Clearslip on, the rules you created with "Hide something on this page", which ruleset mode is active, your two YouTube choices and the two "Also hide" switches. The privacy receipt (blocked hosts, request types and up to five URL paths per host with query strings removed) is kept in `chrome.storage.session`: in memory only, per tab, cleared when you close the browser or the tab, never written to disk, and not recorded for paused sites or incognito. The theme choice is kept in the extension's `localStorage`.

Full policy: [docs/PRIVACY.md](docs/PRIVACY.md). The old store listing text (history only) is in [docs/STORE-LISTING.md](docs/STORE-LISTING.md).

## Permissions
- `declarativeNetRequest`: blocks ad and tracker requests with the bundled rules, and applies the per-site pause rules.
- `declarativeNetRequestFeedback`: tells Clearslip which rule stopped which request, so the popup and the receipt can show what was blocked.
- `storage`: remembers the sites you paused Clearslip on and the active ruleset mode, on your device only.
- `sidePanel`: opens the privacy receipt and credits in Chrome's side panel.
- `scripting` and access to all sites: needed to hide leftover ad boxes by adding a stylesheet to the pages you visit, and to run the YouTube video-ad script on YouTube. Clearslip sends nothing anywhere.
- `webRequest`: to know when a new page starts, so the receipt starts over and a site's page scripts are ready in time; observed locally, never sent anywhere. Clearslip does not change or delay any request with it.

The one content script declared in the manifest only asks the extension to add the stylesheet; it never reads or changes the page itself. On sites whose list rules match on text or need more than hiding, Clearslip injects a small script (`procedural.js`) that reads the page locally and hides, removes or restyles only the matches. On sites uBlock Origin's lists have page scripts for, it registers those for that site while the page is being fetched, in memory only. The YouTube scripts (`vendor/ubo/` or `src/youtube.ts`) are registered with `scripting` on YouTube only and run in the page's own context so they can see the player's data, and remove ad entries from it. uBlock Origin's also change one of the page's inline scripts before it runs, to ask again after a refusal. The element picker is not a content script: it is injected with `scripting` into the current tab only after you click "Hide something on this page", and needs no extra permission.

## Build by hand (any OS)
```bash
npm ci --ignore-scripts
npm run build      # compiles the rulesets, bundles into dist/
```
Open `chrome://extensions`, enable Developer mode, choose "Load unpacked" and select `dist/`. Requires Chrome 121 or newer. Works the same in Microsoft Edge 121 or newer: open `edge://extensions`, enable Developer mode, choose "Load unpacked" and select `dist/`.

## Development
```bash
npm run check      # typecheck + lint + unit tests
npm run zip        # Clearslip.zip with the installer
npm run test:e2e   # builds (with the test-only popup hooks), then headless Playwright against the unpacked extension (local only)
node scripts/render-icons.mjs   # re-render icon PNGs from static/icons/icon.svg
```

## Credits
Designed and built by Vin, Vin's Atelier (https://vwesley.dev). Logo by @portus_workstation / @wason25_pz (Instagram); the logo is all rights reserved (see [NOTICE.md](NOTICE.md)).

Filter lists, YouTube rules and scriptlets: [uBlock Origin](https://github.com/gorhill/uBlock) by Raymond Hill and the uBlock Origin contributors, who have nothing to do with Clearslip and don't endorse it.

## Licences
- **A built Clearslip is GPL-3.0 as a whole**, because it includes uBlock Origin's lists and scriptlets (`vendor/ubo/`, GPL-3.0). Its source goes out with it.
- Clearslip's own code, by itself: MIT, Copyright (c) 2026 Vincent Wesley.
- Filter rules: EasyList, EasyPrivacy and EasyList Cookie, CC BY-SA 3.0 or GPL-3.0; uBlock Origin's, GPL-3.0. Credit: The EasyList authors (https://easylist.to/). The compiled rulesets mix them, so they are GPL-3.0. `lists/clearslip-sg.txt` (Clearslip's own Singapore list) is MIT, Copyright (c) 2026 Vincent Wesley.
- Fonts: OFL (see `src/fonts/OFL.txt`). Character art in the credits card is all rights reserved.

Provided as is, without warranty.
