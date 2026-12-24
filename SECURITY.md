# Security policy

## Reporting a vulnerability
Clearslip is only for Vin and his friends. Tell Vin directly, in a private message, and don't post about it anywhere else until it is fixed.
Useful to send: what "Report a problem" in Clearslip's popup copies, and the steps that show the problem.

## If a bad version gets out
1. Vin reverts the merge that released it, so the download goes back to the last good version under a higher number.
2. Anyone who can't wait: pause Clearslip on the site, or switch it off in `chrome://extensions`.

## Scope and safety notes
- This project is provided "as is", without warranty (see `LICENSE`).
- It contains no install-time scripts (`preinstall`/`postinstall`/`prepare`) and does not run code on your machine when you clone it.
- Secrets are never committed. Configuration is read from environment variables; see `.env.example` where present.
- Only the latest version on the default branch is supported.
