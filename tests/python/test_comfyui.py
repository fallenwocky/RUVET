"""The ComfyUI node, tested without ComfyUI: loaded the way ComfyUI loads a custom node, then called directly.
tests/comfyui.spec.js runs this file (python3 -I tests/python/test_comfyui.py); it also runs alone."""
import contextlib
import importlib.util
import io
import os
import sys
import time
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def load_as_comfyui():
    # ComfyUI imports custom_nodes/<folder>/__init__.py as a package named after the folder.
    spec = importlib.util.spec_from_file_location('RUVET', os.path.join(ROOT, '__init__.py'), submodule_search_locations=[ROOT])
    mod = importlib.util.module_from_spec(spec)
    sys.modules['RUVET'] = mod
    spec.loader.exec_module(mod)
    return mod


MOD = load_as_comfyui()
Node = MOD.NODE_CLASS_MAPPINGS['RuvetPromptLint']
# The fixture is an A1111 parameter block; its first line is the positive prompt.
CLEAN = open(os.path.join(ROOT, 'tests', 'fixtures', 'prompts', 'clean-illustrious.txt'), encoding='utf-8').read().split('\n')[0].strip()


class Registration(unittest.TestCase):
    def test_mappings(self):
        self.assertEqual(list(MOD.NODE_CLASS_MAPPINGS), ['RuvetPromptLint'])
        self.assertEqual(MOD.NODE_DISPLAY_NAME_MAPPINGS['RuvetPromptLint'], 'RUVET. Prompt Lint')

    def test_input_and_output_declarations(self):
        spec = Node.INPUT_TYPES()
        self.assertEqual(set(spec), {'required', 'optional'})
        for group in spec.values():
            for name, decl in group.items():
                kind = decl[0]
                self.assertTrue(isinstance(kind, list) or kind in ('STRING', 'BOOLEAN'), name)
                if isinstance(kind, list):
                    self.assertIn(decl[1]['default'], kind, name)
        self.assertEqual(spec['required']['model'][0], [t['id'] for t in sys.modules['RUVET.ruvet_comfy.lint'].TARGETS])
        self.assertEqual(len(Node.RETURN_TYPES), len(Node.RETURN_NAMES))
        self.assertEqual(len(Node.RETURN_TYPES), len(Node.OUTPUT_TOOLTIPS))
        self.assertTrue(callable(getattr(Node(), Node.FUNCTION)))
        # Every argument run() takes is an input, and every input reaches run().
        import inspect
        params = set(inspect.signature(Node.run).parameters) - {'self'}
        self.assertEqual(params, set(spec['required']) | set(spec['optional']))


class Running(unittest.TestCase):
    def run_node(self, **kw):
        with contextlib.redirect_stdout(io.StringIO()):  # the node prints its report to the ComfyUI console
            out = Node().run(**kw)
        self.assertEqual(out['ui']['text'], [out['result'][2]])
        return out['result']

    def test_clean_prompt_passes_unchanged(self):
        pos, neg, report = self.run_node(positive=CLEAN, model='illustrious', negative='lowres, bad hands', stop_on='warn')
        self.assertEqual(pos, CLEAN)
        self.assertEqual(neg, 'lowres, bad hands')
        self.assertIn('Illustrious (28 tags): no findings', report)
        self.assertNotIn('Fixed', report)

    def test_fixes_and_reports_what_is_left(self):
        pos, neg, report = self.run_node(positive='masterpiece, best quality, absurdres, 1girl, blonde_hair, longhair, perfect hands, (blue eyes:1.2), blue eyes',
                                          model='illustrious', negative='lowres, bad_hands, blue eyes')
        self.assertEqual(pos, 'masterpiece, best quality, absurdres, 1girl, blonde hair, long hair, (blue eyes:1.2)')
        self.assertEqual(neg, 'lowres, bad hands, blue eyes')
        for s in ('blonde_hair → blonde hair', 'longhair → long hair', 'removed perfect hands (anatomy pseudo-term)', 'removed blue eyes (repeated)', 'negative: bad_hands → bad hands'):
            self.assertIn(s, report)
        # The contradiction is a judgement call: reported, not "fixed".
        self.assertIn('After the fixes', report)
        self.assertIn('Negative contradicts positive: blue eyes', report.split('After the fixes')[1])

    def test_fixes_off_passes_the_prompt_as_it_is(self):
        p = 'masterpiece, best quality, absurdres, 1girl, blonde_hair'
        pos, _, report = self.run_node(positive=p, model='noobai', apply_fixes=False)
        self.assertEqual(pos, p)
        self.assertIn('Underscores inside tags', report)

    def test_stop_on_error_stops_the_queue(self):
        with self.assertRaises(ValueError) as e, contextlib.redirect_stdout(io.StringIO()):
            Node().run(positive='masterpiece, 1girl, day, night', model='illustrious', stop_on='error')
        self.assertIn('Day and night', str(e.exception))
        # The same prompt does not stop the queue at the default.
        self.run_node(positive='masterpiece, 1girl, day, night', model='illustrious')

    def test_stop_judges_the_fixed_prompt(self):
        # The only error (an anatomy pseudo-term) is removed by the fix, so stop_on=error lets it through.
        pos, _, _ = self.run_node(positive=CLEAN + ', perfect hands', model='illustrious', negative='lowres', stop_on='error')
        self.assertEqual(pos, CLEAN)

    def test_description_model(self):
        p = 'The image shows a breathtaking girl in a forest, masterpiece, 8k.'
        pos, _, report = self.run_node(positive=p, model='flux')
        self.assertEqual(pos, p)
        self.assertIn('Narrates instead of describing', report)
        self.assertIn('Tag-model quality strings', report)

    def test_pasted_a1111_parameters(self):
        pos, neg, report = self.run_node(positive='masterpiece, best quality, absurdres, 1girl, solo\nNegative prompt: lowres, solo\nSteps: 28, Sampler: Euler a, CFG scale: 5',
                                          model='illustrious')
        self.assertEqual(pos, 'masterpiece, best quality, absurdres, 1girl, solo')
        self.assertEqual(neg, 'lowres, solo')
        self.assertIn('Negative contradicts positive: solo', report)
        self.assertNotIn('Steps', report)

    def test_tag_check_off_and_banned(self):
        _, _, report = self.run_node(positive='masterpiece, best quality, absurdres, 1girl, smilling, neon lights', model='illustrious', check_tags=False, banned='neon')
        self.assertNotIn('smilling', report)
        self.assertIn('Your house style bans: neon', report)

    def test_unknown_model(self):
        with self.assertRaises(ValueError):
            Node().run(positive='1girl', model='sdxl-base')

    def test_odd_input_does_not_crash(self):
        for p in ['', ',,,', '(((', ')))', '((:1.2))', '\u0000', 'a' * 20000, '😀_😀, 😀😀😀😀😀😀', 'BREAK, BREAK', '<lora:a_b:1>, [a:b:0.5], {x|y}']:
            for m in ('illustrious', 'anima', 'flux'):
                self.run_node(positive=p, model=m, negative=p)


class ReviewFixes(unittest.TestCase):
    """Regressions found in review; tests/lint.spec.js and tests/cli.spec.js check the JavaScript side."""
    L = sys.modules['RUVET.ruvet_comfy.lint']

    def msgs(self, *a, **kw):
        return '\n'.join(i['m'] for i in self.L.lint(*a, **kw)['items'])

    def fast(self, f):
        t0 = time.time()
        out = f()
        self.assertLess(time.time() - t0, 1.5)
        return out

    def test_wildcards_stay_fast_and_still_match(self):
        self.assertEqual(self.fast(lambda: self.L.banned_hits('*a*a*a', 'a' * 3000 + 'b')), [])
        self.assertEqual(self.fast(lambda: self.L.banned_hits('*xy, *a*a*a', '-a' * 50000)), ['*a*a*a'])
        self.assertEqual(self.L.banned_hits('cat *, x**y, *ear*, neon', 'cat ears, xay, earrings, neon-lights'), ['cat *', 'x*y', '*ear*', 'neon'])
        self.assertEqual(self.L.banned_hits('cat *', 'category, neonate'), [])

    def test_long_tags_stay_fast(self):
        tags = self.L.load_tags()
        junk = ')' * 100000 + 'x'
        self.fast(lambda: self.L.lint('illustrious', junk, junk, tags=tags))
        self.fast(lambda: self.L.lint('anima', 'a (' + 'a' * 100000, 'a' + ')' * 100000 + 'x', tags=tags))
        self.assertEqual(self.fast(lambda: self.L.fix('illustrious', junk, junk, tags=tags))['changes'], [])

    def test_trailing_brackets_are_all_cut(self):
        self.assertNotIn('solo)', self.msgs('illustrious', '1girl, solo))', tags=self.L.load_tags()))

    def test_lora_calls_and_keywords_are_left_alone(self):
        p = 'masterpiece, best quality, absurdres, 1girl, <lora:MyStyle_V2:0.8>, AND, BREAK, ADDCOMM, ADDBASE, ADDROW, ADDCOL, solo, BREAK'
        m = self.msgs('illustrious', p, 'BREAK', tags=self.L.load_tags())
        for s in ('Uppercase', 'Underscores', 'Repeated', 'contradicts', 'Danbooru'):
            self.assertNotIn(s, m)
        self.assertEqual(self.L.fix('illustrious', p, '', tags=self.L.load_tags())['changes'], [])

    def test_kaomoji_keep_their_underscore(self):
        k = 'o_o, ^_^, x_x, 0_0, >_<, u_u, @_@, =_=, +_+, ._., t_t'
        m = self.msgs('illustrious', 'masterpiece, best quality, absurdres, 1girl, ' + k, tags=self.L.load_tags())
        self.assertNotIn('Underscores', m)
        self.assertNotIn('Danbooru', m)
        self.assertEqual(self.L.fix('illustrious', k, '')['changes'], [])
        self.assertEqual(self.L.fix('illustrious', 'X_X, cat_ears', '')['pos'], 'x_x, cat ears')
        self.assertEqual(self.L.fix('illustrious', 'o o, x x', '', tags=self.L.load_tags())['pos'], 'o_o, x_x')

    def test_weights_midjourney_flags_and_contradictions(self):
        self.assertIn('A weight above 1.4', self.msgs('illustrious', 'masterpiece, (smile:12)'))
        self.assertIn('Weight syntax', self.msgs('flux', 'A girl, (smile:.5), by a window.'))
        self.assertIn('Midjourney parameters', self.msgs('flux', '--ar 2:3 a lighthouse at dawn'))
        self.assertIn('Negative contradicts positive: solo', self.msgs('illustrious', 'masterpiece, ((solo))', 'solo'))

    def test_report_survives_a_cp1252_console(self):
        out = io.TextIOWrapper(io.BytesIO(), encoding='cp1252')
        with contextlib.redirect_stdout(out):
            res = Node().run(positive='masterpiece, 1girl, blonde_hair', model='illustrious')
        self.assertIn('blonde_hair → blonde hair', res['result'][2])
        out.flush()
        self.assertIn(b'blonde_hair ? blonde hair', out.buffer.getvalue())

    def test_missing_tag_list_skips_the_tag_check(self):
        L = self.L
        saved = (L._TAGS_FILE, L._tags_cache)
        L._TAGS_FILE, L._tags_cache = os.path.join(ROOT, 'no-such-dir', 'danbooru-tags.txt'), None
        try:
            self.assertIsNone(L.load_tags())
            with contextlib.redirect_stdout(io.StringIO()):
                res = Node().run(positive='masterpiece, 1girl, blonde hiar', model='illustrious')
            self.assertIn('could not be read', res['result'][2])
            self.assertNotIn('misspellings', res['result'][2])
        finally:
            L._TAGS_FILE, L._tags_cache = saved


class Packaging(unittest.TestCase):
    def test_pyproject_matches_package_json(self):
        import json
        try:
            import tomllib
        except ImportError:  # Python < 3.11
            self.skipTest('tomllib needs Python 3.11')
        with open(os.path.join(ROOT, 'pyproject.toml'), 'rb') as f:
            py = tomllib.load(f)
        with open(os.path.join(ROOT, 'package.json'), encoding='utf-8') as f:
            pkg = json.load(f)
        self.assertEqual(py['project']['version'], pkg['version'])
        self.assertEqual(py['project']['dependencies'], [])
        self.assertEqual(py['tool']['comfy']['DisplayName'], 'RUVET. Prompt Lint')

    def test_no_requirements_file(self):
        # ComfyUI Manager installs requirements.txt; the node needs nothing, so there must not be one.
        self.assertFalse(os.path.exists(os.path.join(ROOT, 'requirements.txt')))


if __name__ == '__main__':
    unittest.main(verbosity=1)
