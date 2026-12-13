"""RUVET. Prompt Lint as a ComfyUI node: RUVET.'s offline checks on the prompt before it reaches the text encoder.

No API key, no network, no packages beyond Python itself. Put it between the prompt text and CLIP Text Encode:
it passes the prompt on (with the safe fixes applied, if asked) and gives a plain-text report.
"""
import sys

from . import lint as L

LEVELS = {'info': 1, 'warn': 2, 'error': 3}
MARK = {'error': '✗ error', 'warn': '! warn ', 'info': '· info '}
MODELS = [t['id'] for t in L.TARGETS]


def _summary(label, r):
    n = len(r['items'])
    head = '%s (%s): %s' % (label, r['count'], ('%d finding%s' % (n, '' if n == 1 else 's')) if n else 'no findings')
    return [head] + ['  %s  %s' % (MARK[i['lv']], i['m']) for i in r['items']]


def _console(text):
    """Print the report to the ComfyUI console; a console that cannot show ✗ or → (cp1252 on Windows) gets ? instead."""
    try:
        print(text)
    except UnicodeEncodeError:
        enc = getattr(sys.stdout, 'encoding', None) or 'ascii'
        try:
            print(text.encode(enc, 'replace').decode(enc, 'replace'))
        except (UnicodeError, OSError, LookupError):
            pass
    except OSError:
        pass


def check(positive, model, negative='', banned='', check_tags=True, apply_fixes=True):
    """The node's work without ComfyUI: returns (positive, negative, report, findings) with findings for the prompt passed on."""
    if model not in MODELS:
        raise ValueError('RUVET: unknown model "%s"; one of: %s' % (model, ', '.join(MODELS)))
    positive, negative = positive or '', negative or ''
    # A whole A1111 / Forge parameter block pasted into the positive box: split off its negative and drop the settings line.
    if not negative.strip() and ('\nNegative prompt:' in positive or '\nSteps: ' in positive):
        positive, negative = L.split_pasted(positive.replace('\r\n', '\n').replace('\r', '\n'))
    info = L.target_info(model)
    want_tags = check_tags and info['pack'] != 'DESCRIPTION'
    tags = L.load_tags() if want_tags else None
    before = L.lint(model, positive, negative, tags=tags, banned=banned)
    lines = ['RUVET. lint — ' + '\n'.join(_summary(info['label'], before))]
    if want_tags and tags is None:
        lines.append('(The Danbooru tag list docs/data/danbooru-tags.txt could not be read: tag names were not checked.)')
    out_pos, out_neg, final = positive, negative, before
    if apply_fixes:
        f = L.fix(model, positive, negative, tags=tags)
        if f['changes']:
            out_pos, out_neg = f['pos'], f['neg']
            final = L.lint(model, out_pos, out_neg, tags=tags, banned=banned)
            lines.append('')
            lines.append('Fixed (%d):' % len(f['changes']))
            lines.extend('  ' + c for c in f['changes'])
            lines.append('')
            lines.append('After the fixes — ' + '\n'.join(_summary(info['label'], final)))
    return out_pos, out_neg, '\n'.join(lines), final['items']


class RuvetPromptLint:
    """RUVET.'s prompt lint: model dialect, tag budget, contradictions, Danbooru tag names and the house style's banned words."""

    @classmethod
    def INPUT_TYPES(cls):
        return {
            'required': {
                'positive': ('STRING', {'multiline': True, 'default': '', 'tooltip': 'The positive prompt. A pasted A1111 / Forge parameter block works too.'}),
                'model': (MODELS, {'default': 'illustrious', 'tooltip': 'The model the prompt is for; each has its own rules.'}),
                'apply_fixes': ('BOOLEAN', {'default': True, 'tooltip': 'Pass on the prompt with the safe fixes: underscores, Danbooru aliases, clear misspellings, repeated tags, anatomy pseudo-terms, escaped parentheses, lowercase tags.'}),
                'stop_on': (['never', 'error', 'warn'], {'default': 'never', 'tooltip': 'Stop the queue before rendering when a finding is at least this level.'}),
            },
            'optional': {
                'negative': ('STRING', {'multiline': True, 'default': ''}),
                'banned': ('STRING', {'default': '', 'tooltip': 'Words your house style bans, comma-separated; * stands for any letters in one word ("cat *").'}),
                'check_tags': ('BOOLEAN', {'default': True, 'tooltip': 'Check tag names against the Danbooru tag list (tag and hybrid models).'}),
            },
        }

    RETURN_TYPES = ('STRING', 'STRING', 'STRING')
    RETURN_NAMES = ('positive', 'negative', 'report')
    OUTPUT_TOOLTIPS = ('The positive prompt, fixed if apply_fixes is on.', 'The negative prompt, fixed if apply_fixes is on.', 'The findings as text; connect it to Preview Any to read it.')
    FUNCTION = 'run'
    CATEGORY = 'RUVET'
    DESCRIPTION = "RUVET.'s offline prompt lint for anime and illustration models. No API key, no network."

    def run(self, positive, model, apply_fixes=True, stop_on='never', negative='', banned='', check_tags=True):
        pos, neg, report, findings = check(positive, model, negative, banned, check_tags, apply_fixes)
        _console(report)
        if stop_on in LEVELS and any(LEVELS[f['lv']] >= LEVELS[stop_on] for f in findings):
            raise ValueError('RUVET. stopped the queue (stop_on = %s):\n%s' % (stop_on, report))
        return {'ui': {'text': [report]}, 'result': (pos, neg, report)}


NODE_CLASS_MAPPINGS = {'RuvetPromptLint': RuvetPromptLint}
NODE_DISPLAY_NAME_MAPPINGS = {'RuvetPromptLint': 'RUVET. Prompt Lint'}
