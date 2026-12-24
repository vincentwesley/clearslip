# Clearslip 2: plan

Written 2026-12-24. Planning only: nothing below is built yet. Evidence and links: [RESEARCH.md](RESEARCH.md), section "2026-12-24". The first plan, finished with 1.3.0, is in [PLAN-1.0.md](PLAN-1.0.md).

## In short
Clearslip becomes a private-use ad blocker for Vin and a few friends, on Chrome and Edge on Windows, off the Chrome Web Store. It already blocks ads and trackers on ordinary sites about as well as uBlock Origin Lite in our own benchmark. What it lacks is a YouTube part that is fixed quickly every time YouTube changes, and an install and update that needs no developer tools.

Three changes do most of the work:
1. **Use the YouTube rules that uBlock Origin's volunteers maintain**, instead of rewriting each fix ourselves. This needs Clearslip's builds to be GPLv3 (decision 1).
2. **Deliver YouTube fixes on their own**, as a small file the extension picks up by itself, separate from full versions (decision 2).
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
- Getting past captchas, sign-in, age checks, private videos, copy protection, or Premium features such as downloads and background play.
- Sponsor segments that creators read out themselves (SponsorBlock does this well).
- The YouTube phone and TV apps: a browser extension can't reach them.
- A Firefox version. uBlock Origin already works at its best there, so Clearslip would only be a weaker copy.
- Any extension store, advertising the project, or making money from it.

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

## What leaving the store changes
| Now possible | Still not possible |
|---|---|
| YouTube fixes go out in minutes, with no review | Chrome still only allows Manifest V3, so requests can't be rewritten in flight, only blocked, redirected or patched inside the page |
| Chrome's `userScripts` API can run a fix that arrived after install | Each person must turn on Developer mode, and "Allow User Scripts" for those fast fixes |
| The receipt can use Chrome's debug-only rule matching for exact results | Chrome doesn't update unpacked extensions by itself; we have to |
| | One-click install from a website: on Windows, off-store installs need a company-managed PC |
| | YouTube's terms still apply, store or not |

## Architecture
| Part | What it is | State |
|---|---|---|
| Network rules | EasyList, EasyPrivacy and our Singapore list compiled into Chrome's blocking rules by our own compiler | Built. M5 adds uBlock Origin's lists |
| Hiding rules | CSS, text-matching rules, "Hide something on this page" | Built (text matching is in PR #4). M5 adds layout repairs |
| YouTube engine | Two engines behind one switch: `upstream` (uBlock Origin's scriptlets and YouTube rules, built from a pinned commit) and `own` (today's `src/youtube.ts`). Only one ever runs, because two would keep reloading each other's videos | `own` built, `upstream` M2 |
| Fix packs | One versioned file holding the YouTube rules, applied through `userScripts`, for YouTube addresses only. The packaged copy is the baseline when no pack is present | M3 |
| Safety net | Handles an ad that gets through | M4 |
| Health | Knows whether YouTube is fine, slow, leaking ads or refusing, and shows it in the popup | Basic version M1, full M4 |
| Installer and updater | A zip with two double-click files | M1 |
| Popup, receipt, pause | As today | Built |

GPL code lives in `vendor/ubo/` with its own notices, and is not mixed into `src/`. Clearslip's own code stays MIT; a built Clearslip that includes the vendor folder is GPLv3 as a whole.

## YouTube: the approach and its fallbacks
Each step runs only when the one above it failed.
1. **No ads scheduled.** The ad list is removed from YouTube's data before the player reads it, and the video is requested in a form that carries no ads.
2. **Refused or stuck.** On "Something went wrong" or a fake-buffering stall, the same video is reloaded at the same second with the next known request form. At most a few tries, never a loop. Playlists keep their place. A captcha is left for the person.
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
1. **Upstream watcher.** A scheduled GitHub job checks uBlock Origin's YouTube rules every 6 hours. On a change it builds a new fix pack, runs the tests, and opens one pull request that shows the difference in plain text. Free on a public repo. It commits under the vincentwesley identity, like every commit here. A scheduled job needs Vin's OK, and a yes to decision 4 is that OK.
2. **Release.** Vin taps Merge, and the pack is published (decision 4). A bad pack is undone by reverting that merge.
3. **Delivery.** Clearslip checks for a new pack every 6 hours, and at once (at most every 15 minutes) when YouTube fails. It applies without a restart.
4. **Rollback on the PC.** The last pack that worked is kept. If a new one makes videos fail that played before, Clearslip goes back to it and says so.
5. **People.** "Report a problem" copies a short text with versions, the failing step and the engine, never the video or the account.

uBlock Origin Lite packages its YouTube fixes a median of 2.7 days (up to 7.6) after they're written, before store review. A same-day tap beats that.

A pack can only run on YouTube addresses, has a size limit and a minimum engine version, and comes over HTTPS from this repo only. It still runs code inside YouTube pages, so whoever controls the GitHub account controls it: two-step sign-in on that account is a must, and only merged, reviewed packs are published.

## Other sites
- Add uBlock Origin's own filter lists and scriptlets, which cover most "please turn off your ad blocker" walls that EasyList alone misses.
- Add its cookie-notice and annoyance lists, off by default, one switch each.
- **Empty boxes.** Collapse ad slots that end up empty. For pages where hiding isn't enough, such as the right-hand columns on CNA and Mothership, the Singapore list gets layout repairs per site (let the article use the space), each with a small test page and a note of when it was last checked.
- The popup's "Hide something" also learns to work inside frames and with the keyboard.

## Privacy
- Clearslip sends nothing about the person: no history, no addresses, no identifier, no counts.
- With decision 2 it makes one kind of request: downloading the fix pack from GitHub, with no cookies and nothing added to the address. GitHub sees an IP address, as with any download. A switch turns it off.
- The updater downloads releases from GitHub in the same way.
- `docs/PRIVACY.md` changes in the same pull request that adds the first request, not after.

## Install and update on Windows
**Install, once (about 4 steps):**
1. Download `Clearslip.zip` from the latest GitHub release and unzip it.
2. Double-click `Install Clearslip.cmd`. It copies Clearslip to a fixed folder in the user's own profile (no admin rights), copies that path, and opens the extensions page.
3. Turn on Developer mode, press Load unpacked, paste the path.
4. On Clearslip's details page, turn on "Allow User Scripts" (from M3).

Windows may warn about the unsigned file. Removing that warning needs a paid certificate, so we don't.

**Update:**
- YouTube fixes arrive by themselves (above).
- Full versions: the installer offers a small daily task, for that user only, that downloads the newest release, checks its SHA-256 and replaces the files. Clearslip notices the new files and reloads itself. This self-reload was tried on Chrome 159 for this plan and works with no click.
- `Update Clearslip.cmd` does the same by hand, and `Uninstall Clearslip.cmd` removes the task and the folder.

**Existing data:** paused sites and "Hide something" rules must survive. Chrome ties them to the folder an unpacked extension was loaded from, so 1.5 first adds Export and Import, and only then does the new folder and a fixed extension ID come in. The upgrade test keeps covering this.

## Tests
| Where | What |
|---|---|
| Cloud, every change | Unit tests, compiler against the Ghostery oracle, stand-in YouTube pages for each step of the fallback list, saved-data upgrades, fix pack accept, reject and roll back |
| Cloud, real Chrome | Install, self-reload, "Allow User Scripts" on and off, script order. Works in the builder's cloud with Google Chrome 159 in a container |
| GitHub's free Windows machines | The three `.cmd` files, folders with spaces, a second install over the first, uninstall |
| Vin's PC only | Real YouTube (the cloud is refused, and automated visits get a bot check), signed-in accounts, Windows' warnings, real CNA and Mothership pages |

Vin's part is a 5-minute checklist per full version: five videos, one playlist, one Short, one live stream, one embed, signed in and signed out.

## Milestones
Each one ships on its own and is useful by itself.

**M1. Works today, installs easily (1.5).** The YouTube fix from PR #4 confirmed on real YouTube; Premium accounts left alone; YouTube status in the popup; Export and Import; the zip with install, update and uninstall; self-reload; fixed ID.
*Done when* a PC with no Node or Git goes from download to an ad-free video, and moves from 1.5.0 to 1.5.1 with no click and its settings intact.

**M2. Upstream YouTube engine (2.0).** uBlock Origin's YouTube rules and scriptlets built in from a pinned commit; GPLv3 notices; the engine switch.
*Done when* every stand-in page passes on both engines, and a week on Vin's PC shows no more leaks or stalls than uBlock Origin Lite.
*Needs decision 1.* On a no, M2 becomes bringing our own engine up to date (stall detection, embeds, playlists), and each later fix takes a coding session.

**M3. Fix packs (2.1).** The pack format, the watcher, publishing, delivery and rollback.
*Done when* a test pack merged on GitHub reaches an installed Clearslip with no restart, and a deliberately broken one is rolled back by itself.
*Needs decisions 1 to 4.* Unknown to settle first: whether every upstream YouTube rule behaves the same when run through `userScripts`; if one doesn't, it waits for a full version.

**M4. Safety net (2.2).** Steps 3 and 4 of the fallback list, full health states, a better problem report.
*Done when* a leaked ad on a stand-in page is muted, covered and skipped within a second, and normal videos are never touched in a one-hour run.

**M5. Everything else on the web (2.3).** uBlock Origin's lists and scriptlets for other sites, optional annoyance lists, empty-box repairs for CNA and Mothership, frame and keyboard support in "Hide something".
*Done when* the benchmark is rerun against uBlock Origin Lite and Clearslip is level or better on blocked third parties with no broken page, and both news sites use the freed space.

**M6. Finish (2.4).** Lower the page cost of the generic hiding rules (about 35 ms on a heavy page), a security review of the updater and packs, a one-page guide for friends with pictures.
*Done when* the guide gets someone who has never installed an unpacked extension through without help.

After M6: only YouTube fixes and real bugs.

## Nullroute (EXT-21)
Fold it into Clearslip. Clearslip was built from that very idea: its first plan carried the ID EXT-21, and the list compiler, element zapper, per-site switch, transparency receipt, Singapore list and benchmark against uBlock Origin Lite and AdGuard all exist here. A second project would rebuild the same thing. One piece is new, a filter for low-quality results in Google and Bing. It doesn't help with ads, so it stays out unless Vin wants it later.

## Decisions for Vin
| # | Question | Recommended | Why, and the other choice |
|---|---|---|---|
| 1 | Use uBlock Origin's GPLv3 code and lists for YouTube and more? | **Yes** | Fixes made by people who do this daily and tested by a very large user base, instead of a coding session on each of about 33 days in 7 months. Cost: built versions become GPLv3, their source must be available to whoever gets a copy, and the YouTube part is no longer all our own work. Otherwise: stay all-MIT and slower to recover |
| 2 | May Clearslip download its YouTube fix file? | **Yes, with an off switch** | Today it makes no requests at all. Without this, every YouTube fix waits for a full update |
| 3 | Public or private repo? | **Keep it public, and don't promote it** | Friends and the updater can download with no account, GitHub's checks stay free, and GPL source is covered. Cost: anyone can read it, YouTube included. Private instead means adding each friend on GitHub or sending zips by hand, no automatic fixes, and limited checks. A middle way is a private repo plus a public one with only the built files and their source |
| 4 | Who releases a YouTube fix? | **Vin, with one tap on Merge** | Nothing reaches friends' browsers unseen. Otherwise: publish by itself when the tests pass, which is faster but runs someone else's change unread |
| 5 | Fold Nullroute into Clearslip? | **Yes** | Same idea, already built here |

If the answers are yes, M1 also updates `CLAUDE.md`, which today forbids GPL code and any network request, and its "Done when" line, to: *Clearslip installs from a zip on a PC with no developer tools, updates itself, plays YouTube without ads on Vin's PC for two weeks in a row with every break fixed within two days, and leaves no empty ad columns on CNA and Mothership.*

## Legal and account notes
Not legal advice.
- YouTube's terms forbid circumventing or interfering with the service, and its help page says ad blocking breaks them. Everyone who installs Clearslip should be told that first, in the guide and in the installer.
- Ad blockers are widely used and openly hosted, but the law isn't settled everywhere: a German case on ad blockers and copyright was reopened in 2025. Singapore's Copyright Act has rules on getting around access controls. We didn't find a ruling that applies them to ad blocking.
- If GitHub or YouTube ever asks for the repo to come down, it comes down first and we talk after.
- Filter lists and code keep their credits: The EasyList authors, and Raymond Hill and the uBlock Origin contributors.
