# Contributing

## Set-up

```sh
npm install
npx playwright install chromium   # once
npm test                          # phone and desktop, web app and artifact
npm run serve                     # the web app on http://localhost:8080
```

Node 22 and Python 3 are needed. There is no build step for the web app: `docs/` is served as it is.

## Where things live

| Path | What it is |
| --- | --- |
| `docs/index.html`, `docs/styles.css` | Markup and styles, shared by both versions. The design tokens (colours for both themes, spacing, radius and type scales) are at the top of `styles.css` |
| `docs/lint.js` | The deterministic lint and the model list, shared by the app, the artifact and the command line |
| `docs/app.js` | The app. It does not know which backend it runs on |
| `docs/backend-api.js` | Web backend: picks what writes the prompts — the Claude API with the user's key, a local model, or offline |
| `docs/local.js` | The local model client: Ollama's `/api/chat` and OpenAI-compatible `/v1/chat/completions` (LM Studio, llama.cpp), streamed |
| `docs/offline.js` | The offline compiler: writes prompts with no model, from rules; used by both backends |
| `artifact/backend.js` | Artifact backend: the viewer's Claude account (`sample`), or offline when Claude cannot be reached, and `downloads` |
| `docs/prompts/sapphire/` | The prompt system: `core.txt`, one file per model pack, `critic.txt` |
| `docs/data/` | `danbooru-tags.txt`, the tag list the lint checks tag models against (rebuilt by `tools/build_tags.py` from a tagcomplete CSV) |
| `artifact/build.py` | Assembles `artifact/ruvet.html` from the files above |
| `bin/ruvet-lint.js`, `action.yml` | The command-line linter and the GitHub Action around it |
| `__init__.py`, `ruvet_comfy/`, `pyproject.toml` | The ComfyUI node; `ruvet_comfy/lint.py` is a Python copy of `docs/lint.js` |
| `tests/` | Playwright tests; `helpers.js` mocks Claude for both backends and a local model server; `fixtures/prompts/` holds the linter's sample files |
| `tools/` | Screenshot generator, the SDK bundle entry, the tag list builder, `release-notes.js` and `contrast.js` (the colour tokens' WCAG contrast table) |
| `.github/workflows/` | `ci.yml` runs the checks and the tests on every push; `release.yml` publishes a release for a `v*` tag |

## Rules

- **After changing anything in `docs/`, run `npm run build:artifact`** and commit `artifact/ruvet.html`. CI fails if it is out of date.
- **After changing a prompt part, bump `CACHE` in `docs/sw.js`** so installed copies pick it up.
- **A prompt change needs numbers.** Run the Test view with the same ideas and models before and after, and put both tables in the pull request. Lint findings and critic verdicts are the signal; length alone is not.
- **Text, background and border colours come from the tokens** at the top of `docs/styles.css`, not from literals in a rule. After changing one, run `node tools/contrast.js`: `tests/contrast.spec.js` fails on any text under 4.5:1 or control border under 3:1, in either theme.
- Add a test for each new behaviour. Anything that reads outside data (Claude's replies, files, storage, imports) also gets a case in `tests/stress.spec.js`; the mocked Claude in `tests/helpers.js` takes an `override` that returns errors, refusals, delays or hostile text. Tests never call the real Claude API; extend `reply()` in `tests/helpers.js` instead.
- **A change to `docs/lint.js` goes into `ruvet_comfy/lint.py` too.** The ComfyUI node runs the Python copy; the parity test in `tests/comfyui.spec.js` shows any difference.
- Keep `docs/prompts/sapphire/` in English. The interface text is English too.

## Adding a model

1. Add it to `TARGETS` in `docs/lint.js` with its `build` and `pack`.
2. If it needs a new family, add a pack file under `docs/prompts/sapphire/` and a `BUILDS` entry. Otherwise add a line to the right pack's notes.
3. Add any model-specific lint rule to `lint()` in `docs/lint.js` and a case to `tests/lint.spec.js`. The command line picks it up by itself.
4. Make the same change in `ruvet_comfy/lint.py` (the model list and the rule). `tests/comfyui.spec.js` fails until the two agree.
5. Give it its fixed parts in `MODEL` in `docs/offline.js` (quality and rating tags, negative), so the offline mode can write for it; `tests/offline.spec.js` compiles for every model.

## Screenshots

`npm run screenshots` regenerates `screenshots/` from the artifact build with a mocked Claude.

## Releasing

1. Move the *Unreleased* entries in `CHANGELOG.md` under a new heading such as `## 1.1.0 — 2026-12-20`.
2. Push a tag with the same number: `git tag v1.1.0 && git push origin v1.1.0`.
3. `release.yml` checks that the artifact matches `docs/`, then publishes the release with that section as its notes and two files: `ruvet-artifact-v1.1.0.html` and `ruvet-web-app-v1.1.0.zip`.
