# Security policy

## Reporting a vulnerability
Clearslip is for Vin's own use. Found something anyway? Tell Vin directly, in a private message (https://vwesley.dev), and don't post about it anywhere else until it is fixed.
Useful to send: what "Report a problem" in Clearslip's popup copies, and the steps that show the problem.

## If a bad version gets out
1. Press Revert on the pull request that brought it, merge that, and double-click `update.cmd`.
2. Until then: pause Clearslip on the site, or switch it off in `chrome://extensions`.

## Scope and safety notes
- This project is provided "as is", without warranty (see `LICENSE`).
- It contains no install-time scripts (`preinstall`/`postinstall`/`prepare`) and does not run code on your machine when you clone it.
- Secrets are never committed. Configuration is read from environment variables; see `.env.example` where present.
- Only the latest version on the default branch is supported.
