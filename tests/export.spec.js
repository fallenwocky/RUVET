// Copy for A1111: one block with prompt, negative and settings that A1111 / Forge read back with ↙ — on both versions.
const { test, expect } = require('@playwright/test');
const { open, send, TAG_FIXED } = require('./helpers');

async function onlyTarget(page, id) {
  await page.click('#optsBtn');
  await page.click(`#targets [data-target="${id}"]`);
  if (id !== 'tsubaki3') await page.click('#targets [data-target="tsubaki3"]');
  await page.click('#optsBtn');
}

for (const kind of ['web', 'artifact']) {
  test.describe(kind, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => { window.__copied = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied.push(t); } }, configurable: true }); });
      await open(kind, page);
    });

    test('a tag result copies as A1111 generation parameters', async ({ page }) => {
      await onlyTarget(page, 'illustrious');
      await send(page, 'An old repairman fixing a carousel', 1);
      await page.click('[data-act="a1111"]');
      await expect.poll(() => page.evaluate(() => window.__copied.at(-1))).toBe(`${TAG_FIXED}\nNegative prompt: lowres, worst quality, bad hands, crowd, text\nSteps: 28, Sampler: Euler a, CFG scale: 5, Size: 832x1216`);
      // An edited prompt is what gets copied.
      await page.click('[data-act="edit"]');
      await page.locator('#edPos').fill(`${TAG_FIXED}, rain`);
      await page.click('[data-act="edsave"]');
      await page.click('[data-act="a1111"]');
      await expect.poll(() => page.evaluate(() => window.__copied.at(-1).split('\n')[0])).toBe(`${TAG_FIXED}, rain`);
    });

    test('an edited prompt with {a|b} choices lists and copies its variations', async ({ page }) => {
      await onlyTarget(page, 'illustrious');
      await send(page, 'An old repairman fixing a carousel', 1);
      await expect(page.locator('.vars')).toHaveCount(0);
      await page.click('[data-act="edit"]');
      await page.locator('#edPos').fill(`${TAG_FIXED}, {red|blue} scarf, {smile|}`);
      await page.click('[data-act="edsave"]');
      await expect(page.locator('.vars summary')).toHaveText('Variations — 4 prompts from {a|b}');
      await page.locator('.vars summary').click();
      await expect(page.locator('.vars li')).toHaveCount(4);
      await page.click('[data-act="copyvars"]');
      await expect.poll(() => page.evaluate(() => window.__copied.at(-1))).toBe([`${TAG_FIXED}, red scarf, smile`, `${TAG_FIXED}, red scarf`, `${TAG_FIXED}, blue scarf, smile`, `${TAG_FIXED}, blue scarf`].join('\n'));
    });

    test('description models have no A1111 button', async ({ page }) => {
      await send(page, 'An old repairman fixing a carousel', 1);
      await expect(page.locator('[data-act="copyp"]')).toBeVisible();
      await expect(page.locator('[data-act="a1111"]')).toHaveCount(0);
    });
  });
}

test('the parameters follow the model, the aspect and the kit LoRAs, and read back as prompt and negative', async ({ page, isMobile }) => {
  test.skip(isMobile, 'pure logic: one viewport is enough');
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
  await page.goto('/');
  const r = await page.evaluate(() => {
    const T = window.RUVET_TEST;
    const loras = [{ name: 'ink<wash>', weight: '0.8', base: 'sdxl' }, { name: 'flat', weight: 'x', base: 'sdxl' }, { name: 'anima-only', weight: '1', base: 'dit' }];
    const pony = T.infotext('pony', { pos: 'score_9, score_8_up, 1girl, ', neg: 'none' }, { aspect: 'landscape', loras });
    const noob = T.infotext('noobai', { pos: 'masterpiece, 1boy', neg: 'lowres' }, { aspect: 'square' });
    return { pony, noob, back: T.splitPasted(noob) };
  });
  expect(r.pony).toBe('score_9, score_8_up, 1girl, <lora:inkwash:0.8>, <lora:flat:1>\nSteps: 28, Sampler: Euler a, CFG scale: 7, Size: 1216x832, Clip skip: 2');
  expect(r.noob).toBe('masterpiece, 1boy\nNegative prompt: lowres\nSteps: 28, Sampler: Euler a, CFG scale: 5, Size: 1024x1024');
  // Pasting infotext into RUVET. (to check it locally) leaves the settings line out of the negative.
  expect(r.back).toEqual({ pos: 'masterpiece, 1boy', neg: 'lowres' });
});

test('{a|b} choices expand into every combination', async ({ page, isMobile }) => {
  test.skip(isMobile, 'pure logic: one viewport is enough');
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
  await page.goto('/');
  const r = await page.evaluate(() => {
    const E = window.RUVET_TEST.expandVariants;
    return { six: E('1girl, {red|blue|green} scarf, {smile|}, night'), capped: E('x' + ' {a|b}'.repeat(30)), none: E('1girl, smile'), nested: E('{a|{b|c}}') };
  });
  expect(r.six).toEqual({ total: 6, list: ['1girl, red scarf, smile, night', '1girl, red scarf, night', '1girl, blue scarf, smile, night', '1girl, blue scarf, night', '1girl, green scarf, smile, night', '1girl, green scarf, night'] });
  expect(r.capped.total).toBe(2 ** 30);
  expect(r.capped.list).toHaveLength(100);
  expect(r.none).toBeNull();
  expect(r.nested.list).toEqual(['{a|b}', '{a|c}']);
});

test('{2$$a|b|c} picks several choices of one slot, as in dynamic prompts', async ({ page, isMobile }) => {
  test.skip(isMobile, 'pure logic: one viewport is enough');
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
  await page.goto('/');
  const r = await page.evaluate(() => {
    const E = window.RUVET_TEST.expandVariants;
    return { two: E('1girl, {2$$red scarf|blue coat|green hat}, night'), range: E('{1-2$$rain|fog}'), toomany: E('{5$$a|b}'), spaced: E('{ 2 $$ a | | b }') };
  });
  expect(r.two).toEqual({ total: 3, list: ['1girl, red scarf, blue coat, night', '1girl, red scarf, green hat, night', '1girl, blue coat, green hat, night'] });
  expect(r.range.list).toEqual(['rain', 'fog', 'rain, fog']);
  // Asking for more than there are takes them all; empty choices are dropped.
  expect(r.toomany.list).toEqual(['a, b']);
  expect(r.spaced.list).toEqual(['a, b']);
});
