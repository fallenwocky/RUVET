# Security

## What RUVET. keeps, and where

- **The API key** (web app only) is stored in the browser's local storage on the device where it was entered and is sent only to `api.anthropic.com`. It is never put in backups, exports or the library. The artifact version has no key: it uses the viewer's own Claude account.
- **A local model's address and optional key** (web app only) are stored the same way. Requests to a local model go only to the address set in Settings, with the key (if any) only there; the Anthropic key is never sent to it. Plain `http` is accepted only for `localhost`, `127.0.0.1` and `[::1]`; any other address must be `https`, and addresses with a user name or password in them are refused. Requests are sent without cookies or a referrer and do not follow redirects.
- **Chats, library, kit, memory and settings** stay in the same browser. Nothing is sent anywhere except the requests to Claude or to the local model you chose. In *Offline* mode nothing leaves the browser.
- **The web app's security policy** (`docs/index.html`) lets the page load scripts, styles and fonts only from its own site and connect only to that site, `api.anthropic.com` and the computer it runs on (`http://localhost:*`, `http://127.0.0.1:*`, for a local model server). There is no analytics, no third-party script and no server code.
- **The command-line linter** (`bin/ruvet-lint.js`) reads only the files it is given and the bundled tag list, and makes no network request.
- Everything read from outside (Claude's and local models' replies, PNG metadata, backups, imports, storage) is checked before use; `tests/stress.spec.js` and `tests/fuzz.spec.js` feed it hostile input.

On a shared or public computer, use *Delete all data* in Settings when you are done.

## Reporting a problem

Please do not put details of a vulnerability in a public issue. If the repository's *Security* tab shows *Report a vulnerability*, use it. Otherwise open an issue that says only that you have a security report, and the maintainer will reply with a private way to send it.
