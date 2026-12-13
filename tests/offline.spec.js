// The offline compiler (docs/offline.js), called directly in Node: no model, so the same idea always gives the same
// prompt, and every prompt it writes has to pass the lint it ships with.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./helpers');
const LINTER = require('../docs/lint.js');
const OFFLINE = require('../docs/offline.js');

test.skip(({ isMobile }) => isMobile, 'no browser needed: one project is enough');

const TAG_TEXT = fs.readFileSync(path.join(ROOT, 'docs', 'data', 'danbooru-tags.txt'), 'utf8');
const TAGS = LINTER.parseTags(TAG_TEXT);
const IDEAS = [
  'An old repairman fixing a carousel alone in a closed amusement park',
  'A witch who missed the last train',
  'Two sisters arguing over the last umbrella at a school gate',
  'A girl reading in the rain at night, watercolor',
  'A ruined castle on a mountain at sunset',
  'sketch of an elderly woman knitting indoors, 90s anime',
];
const blocks = (text) => ({
  pos: [...text.matchAll(/Positive\n```text\n([\s\S]*?)\n```/g)].map((m) => m[1]),
  neg: [...text.matchAll(/Negative\n```text\n([\s\S]*?)\n```/g)].map((m) => m[1]),
});
const problems = (target, pos, neg) => LINTER.lint(target, pos, neg, { tags: TAGS }).items.filter((i) => i.lv !== 'info').map((i) => i.m);

for (const t of LINTER.TARGETS) {
  test(`${t.id}: one prompt per idea, in fences, with no lint warnings`, () => {
    for (const idea of IDEAS) for (const rating of ['general', 'sensitive']) {
      const b = blocks(OFFLINE.compile(idea, { target: t.id, tags: TAGS, rating }));
      expect(b.pos, idea).toHaveLength(1);
      expect(b.neg, idea).toHaveLength(1);
      expect(problems(t.id, b.pos[0], b.neg[0]), `${idea} · ${rating}`).toEqual([]);
    }
  });
}

test('variants: as many readings as asked, each structurally different and lint-clean', () => {
  for (const t of LINTER.TARGETS) {
    const out = OFFLINE.compile(IDEAS[0], { target: t.id, tags: TAGS, mode: 'variants', variants: 4 });
    const b = blocks(out);
    expect(b.pos, t.id).toHaveLength(4);
    expect(new Set(b.pos).size, t.id).toBe(4);
    for (let i = 0; i < 4; i++) expect(problems(t.id, b.pos[i], b.neg[i]), `${t.id} variant ${i + 1}`).toEqual([]);
    expect(out).toContain('### Variant 4');
  }
  // Out-of-range counts are clamped to 2–6.
  expect(blocks(OFFLINE.compile(IDEAS[1], { target: 'flux', tags: TAGS, mode: 'variants', variants: 40 })).pos).toHaveLength(6);
});

test('the rating goes in as each family writes it, with its negative layer', () => {
  const tag = (target, rating) => blocks(OFFLINE.compile(IDEAS[1], { target, tags: TAGS, rating }));
  expect(tag('illustrious', 'general').pos[0]).toMatch(/^masterpiece, best quality, absurdres, general, /);
  expect(tag('illustrious', 'general').neg[0]).not.toContain('child');
  expect(tag('illustrious', 'sensitive').pos[0]).toContain('sensitive');
  expect(tag('illustrious', 'sensitive').neg[0]).toContain('child');
  expect(tag('pony', 'general').pos[0]).toMatch(/^score_9, score_8_up, score_7_up, source_anime, rating_safe/);
  expect(tag('pony', 'explicit').pos[0]).toContain('rating_explicit');
  expect(tag('anima', 'general').pos[0]).toContain(', safe,');
  expect(tag('flux', 'general').neg[0]).toMatch(/^none/);
  expect(tag('tsubaki3', 'sensitive').neg[0]).toContain('aged down');
});

test('reads the idea: subject count, place, time, weather and medium', () => {
  const ill = (idea) => blocks(OFFLINE.compile(idea, { target: 'illustrious', tags: TAGS })).pos[0];
  expect(ill('An old man fishing on a pier at dawn')).toMatch(/1boy, solo, old man, outdoors/);
  expect(ill('An old man fishing on a pier at dawn')).toContain('dawn');
  expect(ill('Two sisters arguing at a school gate')).toContain('2girls');
  expect(ill('Two sisters arguing at a school gate')).not.toContain('solo');
  expect(ill('A ruined castle on a mountain at sunset')).toMatch(/no humans, scenery/);
  expect(ill('A girl in a library on a rainy night')).toMatch(/indoors.*night.*rain/);
  expect(ill('A girl, watercolor')).toContain('watercolor \\(medium\\)');
  // Words that are tags only by alias ("side") are not read into the prompt.
  expect(ill('A girl standing on the left side of a door')).not.toContain('from side, from side');
});

test('the check fixes what lint.js can fix and reports it in the critic\'s format', () => {
  const c = OFFLINE.check('illustrious', 'masterpiece, best quality, 1girl, perfect hands, Long_Hair, solo, solo, crowd', 'lowres, crowd', { tags: TAGS, repair: 'the hands came out broken' });
  expect(c.verdict).toBe('FIX');
  expect(c.pos).not.toContain('perfect hands');
  expect(c.pos).toContain('long hair');
  expect(c.pos.match(/solo/g)).toHaveLength(1);
  expect(c.neg).toContain('bad hands');
  expect(c.findings.some((f) => f.startsWith('[MED] fix →'))).toBe(true);
  const clean = blocks(OFFLINE.compile(IDEAS[0], { target: 'illustrious', tags: TAGS }));
  expect(OFFLINE.check('illustrious', clean.pos[0], clean.neg[0], { tags: TAGS }).verdict).toBe('PASS');
});

test('the same idea gives the same prompt, and spark ideas come from the seed', () => {
  expect(OFFLINE.compile(IDEAS[2], { target: 'noobai', tags: TAGS })).toBe(OFFLINE.compile(IDEAS[2], { target: 'noobai', tags: TAGS }));
  expect(OFFLINE.spark(42)).toEqual(OFFLINE.spark(42));
  expect(OFFLINE.spark(42)).toHaveLength(5);
  expect(new Set(OFFLINE.spark(7)).size).toBe(5);
  expect(OFFLINE.spark(1)).not.toEqual(OFFLINE.spark(2));
});

test.describe('as the app\'s backend', () => {
  const backend = () => OFFLINE.create({ loadData: async () => TAG_TEXT });
  const COMPILE = '# SAPPHIRE VISION ARCHITECT v15.0 — TAG BUILD';
  const ask = (b, system, text) => b.ask({ system, turns: [{ role: 'user', text }] });

  test('compiles a request the way compose() writes it, streaming as it goes', async () => {
    const seen = [];
    const r = await backend().ask({ system: COMPILE, turns: [{ role: 'user', text: 'mode: variants\nmodel: illustrious\nrating: general\nvariants: 2\n\nA witch who missed the last train' }], onText: (t) => seen.push(t) });
    expect(blocks(r.text).pos).toHaveLength(2);
    expect(r.truncated).toBe(false);
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.at(-1)).toBe(r.text);
  });

  test('a pasted prompt is audited; the critic step answers with a verdict', async () => {
    const b = backend();
    const audit = await ask(b, COMPILE, 'model: illustrious\nrating: general\n\nmasterpiece, best quality, 1girl, solo, Long_Hair, perfect hands, smile\nNegative prompt: lowres, bad hands');
    expect(audit.text).toContain('**Verdict:** FIX');
    expect(blocks(audit.text).pos[0]).toContain('long hair');
    const critic = await ask(b, 'SAPPHIRE CRITIC v3', 'Target model: illustrious\n\nSAPPHIRE output to audit:\n\n#### 🟢 Positive\n```text\nmasterpiece, 1girl, perfect hands, solo\n```\n#### 🔴 Negative\n```text\nlowres\n```');
    expect(critic.text).toMatch(/^\*\*Verdict:\*\* FIX/);
    expect(blocks(critic.text).pos[0]).not.toContain('perfect hands');
  });

  test('discussion, images and other helpers need a model', async () => {
    const b = backend();
    for (const [system, text, image] of [[COMPILE, 'mode: discuss\nmodel: flux\n\nhi'], [COMPILE, 'model: flux\nimage: attached to this message\n\nwhat is this'], ['You review a rendered image', 'x'], [COMPILE, 'model: flux\n\nlook', { media_type: 'image/png', data: 'AA==' }]]) {
      const e = await b.ask({ system, turns: [{ role: 'user', text, image }] }).catch((x) => x);
      expect(e).toBeInstanceOf(OFFLINE.NeedsModel);
      expect(b.describeError(e)).toContain('needs a model');
    }
    expect(JSON.parse((await ask(b, 'You invent picture ideas for…', '')).text)).toHaveLength(5);
  });

  test('a stop during the reveal is a cancel, not an error', async () => {
    const ctl = new AbortController();
    const b = backend();
    const e = await b.ask({ system: COMPILE, turns: [{ role: 'user', text: 'model: flux\n\nA girl at a bus stop' }], signal: ctl.signal, onText: () => ctl.abort() }).catch((x) => x);
    expect(b.describeError(e)).toBeNull();
  });
});
