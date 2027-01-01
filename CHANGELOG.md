# Changelog

## 2.5.0 — 2027-01-02 (private build, for Vin's own use)
- YouTube: uBlock Origin's rules of 1 January, with its fixes of 29 and 30 December for embedded videos and the phone site. All other lists are from 1 January too.
- Updates come by themselves. `update.cmd` asks once whether it may look for a new version every day; Chrome switches to it within minutes. It also goes back to `main` by itself once a draft you tried is merged, and builds only when there is something new.
- New YouTube rules come to you: every six hours a job on GitHub compares uBlock Origin's with Clearslip's, builds the next version and opens one pull request. Merging it is the release.
- Safer updates: a build is finished somewhere else first and then put in place file by file, so Chrome never finds Clearslip's folder gone. Before, a start of Chrome in the wrong second could have dropped the extension, and its settings with it. And `update.cmd` can no longer trip over its own update.
- The receipt no longer calls everything uBlock Origin's lists block an ad: Google Analytics, for one, isn't. They now stand under "Ads and trackers".
- For Vin's own use only (his decision, 1 January). The zip and the download page for friends are parked; they still work.

## 2.4.0 — 2026-12-25 (private build, not on the Chrome Web Store)
- A guide with pictures, `Guide.html`: install, update, report a problem, remove. It is in the zip, and it is the page people see when they open the download link.
- A security review of everything (`docs/SECURITY-REVIEW.md`). What it found is fixed:
  - A web page could read Clearslip's own id, which is different on every PC, through the empty answers Clearslip gives to some blocked requests. Now it can't.
  - Pages Chrome loads before you click (from search results, for example) were cleaned with the rules of the page you came from. Now each gets its own: your hidden items, its lists and its empty ad boxes. What was blocked on such a page is counted once you open it.
  - "Empty ad boxes" took short texts in Chinese, Thai and other scripts for the word "Advertisement" and could hide them.
  - The updater stops a download that is far too large while it is still coming in, and the daily check and a double-click wait for each other.
- Faster: all hiding rules together now cost a third less on every page. One of the 13,900 rules alone took a third of the time and is left out.

## 2.3.0 — 2026-12-25 (private build, not on the Chrome Web Store)
- Empty ad boxes close, and where a whole ad column is empty, the text uses the room. A box goes only when it is named like an ad and has nothing in it to see, and comes back if something arrives in it. Switch: side panel > "Also hide" > "Empty ad boxes", on by default.
- "Hide something on this page" can hide a whole frame, which most ads are, and works without a mouse: arrow keys move, Enter chooses. Hiding an empty column gives its room to the text too.
- The receipt is exact: Chrome now tells Clearslip which rule stopped which request, so another blocker's work is no longer counted, and every host shows its list and filter.
- Fixed: 51 of uBlock Origin's rules mean "answer this with an empty file, but only if another rule blocks it". Clearslip 2.2 left out the "only if", which could have emptied all pictures on indiatimes.com or the scripts of college sports sites. Now such a rule stays only where something really is blocked.
- Lists from 24 December, put together from EasyList's own repository. Thirteen ad and tracking addresses added to Clearslip's own list.
- Measured against uBlock Origin Lite on 11,140 of the web's busiest third-party requests: each stops 98.8% of ads and trackers, and neither blocks a needed file the other lets through (`docs/benchmark/`).

## 2.2.0 — 2026-12-25 (private build, not on the Chrome Web Store)
- uBlock Origin's lists now work on every site, not only on YouTube: about 11,000 more request rules, hiding rules for thousands more sites, and its page scripts for 23,000 sites, which stop pop-up tabs and "turn off your ad blocker" walls. The scripts load only on the sites that need them, so other pages stay as fast as before.
- Known scam and malware sites on those lists are blocked. Chrome shows its own "blocked by an extension" page; "Pause on this site" opens it anyway.
- New in the side panel, "Also hide", both off until you switch them on: cookie notices, and YouTube's Shorts shelves and Premium offers.
- Left out on purpose: every rule in those lists about paywalls, sign-in, paid plans, age checks or captchas.
- Hiding rules can now do more than hide: take a box out, give a page its scroll bar back, or look at an element's neighbours. That is what most cookie boxes and overlays need.

## 2.1.0 — 2026-12-25 (private build, not on the Chrome Web Store)
- YouTube: if an ad plays anyway, Clearslip mutes it, covers it with "Skipping an ad" and skips it, usually within a second. Your volume is never changed or saved. If it can't tell the ad from your video, it only mutes and covers.
- The popup also says when YouTube is holding a video back, and "Report a problem" says which kind of YouTube page it was (never which video).
- Experiment, not in the ordinary build: Strong mode takes the ads out before the page receives YouTube's data. Only in a copy built with `update-strong.cmd`; see `docs/YOUTUBE.md`.

## 2.0.0 — 2026-12-24 (private build, not on the Chrome Web Store)
- YouTube: uBlock Origin's rules are built in and are now what removes YouTube's ads. The people behind uBlock Origin keep up with YouTube every few days, so fixes no longer wait for Clearslip to work out its own. Clearslip's own script is still there: side panel > YouTube.
- New switch in the same place: "Ask again when YouTube refuses a video". On, as before. With it off, Clearslip only removes ads from what YouTube sends, never changes how a video is asked for, and a refused video stays refused.
- Pausing a site now always works on the first reload. About 1 time in 13, Chrome still blocked the page's very first requests.
- YouTube Premium: on a slow page, a refused video could be asked for again before the page said the account was Premium. No longer.
- "Report a problem" says which of the two YouTube scripts runs and how old its rules are.
- Filter rules with `$method` (three in EasyPrivacy) now work.
- Licence: a built Clearslip is now GPL-3.0 as a whole, because uBlock Origin's part is. Clearslip's own code stays MIT. See `NOTICE.md`.

## 1.5.0 — 2026-12-24 (private build, not on the Chrome Web Store)
- Installs without developer tools: `Clearslip.zip` holds three files to double-click (install, update, uninstall). No Node, Git or administrator rights. The installer says first that ad blocking breaks YouTube's terms.
- Updates by itself, if you say yes: a daily check, for your Windows account only, downloads the newest version, checks it, and keeps the old one if anything is wrong. Clearslip notices the new files and switches to them without a click, settings kept.
- Export and import of your settings (paused sites and hidden items) in the side panel, for a move to another folder, PC or Chrome profile. Import only adds.
- The popup says how YouTube is doing: playing without ads, an ad got through, refused, or Premium.
- Accounts with YouTube Premium see no ads, so Clearslip leaves YouTube alone there.
- Nothing of Clearslip's own is left for a page to find. Before, the address of its YouTube script showed up in the page's own error reports, and it sent a message under its own name.
- "Report a problem" copies a short text to send to Vin. It no longer opens a GitHub page.

## 1.4.0 — 2026-12-11 (personal build, not on the Chrome Web Store)
- Personal use only: Clearslip is coming off the Chrome Web Store (Vin's decision, 11 Dec 2026). Build it with `update.cmd` and load `dist/` unpacked; see README.
- YouTube: when YouTube refuses a video with "Something went wrong. Please try again later." (error 282054944), Clearslip asks YouTube for the same video again in a playback context that carries no ads and reloads it at the same spot, trying up to three ways and keeping the one that works for the rest of the tab. It also stops the player's own "abnormality" check from marking a video unplayable, and skips a fixed 17-second wait before playback. See `docs/YOUTUBE.md`.
- Procedural element hiding (from the 1.4 branch): EasyList `#?#` rules (`:has-text`, nested `:has`) now hide leftover ad boxes on the sites they name.
- Updating: `update.cmd` pulls, installs and builds in one double-click; a failed build keeps the previous working copy in `dist/`.

## 1.3.0 — 2026-12-06
- YouTube: harder to detect. Every hook now looks and behaves exactly like the browser's own function (name, length, text), errors reach the page unchanged, and helper frames YouTube creates are covered too. YouTube data read as text (`Response.text()`) is cleaned as well, and a page-defined getter on the first page's data no longer slips past.
- Stand-ins for blocked ad scripts: when a list blocks Google's ad tag or IMA video-ad SDK (and a few others), the page gets a small Clearslip stand-in instead, so video players and layouts keep working. Kept in their own rule set so future list-only updates still qualify for fast store review.
- Lists refreshed (EasyList and EasyPrivacy, 6 Dec 2026); filters for sites such as `google.*` now apply across that site's main country domains instead of being skipped; list files are hash-checked at build time.
- Reliability: pausing or resuming a site saves only after every change took effect, and rolls back otherwise; the paused-sites list is cached instead of read for every blocked request; the receipt keeps its place when Chrome restarts the background worker; "Hide something" only accepts a pick from a picker you opened.
- Permissions: `activeTab` removed (not needed). Test-only popup switches are no longer in the release build.
- Store text: no "exactly"; privacy policy notes that saved "Hide something" rules are counted locally.

## 1.2.0 — 2026-11-28
- Reliability: pausing a site is also shown as paused on its subdomains, and turning a subdomain back on also turns on the paused parent site; site rules are applied before the pause is saved, and are re-checked every time the worker starts; a rule failure no longer stops YouTube registration; IP-address hosts are treated as one host; the receipt marks when its 200-host cap dropped hosts ("200+"), survives a full session store by dropping the oldest tabs, and writes its last change when the worker stops; a saved "Hide something" rule that now matches more than 3 elements is skipped (kept stored).
- YouTube: also m.youtube.com, music.youtube.com and youtube-nocookie.com embeds (pause per host); more ad formats and delivery paths (plain-text XHR responses, data redefined by the page); a faster ad check; and if YouTube still refuses playback, the popup says so and offers "Pause on YouTube". The YouTube script fails open: if it ever hits an error, YouTube gets its data unchanged. Checked on real YouTube (`npm run test:yt`: 3 videos, reloads, Shorts, m.youtube.com; no ads, no wall).
- Pop-up ads: popular link destinations that EasyList lists as pop-up hosts (bit.ly, t.co, t.ly, AliExpress links, Temu, Binance, BitChute links) are allowed, so normal links to them open (`npm run audit:popup`, checked against the Tranco top 10,000).
- Upgrade from 1.0.1 keeps paused sites and saved "Hide something" rules (`npm run test:upgrade`).
- Safety: sign-in and payment pop-ups (Google, Apple, Microsoft, PayPal, Stripe, Auth0, Facebook, GitHub, Discord) are never blocked as pop-up ads. `npm run check` now fails on mismatched versions, ruleset budgets or a changed ruleset file set; `npm run test:zip` checks the zip and runs the smoke test from it; `npm run lists:update` prints what changed.
- New: "Report a problem" in the popup copies diagnostics (version, mode, paused, browser, page host only, blocked counts) and opens a prefilled GitHub issue form on your click. Clearslip sends nothing itself.
- Accessibility: side panel focus rings and reduced-motion support; popup footer buttons are 48 px tall.
- Docs: privacy policy and store listing for 1.2.0; the unsupported "load faster" claim is gone.

## 1.1.1 (2026-11-28)
- YouTube: the "Ad blockers are not allowed" warning is removed under every name YouTube uses for it (any `...EnforcementMessageViewModel`), also when sent as a pop-up command.
- YouTube: YouTube's ad-blocker test script (`static.doubleclick.net/instream/ad_status.js`) is no longer blocked on youtube.com, so the test passes. It only sets a flag.
- Pop-up and pop-under ads: EasyList `$popup` filters for whole ad hosts now block the ad tab (third-party top-level navigations only). They were skipped before.

## 1.1.0 (2026-11-21, not released to the store)
- YouTube's own video, feed, search, Shorts and masthead ads and Premium promos are removed from YouTube's page data (`src/youtube.ts`).
- Lists refreshed; Edge support.

## 1.0.1 (2026-11-14)
- Back/forward-cache restore resets the receipt.
