// The ComfyUI node (ruvet_comfy/, loaded through __init__.py) and the fix step it shares with the command line.
// ruvet_comfy/lint.py is a Python copy of docs/lint.js; the parity test runs both on the same prompts, hand-picked and
// generated, and fails on any difference, so a rule changed in one and not the other shows up here.
const { test, expect } = require('@playwright/test');
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./helpers');
const LINTER = require('../docs/lint.js');

test.skip(({ isMobile }) => isMobile, 'no browser needed: one project is enough');

const { TAGS, rng, prompt } = require('./prompt-gen');
const python = (args, input) => {
  const r = spawnSync('python3', ['-I', ...args], { input, encoding: 'utf8', maxBuffer: 1 << 28, cwd: ROOT });
  if (r.error) throw r.error;
  return r;
};

test('the Python lint and fix give exactly what docs/lint.js gives', () => {
  const r = rng(20261213), cases = [];
  const meta = { loras: [{ name: 'ink', trigger: 'inkwash style', weight: '1.2', type: 'style', base: 'sdxl' }, { name: 'dit one', trigger: 'Rin', weight: 0.8, base: 'dit' }], cast: [{ name: 'Rin, Nozomi' }] };
  for (const fixture of ['clean-illustrious.txt']) {
    const { pos, neg } = LINTER.splitPasted(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'prompts', fixture), 'utf8'));
    for (const t of LINTER.TARGETS) cases.push({ target: t.id, pos, neg, tags: true });
  }
  const description = 'The image shows a breathtaking, ethereal scene of a very beautiful girl standing in a majestic forest, creating a sense of wonder. The forest is vibrant and the forest light is dreamlike, and the forest evokes calm. Highly detailed, masterpiece, 8k, (smile:1.2), score_9 --ar 2:3';
  for (const t of LINTER.TARGETS) {
    cases.push({ target: t.id, pos: description, neg: 'none — see --no', tags: true });
    cases.push({ target: t.id, pos: description, neg: 'blurry, NONE', tags: false, banned: 'forest, cat *, neon; x' });
    cases.push({ target: t.id, pos: 'masterpiece, 1girl, inkwash style, rin', neg: '', tags: true, meta });
    for (const neg of ['platform default (delete "nsfw" or "nude" if present) + child, aged down, extra fingers', 'keep, Remove, add-on, pre-filled, “text”', 'none + keep', '+_+, + +, starry eyes, c++, 6+girls, a +b'])
      cases.push({ target: t.id, pos: description, neg, tags: false });
    // Review regressions: LoRA calls, keywords, kaomoji, weights, Midjourney flags, brackets, wildcards and long tags.
    for (const pos of ['<lora:MyStyle_V2:0.8>, 1girl, AND, BREAK, ADDCOMM, ADDBASE, ADDROW, ADDCOL, o_o, O_O, ^_^, x_x, 3_3, 0_0, >_<, u_u, @_@, =_=, +_+, ._., o o, solo)',
      '((solo)), (smile:12), (x:.5), hatsune miku (vocaloid), cat_ears, Blue_Eyes', '--ar 2:3 a lighthouse, solo))', ')'.repeat(300) + 'x, a (' + 'b'.repeat(300), 'cat-ears, x-y-z'])
      cases.push({ target: t.id, pos, neg: '((solo)), o_o, BREAK, lowres', tags: true, banned: 'cat *, *a*a*, x**y, *-*' });
    for (let i = 0; i < 120; i++) {
      cases.push({ target: t.id, pos: prompt(r, t.pack), neg: r() < 0.7 ? prompt(r, 'TAG') : '', tags: r() < 0.85, banned: r() < 0.3 ? 'neon, cat *, lens flare, blue_theme' : '' });
    }
  }
  for (const text of ['masterpiece, 1girl\nNegative prompt: lowres\nSteps: 28, Sampler: Euler a, CFG scale: 5', 'Prompt 1: a\nPROMPT 2: b\nnegative: c\nsettings: x', '  positive : a\n\nNEGATIVE PROMPT: b', 'ſettings: a\nb'])
    cases.push({ kind: 'split', text });

  const res = python(['tests/python/parity.py'], JSON.stringify(cases));
  expect(res.stderr).toBe('');
  const py = JSON.parse(res.stdout);
  expect(py.length).toBe(cases.length);
  const diffs = [];
  cases.forEach((c, i) => {
    const js = c.kind === 'split' ? LINTER.splitPasted(c.text)
      : { lint: LINTER.lint(c.target, c.pos, c.neg, { tags: c.tags ? TAGS : null, banned: c.banned, meta: c.meta }), fix: LINTER.fix(c.target, c.pos, c.neg, { tags: c.tags ? TAGS : null }) };
    if (JSON.stringify(js) !== JSON.stringify(py[i])) diffs.push({ case: c, js, py: py[i] });
  });
  expect(diffs.slice(0, 3)).toEqual([]);
  // The generated prompts reach the fixes: most kinds of change happen somewhere.
  const changes = py.flatMap((x) => x.fix?.changes ?? []).join('\n');
  for (const s of ['(repeated)', '(anatomy pseudo-term)', ' → ', 'negative: ']) expect(changes).toContain(s);
});

test('fix: the safe repairs only, each tag keeping its spacing and weight', () => {
  const f = LINTER.fix('illustrious', 'perfect hands, masterpiece, best quality, absurdres, 1girl, Blue Eyes, blonde_hair, (blonde hiar:1.2), longhair,  hatsune miku (vocaloid), blue eyes, <lora:My_Lora:0.8>, BREAK, ^_^, score_9, ((smile)), [cat:dog:5]', 'lowres, bad_hands, lowres, blue eyes', { tags: TAGS });
  expect(f.pos).toBe('masterpiece, best quality, absurdres, 1girl, blue eyes, blonde hair, long hair,  hatsune miku \\(vocaloid\\), <lora:My_Lora:0.8>, BREAK, ^_^, score_9, ((smile)), [cat:dog:5]');
  // The negative contradicting the positive is a judgement call: left for the user.
  expect(f.neg).toBe('lowres, bad hands, blue eyes');
  expect(f.changes).toEqual(['removed perfect hands (anatomy pseudo-term)', 'Blue Eyes → blue eyes', 'blonde_hair → blonde hair', 'removed blonde hiar (repeated)',
    'longhair → long hair', 'hatsune miku (vocaloid) → hatsune miku \\(vocaloid\\)', 'removed blue eyes (repeated)', 'negative: bad_hands → bad hands', 'negative: removed lowres (repeated)']);
  // A weighted misspelling keeps its weight.
  expect(LINTER.fix('noobai', 'masterpiece, (blonde hiar:1.2)', '', { tags: TAGS }).pos).toBe('masterpiece, (blonde hair:1.2)');
  // Hybrid: the tags are fixed, the sentences are not, and uppercase is fine there.
  expect(LINTER.fix('anima', 'masterpiece, Blue_Eyes, longhair. She stands_by the door.', '', { tags: TAGS }).pos).toBe('masterpiece, Blue Eyes, long hair. She stands_by the door.');
  // Description models come back as they were.
  expect(LINTER.fix('flux', 'A girl_x, perfect hands.', 'perfect hands', { tags: TAGS })).toEqual({ pos: 'A girl_x, perfect hands.', neg: 'perfect hands', changes: [] });
  // Without the tag list: underscores, case, parentheses, repeats and pseudo-terms still; aliases and spellings need the list.
  expect(LINTER.fix('illustrious', 'perfect hands, longhair, blonde_hair, Smile, smile', '').pos).toBe('longhair, blonde hair, smile');
  // Fixing a clean prompt changes nothing at all.
  const { pos, neg } = LINTER.splitPasted(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'prompts', 'clean-illustrious.txt'), 'utf8'));
  expect(LINTER.fix('illustrious', pos, neg, { tags: TAGS })).toEqual({ pos, neg, changes: [] });
});

test('the fix brings in no new kind of error, and a second fix changes nothing', () => {
  // Spelling two tags the same way can show a contradiction the lint could not see before (blue_theme against blue theme):
  // those are the user's to settle, so they may appear. Nothing else may.
  const VISIBLE = /^(Negative contradicts positive|Closed eyes take no gaze tag|Day and night)/;
  const kinds = (items) => new Set(items.filter((x) => x.lv === 'error').map((x) => x.m.replace(/\d+/g, '#').split(':')[0]));
  const r = rng(7);
  for (const t of LINTER.TARGETS.filter((x) => x.pack !== 'DESCRIPTION')) {
    for (let i = 0; i < 60; i++) {
      const pos = prompt(r, t.pack), neg = prompt(r, 'TAG');
      const before = kinds(LINTER.lint(t.id, pos, neg, { tags: TAGS }).items), f = LINTER.fix(t.id, pos, neg, { tags: TAGS });
      const fresh = [...kinds(LINTER.lint(t.id, f.pos, f.neg, { tags: TAGS }).items)].filter((k) => !before.has(k) && !VISIBLE.test(k));
      expect(fresh, `${t.id}: ${pos}`).toEqual([]);
      expect(LINTER.fix(t.id, f.pos, f.neg, { tags: TAGS }).changes, `${t.id}: ${pos}`).toEqual([]);
    }
  }
});

test('the ComfyUI node: loaded as ComfyUI loads it, then run (Python unit tests)', () => {
  const res = python(['tests/python/test_comfyui.py']);
  expect(res.stderr).toMatch(/\nOK\s*$/);
  expect(res.status).toBe(0);
});

test('the command line prints the fixed prompt with --fix', () => {
  const run = (args, input) => spawnSync(process.execPath, [path.join(ROOT, 'bin', 'ruvet-lint.js'), ...args], { input, encoding: 'utf8' });
  const text = run(['-m', 'illustrious', '--fix', '--fail-on', 'warn', '-'], 'masterpiece, best quality, absurdres, 1girl, blonde_hair, blue eyes, blue eyes\nNegative prompt: lowres, bad_hands\n');
  expect(text.stdout).toContain('fixed (3): blonde_hair → blonde hair; removed blue eyes (repeated); negative: bad_hands → bad hands');
  expect(text.stdout).toContain('  positive: masterpiece, best quality, absurdres, 1girl, blonde hair, blue eyes\n');
  expect(text.stdout).toContain('  negative: lowres, bad hands\n');
  // The exit status still judges the prompt as it was given.
  expect(text.status).toBe(1);
  const [json] = JSON.parse(run(['-m', 'noobai', '-f', 'json', '--fix', '-'], 'masterpiece, longhair').stdout);
  expect(json.fixed).toEqual({ positive: 'masterpiece, long hair', negative: '', changes: ['longhair → long hair'] });
  expect(JSON.parse(run(['-m', 'noobai', '-f', 'json', '-'], 'masterpiece').stdout)[0].fixed).toBeUndefined();
  expect(run(['-m', 'flux', '--fix', '-'], 'A lighthouse at dawn.').stdout).toContain('nothing to fix');
});
