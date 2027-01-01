# The zip for a PC without Node and Git (parked)

**Parked since 1 January 2027:** Clearslip is for Vin's own use only, so nobody gets this zip and the download page isn't switched on. Vin's PC is kept up to date by `update.cmd` (see the README). All of this still works and is still tested; it is here for a PC of Vin's own that has no developer tools.

## What a person gets
`Clearslip.zip` (`npm run zip`) unpacks to one folder:

| File | What it does |
|---|---|
| `Install Clearslip.cmd` | Shows the notice about YouTube's terms, copies Clearslip to `%LOCALAPPDATA%\Clearslip`, offers the daily check, shows the steps in Chrome and copies the folder's path |
| `Update Clearslip.cmd` | Looks for a newer version now |
| `Uninstall Clearslip.cmd` | Removes the daily check and that folder |
| `Guide.html` | Every step with a picture, one file that loads nothing. The same page, with a download button, is what the download address shows |
| `setup/clearslip.ps1` | Does the work for all three. Windows PowerShell 5.1, no modules, no administrator rights |
| `setup/download.json` | The one download address. Empty: nothing is ever fetched, and Update says to ask Vin for the newest zip |
| `extension/` | The folder Chrome loads |

## How an update reaches a running Clearslip
1. The updater fetches `latest.json` (`version`, `sha256`; 10 KB at most, no redirects). Not newer: done. Two updaters at once take turns.
2. It fetches `Clearslip.zip` (30 MB at most), checks the SHA-256, unpacks it to a side folder (refusing any path that leads outside), and checks the version inside.
3. It copies the files over the installed ones, each checked after copying, with a copy of the old version to go back to if anything fails. `extension/build.json` goes last.
4. The running Clearslip reads `build.json` from its own folder on every worker start and at most every 5 minutes. When its id differs from the one compiled into it, it calls `chrome.runtime.reload()`, once per build (`src/lib/selfupdate.ts`). It waits while the popup is open. Chrome needs Developer mode on, as for any unpacked extension.

Paused sites and hidden items stay: the folder is the same, so the id and its storage are too.

**What the SHA-256 is worth:** it catches a damaged or half-replaced download. It comes from the same place as the zip, so it doesn't protect against someone who controls that place; the locks there are the GitHub and Cloudflare accounts. If the page is ever switched on, the download should be signed first.

## The download place
A Cloudflare Worker named `clearslip-files` with files only (`wrangler.jsonc`), built by Cloudflare from `main`: build command `npm run site`, deploy command `npx wrangler deploy`. The front page is empty, `robots.txt` and an `X-Robots-Tag` keep search engines out, and everything sits in one folder with a long random name:

`index.html` (the guide, so the folder's address is the one link to send), `Clearslip.zip`, `latest.json`, `Clearslip-source.zip` (everything needed to build it), `credits.txt`.

**Turning it on**, once the repo is private: put `https://clearslip-files.<account>.workers.dev/<folder>/` in `installer/setup/download.json`, with a fresh folder name from `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`. Never write it anywhere public. If it leaks: make a new one, and serve the old folder too until everyone has moved.

## Tests
`tests/installer/installer.test.ts` (the other two files there test `update.cmd`) runs the real script against a stand-in Clearslip and a server on the same PC. On Windows it uses PowerShell 5.1, the `.cmd` files and a real scheduled task (`.github/workflows/installer.yml`); elsewhere PowerShell 7 when it is there, and it is skipped when it isn't. `tests/e2e/settings.spec.ts` covers the self-reload and the settings in a real browser.
