#!/usr/bin/env python3
"""Build docs/data/danbooru-tags.txt, the tag list the lint checks tag-model prompts against.

Input: a Danbooru tag CSV in the a1111-sd-webui-tagcomplete format (name,category,post_count,"alias,alias"),
e.g. tags/danbooru.csv from https://github.com/DominikDoom/a1111-sd-webui-tagcomplete (MIT).
Kept: general (0) and meta (5) tags with at least MIN_POSTS posts, written with spaces as prompts use them,
most used first, each with up to MAX_ALIASES aliases (other names Danbooru maps onto it, which models never saw as captions).

    python3 tools/build_tags.py path/to/danbooru.csv
"""
import csv, re, sys
from pathlib import Path

MIN_POSTS = 250
MAX_ALIASES = 3
out = Path(__file__).resolve().parent.parent / "docs" / "data" / "danbooru-tags.txt"
rows = list(csv.reader(open(sys.argv[1], encoding="utf-8")))
every = {r[0].replace("_", " ") for r in rows if r}
keep = [r for r in rows if len(r) >= 3 and r[1] in ("0", "5") and int(r[2]) >= MIN_POSTS]
keep.sort(key=lambda r: -int(r[2]))
ok_alias = re.compile(r"^[a-z0-9][a-z0-9 '.!?&+()-]{2,40}$")
# Kaomoji keep their underscore (prompts and models write o_o, not "o o"); the spaced form becomes an alias of it.
# The same list as KAOMOJI in docs/lint.js.
KAOMOJI = {"o_o", "^_^", "x_x", "3_3", "0_0", ">_<", "u_u", "@_@", "=_=", "+_+", "._.", "t_t"}
lines = [
    "# Danbooru general and meta tags with at least %d posts, most used first; after | the aliases Danbooru maps onto each." % MIN_POSTS,
    "# Source: tags/danbooru.csv of a1111-sd-webui-tagcomplete (MIT, Copyright (c) 2022 Dominik Reh), built by tools/build_tags.py.",
]
for name, _cat, _n, *rest in keep:
    tag = name if name in KAOMOJI else name.replace("_", " ")
    aliases = []
    for a in (rest[0].split(",") if rest and rest[0] else []):
        a = a.strip().replace("_", " ")
        if len(aliases) < MAX_ALIASES and ok_alias.match(a) and a not in every and a != tag and a not in aliases:
            aliases.append(a)
    if tag in KAOMOJI and tag.replace("_", " ") not in aliases:
        aliases.append(tag.replace("_", " "))
    lines.append("|".join([tag, *aliases]))
out.write_text("\n".join(lines) + "\n", encoding="utf-8")
print(f"{out.name}: {len(lines) - 2} tags, {out.stat().st_size} bytes")
