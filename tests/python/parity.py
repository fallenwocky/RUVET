"""Runs ruvet_comfy/lint.py on the cases that tests/comfyui.spec.js sends on standard input (JSON) and prints the results
as JSON, so the spec can compare them with docs/lint.js. Run with python3 -I: it puts the repository on the path itself."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
from ruvet_comfy import lint as L  # noqa: E402


def main():
    cases = json.loads(sys.stdin.read())
    tags = L.load_tags()
    out = []
    for c in cases:
        t = tags if c.get('tags') else None
        if c.get('kind') == 'split':
            pos, neg = L.split_pasted(c['text'])
            out.append({'pos': pos, 'neg': neg})
            continue
        r = L.lint(c['target'], c['pos'], c.get('neg', ''), tags=t, banned=c.get('banned', ''), meta=c.get('meta'))
        f = L.fix(c['target'], c['pos'], c.get('neg', ''), tags=t)
        out.append({'lint': r, 'fix': f})
    sys.stdout.write(json.dumps(out, ensure_ascii=True))


if __name__ == '__main__':
    main()
