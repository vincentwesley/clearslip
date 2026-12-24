# Security review, 25 December 2026 (2.4.0)

A read of the whole of Clearslip: the extension, its installer and updater, the download page, the build and the GitHub checks. The review was done by Claude, in the same sessions that wrote much of the code, so it is not an outside opinion. It was read-only on everything that isn't Vin's. Nothing was tried on a live site.

## Who could do harm, and how
| Who | What they control | What must hold |
|---|---|---|
| Any web page | Its own page, addresses, text, timing | Can't run code in Clearslip, read what the person paused or hid, recognise the person, or change settings |
| A page whose tab was broken into through a hole in Chrome | Also the small part of Clearslip inside that page | Can only ask for its own page's hiding rules |
| Someone on the same network | The connection | Can't put another program in place of an update |
| A list author (EasyList, uBlock Origin) | Filter text, at build time | Only filters come out of it, never code |
| Whoever gets into Vin's GitHub or Cloudflare account | The next version | Not covered until fix packs are signed (M3): two-step sign-in on both accounts is the lock |

## Found and fixed
| # | Weight | What | Fix | Test |
|---|---|---|---|---|
| 1 | Medium (privacy) | An unpacked extension's id is made from its folder's path, which holds the Windows user name, so it is different for every person. 40 rules that work on every site answered a blocked `fetch` with a file inside Clearslip, and the page could read that file's address, id included: a mark that survives clearing cookies and is the same on every site. A script answer imported as a module gave it away too, in an error's text | Those answers now carry their content themselves (`data:`), and every stand-in script names itself without an address (`hideId` in `src/compiler/surrogates.ts`, `scripts/ubo-build.ts`) | `unseen.spec.ts` |
| 2 | Medium (function) | A page that Chrome loads ahead of a click sits in the tab of the page before it, and Clearslip took that page's site for its own: the wrong hidden items, pause and lists, and no tidying of empty ad boxes | The page says which site it is, only while it is loaded ahead, and says when it is shown | `prerender.spec.ts` |
| 3 | Low | Styles and scripts were sent to a frame by its number. If the frame moved on in that moment, the next page got them | Sent to the exact document that asked | all of `tests/e2e` |
| 4 | Low | The saved settings could be read from the part of Clearslip that runs inside every page. No page can reach that part, but a broken-into tab could | `storage.local.setAccessLevel`: Clearslip's own pages only | `unseen.spec.ts` |
| 5 | Medium (function) | "Is this only the word Advertisement?" said yes to any short text without Latin letters, so a box named like an ad with a line of Chinese or Thai in it was hidden. One crafted text also took it seconds to read | Only signs may stand between the words | `adnames.test.ts` |
| 6 | Low | "Hide something" listened to clicks and keys a page makes up. It could only mislead the outline; saving always needed a real press | Real ones only | picking as before: `zapper.spec.ts` |
| 7 | Low | The updater looked at the size of a download only once it was complete, so a wrong answer could fill the disk | Stops while downloading: 10 KB for the version, 30 MB for the zip; no redirects | `installer.test.ts` |
| 8 | Low | The daily check and a double-click at the same moment used the same folder and could undo each other | They take turns | `installer.test.ts` |
| 9 | Low | Uninstall deletes a folder with all that is in it. Windows PowerShell can follow a link inside it to somewhere else | Stops and says so when there is a link | `installer.test.ts` |

## Looked at, nothing to fix
- **Messages to the worker:** settings are only changed by Clearslip's own pages; a page's part is believed about nothing but its own site (and see 2). "Hide something" needs a one-time key that only the popup hands out.
- **Text from pages, lists and imported files** reaches the popup and side panel as text, never as HTML. There is no `innerHTML`, `eval` or `new Function` in `src/`. Imported settings keep valid host names and safe selectors only, and never remove anything.
- **List text into code:** scriptlet names must exist in uBlock Origin's own set, arguments go in as JSON, selectors that could leave their place are dropped, and every scriptlet checks its own host again before it runs.
- **Look-ups by host name** use `Object.hasOwn`, so a site called `constructor` finds nothing.
- **Strong mode** (only in a copy built with `--strong`): attaches to YouTube tabs and nowhere else, lets go when the tab leaves YouTube, and passes the answer on unchanged after any error. Pressing Cancel on Chrome's bar switches it off for good. The installer never contains it.
- **Installer:** no administrator rights, one folder of its own that it recognises by a marker file, a zip can't write outside its folder, versions never go down by themselves.
- **Download page:** plain files, no scripts allowed, kept out of search engines. The address is not in this repository.
- **GitHub checks:** read-only permissions, actions pinned to commits, no `pull_request_target`, installs run no scripts. `npm audit`: 0. `gitleaks`: clean.

## Known and accepted
- **The update isn't signed.** Its SHA-256 comes from the same place as the zip. Whoever controls that place controls the next version. Signing comes with M3; until then, two-step sign-in on GitHub and Cloudflare matters most.
- The updater and the daily task run from a folder the person can write to. Another program running as that person could change them, but it could do anything that person can already.
- Rules for a few named sites still answer with a file inside Clearslip (27 of them), because those sites may refuse a `data:` answer. Only those sites could read the id.
- A site can tell that *some* ad blocker is there, from what doesn't load.

## Not checked
- Real YouTube, CNA and Mothership, and Windows' own warnings: no cloud session can open them. Vin Steps 54 has the clicks.
- uBlock Origin's own scriptlets and parsers, beyond how Clearslip calls them: they are copied unchanged from its repository.
- Fix packs (M3): not built yet.
