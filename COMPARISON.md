# RUVET. compared with similar tools

December 2026. What the closest open-source tools do well, how RUVET. compares, and what RUVET. takes from them. Each idea taken here has to fit RUVET.'s own rules: it runs in the browser, it costs no Claude call unless it has to, and it is tested against a mocked Claude.

## The tools

| Tool | What it is | What it does best |
| --- | --- | --- |
| [TIPO / z-tipo-extension](https://github.com/KohakuBlueleaf/z-tipo-extension) (Apache-2.0) | A small local model that expands tags or a sentence into a full prompt, as an A1111/Forge/ComfyUI extension | Length presets (very short → very long), a ban list with regex, a format template that orders tags by section (special, characters, general, quality, rating) |
| [sd-danbooru-tags-upsampler](https://github.com/p1atdev/sd-danbooru-tags-upsampler) (Apache-2.0) | A small local model (`dart-v1`) that completes Danbooru tags | Total tag length control, ban tags with `*` wildcards, a seed so an expansion can be repeated, variety presets instead of raw sampler settings |
| [a1111-sd-webui-tagcomplete](https://github.com/DominikDoom/a1111-sd-webui-tagcomplete) | Tag autocomplete in the prompt box | Every tag comes from a real Danbooru/e621 tag list with post counts and aliases, so you only type tags the model has seen; category colours; LoRA and wildcard completion |
| [sd-webui-prompt-all-in-one](https://gitee.com/Physton/sd-webui-prompt-all-in-one) | A prompt editor around the A1111 prompt box | Each tag is a chip: one-click weight up/down, drag to reorder, disable without deleting; history of every change; favourites; LoRA keywords highlighted |
| [sd-dynamic-prompts](https://github.com/adieyal/sd-dynamic-prompts) | A template language for prompts | `{a\|b\|c}` variants, weights, `{2$$a\|b\|c}` multi-pick, `__wildcard__` files, and a combinatorial mode that lists every combination |
| [Fooocus prompt expansion](https://huggingface.co/LykosAI/GPT-Prompt-Expansion-Fooocus-v2) | A GPT-2 model that appends style words to a short prompt | Zero effort: always on, offline, no settings |
| [comfyui-llm-prompt-enhancer](https://github.com/pinkpixel-dev/comfyui-llm-prompt-enhancer) (MIT) and similar LLM nodes | An LLM node in ComfyUI that rewrites a prompt | Several providers (Anthropic, OpenAI, Google, Ollama), dozens of style presets, a choice between sentences and Danbooru tags |
| [Davidsonian Scene Graph (DSG)](https://github.com/j-min/DSG) (Apache-2.0) | A research method for judging how faithful an image is to its prompt | Splits the prompt into atomic questions (entity → attribute → relation) with dependencies; when a parent fails, its children score 0, so one missing subject is not counted as many independent misses |
| [Idea2Img](https://idea2img.github.io) | A research loop: an LLM with vision writes prompts, looks at the drafts, and revises | Keeps the whole history of prompts, drafts and feedback, and revises from the comparison, not from one image |
| [A1111 infotext](https://github.com/AUTOMATIC1111/stable-diffusion-webui/wiki/Features) | The plain-text format A1111/Forge write into PNGs and read back | Pasting one block (prompt, `Negative prompt:`, `Steps: …, Sampler: …, CFG scale: …, Size: WxH`) fills every field at once with the ↙ button |

## Where RUVET. already stands apart

- **It plans before it writes.** Every tool above expands or edits text. RUVET.'s compiler stages one moment (framing, hands, support, a sourced light) and scores the render risk before writing a word.
- **It audits itself.** A second, independent model pass (Claude or your local model) returns PASS / FIX / REJECT and its fix is applied; no other tool here checks its own output.
- **One idea, many dialects.** Tag, hybrid and description models from the same request, each with its own syntax rules. The local expanders know one dialect (Danbooru tags); the LLM nodes have a tags/sentences switch but no per-model rules.
- **It closes the loop on renders.** Render review, fidelity score, per-model lessons. Only Idea2Img (research code, not a tool) does this.
- **Deterministic lint, anywhere.** Budget, weights, base tags, contradictions, bloat and Danbooru tags are checked in the browser at no cost, and the same checks run on the command line and as a GitHub Action, on text files or on the prompts inside A1111, Forge and ComfyUI PNGs. None of the tools above can check a prompt outside its own editor.

## Where RUVET. was behind, and what changes

| Gap | Who does it well | What RUVET. does about it | Status |
| --- | --- | --- | --- |
| The final prompt could not be edited in place; to drop or reweight one tag you edited it elsewhere and lost the lint | prompt-all-in-one | *Edit* on every result: the prompt and negative as text, *Weight +* / *Weight −* (Ctrl+↑ / Ctrl+↓) on the tag at the cursor; the lint and counts update as you type, and copy, save, review and the next request use the edited version | done |
| You could not see what the critic changed, only the before and after | prompt-all-in-one's history | A diff of the critic's fix: tags or words removed and added, shown on the final prompt; your own edits get the same diff | done |
| A tag could only be dropped by deleting it, so trying a prompt without it meant retyping it later | prompt-all-in-one | Tag chips in the editor: tap to switch a tag off (kept, struck through), tap again to put it back in place; switched-off tags are saved with the edit | done |
| A tag model's prompt had to be copied field by field into A1111/Forge | A1111 infotext | *Copy for A1111*: prompt, negative, kit LoRA tags, steps, sampler, CFG and size in one block; paste it and press ↙ | done |
| Claude can invent a tag that no Danbooru-trained model has seen | tagcomplete | The lint checks tag and hybrid models' tags against a bundled list of the ~14,000 Danbooru general and meta tags with 250+ posts: aliases get the main tag, likely misspellings the nearest real tag, other unknown tags one note (names and series are not in the list). The editor completes tags from the same list as you type | done |
| The web app needed a local server to try | — | `docs/` runs as it is on any static HTTPS host; a test now loads it under a sub-path the way GitHub Pages serves it | done |
| Writing a prompt needed Claude, so it was never free and never offline | TIPO, Fooocus (free, local); LLM nodes (Ollama) | Writes prompts offline, at no cost: *Offline* is a rules-only compiler in the browser (no model, no network, the same prompt for the same idea) that fills in each model's fixed parts but does not stage the scene; *Local model* runs the full pipeline on Ollama or LM Studio. Full quality still needs Claude or a capable local model | done (offline is basic) |
| No way to ask for N versions of one slot without a Claude call | sd-dynamic-prompts | Write `{a\|b}` choices (or `{2$$a\|b\|c}` to pick two) in an edited prompt: the result lists every combination and copies them one per line (for A1111's *Prompts from file or textbox*), offline | done |
| A ban list was only a request to the model, so a banned tag could still slip through | TIPO, sd-danbooru-tags-upsampler | The house style's *Banned* field is also checked by the lint on every model, whole words with `*` wildcards, and *Fix these findings* removes a hit | done |
| Fidelity counts each element alone | DSG | Later: ask the review helper for parents (subject → its action → its prop) and score a child 0 when its parent is missing. A prompt change, so it needs Test view numbers with the real API first | later, needs real runs |
| One review looks at one render | Idea2Img | *Review render* takes up to four renders of the same prompt: each is reviewed, the one that shows most of the request (then a pass, then the fewest breaks) is kept and counted in memory, and the others' verdicts and fidelity are listed beside it | done |

## What RUVET. should not copy

- **Local expansion models.** TIPO and DART are fast and free but add tags by frequency, which is how prompts get long. RUVET.'s economy rule (every term must change the picture) is the point; an expander would undo it.
- **Style preset libraries.** Forty-seven presets reads well and produces the same look as everyone else's. RUVET.'s house style and diversity ledger come from the user's own results.
- **Silent always-on rewriting** (Fooocus). RUVET. shows every stage and every change.
