# Security

## What RUVET. keeps, and where

- **The API key** (web app only) is stored in the browser's local storage on the device where it was entered and is sent only to `api.anthropic.com`. It is never put in backups, exports or the library. The artifact version has no key: it uses the viewer's own Claude account.
- **Chats, library, kit, memory and settings** stay in the same browser. Nothing is sent anywhere except the requests to Claude.
- **The web app's security policy** (`docs/index.html`) lets the page load scripts, styles and fonts only from its own site and connect only to that site and `api.anthropic.com`. There is no analytics, no third-party script and no server code.
- **The command-line linter** (`bin/ruvet-lint.js`) reads only the files it is given and the bundled tag list, and makes no network request.
- Everything read from outside (Claude's replies, PNG metadata, backups, imports, storage) is checked before use; `tests/stress.spec.js` and `tests/fuzz.spec.js` feed it hostile input.

On a shared or public computer, use *Delete all data* in Settings when you are done.

## Reporting a problem

Please do not put details of a vulnerability in a public issue. If the repository's *Security* tab shows *Report a vulnerability*, use it. Otherwise open an issue that says only that you have a security report, and the maintainer will reply with a private way to send it.
