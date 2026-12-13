# Changelog

## Unreleased

### Changed (interface)
- One set of design tokens in `docs/styles.css` for both themes: colours, a 4/8/12/16/24/32 spacing scale, radius and type scales. Filled buttons use a darker blue (white on `#2f6bf0`, 4.69:1; it was 3.84:1), inputs and buttons get borders of at least 3:1 against their background (they were about 1.4:1), and every text colour meets 4.5:1 in both themes. `node tools/contrast.js` prints the table; `tests/contrast.spec.js` fails on any pair under its minimum. Every control shows the same focus ring.
- Settings: grouped into *What writes the prompts*, the chosen provider's own fields, the instructions sent to the model and a closed *Advanced* section (thinking effort; a local server's address, key and context size). A Close button and Cancel; a click inside the dialog no longer closes it, only a click on the backdrop. Field hints are read as descriptions, not as part of the field's name. On screens up to 600px wide it opens as a bottom sheet.
- *Delete all data* moved out of the Save row into a separate *Danger zone*. Its first press lists what will be deleted (chats, library, kit, memory, test runs, settings and any API key) and offers *Keep my data*; the second press deletes.
- First screen: the step pills became one quiet numbered line, and the provider cards are proper selectable cards with a cost tag (*Paid*, *Free*, *Free, basic*; *Your plan* in the artifact), a one-line description and a check mark on the chosen one. The example ideas moved under the input as chips, shown on a new chat.
- Composer: one input box holding the attach, spark and send buttons; the send button is a filled primary; the modes are a segmented control that shares a row with the options summary on wider screens; a keyboard hint (*Enter* to send, *Shift+Enter* for a new line) on devices with a mouse. The column is wider on large screens.
- The options summary is a row of chips and starts with what writes the prompts: the Claude model chosen in Settings, the local model's name, or *Offline*.
- Results: quieter chrome; each prompt block has a *Positive* or *Negative* label with its own *Copy* (and *Save*), named for screen readers; the critic's verdict is a badge in the stepper (PASS green, FIX amber, REJECT red); the corrected or edited final prompt sits in a neutral panel instead of an amber one.
- Toasts are announced politely by a live region that stays in the page, so *Copied* and the other messages reach screen readers.
- Touch screens: every control is at least 44px under a coarse pointer, and text fields and menus are 16px so iOS does not zoom. While the history drawer is open on a phone the rest of the page is inert; Escape still closes it. Reduced motion turns off animations and transitions everywhere.
- Service worker `ruvet-v14`.

### Added (free mode)
- RUVET. no longer needs Claude. The web app's first screen offers three ways to write prompts, and *Settings → Writes the prompts* switches between them without a reload: *Claude API* (your key, paid), *Local model* (free) and *Offline* (free, basic). A first visit with no key starts in *Offline*, so the app works straight away.
- *Local model*: Ollama's `/api/chat` or any OpenAI-compatible server (LM Studio, llama.cpp's `llama-server`) at `/v1/chat/completions`, streamed, with model name, address, an optional key sent only to that address, and Ollama's context size (16k by default). `<think>` sections are hidden, a reply cut at the length limit is marked, and an unreachable server or a model that is not pulled gets a plain message. Plain `http` is allowed only for `localhost`, `127.0.0.1` and `[::1]`. New file `docs/local.js`.
- *Offline*: a rules-only compiler (`docs/offline.js`) that writes the prompt for every model with no model and no network: the words Danbooru knows from your idea plus each model's fixed quality, rating, negative, framing, light and style parts, variants, *Spark*, and the lint's safe fix as the critic step. It does not stage the scene; discuss mode, images and render reviews ask for a model.
- The artifact offers Claude or Offline, and falls back to Offline when the page cannot reach Claude. A local model is web-app only.
- The security policy also allows `http://localhost:*` and `http://127.0.0.1:*`, for a local model server. The Anthropic key is still sent only to `api.anthropic.com`; the Claude client is loaded only when Claude is chosen.
- Service worker `ruvet-v13` caches the two new files.
- README: a *Run free* section (Offline, Ollama with `OLLAMA_ORIGINS`, LM Studio with CORS, and why not a model inside the browser), mirrored in `README.tr.md`.

### Fixed (pipeline)
- A critic reply that was cut short or declined no longer replaces the prompt; the result says why nothing changed.
- A compile reply cut at the length limit is marked and skips the critic.
- The busy state always clears after a send, a critic run or a test bench run, even when one fails.
- The test bench does not run in the recorded demo; its token figures are escaped and checked before they are shown.
- Interface text names the model in use instead of always saying Claude.

### Fixed
- Description models (Tsubaki.3, Flux, Qwen-Image, GPT-image, Midjourney) could return a negative that was a note, not terms: "platform default (delete \"nsfw\" or \"nude\" if present) + child, aged down, …". The pack's wording and its demo taught it. The pack now asks for pasteable terms only (a pre-filled term to drop goes in the Render line), and the critic checks for it.
- The lint flags instructions in a negative on every model ("platform default", "keep", "delete", "if present", a ` + ` between words, quotation marks); the Python copy does the same.

### Fixed (review)
- Lint: the house style's `*` wildcards and very long tags (a 100k-character `)))…x` line) no longer take seconds; tags over 200 characters skip the pattern checks and the fix.
- Lint: LoRA calls such as `<lora:MyStyle_V2:0.8>` raise no uppercase or underscore finding; `BREAK`, `AND`, `ADDCOMM`, `ADDBASE`, `ADDROW` and `ADDCOL` stay as they are in the lint and the fix.
- Kaomoji (`o_o`, `^_^`, `x_x`, `>_<`, …) keep their underscore in the lint, the fix and the tag list, where the spaced form is an alias.
- Lint: weights such as `(smile:12)` and `(x:.5)` are seen, Midjourney flags at the very start are caught, `((solo))` against `solo` is a contradiction, and `solo))` loses all its brackets in the tag check.
- Command line and Action: folders matched by `**` are skipped instead of failing with EISDIR; `-` twice reads standard input once; a terminal with no file shows the help; the Action's `tags` input takes `False` in any case.
- ComfyUI node: the console report no longer crashes on a cp1252 console, and a missing tag list turns the tag check off instead of failing.
- Artifact: the base styles (`[hidden]`, body margin) moved from an inline `<style>` in `index.html` into `styles.css`, so hidden panels stay hidden in the artifact. `artifact/build.py` writes LF line ends on Windows, refuses `<script` and `<!--` in inlined text and explains missing markers; `.gitattributes` keeps text files LF.
- Service worker (`ruvet-v12`): deletes only its own old caches, precaches past the HTTP cache, and caches at run time only the app's own files, inside `waitUntil`.
- Tests: `forbidOnly` and traces on the first retry in CI; the mocked Claude fails on a system prompt it does not know.

### Added (ComfyUI node)
- *RUVET. Prompt Lint*, a ComfyUI custom node: clone the repository into `custom_nodes/` (or install it by Git URL in ComfyUI Manager). It takes the prompt, the model and optionally the negative, banned words and the tag check; passes the prompt on to the text encoders, and gives the findings as a text report. No API key, no network, no Python packages.
- A fix step, `fix()` in `docs/lint.js`: underscores, Danbooru aliases, clear misspellings, repeated tags, anatomy pseudo-terms, unescaped parentheses and uppercase on tag models. Weights, LoRA calls, `BREAK`, prompt editing and hybrid sentences are left alone; judgement calls stay findings. The node applies it by default (`apply_fixes`) and can stop the queue when a finding reaches a level (`stop_on`); the command line prints the fixed prompt with `--fix`.
- `ruvet_comfy/lint.py` is a Python copy of the lint; `tests/comfyui.spec.js` runs both on about 1,200 prompts, hand-picked and generated, and fails on any difference. It also loads the node the way ComfyUI does and runs its Python tests.

### Added (first launch in the web app)
- *Test key* in Settings checks the key and model typed in the dialog, saved or not, with one lookup on the Models API. It uses no tokens, so it costs nothing, and a wrong key, a model the key cannot use, a rate limit or no connection each get their own message.
- A rough cost per send above the input: a low–high range at the selected model's list prices, counting every call the send would make (each target model, with or without the critic). It follows the idea, an attached image, the chat so far, the effort setting and the model. Each result still shows the tokens the API reported.

### Added (repository)
- README: a *Try it* table (demo, artifact, web app, command line), a table of what RUVET. does that similar tools don't, and short answers to common questions. A Turkish README (`README.tr.md`).
- `SECURITY.md`: what is kept where, and how to report a problem privately.
- A release workflow: pushing a tag such as `v1.1.0` publishes a GitHub release with that version's CHANGELOG section (`tools/release-notes.js`), the single-file artifact and the web app as a zip.
- Dependabot checks the npm dev tools and the CI actions weekly; a feature request issue template.
- `tests/repo.spec.js`: every relative link and heading anchor in the Markdown files resolves, and the release notes come from the right section.

### Added (recorded demo)
- The web app can be tried without an API key: *Watch a recorded run* on the first screen (or `?demo` in the address) fills in the first example for Illustrious and Flux and plays back recorded replies, streamed, through the real parser, lint and critic step: a FIX on the tag model, a PASS on Flux. No Claude call, no cost. Any other idea, a follow-up or a render review asks for a key. Saving a key ends the demo. The artifact, which runs on the viewer's own Claude, has no demo.

### Added (lint outside the app)
- `bin/ruvet-lint.js`: the lint on the command line, with no API key, no network and no dependencies. It reads plain text or A1111/Forge generation parameters, the prompt inside an A1111, Forge or ComfyUI PNG, or a RUVET. result in Markdown; checks one or several models; takes `--banned` with the house style's rules; prints text, JSON or GitHub annotations; and exits 1 when a finding reaches `--fail-on`.
- `action.yml`: the same as a GitHub Action (`uses: fallenwocky/RUVET@main`), so any repository can check its prompt files or renders in CI. CI runs it on a sample file.
- The lint, the model list and the PNG and paste readers moved from `docs/app.js` to `docs/lint.js`, which the app, the artifact and the command line all load; a test checks that the app and the command line give the same findings.

### Added (multi-pick)
- Variations take the dynamic prompts multi-pick: `{2$$red scarf|blue coat|green hat}` makes one prompt for every pair, in order, and `{1-2$$rain|fog}` every choice of one or two. Asking for more than there are takes them all.

### Added (tag chips)
- In the editor for Illustrious, NoobAI and Pony, the positive prompt's tags are also shown as chips: tap one to switch it off without losing it (it stays as a struck-through chip), tap it again to put it back where it was. Switched-off tags are saved with the edit and offered again the next time the editor opens. Chips are hidden while a weighted group has a comma inside it.

### Added (banned list)
- The house style's *Banned* field (Memory tab) is now also checked by the lint, on every model: a result that uses a banned word or tag gets a warning, and *Fix these findings* removes it. Entries are comma-separated, whole words only, and `*` stands for any letters inside a word (`cat *` catches *cat ears* and *cat tail*). Changing the list re-checks the results already in the chat. No Claude call.

### Added (best of several renders)
- *Review render* takes up to four renders of the same prompt at once. Each is reviewed in turn (one Claude call per render), the one that shows the most of your request is kept, then a pass, then the fewest breaks, and only that one counts in memory. The review lists how every render did, and it is kept across reloads.

### Added (variations)
- `{a|b}` choices in an edited prompt, as in the dynamic prompts extension: the result shows how many prompts they make, lists them, and *Copy all, one per line* copies up to 100 for A1111's *Prompts from file or textbox* script. An empty choice (`{smile|}`) drops the slot and its comma. Midjourney is left alone, since it expands `{a, b}` itself.

### Changed (interface)
- Result actions are in two rows: copying, editing and saving first, then *After you render* with *Review render*, *Worked* and *Failed*, so the order of the steps is visible. *Worked* and *Failed* tell screen readers which one is on.
- In the editor, Ctrl+Enter (Cmd+Enter on a Mac) saves and Escape cancels.
- Tag completion in the editor for tag and hybrid models: the partial tag at the cursor gets up to six Danbooru tags that start with it, most used first (an alias such as *longh* offers *long hair*). Tap one, or press Tab for the first; a weight around the tag is kept.
- When the tag list arrives, only the results it changes are repainted; the thread no longer jumps to the bottom.

### Added (A1111 export)
- *Copy for A1111* on Illustrious, NoobAI and Pony results: the prompt (with kit SDXL LoRAs as `<lora:name:weight>` tags), the negative, and Steps 28, Euler a, the pack's CFG (5, or 7 with clip skip 2 for Pony) and the size for the chosen aspect, as A1111 generation parameters. Pasted into the A1111 or Forge prompt box, ↙ fills every field. An edited prompt is what gets copied.

### Fixed
- Pasting A1111 generation parameters into RUVET. (to check them locally) no longer counts the settings line as part of the negative.

### Fixed (tag check)
- Pony's `score_8_up`-style base tags and NoobAI's `very awa` / `worst aesthetic` are no longer reported as unknown tags.
- A misspelling is suggested only for words of six letters or more whose first letter matches, so ordinary words are not taken for typos of a tag (*light* is not *night*). A one-word near miss (*feeling*, one letter from *feeding*) is a note to check, not a warning, so *Fix these findings* leaves it alone; a slip inside a phrase (*blonde hiar*) stays a warning.

### Added (tag check)
- The lint checks tag and hybrid prompts against a bundled list of about 14,000 Danbooru tags (general and meta tags with 250+ posts, from the a1111-sd-webui-tagcomplete tag file). It names aliases the model never learned as captions (*longhair → long hair*), likely misspellings with the nearest real tag (*blonde hiar → blonde hair*), and, once, any other tag it does not know (names, artists and series are not in the list, so this is a note, not a warning). Character names and LoRA triggers from the kit are skipped. The list loads on first use (about 260 KB, cached offline) and earlier results are re-checked when it arrives. `tools/build_tags.py` rebuilds it.

### Added (editing and diffs)
- **Edit** on every result: the final prompt and negative open in an editor where the lint, counts and warnings update as you type. *Copy prompt*, *Save*, render review and the next request all use the edited version, and the next request tells Claude the prompt was edited by hand. *Back to Claude's version* undoes it.
- **Weight keys** for tag and hybrid models, as in A1111: *Weight +* / *Weight −* (or Ctrl+↑ / Ctrl+↓) move the weight of the tag at the cursor by 0.1; at 1.0 the brackets go.
- **What the critic changed**: on a corrected prompt, the tags or words the critic removed and added are listed; an edited prompt shows *Your edits* the same way.

### Hosting
- The README explains how to publish the web app on GitHub Pages (or any static HTTPS host) instead of running a local server, and why a file opened from disk does not work. A test now loads the app from a sub-path the way GitHub Pages serves it and checks that no file points at the site root.
- CI also runs once a week and can be started by hand.

### Docs
- `COMPARISON.md`: RUVET. against TIPO, the Danbooru tag upsampler, tag autocomplete, prompt-all-in-one, dynamic prompts, Fooocus expansion, LLM prompt nodes, DSG and Idea2Img, and what RUVET. takes from each.

### Added (render fidelity)
- *Review render* now also gets the user's request and checks each thing it states (subject, action, props, place, time, light, named effects) in the rendered image: shown, reduced or hidden, or missing. The review shows a fidelity score and names what is missing.
- The Test view has a *Render fidelity* panel: per model, the number of reviewed renders, the average fidelity, how many showed everything, and what goes missing more than once. This is measured on real renders; the prompt test below it measures only the prompt text.
- What was not shown as asked goes into each model's results, so learned lessons and later prompts can adjust.

### Security (web app)
- The web app now carries a Content-Security-Policy: scripts only from the site itself, no eval, network calls only to the site and api.anthropic.com. A script injected from elsewhere cannot run or send the stored API key anywhere.
- Fonts (Inter, Space Grotesk, JetBrains Mono, latin and latin-ext) are served from `docs/fonts/` instead of Google Fonts, so the app makes no third-party requests and keeps its fonts offline. The artifact still loads them from Google Fonts, as claude.ai decides its own policy.

### Changed (prompt fidelity, from the first real renders)
- The first real runs dropped things the user had asked for: a courier "eating instant noodles" became a figure seen from behind holding a cup, an audit deleted the sunbeams the prompt asked for and added a stream. The core prompt now treats every element the user states as kept and visible; a risk fix or a banned-effect rule can no longer remove one, a back view has to be earned by the concept, and an audit adds nothing the original did not contain.
- The critic now receives the user's request and checks the prompt against it first (missing, replaced, reduced or hidden elements).
- Not yet measured with the Test view; these rules are judged by the next real runs.

### Fixed (found by the stress suite)
- An empty reply from Claude left the web app showing "Thinking…" forever; the run now ends and the text goes back to the composer.
- A double tap on Send cancelled the run it had just started (the button doubles as Stop); taps within 0.8 s of starting are ignored.
- A damaged or hand-edited backup file broke every view; backups, imports and everything read from browser storage are now validated field by field, and unreadable chats are skipped and counted.
- On a phone held sideways, opening the options pushed the Send button off the screen; short screens now keep the input row pinned.

- Attaching images on phones: decoding no longer depends on `createImageBitmap` alone (it falls back to an image element, and to sending a small original when re-encoding runs out of memory); HEIC photos the browser cannot read get instructions; file inputs are no longer `display:none`, which some mobile web views refuse to open.
- In a Claude view that cannot take images, the image button now explains why instead of disappearing, and prompts embedded in PNGs are still read.
- The image button and *Review render* are now labels for their file inputs, so the browser opens the picker itself; some app web views ignore a scripted click. Where no picker opens at all (reported in the Claude Android app), a touch screen gets a hint to open RUVET in the phone's browser or the web app.
- Typing a note in the render-feedback form right after tapping an issue could lose the note.

- On a phone, *Review render* sat at the end of a long report and was easy to miss; a short row with *Copy prompt* and *Review render* now sits right under the prompt, and the first copy points at the review step once.

### Fixed (deep stress rounds: fuzzing and a line-by-line read)
- **Security:** a crafted backup file could inject script through record ids, image data and other stored fields. Stored results are rebuilt field by field, ids must be plain tokens, image data must be base64, and stored values are escaped where they are written.
- **Security:** text from a render review, a learned lesson, a feedback note or the house style could add lines to, or close, the memory block in the system prompt. It is reduced to one plain line first.
- Three parsers took minutes on crafted input (the critic verdict, a pasted prompt with many blank lines, an A1111 PNG text chunk). All are linear now.
- On desktop, pressing Enter while a run was going cancelled it.
- Clicking the animated step chip of a running result threw an error, and the chip picked up the result card's margins (a shared class name).
- Anima prompts were counted one tag short and one sentence over, so three sentences raised a false warning.
- Marking a result several times left contradictory entries in memory; repairing one model dropped queued feedback for the others; when the first model failed the result opened on its empty tab; a review that could not be read deleted the earlier one.
- A result saved while still streaming came back looking finished; restoring a backup or deleting the open chat during a run corrupted or resurrected it.
- Storage failures were reported on every keystroke, or never for chats; they are reported once.
- Keyboard and screen readers: on a phone the closed history drawer could still be tabbed into; *Review render* could not be reached or pressed from the keyboard; five inputs had no accessible name; the results area announced every streamed repaint. Escape now closes the drawer and focus returns to the menu button.
- A queued repaint could replace a result card just after it finished, dropping focus from a control inside it.
- The artifact said "the chat is too long" when a single message was too long.
- Two tabs on the same chat erased each other's results (the last save won). A save now reads and writes in one transaction and keeps the runs the other tab added; memory, library and kit changes in one tab reach the others instead of being overwritten.
- Lessons that were not text, settings outside their options, and words like "constructor" in the repeated-word count are handled.

### Docs
- README: a *Which version?* table comparing the Claude artifact and the web app (who pays, set-up, sharing, model choice, images on a phone, home-screen install), and how to open or run each. Settings now names the version in use. An *On a phone* section explains how to put either version on the home screen.

### Tests
- `tests/images.spec.js`: image attach and render review without `createImageBitmap` or with it failing, a canvas that cannot re-encode, HEIC, and a Claude view without image support.
- `tests/fuzz.spec.js`: every field of a real backup replaced by markup or a wrong type (551 variations), random markdown checked against a fixed set of allowed elements, 6000 random strings and 15 adversarial ones through the parsers and lint with a time limit, 600 mutated PNGs, and prompt-boundary checks.
- `tests/platform.spec.js`: the installed web app starting and compiling with its own files unreachable, the service worker's file list against the files on disk, an accessible name on every control of every view, keyboard operation, storage that refuses writes, long-session limits, a failing case in the test bench, and the docs checked against the code (npm scripts, paths, model and mode names, screenshots, version).
- `tests/stress.spec.js`: hostile markup in every place Claude's text or user text is shown, empty and malformed replies, API errors, refusals and cut-off replies, a double tap, stopping a slow reply, switching views mid-run, stopping the test bench, 40 runs in one chat, a 1500-prompt library, a 200 KB idea with pathological markdown, corrupt and oversized PNGs, a hostile backup with a `__proto__` key, junk library imports, blocked localStorage and IndexedDB, 320×568 / 568×320 / 2560×1440 screens, and CJK / RTL / emoji text.

## 1.0.0 — 2026-11-11

First release of RUVET. as its own repository (it started as an app inside DSS-Framework).

### The pipeline
- Compile → lint → critic → fix on every request, shown as a stepper on each result.
- Up to four target models per idea, each with its own result tab and conversation branch: Tsubaki.3, Flux, Qwen-Image, GPT-image, Midjourney, Illustrious, NoobAI, Pony V6, Anima, Anima Aesthetic.
- Modes: auto, generate, variants, audit, repair, image, discuss; compact output.

### Writing for the selected model
- One prompt core with one pack per model family, assembled per request.
- Per-model notes for the natural-language targets (negative field or not, Midjourney parameters, text rendering).
- An economy rule in the prompts and the critic: every term must change the picture, each thing is said once, one value per structural field.
- A weak → strong example in each pack.

### Lint (local, no Claude call)
- Dialect: budgets, weights, base and rating or safety tags per model, underscores, parentheses, Midjourney parameters, negatives on models without a negative field, LoRA base model and trigger words.
- Bloat: repeated tags or words, duplicate framing / angle / gaze / palette, quality piles, narration, words with nothing to draw.
- *Fix these findings* for a deletion-only correction; *check locally* for a free check of a pasted prompt.

### Learning
- Worked / Failed marks and *Review render*, where Claude compares the rendered image with the prompt and records the verdict; *Repair with this render*.
- Per-model lessons, house style (typed or inferred from the library) and a cross-chat diversity ledger.

### Everyday tools
- Library with search, remix, JSON export and import.
- Kit for recurring characters and LoRAs.
- Prompts read out of A1111, Forge and ComfyUI PNGs.
- Backup and restore of chats, library, kit and memory as one file.
- Spark: five concept seeds from a theme. Lens, tension and boldness controls.
- Test view: runs a fixed idea set and tabulates length, findings, verdicts, risk and tokens per prompt version.

### Two versions, one codebase
- `docs/`: installable web app (PWA) using the user's Anthropic API key.
- `artifact/ruvet.html`: single-file Claude artifact using the viewer's own Claude account.

### Repository
- Playwright tests for both versions on phone and desktop, with a mocked Claude; GitHub Actions CI; README screenshots generated by `npm run screenshots`.
