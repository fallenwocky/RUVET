#!/usr/bin/env python3
"""Assemble artifact/ruvet.html, the single file published as a Claude artifact.

It is the same app as docs/: the markup between the app:start / app:end markers of docs/index.html,
docs/styles.css, docs/lint.js, docs/offline.js, docs/app.js, the prompts under docs/prompts/, the lists under docs/data/, and artifact/backend.js in place of
docs/backend-api.js.
"""
from pathlib import Path

here = Path(__file__).resolve().parent
docs = here.parent / "docs"
read = lambda p: p.read_text(encoding="utf-8")

index = read(docs / "index.html")
start, end = index.find("<!-- app:start -->"), index.find("<!-- app:end -->")
if start < 0 or end < start:
    raise SystemExit("docs/index.html needs the <!-- app:start --> and <!-- app:end --> markers, in that order")
body = index[start + len("<!-- app:start -->"):end].strip()

def inline(text, what):
    # Inside <script>, "</script" ends the element early, and "<!--" with "<script" changes how the rest is read.
    low = text.lower()
    for bad in ("</script", "<script", "<!--"):
        if bad in low:
            raise SystemExit(f"{what} contains {bad} and cannot be inlined")
    return text

prompts = "\n".join(
    f'<script type="text/plain" id="p-{p.stem}">\n{inline(read(p), p.name)}</script>'
    for p in sorted((docs / "prompts" / "sapphire").glob("*.txt"))
)
data = "\n".join(
    f'<script type="text/plain" id="d-{p.stem}">\n{inline(read(p), p.name)}</script>'
    for p in sorted((docs / "data").glob("*.txt"))
)
out = f"""<title>RUVET.</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;700&family=JetBrains+Mono&display=swap">
<style>
{read(docs / "styles.css")}</style>
{body}
{prompts}
{data}
<script>
document.body.dataset.view = "studio";
{inline(read(docs / "lint.js"), "lint.js")}
{inline(read(docs / "offline.js"), "offline.js")}
{inline(read(docs / "app.js"), "app.js")}
{inline(read(here / "backend.js"), "backend.js")}
</script>
"""
# Bytes, so the file has \n line ends on Windows too (write_text would write \r\n there).
(here / "ruvet.html").write_bytes(out.encode("utf-8"))
print(f"ruvet.html: {len(out)} characters")
