# Clearslip 2: plan

Written 2026-12-24, updated the same day with Vin's answers. **M1, M2, M4, M5 and M6 are built** (1.5.0 to 2.4.0), and 2.5.0 finishes it in place of M3.

> **Changed on 1 January 2027.** Vin: "personal use only, it's not going on the Chrome Web Store". With one PC and no friends to reach, three things in this plan are settled differently (2.5.0):
> - **M3 (fix packs) is not built.** The goal stays: a YouTube fix arrives without a reinstall and without work. It is met by decision 4's watcher, which opens one pull request per fix, and by `update.cmd`, which brings the PC up to date once a day by itself. A pack would have been some hours quicker, and would have needed a download address, a signing key to keep safe, a second way to run code in YouTube's pages and the "Allow User Scripts" switch.
> - **The download page, the zip for friends and Cloudflare are parked**, not deleted. They work and are tested.
> - **"Refreshed daily" for the other lists** became: with every YouTube fix, and at least every 14 days.
>
> Everything below is the plan as written in December.

 Evidence and links: [RESEARCH.md](RESEARCH.md), section "2026-12-24". What the law says: [legal-notes.md](legal-notes.md). The first plan, finished with 1.3.0, is in [PLAN-1.0.md](PLAN-1.0.md).

## In short
Clearslip becomes a private-use ad blocker for Vin and a few friends, on Chrome and Edge on Windows, off the Chrome Web Store. It already blocks ads and trackers on ordinary sites about as well as uBlock Origin Lite in our own benchmark. What it lacks is a YouTube part that is fixed quickly every time YouTube changes, and an install and update that needs no developer tools.

**What comes first:** how well it works for Vin and his friends. It is never published in a store, never promoted, and there is no public case study (Vin, 24 Dec). Nothing in the plan is shaped by how it would look in public.

Three changes do most of the work:
1. **Use the YouTube rules that uBlock Origin's volunteers maintain**, instead of rewriting each fix ourselves. This makes Clearslip's builds GPLv3 (decision 1: yes).
2. **Deliver YouTube fixes on their own**, as a small file the extension picks up by itself, separate from full versions (decision 2: yes).
3. **Install once from a zip**, with no Node or Git, then update without anyone doing anything.

## Goals
- YouTube on desktop plays without pre-roll, mid-roll, feed, search, Shorts or masthead ads, for people who are signed in or not.
- When YouTube breaks that, videos still play, the popup says plainly what is wrong, and a fix arrives without a reinstall.
- Ads, trackers, pop-ups and the empty boxes they leave are gone on everyday sites, Singapore news sites included.
- Installing takes a few minutes once. Updating takes nothing.
- No account, no analytics, no data about what anyone watches or visits ever leaves the PC.

## Not in this plan
- **A promise that YouTube never notices.** Nobody can make it; see "How well this can hold".
- **Faking ad views or clicks.** That would be ad fraud. Clearslip only removes or skips ads.
- Getting past captchas, sign-in, age checks, paywalls, private videos, copy protection, or Premium features such as downloads and background play. These are the clearest legal lines ([legal-notes.md](legal-notes.md)), so no list or rule that does any of this is ever added.
- **Rewriting YouTube's own program files.** AdGuard's desktop apps do it and "Strong mode" below could, but changing a site's program code is what the German ad blocker case is about. Clearslip changes the data that lists the ads, never the player's code.
- A public case study, a store page or a project page.
- Sponsor segments that creators read out themselves (SponsorBlock does this well).
- The YouTube phone and TV apps: a browser extension can't reach them.
- A Firefox version. uBlock Origin already works at its best there, so Clearslip would only be a weaker copy.
- Any extension store, advertising the project, or taking money for it in any form, donations included.

## How well this can hold
What the sources show:
- uBlock Origin's list for urgent fixes changed its YouTube rules on **33 different days between 1 June and 24 December 2026** (41 commits). They come in waves: 14 commits in October, none from 30 November to 24 December.
- Its maintainers call the "fake buffering" delays (about 4 to 24 seconds before a video starts) **account-based**, with "nothing we can do further" for affected accounts.
- YouTube's help page says blocking ads breaks its terms and that it may block playback. Its terms also let it suspend an account for material or repeated breaches.
- For ads stitched into the video itself, AdGuard says there is "no foolproof remedy".

What we infer from that:
- In quiet weeks it should simply work. In a wave, expect hours to a few days of delays, a leaked ad or a refused video until the fix lands.
- YouTube's servers know which videos were played with no ad shown. Hiding that would need faked ad views, which is ruled out. So "harder to notice" is achievable and "undetectable" is not.
- Using a signed-in account always carries some risk to that account. We found no report of a ban for ad blocking in what we read, which isn't proof that it can't happen.

Backup for a bad week: Firefox with uBlock Origin.

## Using the freedom of not publishing
A store version has to pass review, do one narrow thing, ask for few permissions and carry all its code inside the package. None of that applies here. This is what we take from it, best value first:

| What we can do now | What it gives | What it costs in safety, and what we do about it | When |
|---|---|---|---|
| Run a YouTube fix that arrived after install (`userScripts`) | A fix in hours, with no review and no reinstall | Downloaded code runs inside YouTube pages. Only for YouTube addresses, only from our own address, signed, merged by Vin, undone by itself if it breaks videos | M3 |
| Full YouTube scriptlets that change how a video is asked for | The part that ends "Something went wrong" and the fake buffering | Breaks YouTube's terms, and is the one legally unsettled part. Own switch in settings | M2 |
| **Strong mode:** clean YouTube's answers before the page receives them (`chrome.debugger`) | Nothing changed inside the page, so there is nothing there for YouTube's scripts to find (its servers still see that no ad played). The nearest thing left to what the old uBlock Origin could do. **Tried on Chrome 159: works**, see below | A very powerful permission, which can read everything in a tab it is attached to. Only ever attached to YouTube tabs, off by default, tried on Vin's PC first | M4, kept only if it beats the normal mode |
| Refresh the ordinary ad lists daily | Other sites stay fixed between versions. Today a list is as old as the last build | Rules only, no code. A broken list is refused and the old one stays | M5 |
| Several jobs in one extension: ads, cookie notices, empty boxes, YouTube clutter such as Premium pop-ups and the Shorts shelf | One install instead of four | None of note. Each is a switch; ads on, the rest off | M5 |
| Exact receipt through Chrome's debug-only rule matching | Right counts per rule instead of our own reconstruction | None: works only for unpacked extensions, which this is | M5 |
| No shared fingerprint: each install gets its own random names for anything a page could look for | A site can't test for "Clearslip" | None | M1 |

**Strong mode, what our test showed** (24 Dec, Chrome 159 on Linux, a stand-in page, not real YouTube): the ad list was gone from the page and from later data before the page's own code saw either. Three limits: the *first* page in a new tab loads before Clearslip can attach, so the normal mode still has to handle that one; it added about 0.13 seconds to a 0.9 MB answer; and Chrome shows a "started debugging this browser" bar on every tab unless Chrome is started from a shortcut with a special switch. The installer can make that shortcut, but the bar also warns about *other* extensions using the same power, so hiding it is each person's choice.

**Looked at and turned down**
- *Managing friends' browsers with company policies.* It would bring silent installs and updates, and request blocking as in the old uBlock Origin. Google says it needs a PC joined to a company domain, and it would give Vin control over his friends' browsers.
- *Taking uBlock Origin's lists straight from its servers, as uBlock Origin does.* Faster still, and Vin wouldn't need to tap anything. It would run changes nobody here has seen, against decision 4. Worth another look if the taps become a chore.
- *A Chrome of our own.* A browser needs security fixes every week; no hobby project should take that on.

**Still not possible, store or not:** Chrome only allows Manifest V3; each person must turn on Developer mode, and "Allow User Scripts" for fast fixes; Chrome never updates such an extension by itself, so we do; and YouTube's terms still apply.

## Architecture
| Part | What it is | State |
|---|---|---|
| Network rules | EasyList, EasyPrivacy and our Singapore list compiled into Chrome's blocking rules by our own compiler | Built, uBlock Origin's lists included (2.2.0) |
| Hiding rules | CSS, text-matching rules, "Hide something on this page" | Built (text matching is in PR #4). M5 adds layout repairs |
| YouTube engine | Two engines behind one switch: `upstream` (uBlock Origin's scriptlets and YouTube rules, built from a pinned commit) and `own` (today's `src/youtube.ts`). Only one ever runs, because two would keep reloading each other's videos | Both built (2.0.0): uBlock Origin's by default, the switch is in the side panel |
| Fix packs | One versioned file holding the YouTube rules, applied through `userScripts`, for YouTube addresses only. The packaged copy is the baseline when no pack is present | M3 |
| Strong mode | Cleans YouTube's data on its way in, through `chrome.debugger`. An extra layer over either engine | Built as an experiment (2.1.0), in its own build |
| Safety net | Handles an ad that gets through | Built (2.1.0) |
| Health | Knows whether YouTube is fine, slow, leaking ads or refusing, and shows it in the popup | Built (2.1.0) |
| Installer and updater | A zip with three double-click files | M1 |
| Popup, receipt, pause | As today | Built |

GPL code lives in `vendor/ubo/` with its own notices, and is not mixed into `src/`. Clearslip's own code stays MIT; a built Clearslip that includes the vendor folder is GPLv3 as a whole.

## YouTube: the approach and its fallbacks
Each step runs only when the one above it failed.
1. **No ads scheduled.** The ad list is removed from YouTube's data before the player reads it, and the video is requested in a form that carries no ads.
2. **Refused or stuck.** On "Something went wrong" or a fake-buffering stall, the same video is reloaded at the same second with the next known request form. At most a few tries, never a loop. Playlists keep their place. A captcha is left for the person. This is the legally unsettled part, so it has its own switch; with it off, step 3 takes over.
3. **An ad plays anyway.** Mute it, cover it with a plain "Skipping an ad" panel, and jump to its end or press YouTube's own Skip button.
4. **An ad stitched into the video.** Where YouTube's own player labels it as an ad, jump past it (uBlock Origin does this today). Where it isn't labelled, it plays, and the popup says so.
5. **Nothing works.** The popup says "YouTube is blocking playback", offers "Pause on YouTube", and looks for a fix pack right away.

Rules that keep it hard to notice and safe:
- Run before YouTube's first script, so there is nothing to lock out. Chrome does this for registered scripts; confirmed on Chrome 159.
- Change as little as possible, look like the browser's own functions, add nothing visible to the page except in step 3, and expose no fixed extension address.
- Do nothing at all for people with YouTube Premium.
- Any error in our code leaves YouTube's data untouched.
- Clearslip and another ad blocker shouldn't both run on YouTube. The popup warns if a second one seems to be active.

## Noticing a break and fixing it fast
1. **Upstream watcher.** A scheduled GitHub job checks uBlock Origin's YouTube rules every 6 hours. On a change it builds a new fix pack, runs the tests, and opens one pull request that shows the difference in plain text. Each check takes about a minute, so about 120 minutes a month of the allowance his private repos share, and it can't start before 1 January. It commits under the vincentwesley identity, like every commit here. A scheduled job needs Vin's OK, and his yes to decision 4 is that OK.
2. **Release.** Vin taps Merge, and the pack is published (decision 4). A bad pack is undone by reverting that merge.
3. **Delivery.** Clearslip checks for a new pack every 6 hours, and at once (at most every 15 minutes) when YouTube fails. It applies without a restart.
4. **Rollback on the PC.** The last pack that worked is kept. If a new one makes videos fail that played before, Clearslip goes back to it and says so.
5. **People.** "Report a problem" copies a short text with versions, the failing step and the engine, never the video or the account.

uBlock Origin Lite packages its YouTube fixes a median of 2.7 days (up to 7.6) after they're written, before store review. A same-day tap beats that.

A pack can only run on YouTube addresses, has a size limit and a minimum engine version, is signed so that a swapped or edited file is refused, and comes over HTTPS from one address only (decision 3). It still runs code inside YouTube pages, so whoever controls the GitHub account and the signing key controls it: two-step sign-in on that account is a must, the key is stored only as a secret (one step for Vin in M3), and only merged, reviewed packs are published.

## Other sites
- Add uBlock Origin's own filter lists and scriptlets, which cover most "please turn off your ad blocker" walls that EasyList alone misses.
- Add its cookie-notice and annoyance lists, off by default, one switch each.
- **Empty boxes.** Collapse ad slots that end up empty. For pages where hiding isn't enough, such as the right-hand columns on CNA and Mothership, the Singapore list gets layout repairs per site (let the article use the space), each with a small test page and a note of when it was last checked.
- The popup's "Hide something" also learns to work inside frames and with the keyboard.

## Privacy
- Clearslip sends nothing about the person: no history, no addresses, no identifier, no counts.
- It makes one kind of request: downloading fix packs, and later list updates, with no cookies and nothing about the person in the address. The host sees an IP address, as with any download. A switch turns it off.
- The updater downloads new versions in the same way.
- No log of who downloads what is kept on purpose. If friends get a shared code for the download, it is the same code for everyone, so it identifies nobody.
- `docs/PRIVACY.md` changes in the same pull request that adds the first request, not after.

## Install and update on Windows
**Install, once (about 4 steps):**
1. Download `Clearslip.zip` from the link Vin sends and unzip it.
2. Double-click `Install Clearslip.cmd`. It copies Clearslip to a fixed folder in the user's own profile (no admin rights), copies that path, and opens the extensions page.
3. Turn on Developer mode, press Load unpacked, paste the path.
4. On Clearslip's details page, turn on "Allow User Scripts" (from M3).

The installer first says, in two sentences, that this breaks YouTube's terms and that YouTube may act on the account used.

Windows may warn about the unsigned file. Removing that warning needs a paid certificate, so we don't.

**Update:**
- YouTube fixes arrive by themselves (above).
- Full versions: the installer offers a small daily task, for that user only, that downloads the newest release, checks its SHA-256 and replaces the files. Clearslip notices the new files and reloads itself. This self-reload was tried on Chrome 159 for this plan and works with no click.
- `Update Clearslip.cmd` does the same by hand, and `Uninstall Clearslip.cmd` removes the task and the folder.

**Existing data:** paused sites and "Hide something" rules must survive. Chrome ties them to the folder an unpacked extension was loaded from. So `dist/` stays where it is, and 1.5 adds Export and Import for the move to the installed folder. The upgrade test keeps covering this.

**The fixed ID, as built in 1.5:** the ID comes from the fixed folder. It is the same on every start and after every update, and different on every PC. The other way, a `key` in the manifest, would give every copy the same ID: something a site could look for, and a new ID (so empty storage) for the copy Vin has now.

## Tests
| Where | What |
|---|---|
| Cloud, every change | Unit tests, compiler against the Ghostery oracle, stand-in YouTube pages for each step of the fallback list, saved-data upgrades, fix pack accept, reject and roll back |
| Cloud, real Chrome | Install, self-reload, "Allow User Scripts" on and off, script order. Works in the builder's cloud with Google Chrome 159 in a container |
| GitHub's Windows machines, from 1 January and only when the `.cmd` files change | The three `.cmd` files, folders with spaces, a second install over the first, uninstall. A Windows minute costs more of the allowance than a Linux one ($0.010 against $0.006) |
| Vin's PC only | Real YouTube (the cloud is refused, and automated visits get a bot check), signed-in accounts, Windows' warnings, real CNA and Mothership pages |

Vin's part is a 5-minute checklist per full version: five videos, one playlist, one Short, one live stream, one embed, signed in and signed out.

## Milestones
Each one ships on its own and is useful by itself.

**M1. Works today, installs easily (1.5).** The YouTube fix from PR #4 confirmed on real YouTube; Premium accounts left alone; YouTube status in the popup; Export and Import; the zip with install, update and uninstall, with the notice about YouTube's terms; the `clearslip-files` Worker that serves it; checks that skip drafts and docs, to spare the allowance; self-reload; fixed ID; names no page can test for.
*Done when* a PC with no Node or Git goes from the link to an ad-free video, and moves from 1.5.0 to 1.5.1 with no click and its settings intact.

**M2. Upstream YouTube engine (2.0).** uBlock Origin's YouTube rules and scriptlets built in from a pinned commit; GPLv3 notices; the engine switch.
*Done when* every stand-in page passes on both engines, and a week on Vin's PC shows no more leaks or stalls than uBlock Origin Lite.
The switch for asking again after a refusal is part of this.
*Built 24 Dec 2026 (2.0.0).* Both engines pass every stand-in page. The week on Vin's PC is still to do. Found while building: one of uBlock Origin's rules lists the video links that look wrong *by date* and would have blocked every video from 15 January 2027 in a copy that isn't refreshed, so it is left out, and M3's watcher has to refuse rules with a date in them too.

**M3. Fix packs (2.1).** The pack format, signing, the watcher, publishing, delivery and rollback.
*Done when* a test pack merged into `main` reaches an installed Clearslip with no restart, and a deliberately broken one is rolled back by itself. An edited pack is refused.
*Needs* the repo private, the Worker connected, and one secret from Vin (the signing key). Unknown to settle first: whether every upstream YouTube rule behaves the same when run through `userScripts`; if one doesn't, it waits for a full version.

**M4. Safety net and Strong mode (2.2).** Steps 3 and 4 of the fallback list, full health states, a better problem report, and Strong mode as an experiment.
*Done when* a leaked ad on a stand-in page is muted, covered and skipped within a second, and normal videos are never touched in a one-hour run. Strong mode stays only if a week on Vin's PC shows fewer stalls or leaks than without it; otherwise it is removed, permission included.
*Built 25 Dec 2026 (2.1.0).* The safety net (`src/ytnet.ts`) runs with both engines. Strong mode (`src/strong.ts`) is only in a build made with `update-strong.cmd`: the ordinary build and the installer have neither its code nor its permission, so friends are never asked for it.

**M5. Everything else on the web (2.2 and 2.3).** *Built in 2.2.0:* the lists, the scriptlets and the two switches. *Built in 2.3.0:* the exact receipt, empty boxes and columns, "Hide something" on frames and by keyboard, the comparison with uBlock Origin Lite (level). *Left:* a daily refresh, which waits for the download address (M3), and a look at CNA and Mothership in a real Chrome (no cloud session can open them).
 uBlock Origin's lists and scriptlets for other sites, refreshed daily, optional annoyance and YouTube clutter lists, the exact receipt, empty-box repairs for CNA and Mothership, frame and keyboard support in "Hide something".
*Done when* the benchmark is rerun against uBlock Origin Lite and Clearslip is level or better on blocked third parties with no broken page, and both news sites use the freed space.

**M6. Finish (2.4).** *Built in 2.4.0:* a third off the hiding rules' cost (COMPILER-SPEC, "Generic cosmetic CSS cost"), [SECURITY-REVIEW.md](SECURITY-REVIEW.md), `installer/Guide.html`. *Left:* fix packs get their own review when M3 is built, and a friend who has never done this tries the guide. Lower the page cost of the generic hiding rules (about 35 ms on a heavy page), a security review of the updater, packs and Strong mode, a one-page guide for friends with pictures.
*Done when* the guide gets someone who has never installed an unpacked extension through without help.

After M6: only YouTube fixes and real bugs.

## Nullroute (EXT-21)
Folded into Clearslip (decision 5: yes). Clearslip was built from that very idea: its first plan carried the ID EXT-21, and the list compiler, element zapper, per-site switch, transparency receipt, Singapore list and benchmark against uBlock Origin Lite and AdGuard all exist here. One piece is new, a filter for low-quality results in Google and Bing. It doesn't help with ads, so it stays out unless Vin wants it later. Nothing is deleted.

## Decisions
Vin chose all five recommendations on 24 Dec 2026 ("Go with all five"), then changed number 3.

| # | Decision | What it means |
|---|---|---|
| 1 | **Use uBlock Origin's GPLv3 code and lists** for YouTube and more | Fixes made by people who do this daily, instead of a coding session on each of about 33 days in 7 months. Built versions become GPLv3: whoever gets a copy gets its source too, and may pass both on. The YouTube part is no longer all our own work |
| 2 | **Clearslip may download its fix files**, with an off switch | It makes no requests today. Without this, every YouTube fix waits for a full version |
| 3 | **Private repo, and an unlisted download link for friends** | Vin first chose public, then "Go private" the same day, once he had said it isn't being published. See "Going private" |
| 4 | **Vin taps Merge to release each YouTube fix** | Nothing reaches friends' browsers unseen |
| 5 | **Fold Nullroute in** | Same idea, already built here |

What he added the same day: take full advantage of not publishing, break no laws, put the quality of his private use first, and make no case study if that is a grey area. A write-up of getting past YouTube's checks is a grey area, so it is out.

### Going private
Changing the setting is Vin's own click (Vin Steps). Until then the repo is still public, and nothing in it should assume otherwise.

**Why:** a public repo with downloads is published. A private one offers the tool to far fewer people, and leaves nothing public to complain about. It doesn't settle the legal question by itself ([legal-notes.md](legal-notes.md)). Friends lose nothing: they open one link, with no account and the same number of steps. Adding them to the repo is not the way, because on a personal account they could also change the code.

**What the change does** (GitHub's documentation, read 24 Dec 2026)
| | After the switch |
|---|---|
| The three old releases (1.0.1, 1.2.0, 1.3.0) | Still there, but only people with access to the repo can open them. Nothing needs deleting. Copies people already downloaded stay out there: 4 downloads so far |
| Forks, stars, watchers | A public fork would stay public. There are none, and no stars or watchers to lose |
| Open pull requests (#4 to #10) and branches | Unchanged, and still mergeable |
| GitHub's checks | No longer unlimited. Private repos share a monthly allowance ($12 of run time on the free plan, about 2,000 Linux minutes), and Vin's is used up until 1 January. Until then no check runs here, so every test runs in the builder's cloud and is written in the pull request |
| Warnings about leaked keys in a push | These are free only for public repos. The builder runs a secret scan before every push instead |
| Links | The profile README links here (its waiting draft #7 already takes that line out). The store listing's privacy link points here, so the listing comes down first. DevPulse shows public repos only, so Clearslip drops off it by itself |
| "Report a problem" and `SECURITY.md` | They send people to GitHub pages that strangers and friends can't open any more. M1 changes the button to "copy this and send it to Vin" |
| `update.cmd` on Vin's PC | Keeps working. Git may ask him once to sign in to GitHub in the browser |

**Order, so nothing breaks**
1. Take the store listing down.
2. Make the repo private. This can happen any day after step 1. It doesn't wait for a merge, and no merge waits for it.
3. The builder finishes M1, the download part included, and Vin merges it.
4. Only then connect the repo to Cloudflare. Before M1 is merged there is nothing to serve, and Cloudflare would offer its own set-up changes instead.
5. Vin sends friends the link.

**The download place**
- One small Cloudflare Worker, `clearslip-files`, on the free plan, built by Cloudflare itself whenever something is merged into `main`. The free plan has 3,000 build minutes a month and uses none of GitHub's allowance. Draft branches don't build.
- It serves the zip, the matching source zip, the credits and, from M3, the fix packs. The code repo itself is never served.
- The files sit under a long random folder name that is only written into the repo **after** it is private. The front page shows nothing, and search engines are told to stay out. Anyone who has the link can download, so it is unlisted, not locked. If it ever leaks, a new folder name goes into the next version, and the old one keeps working until friends have moved.
- If the Worker is down, Clearslip keeps running on what it already has.

### What M1 also changes
`CLAUDE.md` today forbids GPL code and any network request; both rules are rewritten to match decisions 1 and 2. Its "Done when" becomes: *Clearslip installs from a zip on a PC with no developer tools, updates itself, plays YouTube without ads on Vin's PC for two weeks in a row with every break fixed within two days, and leaves no empty ad columns on CNA and Mothership.* `STORE-LISTING.md`, `UPLOAD-GUIDE.md` and `store/` are marked as history.

## Legal and account notes
Full notes with sources: [legal-notes.md](legal-notes.md). Not legal advice. In short:
- **Breaks YouTube's terms: yes.** The risk is to the account, up to suspension. Friends are told before they install.
- **Against the law in Singapore: we found nothing that says so for ad blocking**, and no case that tests it. The unsettled part is asking YouTube for a video again after it refused one.
- **Never for money.** Singapore's criminal offence here needs a commercial or financial motive, so nothing is ever charged or donated.
- The repo goes private, so nothing is on offer to the public.
- If GitHub, YouTube or anyone else asks for it to come down, it comes down first and we talk after.
- Lists and code keep their credits: The EasyList authors, and Raymond Hill and the uBlock Origin contributors.
