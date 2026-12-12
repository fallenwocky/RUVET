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
