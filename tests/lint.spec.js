// The deterministic lint, called directly. It must stay silent on the packs' own demo prompts.
const { test, expect } = require('@playwright/test');
const { open, toggleTarget, send, TAG_FIXED } = require('./helpers');

test.skip(({ isMobile }) => isMobile, 'pure logic: one viewport is enough');

const DEMOS = {
  tsubaki3: ['A tired girl with short black hair and a grey hoodie stands just outside a bus shelter at night in steady rain, a closed umbrella hanging from her right hand, her left hand in the hoodie pocket, her hair and shoulders soaked. She looks down at the wet pavement, face blank, shadows under her eyes. Framed from mid-thigh up, seen from the side at eye level, she fills about half the frame height. A single streetlamp above and slightly behind her throws hard, cold white light across her wet hair while the street falls into blue darkness. 1990s anime cel look: hard-edged shadows, few flat tones, muted blue palette, light film grain. No text.', 'extra fingers, duplicate'],
  illustrious: ['masterpiece, best quality, absurdres, general, 1girl, solo, retro artstyle, film grain, cowboy shot, from side, short hair, black hair, grey hoodie, wet hair, wet clothes, bags under eyes, expressionless, looking down, standing, holding umbrella, closed umbrella, hand in pocket, bus stop, night, rain, lamppost, blue theme, muted color', 'lowres, worst quality, low quality, bad anatomy, bad hands, extra digits, fewer digits, text, watermark, signature, logo, 3d, realistic, shiny skin, bloom, lens flare, multiple views, bad perspective, crowd'],
  anima: ['masterpiece, best quality, score_7, safe, 1girl, solo, retro artstyle, film grain, cowboy shot, from side, short hair, black hair, grey hoodie, wet hair, wet clothes, bags under eyes, expressionless, looking down, bus stop, night, rain, lamppost, blue theme, muted color. She stands just outside the bus shelter, a closed umbrella hanging from her right hand, her left hand in the hoodie pocket. The lamppost above her is the only light, hard and cold on her wet hair.', 'worst quality, low quality, score_1, score_2, score_3, artist name, blurry, jpeg artifacts, bad hands, extra digits, 3d, realistic, shiny skin, bloom, lens flare, multiple views, bad perspective, crowd'],
};

let lint;
test.beforeEach(async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
  await page.goto('/');
  // The Danbooru tag list loads on first use; wait for it so every test sees the same lint.
  await page.evaluate(() => window.RUVET_TEST.tagsReady());
  lint = (target, pos, neg = '', meta) => page.evaluate(([t, p, n, m]) => window.RUVET_LINT(t, p, n, m), [target, pos, neg, meta]);
});
const messages = (r) => r.items.map((i) => i.m).join('\n');

for (const [target, [pos, neg]] of Object.entries(DEMOS)) {
  test(`the ${target} demo prompt has no findings`, async () => {
    const r = await lint(target, pos, neg);
    expect(r.items).toEqual([]);
  });
}

test('flags a bloated description prompt', async () => {
  const r = await lint('flux', 'The image shows a breathtaking, ethereal scene of a very beautiful girl standing in a majestic forest, creating a sense of wonder. The forest is vibrant and the forest light is dreamlike, and the forest evokes calm. Highly detailed, masterpiece, 8k.');
  const m = messages(r);
  expect(m).toContain('Tag-model quality strings in a description prompt: masterpiece');
  expect(m).toContain('Narrates instead of describing');
  expect(m).toContain('Words with nothing to draw');
  expect(m).toContain('Repeated words: forest ×4');
  expect(m).toContain('Quality filler: highly detailed, 8k');
  expect(r.items.filter((i) => i.cat === 'bloat').length).toBeGreaterThanOrEqual(4);
});

test('flags a bloated, contradictory tag prompt', async () => {
  const r = await lint('illustrious', 'masterpiece, best quality, absurdres, high quality, very aesthetic, ultra detailed, 1girl, solo, blue eyes, blue eyes, cowboy shot, full body, looking at viewer, looking away, closed eyes, day, night, blue theme, red theme, 1990s (style), perfect hands', 'lowres, blue eyes');
  const m = messages(r);
  for (const s of ['perfect hands', 'Negative contradicts positive: blue eyes', 'Repeated tags: blue eyes', 'More than one framing tag', 'More than one gaze tag', 'More than one palette tag', 'Closed eyes take no gaze tag', 'Day and night', 'Quality pile', 'Unescaped parentheses']) expect(m).toContain(s);
});

test('knows each model\'s own rules', async () => {
  expect(messages(await lint('anima', 'masterpiece, best quality, score_7, general, 1girl, solo'))).toContain('safety tag is "safe", not "general"');
  expect(messages(await lint('anima_aesthetic', 'masterpiece, best quality, safe, 1girl, solo, score_7'))).toContain('takes no score tags');
  expect(messages(await lint('pony', 'masterpiece, 1girl, solo'))).toContain('Pony expects the score_9');
  expect(messages(await lint('midjourney', 'A lighthouse at dawn, waves on the rocks below.', 'blurry'))).toContain('Midjourney has no negative field');
  expect(messages(await lint('midjourney', 'A lighthouse at dawn, waves on the rocks below. --ar 2:3', 'none — see --no'))).not.toContain('negative');
  expect(messages(await lint('flux', 'A lighthouse at dawn. --ar 2:3'))).toContain('Midjourney parameters in a prompt for another model');
  expect(messages(await lint('flux', 'A lighthouse at dawn, waves breaking on the rocks below it.', 'blurry'))).toContain('no working negative prompt');
  expect(messages(await lint('illustrious', 'masterpiece, best quality, absurdres, 1girl, (smile:1.6)'))).toContain('A weight above 1.4');
  expect(messages(await lint('tsubaki3', 'A girl, (smile:1.2), standing by a window in soft light.'))).toContain('Weight syntax');
});

test('counts hybrid tags and sentences exactly', async () => {
  const [pos, neg] = DEMOS.anima;
  expect((await lint('anima', pos, neg)).count).toBe('24 tags + 2 sentences');
  const three = (await lint('anima', 'masterpiece, best quality, score_7, safe, 1girl, solo, kitchen. She stirs the pot. Her left hand rests on the handle. Light comes from the window.'));
  expect(three.count).toBe('7 tags + 3 sentences');
  expect(messages(three)).not.toContain('sentences — the hybrid pack allows 3');
  const four = await lint('anima', 'masterpiece, best quality, score_7, safe, 1girl, solo, kitchen. One. Two. Three. Four.');
  expect(messages(four)).toContain('4 sentences — the hybrid pack allows 3');
});

test('repeated-word counting is not fooled by words that are object properties', async () => {
  const r = await lint('flux', 'The constructor stands by the constructor shed while a constructor waves at another constructor near the valueOf sign.');
  expect(messages(r)).toContain('Repeated words: constructor ×4');
});

test('checks LoRAs against the target', async () => {
  const lora = { name: 'ink', trigger: 'inkwash style', weight: '1.2', type: 'style', base: 'sdxl' };
  expect(messages(await lint('tsubaki3', 'A girl reading by a window in soft morning light.', '', { loras: [lora] }))).toContain('is an SDXL LoRA; it does not run on Tsubaki.3');
  const m = messages(await lint('illustrious', 'masterpiece, best quality, absurdres, 1girl, solo', '', { loras: [lora] }));
  expect(m).toContain('LoRA trigger missing from the prompt: inkwash style');
  expect(m).toContain('above 1.0');
});

test('checks tags against the Danbooru list: aliases, misspellings and unknown tags', async () => {
  const base = 'masterpiece, best quality, absurdres, general, 1girl, solo, ';
  const r = await lint('illustrious', base + 'longhair, blonde hiar, (smile:1.2), (lantern:0.9), mika \\(blue archive\\), glowing zorblax', 'bad hnads, text, lowres');
  const m = messages(r);
  expect(m).toContain('Danbooru aliases — the model learned the main tag: longhair → long hair');
  expect(m).toContain('Possible misspellings: blonde hiar → blonde hair, bad hnads → bad hands');
  expect(m).toContain('Not in the Danbooru tag list');
  expect(m).toContain('glowing zorblax');
  const tagMsgs = r.items.filter((i) => i.cat === 'tags').map((i) => i.m).join('\n');
  expect(tagMsgs).toContain('mika (blue archive)');
  for (const w of ['smile', 'lantern', 'masterpiece', 'general', 'lowres', 'text']) expect(tagMsgs).not.toMatch(new RegExp(`\\b${w}\\b`));
  expect(r.items.filter((i) => i.cat === 'tags').map((i) => i.lv)).toEqual(['warn', 'warn', 'info']);
  // An unknown word in the negative is not reported, only a likely misspelling or an alias.
  expect(messages(await lint('illustrious', base + 'smile', 'zorblax monster'))).not.toContain('Danbooru');
});

test('names, LoRA triggers and the TAG_FIXED prompt raise no tag findings', async () => {
  const meta = { cast: [{ name: 'Mika Rivers' }], loras: [{ name: 'ink', trigger: 'inkwash style, zorb', weight: '0.8', type: 'style', base: 'sdxl' }] };
  const r = await lint('illustrious', 'masterpiece, best quality, absurdres, general, 1girl, solo, mika rivers, inkwash style, zorb, smile', '', meta);
  expect(r.items.filter((i) => i.cat === 'tags')).toEqual([]);
  const fixed = await lint('illustrious', TAG_FIXED);
  expect(fixed.items.filter((i) => i.cat === 'tags')).toEqual([]);
  // Hybrid prompts are checked up to the first sentence; description models are not checked at all.
  expect(messages(await lint('anima', 'masterpiece, best quality, score_7, safe, 1girl, solo, longhair, kitchen. Longhair is not checked here.'))).toContain('longhair → long hair');
  expect(messages(await lint('tsubaki3', 'A girl with longhair and blonde hiar stands by a window.'))).not.toContain('Danbooru');
});

test('model base tags are not reported, and common words are not taken for typos', async () => {
  const tagMsgs = async (t, p, n = '') => (await lint(t, p, n)).items.filter((i) => i.cat === 'tags').map((i) => i.m).join('\n');
  expect(await tagMsgs('pony', 'score_9, score_8_up, score_7_up, source_anime, rating_safe, 1girl, solo, smile', 'score_6, score_5, score_4, source_pony, source_furry')).toBe('');
  expect(await tagMsgs('noobai', 'masterpiece, best quality, newest, absurdres, highres, very awa, year 2024, 1girl, solo', 'worst quality, worst aesthetic')).toBe('');
  // One letter from a tag, but a word of its own: no misspelling warning (at most the note on unknown tags).
  const words = await tagMsgs('illustrious', '1girl, light, angle, feeling');
  expect(words).not.toContain('misspellings');
  expect(words).toContain('Check the spelling: feeling → feeding');
  // A doubled letter in a word Danbooru files under another name leads to that name.
  expect(await tagMsgs('illustrious', '1girl, smilling')).toContain('smilling → smile');
  expect((await lint('illustrious', '1girl, feeling')).items.find((i) => i.m.startsWith('Check the spelling')).lv).toBe('info');
});

test('LoRA calls, prompt keywords and kaomoji are not taken for badly written tags', async () => {
  const base = 'masterpiece, best quality, absurdres, 1girl, solo, ';
  const m = messages(await lint('illustrious', base + '<lora:MyStyle_V2:0.8>, AND, BREAK, ADDCOMM, ADDBASE, ADDROW, ADDCOL, o_o, ^_^, x_x, 0_0, >_<, u_u, @_@, =_=, +_+, ._., BREAK', 'BREAK'));
  for (const s of ['Uppercase', 'Underscores', 'Repeated tags', 'contradicts', 'Danbooru']) expect(m).not.toContain(s);
  // Written with spaces, a kaomoji is an alias of the underscore form.
  expect(messages(await lint('illustrious', base + 'o o'))).toContain('o o → o_o');
});

test('weights, Midjourney flags at the start, brackets and contradictions', async () => {
  expect(messages(await lint('illustrious', 'masterpiece, best quality, absurdres, 1girl, (smile:12)'))).toContain('A weight above 1.4');
  expect(messages(await lint('tsubaki3', 'A girl, (smile:.5), standing by a window in soft light.'))).toContain('Weight syntax');
  expect(messages(await lint('flux', '--ar 2:3 a lighthouse at dawn, waves on the rocks below.'))).toContain('Midjourney parameters in a prompt for another model');
  expect(messages(await lint('illustrious', 'masterpiece, best quality, absurdres, 1girl, ((solo))', 'lowres, solo'))).toContain('Negative contradicts positive: solo');
  // Every closing bracket goes, not all but one.
  expect(messages(await lint('illustrious', 'masterpiece, best quality, absurdres, 1girl, solo))'))).not.toContain('solo)');
});

test('long tags and wildcards stay fast', async ({ page }) => {
  await page.evaluate(() => { window.RUVET_TEST.state().memory.house.banned = '*a*a*a, *xy'; });
  const ms = await page.evaluate(() => {
    const t0 = performance.now();
    for (const s of ['a'.repeat(3000) + 'b', '-a'.repeat(50000), ')'.repeat(100000) + 'x', 'a (' + 'a'.repeat(100000)])
      for (const t of ['illustrious', 'anima', 'flux']) window.RUVET_LINT(t, s, s);
    return performance.now() - t0;
  });
  expect(ms).toBeLessThan(1500);
  expect((await lint('flux', 'A girl with cat ears.')).items.filter((i) => i.cat === 'house')).toEqual([]);
  await page.evaluate(() => { window.RUVET_TEST.state().memory.house.banned = ''; });
});

for (const kind of ['web', 'artifact']) {
  test(`the ${kind} version loads the tag list and re-checks results when it arrives`, async ({ page }) => {
    await open(kind, page);
    await page.click('[data-mode="audit"]');
    await page.fill('#input', 'masterpiece, best quality, absurdres, general, 1girl, solo, blonde hiar, longhair');
    await toggleTarget(page, 'illustrious'); await toggleTarget(page, 'tsubaki3');
    await page.click('[data-local]');
    await expect(page.locator('.lint')).toContainText('Possible misspellings: blonde hiar → blonde hair');
    await expect(page.locator('.lint')).toContainText('longhair → long hair');
  });
}

test('the house style banned list is checked word for word, with * for any letters', async ({ page }) => {
  await page.evaluate(() => { window.RUVET_TEST.state().memory.house.banned = 'neon, cat *, lens_flare, a, red and white things that look like candy canes or barber poles'; });
  const r = await lint('illustrious', TAG_FIXED + ', neon lights, cat ears, lens flare', 'lowres');
  const m = r.items.find((i) => i.cat === 'house');
  expect(m).toMatchObject({ lv: 'warn', m: 'Your house style bans: neon, cat *, lens flare' });
  // Whole words only, and prose or one-letter entries never match.
  expect((await lint('illustrious', TAG_FIXED + ', neonate, category', 'lowres')).items.filter((i) => i.cat === 'house')).toEqual([]);
  expect((await lint('flux', 'A neon sign hums over a wet street.')).items.find((i) => i.cat === 'house').m).toBe('Your house style bans: neon');
  await page.evaluate(() => { window.RUVET_TEST.state().memory.house.banned = ''; });
  expect((await lint('illustrious', TAG_FIXED + ', neon lights', 'lowres')).items.filter((i) => i.cat === 'house')).toEqual([]);
});

test('changing the banned list re-checks the results already in the chat', async ({ page }) => {
  const app = await open('web', page);
  await toggleTarget(page, 'illustrious');
  await toggleTarget(page, 'tsubaki3');
  await send(page, 'An old repairman fixing a carousel', 1);
  await expect(page.locator('#thread')).not.toContainText('house style bans');
  await page.click('[data-view="memory"]');
  await page.fill('#memory [data-house="banned"]', 'carousel, lantern');
  await page.locator('#memory [data-house="banned"]').dispatchEvent('change');
  await page.click('[data-view="studio"]');
  await expect(page.locator('.lint')).toContainText('Your house style bans: carousel, lantern');
  expect(app.calls.length).toBeGreaterThan(0);
});

// A description result once came back with a note in its negative ("platform default (delete "nsfw" or "nude" if present) + …"),
// copied from the pack's own wording and demo. The negative is pasted as it is, so the lint flags notes on every model.
const LEAKED_NEG = 'platform default (delete "nsfw" or "nude" if present) + child, aged down, extra fingers, duplicate, text';
const UNDERWATER = 'A woman in her thirties sits in a worn leather armchair on the silted floor of a flooded library, her head bowed over a book open on her right thigh, her right thumb pinning the page. Sunlight falls through a collapsed ceiling at upper left in soft green-gold shafts. Gouache: opaque matte paint, visible brush strokes.';
test('flags instructions in a negative, on every model', async () => {
  const L = require('../docs/lint.js');
  for (const t of L.TARGETS) {
    const m = messages(await lint(t.id, UNDERWATER, LEAKED_NEG));
    expect(m, t.id).toContain('The negative holds instructions, not terms to paste: platform default, if present, delete, +, quotation marks');
  }
  for (const neg of ['extra fingers, duplicate, text, child, aged down', 'none — avoidance is in the positive', 'none — see --no', ''])
    expect(messages(await lint('tsubaki3', UNDERWATER, neg))).not.toContain('instructions');
  for (const neg of ['keep the platform default', 'Platform defaults, extra fingers', 'remove nsfw if present', 'pre-filled + text', 'extra fingers, “text”'])
    expect(messages(await lint('tsubaki3', UNDERWATER, neg)), neg).toContain('The negative holds instructions');
});

test('every pack\'s own demo negative is pasteable terms', () => {
  const fs = require('fs'), path = require('path'), L = require('../docs/lint.js');
  const dir = path.join(__dirname, '..', 'docs', 'prompts', 'sapphire'), PACK_TARGET = { DESCRIPTION: 'tsubaki3', TAG: 'illustrious', HYBRID: 'anima' };
  let seen = 0;
  for (const file of fs.readdirSync(dir)) {
    const text = fs.readFileSync(path.join(dir, file), 'utf8'), pack = (text.match(/<pack id="(\w+)"/) || [])[1];
    if (!pack) continue;
    for (const [, neg] of text.matchAll(/^negative: (.*)$/gm)) {
      seen++;
      const found = L.lint(PACK_TARGET[pack], 'A woman reads a book in a flooded library.', neg).items.filter((i) => /instructions/.test(i.m));
      expect(found, `${file}: ${neg}`).toEqual([]);
    }
  }
  expect(seen).toBeGreaterThanOrEqual(3);
});
