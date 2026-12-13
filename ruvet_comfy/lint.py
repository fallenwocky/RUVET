"""RUVET. lint in Python: a line-by-line copy of docs/lint.js (lint, fix, splitPasted and the tag list), for the ComfyUI node.

docs/lint.js is the original. tests/comfyui.spec.js runs both on the same prompts and fails when they disagree,
so a rule added there without its copy here shows up in CI.

JavaScript strings are UTF-16 and its regular expressions (without the u flag) work on code units, so this module
does the same: text comes in through _u16(), every length, slice and pattern sees UTF-16 code units, and text goes
back out through _py(). Patterns spell out JavaScript's \\s, \\w and \\d instead of using Python's Unicode ones.
"""
import os
import re

# ---------- JavaScript string semantics ----------
# JavaScript's \s and String.prototype.trim(): WhiteSpace (Zs, tab, vertical tab, form feed, BOM) and LineTerminator.
_WS = '\t\n\x0b\x0c\r \xa0                　﻿'
S = '[' + re.escape(_WS) + ']'
NS = '[^' + re.escape(_WS) + ']'
W = '[A-Za-z0-9_]'
D = '[0-9]'
NL = '\n\r  '  # what . does not match


def _u16(s):
    """Python text to UTF-16 code units, one str character each (astral characters become two surrogates)."""
    if s is None:
        return ''
    s = str(s)
    if all(ord(c) <= 0xFFFF for c in s):
        return s
    out = []
    for c in s:
        o = ord(c)
        if o > 0xFFFF:
            o -= 0x10000
            out.append(chr(0xD800 + (o >> 10)))
            out.append(chr(0xDC00 + (o & 0x3FF)))
        else:
            out.append(c)
    return ''.join(out)


def _py(s):
    """UTF-16 code units back to Python text; a pair becomes one character, a lone surrogate stays as it is."""
    if not any(0xD800 <= ord(c) <= 0xDFFF for c in s):
        return s
    out, i = [], 0
    while i < len(s):
        a = ord(s[i])
        if 0xD800 <= a <= 0xDBFF and i + 1 < len(s) and 0xDC00 <= ord(s[i + 1]) <= 0xDFFF:
            out.append(chr(0x10000 + ((a - 0xD800) << 10) + (ord(s[i + 1]) - 0xDC00)))
            i += 2
        else:
            out.append(s[i])
            i += 1
    return ''.join(out)


def lower(s):
    # toLowerCase works on code points, so lowercase the real characters and split them again.
    return _u16(_py(s).lower())


def trim(s):
    return s.strip(_WS)


def trim_end(s):
    return s.rstrip(_WS)


def _rx(pattern, flags=0):
    return re.compile(pattern, flags)


def _js_escape(s, chars):
    return re.sub('[' + re.escape(chars) + ']', lambda m: '\\' + m.group(0), s)


def _js_num(v):
    """JavaScript's unary plus, for the LoRA weight."""
    if isinstance(v, bool):
        return 1.0 if v else 0.0
    if isinstance(v, (int, float)):
        return float(v)
    if v is None:
        return 0.0
    t = trim(_u16(v))
    if t == '':
        return 0.0
    try:
        return float(t) if re.fullmatch(r'[+-]?(\d+\.?\d*(e[+-]?\d+)?|\.\d+(e[+-]?\d+)?|Infinity)', t, re.I) else float('nan')
    except ValueError:
        return float('nan')


TARGETS = [
    {'id': 'tsubaki3', 'label': 'Tsubaki.3', 'build': 'TSUBAKI', 'pack': 'DESCRIPTION'},
    {'id': 'flux', 'label': 'Flux', 'build': 'TSUBAKI', 'pack': 'DESCRIPTION'},
    {'id': 'qwen-image', 'label': 'Qwen-Image', 'build': 'TSUBAKI', 'pack': 'DESCRIPTION'},
    {'id': 'gpt-image', 'label': 'GPT-image', 'build': 'TSUBAKI', 'pack': 'DESCRIPTION'},
    {'id': 'midjourney', 'label': 'Midjourney', 'build': 'TSUBAKI', 'pack': 'DESCRIPTION'},
    {'id': 'illustrious', 'label': 'Illustrious', 'build': 'TAG', 'pack': 'TAG'},
    {'id': 'noobai', 'label': 'NoobAI', 'build': 'TAG', 'pack': 'TAG'},
    {'id': 'pony', 'label': 'Pony V6', 'build': 'TAG', 'pack': 'TAG'},
    {'id': 'anima', 'label': 'Anima', 'build': 'ANIMA', 'pack': 'HYBRID'},
    {'id': 'anima_aesthetic', 'label': 'Anima Aesthetic', 'build': 'ANIMA', 'pack': 'HYBRID'},
]


def target_info(tid):
    for t in TARGETS:
        if t['id'] == tid:
            return t
    return TARGETS[0]


# ---------- Danbooru tag list ----------
class Tags:
    def __init__(self, known, alias):
        self.known = known  # dict used as an insertion-ordered set, like the JavaScript Set
        self.alias = alias
        self.near = None


def parse_tags(text):
    known, alias = {}, {}
    for line in _u16(text).split('\n'):
        if not line or line[0] == '#':
            continue
        parts = line.split('|')
        known[parts[0]] = True
        for a in parts[1:]:
            if a not in alias:
                alias[a] = parts[0]
    return Tags(known, alias)


_TAGS_FILE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'docs', 'data', 'danbooru-tags.txt')
_tags_cache = None


def load_tags():
    """The tag list that ships in docs/data, read once; None when the file is missing or unreadable (no tag check then)."""
    global _tags_cache
    if _tags_cache is None:
        try:
            with open(_TAGS_FILE, encoding='utf-8') as f:
                _tags_cache = parse_tags(f.read())
        except (OSError, UnicodeDecodeError):
            return None
    return _tags_cache


def near_tag(T, w):
    if len(w) < 6:
        return None
    if T.near is None:
        T.near = {}
        for t in T.known:
            if len(t) >= 5:
                for i in range(len(t)):
                    k = t[:i] + t[i + 1:]
                    if k not in T.near:
                        T.near[k] = t

    def ok(t):
        return bool(t) and t != w and t[0] == w[0] and len(t.split(' ')) == len(w.split(' '))

    for i in range(len(w)):
        d = w[:i] + w[i + 1:]
        if d in T.known and ok(d):
            return d
        if ok(T.alias.get(d)):
            return T.alias.get(d)
    if ok(T.near.get(w)):
        return T.near.get(w)
    for i in range(len(w)):
        n = T.near.get(w[:i] + w[i + 1:])
        if ok(n):
            return n
    return None


TAG_SKIP = _rx(r'^(masterpiece|(best|amazing|great|good|normal|high|low|worst|bad) quality|(very )?aesthetic|(very )?displeasing|newest|recent|mid|early|old|year ' + D + r'{4}|safe|general|sensitive|nsfw|explicit|questionable|break|and|addcomm|addbase|addrow|addcol|(score|source|rating)( ' + W + r'+)+|very awa|worst aesthetic|absurdres|highres|lowres)\Z')
ALIAS_OK = {'text', 'hires'}
CONTROL = {'BREAK', 'AND', 'ADDCOMM', 'ADDBASE', 'ADDROW', 'ADDCOL'}
KAOMOJI = {'o_o', '^_^', 'x_x', '3_3', '0_0', '>_<', 'u_u', '@_@', '=_=', '+_+', '._.', 't_t'}
KAOMOJI_SPACED = {k.replace('_', ' '): k for k in KAOMOJI}
SYNTAX = _rx(r'[<>\[\]{}|]')
LONG = 200


def strip_close(s):
    k = len(s)
    while k > 0 and s[k - 1] == ')':
        k -= 1
    return s[:k]


def strip_open(s):
    k = 0
    while k < len(s) and s[k] == '(':
        k += 1
    return s[k:]


_WEIGHT_END = _rx(':(' + D + r'*\.)?' + D + r'+\Z')


def norm_tag(t):
    return trim(_WEIGHT_END.sub('', strip_close(strip_open(lower(t))), count=1))


def tag_findings(T, tags, neg_tags, skip):
    alias, near, maybe, unknown = {}, {}, {}, {}

    def check(lst, neg):
        for raw in lst[:80]:
            if len(raw) > LONG:
                continue
            t = lower(raw)
            t = re.sub(r'\\([()])', r'\1', t)
            t = t.replace('_', ' ')
            t = re.sub(r'\A\(+', '', t, count=1)
            t = re.sub(':' + D + '+(\\.' + D + r'+)?\)*\Z', '', t, count=1)
            t = trim(t)
            if '(' not in t:
                t = trim(strip_close(t))
            if t in KAOMOJI_SPACED and '_' in raw:
                t = KAOMOJI_SPACED[t]
            if (not t or len(t) > 60 or re.search(r'[<>:\[\]{}|]', t) or TAG_SKIP.search(t) or t in skip
                    or len(t.split(' ')) > 5 or t in T.known):
                continue
            a = T.alias.get(t)
            if a and t not in ALIAS_OK:
                alias[t + ' → ' + a] = True
                continue
            n = None if a else near_tag(T, t)
            if n:
                (near if ' ' in t else maybe)[t + ' → ' + n] = True
            elif not neg and not a:
                unknown[t] = True

    check(tags, False)
    check(neg_tags, True)
    out = []

    def lst(d, n):
        return ', '.join(list(d)[:n])

    if alias:
        out.append(['warn', 'Danbooru aliases — the model learned the main tag: ' + lst(alias, 5)])
    if near:
        out.append(['warn', 'Possible misspellings: ' + lst(near, 5)])
    if maybe:
        out.append(['info', 'Check the spelling: ' + lst(maybe, 5)])
    if unknown:
        out.append(['info', 'Not in the Danbooru tag list (fine for names, artists and series; otherwise the model may not know it): ' + lst(unknown, 6)])
    return out


def banned_list(text):
    out = []
    for x in re.split(r'[,;\n]', lower(_u16(text) if text is not None else '')):
        x = re.sub(r'\*+', '*', re.sub(S + '+', ' ', trim(x.replace('_', ' '))))
        if len(x.split(' ')) <= 4 and len(re.sub(r'[^a-z0-9]', '', x)) >= 2:
            out.append(x)
    return out[:30]


def _alnum(c):
    return 'a' <= c <= 'z' or '0' <= c <= '9'


def _wild_hit(term, flat):
    # As wildHit in docs/lint.js: one pass through the text with the set of places in the term still possible.
    m, n = len(term), len(flat)
    at = 0
    for piece in term.split('*'):
        if not piece:
            continue
        k = flat.find(piece, at)
        if k < 0:
            return False
        at = k + len(piece)

    def enter(st, j):
        while j < m and term[j] == '*':
            st.add(j)
            j += 1
        st.add(j)

    cur = set()
    for i in range(n + 1):
        if i == 0 or not _alnum(flat[i - 1]):
            enter(cur, 0)
        if m in cur and (i == n or not _alnum(flat[i])):
            return True
        if i == n or not cur:
            continue
        c, nxt = flat[i], set()
        for j in cur:
            if j == m:
                continue
            if term[j] == '*':
                if _alnum(c) or c == '-':
                    enter(nxt, j)
            elif term[j] == c:
                enter(nxt, j + 1)
        cur = nxt
    return False


def banned_hits(text, low):
    flat = low.replace('_', ' ')
    hits = []
    for b in banned_list(text):
        if '*' in b:
            if _wild_hit(b, flat):
                hits.append(b)
        elif re.search('(^|[^a-z0-9])' + _js_escape(b, '.+?^${}()|[]\\') + r'([^a-z0-9]|\Z)', flat):
            hits.append(b)
    return hits


# ---------- reading a pasted prompt ----------
_LABEL = _rx(r'^' + S + r'{0,40}(positive(?: prompt)?|prompt(?: ' + D + r'{1,3})?|negative(?: prompt)?|settings)' + S + r'{0,10}:' + S + '?', re.I | re.A)
_SETTINGS = _rx(r'^' + S + r'{0,40}Steps: ' + D + r'{1,4}, [A-Za-z][A-Za-z0-9_ ]{0,40}: ')


def split_pasted(text):
    """A1111 / Forge parameters or labelled text to (positive, negative), as splitPasted in docs/lint.js."""
    part = {'pos': [], 'neg': []}
    cur, started = 'pos', False
    for line in _u16(text).split('\n'):
        m = _LABEL.match(line)
        k = lower(m.group(1)) if m else ''
        if k == 'settings' or _SETTINGS.match(line):
            break
        if k.startswith('neg') and cur == 'pos':
            cur = 'neg'
            line = line[len(m.group(0)):]
        elif k and not k.startswith('neg') and not started:
            line = line[len(m.group(0)):]
        if trim(line):
            started = True
        part[cur].append(line)
    return _py(trim('\n'.join(part['pos']))), _py(trim('\n'.join(part['neg'])))


# ---------- lint ----------
_WEIGHT = _rx(r'\(([^()]+):(' + D + r'*\.?' + D + r'+)\)')
_SENT_END = _rx(r'[.!?](' + S + r'|\Z)')
_HYBRID_CUT = _rx(r'\.' + S + r'+[A-Z]')
_PSEUDO = ['perfect anatomy', 'perfect hands', 'correct anatomy', 'detailed hands', 'five fingers', 'anatomically correct']
_STOP = {'about', 'above', 'across', 'against', 'along', 'around', 'behind', 'below', 'beside', 'between', 'while', 'where', 'which', 'their', 'there', 'these', 'those', 'three', 'through', 'toward', 'towards', 'under', 'light', 'frame', 'slightly', 'almost', 'with', 'from', 'that', 'this', 'into', 'over', 'only', 'left', 'right', 'hand', 'hands'}
_ONE = [
    ('framing', ['portrait', 'upper body', 'cowboy shot', 'full body', 'wide shot']),
    ('angle', ['from side', 'from behind', 'from above', 'from below', 'straight-on']),
    ('gaze', ['looking at viewer', 'looking away', 'looking down', 'looking up', 'looking back', 'looking to the side', 'looking afar']),
    ('palette', ['blue theme', 'red theme', 'orange theme', 'green theme', 'purple theme', 'yellow theme', 'monochrome', 'greyscale', 'sepia']),
]
_QUAL = ['masterpiece', 'best quality', 'absurdres', 'high quality', 'highres', 'very aesthetic', 'amazing quality', 'great quality', 'newest', 'ultra detailed', 'extremely detailed', 'detailed']


def _fmt(x):
    """A finding message as JavaScript's template literal would print a number."""
    return str(x)


def _js_str(v):
    if v is None:
        return 'undefined'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return _u16(v)


# Words that turn a negative into a note to the user instead of terms the model can take.
_NEG_NOTES = ['platform default', 'platform defaults', 'pre-filled', 'prefilled', 'default negative', 'if present', 'if needed', 'keep', 'delete', 'remove', 'replace', 'append', 'add']


def lint(target, pos, neg='', tags=None, banned='', meta=None):
    """Findings for one prompt: {'items': [{'lv', 'm', 'cat'}], 'count'}, the same as lint() in docs/lint.js."""
    pos, neg = _u16(pos), _u16(neg if neg is not None else '')
    TAGS = tags
    pack = target_info(target)['pack']
    L = []
    low = lower(pos)

    def add(lv, m, cat='dialect'):
        L.append({'lv': lv, 'm': _py(m), 'cat': cat})

    label = target_info(target)['label']
    for l in (meta or {}).get('loras') or []:
        dit = pack != 'TAG'
        name = _js_str(l.get('name'))
        trigger = l.get('trigger')
        if l.get('base') == 'sdxl' and dit:
            add('error', 'LoRA "' + name + '" is an SDXL LoRA; it does not run on ' + label)
        elif l.get('base') == 'dit' and not dit:
            add('error', 'LoRA "' + name + '" is a DiT LoRA; it does not run on ' + label)
        elif trigger and lower(_u16(trigger)) not in low:
            add('warn', 'LoRA trigger missing from the prompt: ' + _u16(trigger))
        if l.get('type') == 'style' and _js_num(l.get('weight')) > 1:
            add('warn', 'Style LoRA "' + name + '" above 1.0 tends to break anatomy')

    def has(w):
        return re.search('(^|[^a-z0-9])' + _js_escape(w, '.*+?^${}()|[]\\') + r'([^a-z0-9]|\Z)', low) is not None

    def found(lst):
        return [w for w in lst if has(w)]

    bh = banned_hits(banned, low)
    if bh:
        add('warn', 'Your house style bans: ' + ', '.join(bh), 'house')
    weights = list(_WEIGHT.finditer(pos))
    pseudo = found(_PSEUDO)
    if pseudo:
        add('error', 'Anatomy pseudo-terms do not fix anatomy: ' + ', '.join(pseudo))
    filler = found(['ultra detailed', 'ultra-detailed', 'highly detailed', '8k', '4k', 'stunning', 'intricate', 'ornate'])
    if filler:
        add('warn', 'Quality filler: ' + ', '.join(filler), 'bloat')
    cliche = found(['bokeh', 'sparkles', 'light particles', 'falling petals', 'lens flare', 'god rays', 'glowing eyes', 'rim light'])
    if cliche:
        add('info', 'Check these effects have a named source: ' + ', '.join(cliche), 'bloat')
    # The negative is pasted into the model's field as it is: a note to the user is not a term. Every pack, every model.
    nlow = lower(neg)

    def neg_has(w):
        return re.search('(^|[^a-z0-9])' + _js_escape(w, '.*+?^${}()|[]\\') + r'([^a-z0-9]|\Z)', nlow) is not None

    if trim(neg) and not re.match(r'none(?![A-Za-z0-9_])', trim(neg), re.I | re.A):
        notes = [w for w in _NEG_NOTES if neg_has(w)] + (['+'] if re.search(r'[A-Za-z0-9)]( +\+ *| *\+ +)[A-Za-z(]', neg) else []) + (['quotation marks'] if re.search('["\u201c\u201d]', neg) else [])
        if notes:
            add('error', 'The negative holds instructions, not terms to paste: ' + ', '.join(notes) + ' — leave only the terms, comma-separated')

    if pack == 'DESCRIPTION':
        words = len([w for w in re.split(S + '+', pos) if w])
        count = '%d words' % words
        if words > 150:
            add('warn', "%d words — the pack's budget is 60–150" % words)
        if words < 40:
            add('info', '%d words — short for a description model' % words)
        if weights:
            add('error', 'Weight syntax (tag:1.2) does nothing on a description model')
        tagq = found(['masterpiece', 'best quality', 'absurdres']) + (['score tags'] if re.search('score_' + D, low) else [])
        if tagq:
            add('error', 'Tag-model quality strings in a description prompt: ' + ', '.join(tagq))
        commas = pos.count(',')
        sentences = len(_SENT_END.findall(pos))
        if words > 20 and commas > words * 0.2 and sentences < 3:
            add('warn', 'Reads like a tag pile — description models want connected sentences')
        narr = found(['the image shows', 'this image', 'the scene shows', 'the scene depicts', 'in this scene', 'the artwork', 'the composition features', 'captures the', 'evokes', 'adding to the', 'atmosphere of', 'sense of'])
        if narr:
            add('warn', 'Narrates instead of describing: ' + ', '.join(narr), 'bloat')
        empty = found(['ethereal', 'mesmerizing', 'captivating', 'breathtaking', 'whimsical', 'dreamlike', 'majestic', 'vibrant', 'exquisite', 'gorgeous', 'beautiful', 'masterfully', 'incredibly', 'extremely', 'very', 'perfect'])
        if empty:
            add('warn', 'Words with nothing to draw: ' + ', '.join(empty), 'bloat')
        freq = {}
        for w in re.findall('[a-z]{4,}', low):
            if w not in _STOP:
                freq[w] = freq.get(w, 0) + 1
        rep = ['%s ×%d' % (w, n) for w, n in freq.items() if n >= 4]
        if rep:
            add('warn', 'Repeated words: ' + ', '.join(rep), 'bloat')
        if target == 'midjourney' and not re.search('--ar' + S + '+' + D + '+:' + D + '+', pos):
            add('info', 'Midjourney: the aspect ratio belongs in the prompt as --ar W:H')
        real_neg = bool(trim(neg)) and not re.match(r'none(?![A-Za-z0-9_])', trim(neg), re.I | re.A)
        if target == 'midjourney' and real_neg:
            add('warn', 'Midjourney has no negative field: negatives go into the prompt as --no a, b')
        if target in ('flux', 'gpt-image') and real_neg:
            add('info', label + ' usually has no working negative prompt: phrase avoidance in the positive')
        if target != 'midjourney' and re.search('(^|' + S + ')--(ar|no|stylize|chaos|v)(?![A-Za-z0-9_])', pos):
            add('error', 'Midjourney parameters in a prompt for another model')
    else:
        tag_part, sentences = pos, 0
        if pack == 'HYBRID':
            m = _HYBRID_CUT.search(pos)
            cut = m.start() if m else -1
            if cut > 0:
                tag_part = pos[:cut]
                sentences = len(_SENT_END.findall(pos[cut + 1:]))
        tags_ = [t for t in (trim(x) for x in tag_part.split(',')) if t]
        count = '%d tags' % len(tags_) + (' + %d sentences' % sentences if sentences else '')
        lo, hi, cap, neg_cap = (25, 40, 55, 25) if pack == 'TAG' else (20, 35, 45, 20)
        if len(tags_) > cap:
            add('error', '%d tags — over the cap of %d' % (len(tags_), cap))
        elif len(tags_) > hi:
            add('warn', '%d tags — the budget is %d–%d' % (len(tags_), lo, hi))
        elif len(tags_) < lo - 8:
            add('info', '%d tags — thin for this pack (%d–%d)' % (len(tags_), lo, hi))
        if sentences > 3:
            add('warn', '%d sentences — the hybrid pack allows 3' % sentences)
        if pack == 'TAG':
            if any(float(w.group(2)) > 1.4 for w in weights):
                add('error', 'A weight above 1.4')
            if len(weights) > 4:
                add('warn', '%d weighted tags — the limit is 4' % len(weights))
            upper = [t for t in tags_ if re.search('[A-Z]', t) and t not in CONTROL and not SYNTAX.search(t)]
            if upper:
                add('warn', 'Uppercase in tags: ' + ', '.join(upper[:3]))
        elif len(weights) > 2:
            add('warn', '%d weighted tags — the hybrid pack allows 2' % len(weights))
        if target == 'anima_aesthetic' and re.search('score_' + D, low + ' ' + lower(neg)):
            add('error', 'Anima Aesthetic takes no score tags anywhere')
        if target == 'pony' and 'score_9' not in low:
            add('warn', 'Pony expects the score_9, score_8_up, score_7_up base')
        neg_tags = [t for t in (lower(trim(x)) for x in neg.split(',')) if t]
        if len(neg_tags) > neg_cap:
            add('warn', '%d negative tags — the cap is %d' % (len(neg_tags), neg_cap))
        norm = [norm_tag(t) for t in tags_]

        def word(t):
            return bool(t) and _py(t).upper() not in CONTROL

        pos_set = {t for t in norm if word(t)}
        clash = [t for t in neg_tags if word(norm_tag(t)) and norm_tag(t) in pos_set]
        if clash:
            add('error', 'Negative contradicts positive: ' + ', '.join(clash))
        dup = []
        for i, t in enumerate(norm):
            if word(t) and norm.index(t) != i and t not in dup:
                dup.append(t)
        if dup:
            add('warn', 'Repeated tags: ' + ', '.join(dup), 'bloat')
        for field, group in _ONE:
            hit = [t for t in group if t in norm]
            if len(hit) > 1:
                add('warn', 'More than one %s tag: %s' % (field, ', '.join(hit)), 'bloat')
        if 'closed eyes' in norm and any(t.startswith('looking ') for t in norm):
            add('error', 'Closed eyes take no gaze tag')
        if 'day' in norm and 'night' in norm:
            add('error', 'Day and night in the same prompt')
        q = [t for t in norm if t in _QUAL]
        if len(q) > 3:
            add('warn', 'Quality pile: ' + ', '.join(q), 'bloat')
        under = [t for t in norm if '_' in t and not re.match('(score_|source_|rating_)', t) and t not in KAOMOJI and not SYNTAX.search(t)]
        if under:
            add('warn', 'Underscores inside tags (use spaces): ' + ', '.join(under[:4]))
        paren = [t for t in tags_ if len(t) <= LONG and re.search(W + r' \([^:)]+\)\Z', t) and '\\(' not in t]
        if paren:
            add('warn', 'Unescaped parentheses in tag names: ' + ', '.join(paren[:3]))
        if target in ('anima', 'anima_aesthetic') and 'general' in norm:
            add('error', 'Anima\'s safety tag is "safe", not "general"')
        if target == 'pony' and not any(t.startswith('rating_') for t in norm):
            add('warn', 'Pony expects a rating_safe / rating_questionable / rating_explicit tag')
        if target in ('illustrious', 'noobai') and not low.startswith('masterpiece, best quality, absurdres'):
            add('info', 'Expected the base "masterpiece, best quality, absurdres" at the start (unless your model card says otherwise)')
        if TAGS:
            names = [c.get('name') for c in (meta or {}).get('cast') or []] + [l.get('trigger') for l in (meta or {}).get('loras') or []]
            skip = set()
            for x in names:
                if x:
                    for part in lower(_js_str(x)).split(','):
                        skip.add(trim(part))
            for lv, m in tag_findings(TAGS, tags_, neg_tags, skip):
                add(lv, m, 'tags')
    return {'items': L, 'count': count}


# ---------- fix ----------
_FIX_SKIP = _rx(r'[<>\[\]{}|\n\r]')
_LEAD = _rx('^' + S + '*')
_TAIL_WEIGHT = _rx(':' + D + r'+(?:\.' + D + r'+)?\Z')
_PAREN_NAME = _rx(W + r' \([^:)]+\)\Z')


def _fix_tags(text, pack, TAGS, is_neg, changes):
    kept, seen = [], set()
    for seg in text.split(','):
        lead = _LEAD.match(seg).group(0)
        body = trim_end(seg[len(lead):])
        trail = seg[len(lead) + len(body):]
        if not body or _FIX_SKIP.search(body) or body in CONTROL or len(body) > LONG:
            kept.append(seg)
            continue
        opn = len(body) - len(strip_open(body))
        inner = body[opn:]
        closed = strip_close(inner)
        wm = _TAIL_WEIGHT.search(closed)
        weight, closing = (wm.group(0) if wm else ''), len(inner) - len(closed)
        suf = ')' * opn if closing > opn else weight + ')' * closing
        pre = body[:opn]
        core = body[opn:len(body) - len(suf)]
        if not trim(core):
            kept.append(seg)
            continue
        before = core
        if ('_' in core and not re.match('(score|source|rating)_', core, re.I | re.A) and re.search('[A-Za-z]', core)
                and lower(core) not in KAOMOJI and not (TAGS and lower(core) in TAGS.known)):
            core = core.replace('_', ' ')
        if pack == 'TAG' and re.search('[A-Z]', core):
            core = lower(core)
        if TAGS and '\\' not in core and '(' not in core:
            low = lower(core)
            if low not in TAGS.known:
                a = TAGS.alias.get(low)
                if a and low not in ALIAS_OK:
                    core = a
                elif not a and ' ' in low:
                    n = near_tag(TAGS, low)
                    if n:
                        core = n
        if _PAREN_NAME.search(core) and '\\(' not in core:
            core = re.sub(r' \(([^:)]+)\)\Z', lambda m: ' \\(' + m.group(1) + '\\)', core, count=1)
        key = trim(re.sub(r'\\([()])', r'\1', lower(core)))
        if not is_neg and key in _PSEUDO:
            changes.append('removed ' + before + ' (anatomy pseudo-term)')
            continue
        if key in seen:
            changes.append('removed ' + before + ' (repeated)')
            continue
        seen.add(key)
        if core != before:
            changes.append(before + ' → ' + core)
        kept.append(lead + pre + core + suf + trail)
    joined = ','.join(kept)
    return _LEAD.match(text).group(0) + joined[len(_LEAD.match(joined).group(0)):]


def fix(target, pos, neg='', tags=None):
    """The safe repairs, as fix() in docs/lint.js: {'pos', 'neg', 'changes'}."""
    pos, neg = _u16(pos), _u16(neg if neg is not None else '')
    pack = target_info(target)['pack']
    if pack == 'DESCRIPTION':
        return {'pos': _py(pos), 'neg': _py(neg), 'changes': []}
    tag_part, rest = pos, ''
    if pack == 'HYBRID':
        m = _HYBRID_CUT.search(pos)
        if m and m.start() > 0:
            tag_part, rest = pos[:m.start()], pos[m.start():]
    changes = []
    p = _fix_tags(tag_part, pack, tags, False, changes) + rest
    neg_changes = []
    n = _fix_tags(neg, pack, tags, True, neg_changes)
    return {'pos': _py(p), 'neg': _py(n), 'changes': [_py(c) for c in changes] + [_py('negative: ' + c) for c in neg_changes]}
