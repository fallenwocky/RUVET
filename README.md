# RUVET.

[![CI](https://github.com/fallenwocky/RUVET/actions/workflows/ci.yml/badge.svg)](https://github.com/fallenwocky/RUVET/actions/workflows/ci.yml)
![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)
![No build step](https://img.shields.io/badge/build-none%2C%20static%20files-informational)
![Tests: Playwright, phone and desktop](https://img.shields.io/badge/tests-Playwright%2C%20phone%20%2B%20desktop-success)

[Türkçe](README.tr.md)

**A prompt pipeline for anime and illustration image models.** Describe a picture, pick the image models you use, and RUVET. writes a prompt in each model's own dialect — then lints it, has a second pass audit and correct it, and learns from how your renders turned out. It runs the SAPPHIRE Vision Architect v15 prompt system on Claude, or for free on a local model (Ollama, LM Studio) or with a basic offline rule set that needs no model at all ([Run free](#run-free)). It does not generate images.

<p align="center">
  <img src="screenshots/phone-studio.png" alt="A result on a phone: the pipeline stepper, dialect and lean checks, and the critic's corrected prompt" width="300">
  &nbsp;
  <img src="screenshots/desktop-studio.png" alt="The same result on desktop, with the chat history as a sidebar" width="520">
</p>

## Try it

| You have | Do this | Cost |
| --- | --- | --- |
| Nothing to pay with | Open the web app and pick *Offline* on the first screen, or *Local model* if you run Ollama or LM Studio ([Run free](#run-free)) | free |
| Nothing yet | Open the web app (see [Run the web app](#run-the-web-app)) and press *Watch a recorded run*, or add `?demo` to its address. The first example plays on Illustrious and Flux through the real lint and critic step | free, no key |
| A Claude subscription | Open the [Claude artifact](#open-the-artifact) while signed in to claude.ai | your Claude plan |
| An Anthropic API key | Publish `docs/` on GitHub Pages (four clicks, no build) or run `npm run serve`, then enter the key in Settings | per use, on your key |
| Prompts or renders already | `node bin/ruvet-lint.js --model illustrious renders/*.png`, or the [GitHub Action](#lint-prompts-without-claude-command-line-and-github-action) | free, offline |
| ComfyUI | Clone the repository into `ComfyUI/custom_nodes` and add *RUVET. Prompt Lint* before the text encoder ([In ComfyUI](#in-comfyui)) | free, offline |

## What it does that similar tools don't

As of December 2026, from each project's own documentation. [COMPARISON.md](COMPARISON.md) has the detail.

| | RUVET. | [TIPO](https://github.com/KohakuBlueleaf/z-tipo-extension) | [tagcomplete](https://github.com/DominikDoom/a1111-sd-webui-tagcomplete) | [prompt-all-in-one](https://gitee.com/Physton/sd-webui-prompt-all-in-one) | [dynamic prompts](https://github.com/adieyal/sd-dynamic-prompts) | LLM prompt nodes |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| Stages the scene and scores render risk before writing | ✓ | — | — | — | — | — |
| Own syntax rules per model (tag, hybrid, description, Midjourney) | ✓ | tags or sentences | — | — | — | tags or sentences |
| Audits and corrects its own output | ✓ | — | — | — | — | — |
| Checks tags against Danbooru (aliases, misspellings) | ✓ | — | while typing | — | — | — |
| Edit tags as chips: weight, switch off, diff | ✓ | — | — | ✓ | — | — |
| `{a\|b}` variations, every combination | ✓ | — | — | — | ✓ | — |
| Lints prompts outside its editor: command line, CI, PNG metadata, a ComfyUI node | ✓ | — | — | — | — | — |
| Learns from your rendered images | ✓ | — | — | — | — | — |
| Runs in a browser, nothing to install | ✓ | — | — | — | — | — |
| Writes prompts offline, at no cost | ✓ basic rules-only mode; full quality with a local model or Claude | ✓ | — | — | ✓ | with a local model |

## Which version?

RUVET. comes in two versions built from the same code. They differ in how they reach a model, not in what they do. **There is no separate mobile version:** both work on phones and on desktop.

| | **Claude artifact** — no key | **Web app** — your API key, a local model or offline |
| --- | --- | --- |
| Runs on | a claude.ai page | your own site (GitHub Pages) or your computer |
| Pays for Claude | whoever opens it, from their own Claude plan | the Anthropic API key entered in Settings, per use; nothing with a local model or offline |
| Set-up | none: open the link while signed in to claude.ai | publish `docs/`, then enter a key or pick a free option |
| Sharing | share the link; each person uses their own Claude | anyone who opens the site enters their own key |
| Choosing the model | a quality tier: balanced, most capable, fast; or offline | a specific Claude model and thinking effort, a local model, or offline |
| Images on a phone | in the phone's browser; not in the Claude Android app, which opens no file picker | yes |
| Token counts | not shown | shown on each result |
| Home-screen app | no, it stays a claude.ai page | yes, it installs as an app (PWA) |
| Source | `artifact/ruvet.html`, generated from `docs/` | `docs/` |

**Pick the artifact** if you have a Claude subscription, want nothing to set up, or want to share RUVET. with others at no cost to you. **Pick the web app** if you have an API key, want to run it free on your own computer's model, want to choose the exact model, or want it installed like an app.

The Settings screen in either version says which one you are using.

### Open the artifact

1. Open https://claude.ai/artifact/8VYXKTLoew7FgWtfZMm7ci while signed in to claude.ai. It opens for people its owner has shared it with (*Share* menu on the page).
2. On the first request, allow the page to use Claude. Replies then draw on your own Claude usage.
3. On Android, attach images from the phone's browser rather than the Claude app.

To run your own copy, publish `artifact/ruvet.html` as a Claude artifact that declares the `sample` capability (with images) and `downloads`.

### Run the web app

`docs/` is a finished static site: no build step, no server code. It needs to be served over HTTPS (or from `localhost`), because browsers do not run its module scripts, prompt files and offline cache from a file opened straight from disk. That is the only reason a local server was needed.

**On GitHub Pages (free, from this repository)**

1. On GitHub, open *Settings → Pages*.
2. Under *Build and deployment*, choose *Deploy from a branch*, then branch `main` and folder `/docs`, and press *Save*.
3. After a minute the site is at `https://<user>.github.io/RUVET/`. Every push to `main` updates it.
4. Open it and pick what writes the prompts on the first screen: *Claude API* (enter an Anthropic API key in Settings; it stays in that browser and is sent only to `api.anthropic.com`), *Local model* or *Offline* (see [Run free](#run-free)). With Claude, *Test key* in Settings checks the key and the chosen model before the first run; the check uses no tokens, so it costs nothing.

No key yet? Press *Watch a recorded run* on the first screen, or open the site with `?demo` at the end of the address: the first example plays on Illustrious and Flux from recorded replies, through the real lint and critic step, with no Claude call and no cost.

Publishing makes the page public, but not your key or your data: each visitor uses their own key, and chats, library and memory stay in each visitor's browser. Any other static HTTPS host (Netlify, Cloudflare Pages, your own server) works the same way: upload the contents of `docs/`.

To install it on a phone: Android/Chrome *Add to Home screen*, iOS/Safari *Share → Add to Home Screen*.

**On your own computer**: `npm install && npm run serve`, then open http://localhost:8080.

### On a phone

Neither version comes from an app store; both are web pages you can put on the home screen.

**Claude artifact (Claude account, no key)**
1. Open the artifact link in **Chrome** (Android) or **Safari** (iPhone), signed in to claude.ai.
2. Android: **⋮ → Add to Home screen**. iPhone: **Share → Add to Home Screen**.
3. The icon opens the page in the browser, so attaching images works. It is a shortcut to the claude.ai page, not an installed app; people the link has not been shared with cannot open it.

**Web app (API key, installs as an app)**
1. Once `docs/` is published (see *Run the web app*), open the site in Chrome or Safari, e.g. `https://<user>.github.io/RUVET/`.
2. Android: **⋮ → Install app** (or *Add to Home screen*). iPhone: **Share → Add to Home Screen**.
3. It opens in its own window with its own icon. On first use, pick *Claude API* and enter a key, or a free option ([Run free](#run-free)).

## Run free

Claude gives the best prompts, but it is one option. The web app's first screen (and *Settings → Writes the prompts*) offers three:

| | Quality | Cost | Needs |
| --- | --- | --- | --- |
| **Claude API** | best | per use, on your key | an Anthropic API key |
| **Local model** | good with a capable model; varies | free | Ollama or LM Studio running on your computer |
| **Offline** | basic | free | nothing |

The [Claude artifact](#open-the-artifact) offers Claude and Offline. A local model works in the web app only, since the artifact's page cannot reach your computer.

### Offline, no model

A rule-based compiler in the browser (`docs/offline.js`): it reads your idea, keeps the words Danbooru knows, and fills in each model's fixed parts (quality and rating tags, the standard negative, framing, light and style sentences, Midjourney parameters). The lint runs on it as usual and the critic step is the lint's safe fix. It is instant, gives the same prompt for the same idea every time, and sends nothing anywhere.

It does far less than a model. It does not stage the scene, choose a light source or invent a story, so the prompt says what you typed and little more. *Spark* works (from fixed word lists), and audit and repair of a pasted prompt apply the lint's safe fixes (repair also adds negatives for what you say broke). Discuss mode, image analysis and render reviews need a model, and say so.

### Local model with Ollama

1. Install [Ollama](https://ollama.com) and pull a model that follows long instructions well, for example `ollama pull qwen3:14b` (about 9 GB; on a smaller GPU try `qwen3:8b`). Larger models follow RUVET.'s format better; very small ones often break it.
2. Start the server so the page may call it:
   - Running the web app on your own computer (`npm run serve`, `http://localhost:8080`): plain `ollama serve` (or the Ollama app) is enough, as Ollama accepts pages on `127.0.0.1` and `localhost` by default. If it refuses, add the address as below.
   - Using the published site: allow its address, e.g. `OLLAMA_ORIGINS=https://fallenwocky.github.io ollama serve` (your own fork's `https://<user>.github.io`). With the Ollama desktop app, set `OLLAMA_ORIGINS` as a system environment variable and restart the app.
3. In RUVET., pick *Local model*, choose *Ollama* and type the model name as `ollama list` shows it. The address defaults to `http://127.0.0.1:11434`.
4. *Context size* (Ollama only, under *Advanced* in Settings, with the server address and key): RUVET.'s instructions are long, and Ollama's default context is small on most GPUs, which silently cuts the start of the instructions. The app asks for 16k tokens by default; pick 32k if your GPU has room, or set `OLLAMA_CONTEXT_LENGTH` on the server.

### Local model with LM Studio (or another OpenAI-compatible server)

1. In LM Studio, load a model, open the *Developer* (server) tab, turn on *Enable CORS*, and start the server.
2. In RUVET., pick *Local model*, choose *OpenAI-compatible server*, type the model's identifier as LM Studio shows it, and leave the address at `http://127.0.0.1:1234/v1` unless you changed the port. Set the context length when you load the model in LM Studio (16k or more).
3. llama.cpp's `llama-server` and other servers with a `/v1/chat/completions` endpoint work the same way; an optional key field is sent only to that address.

Notes:
- Only your own computer is reached over plain `http`; any other address must be `https`. The page's security policy lets it talk to `localhost` and `127.0.0.1` on any port and to nothing else besides its own site and `api.anthropic.com`, so a server elsewhere on your network is not reachable from the published page.
- Some browsers ask before a public site may talk to your own computer (Chrome's *local network access* prompt); allow it for the RUVET. page. Safari may refuse plain-`http` local addresses from an `https` page: then run the web app locally with `npm run serve`.
- Reasoning models' `<think>` sections are hidden. Images go to the model as well, so image analysis and render reviews work with a vision model (for example `qwen2.5vl` or `gemma3`); others return an error.
- The token counts shown on results come from the server.

**Why not a model inside the browser (WebLLM)?** It downloads several gigabytes into each browser, needs WebGPU, runs with a short context window that RUVET.'s instructions do not fit in, and the models small enough to run that way follow the report format poorly. Ollama or LM Studio use the same open models with your GPU, a longer context and one download for every app.

## The pipeline

Every request runs through these stages, shown as a stepper on each result:

1. **Compile** — SAPPHIRE stages the scene (one moment, framing, a state for every visible hand, support, one sourced light), scores how likely the render is to break, and writes the positive and negative prompts in the target model's syntax.
2. **Lint** — deterministic checks in the browser, no model call. *Dialect*: the target's own syntax — tag or word budget, weights, base and rating or safety tags per model, underscores and parentheses, Midjourney parameters, negatives on models without a negative field, LoRA base and trigger words. *Tags*: on tag and hybrid models, each tag is checked against a bundled list of about 14,000 Danbooru tags (`docs/data/danbooru-tags.txt`): an alias is pointed to the tag the model learned (*longhair → long hair*), a likely misspelling to the nearest real tag (*blonde hiar → blonde hair*), and anything else unknown is listed once, since names, artists and series are not in the list. *Bloat*: repeated tags or words, more than one framing, angle, gaze or palette, quality piles, narration, adjectives with nothing to draw.
3. **Critic** — an independent pass audits the output and returns PASS, FIX or REJECT.
4. **Fix** — on FIX, the critic's corrected blocks become the final prompt; the original report stays underneath. *Fix these findings* sends any remaining lint findings back for a deletion-only correction.
5. **Review** — give the rendered image back with *Review render*. Claude compares it with the prompt and with your request, says what broke and what held up, scores how much of what you asked for is shown (render fidelity), and offers *Repair with this render*. Pick up to four renders of the same prompt at once and each is reviewed; the best one is kept and counted, and the others' results are listed with it. The Test view sums the fidelity per model.
6. **Learn** — every review, or a manual *Worked* / *Failed* mark, is kept per model and used in later chats.

## Writing for the selected model

- **One core, one pack per model family.** Tag models (Illustrious, NoobAI, Pony V6), hybrid models (Anima, Anima Aesthetic) and description models (Tsubaki.3, Flux, Qwen-Image, GPT-image, Midjourney) each get their own syntax, budget, quality and rating rules. The description pack adds per-model notes: Flux and GPT-image have no working negative field, Midjourney takes `--ar` and `--no` in the prompt, Qwen-Image can render text.
- **Lean by rule.** Most AI-written prompts are long because length looks like effort. RUVET.'s prompts carry an economy rule instead: every term must change the picture, each thing is said once, each structural field gets one value, and a tag budget is a ceiling rather than a target. The compiler applies it, the critic audits it (its fix for padding is deletion), and the lint measures it. Each pack also shows the compiler one weak → strong example of its own economy.
- **Measured, not assumed.** The *Test* view runs a fixed set of ideas on the models you pick and tabulates average length, dialect and bloat findings before and after the critic, verdicts, risk and tokens, tagged with a hash of the prompt version. Run it before and after a prompt change.

<p align="center"><img src="screenshots/desktop-test.png" alt="The Test view: one run over three models, with length, findings, critic verdicts and risk per model" width="720"></p>

## Everything else

- **Several models from one idea** — up to four per request, each with its own tab and conversation branch.
- **Memory across chats** — per-model lessons (condensed from your render results, editable), house style (typed, or inferred from your saved prompts; its *Banned* words are also checked by the lint, with `*` for any letters) and a diversity ledger so new chats do not repeat recent lens, light, palette and staging.
- **Creative direction** — force a lens or a tension type, set boldness, or *Spark* five concept seeds from a theme.
- **Kit** — recurring characters (identity, outfit, notes) and LoRAs (trigger, weight, type, base), picked per request.
- **Edit and diff** — edit any final prompt with the lint updating as you type, move a tag's weight with *Weight ±* or Ctrl+↑/↓ as in A1111, complete tags from the Danbooru list as you type (tap a suggestion or press Tab), switch a tag off and on again with its chip without losing it, and see exactly which tags or words the critic (or you) removed and added.
- **Library** — saved prompts with search, remix into variants, JSON export and import.
- **Variations** — write `{red|blue} scarf, {smile|}` (or `{2$$a|b|c}` to pick two) in an edited prompt and the result lists every combination (as the dynamic prompts extension would) and copies them one per line, for A1111's *Prompts from file or textbox* script.
- **Copy for A1111** — on Illustrious, NoobAI and Pony results: prompt, negative, kit LoRA tags, steps, sampler, CFG and size in one block. Paste it into the A1111 or Forge prompt box and press ↙ to fill every field.
- **Reads prompts out of PNGs** from A1111, Forge and ComfyUI, on the device.
- **Check locally, free** — in audit mode, lint a pasted prompt against every selected model without calling Claude. The same lint runs on the command line and as a GitHub Action (below).
- **Backup** — one file with chats, library, kit and memory; restore it on any device.
- Modes: auto, generate, variants, audit, repair, image, discuss. Phone and desktop layouts; light and dark.

## Lint prompts without Claude: command line and GitHub Action

The checks from the *Lint* stage also run on their own, with no API key, no network and no install beyond Node: `bin/ruvet-lint.js` reads a prompt from a text file, from a PNG that A1111, Forge or ComfyUI wrote, or from a RUVET. result, and checks it against each model's dialect, the economy rules and the Danbooru tag list. The app and the command line share one file, `docs/lint.js`, so they always agree.

```sh
git clone https://github.com/fallenwocky/RUVET && cd RUVET
node bin/ruvet-lint.js --model illustrious,pony outputs/*.png      # the prompts inside your renders
node bin/ruvet-lint.js -m flux --banned "neon, lens flare" idea.txt # with your own banned words
node bin/ruvet-lint.js --models                                     # the model ids
```

It exits 1 when a finding reaches `--fail-on` (default `error`), so it can guard a folder of prompts in any repository's CI. As a GitHub Action, each finding shows up on the file in the pull request:

```yaml
- uses: actions/checkout@v4
- uses: fallenwocky/RUVET@main
  with:
    model: illustrious,noobai
    files: prompts/**/*.txt renders/*.png
    fail-on: warn          # error (default), warn, info or never
    banned: neon, cat *    # optional
```

`--fix` also prints the prompt with the safe fixes applied (see [In ComfyUI](#in-comfyui) for the list). `--format json` gives the findings to other tools; `--help` lists every option.

## In ComfyUI

The same lint runs as a ComfyUI node, *RUVET. Prompt Lint* (category *RUVET*), with no API key, no network and nothing to install: it is plain Python and reads the tag list that ships in this repository.

```sh
cd ComfyUI/custom_nodes
git clone https://github.com/fallenwocky/RUVET
```

Restart ComfyUI, or in ComfyUI Manager use *Install via Git URL* with the repository's address. Then put the node between your prompt and *CLIP Text Encode*:

- **Inputs:** the positive prompt (a pasted A1111 / Forge parameter block works too), the model, and optionally the negative prompt, your banned words (`neon, cat *`) and whether to check tag names against the Danbooru list.
- **Outputs:** `positive` and `negative` to connect to the text encoders, and `report`, the findings as text. Connect `report` to *Preview Any* to read it; it is also printed in the ComfyUI console.
- **apply_fixes** (on by default) passes the prompt on with the repairs a machine cannot get wrong: underscores to spaces, Danbooru aliases to the tag the model learned, clear misspellings inside a tag (`blonde hiar`), repeated tags, anatomy pseudo-terms such as `perfect hands`, unescaped parentheses in tag names, and uppercase on tag models. Weights, LoRA calls, `BREAK`, prompt editing and the sentences of a hybrid prompt stay as they are. Judgement calls such as a negative that contradicts the positive or two framing tags stay in the report for you to settle. The report lists every change.
- **stop_on** (`never` by default) stops the queue before anything renders when a finding in the prompt being passed on reaches `error` or `warn`.

The node's Python (`ruvet_comfy/`) is a copy of `docs/lint.js`; a test runs both on the same prompts and fails on any difference, so the node, the app and the command line agree.

## How it differs from similar tools

Prompt upsamplers such as [TIPO / DanTagGen](https://github.com/KohakuBlueleaf/z-tipo-extension) and [sd-danbooru-tags-upsampler](https://github.com/p1atdev/sd-danbooru-tags-upsampler) expand a prompt with a small local model, and tag builders such as [danbooru-diffusion-prompt-builder](https://github.com/wfjsw/danbooru-diffusion-prompt-builder) help you pick tags by hand. RUVET. plans the picture before writing it, scores how likely the render is to break, audits and corrects its own output, writes the same idea for tag, hybrid and description models, and adjusts to your render results. In exchange its best results need Claude or a capable local model (the offline mode is basic), and it does not generate images. The table under [What it does that similar tools don't](#what-it-does-that-similar-tools-dont) sums it up; [COMPARISON.md](COMPARISON.md) compares it with each tool in detail.

## Questions

- **Does it make images?** No. It writes the prompt; you render it in A1111, Forge, ComfyUI, Midjourney or wherever you usually do, and give the render back for review.
- **Do I need a GPU?** No. Claude or the offline mode does the writing; only a local model runs on your own GPU. The lint runs in the browser, in Node or inside ComfyUI.
- **Can I use it without paying?** Yes: *Offline* needs nothing, and *Local model* uses Ollama or LM Studio on your computer. See [Run free](#run-free).
- **Where does my API key go?** It stays in your browser and is sent only to `api.anthropic.com`. Backups never include it. See [SECURITY.md](SECURITY.md).
- **Why does the web app need GitHub Pages or a server?** Browsers do not run module scripts or an offline cache from a file opened straight from disk. Pages is free and takes four clicks; after that it is a normal site and installs as an app.
- **Which Claude model?** In the web app, any of those listed in Settings; the recommended one is preselected. The artifact uses a quality tier of your Claude plan.
- **Something broke.** Open an [issue](https://github.com/fallenwocky/RUVET/issues/new/choose): *Bug report* for the app, *Weak prompt* for a prompt that came out bloated or rendered badly.

## Cost and privacy

- A full pipeline run is two model calls per target model (compile and critic); turn off *critic + auto-fix* to make it one. Render reviews and *Spark* are one call each. With Claude, before each run the web app shows a rough cost range for one send at the chosen model's list prices (from the size of what it would send and a typical reply length); a local model and offline mode cost nothing, so they show none. After a run it shows the tokens each result used.
- Chats, library, kit, memory and settings stay in your browser. The web app sends your API key only to `api.anthropic.com`; backups never include it. With a local model, requests go only to the address you set, and an optional local key only there. Its security policy lets the page load scripts only from its own site and talk only to that site, `api.anthropic.com` and your own computer (`localhost`, `127.0.0.1`), and its fonts are served from the site too. Offline mode sends nothing. The artifact version uses the viewer's own Claude account and stores nothing outside their browser.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: `npm test` runs the Playwright suite for both versions on phone and desktop against a mocked Claude; after changing `docs/`, run `npm run build:artifact`; prompt changes come with Test view numbers. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE). The Danbooru tag list is built by `tools/build_tags.py` from the tag file of [a1111-sd-webui-tagcomplete](https://github.com/DominikDoom/a1111-sd-webui-tagcomplete) (MIT, Copyright (c) 2022 Dominik Reh).
