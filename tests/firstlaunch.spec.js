// First launch in the web app: Test key checks the API key for free, and a rough cost shows before each run.
// Every request is mocked (helpers.js): the key check never reaches the real Models API and no test spends money.
const { test, expect } = require('@playwright/test');
const { openWeb, openArtifact, toggleTarget, send } = require('./helpers');

const storedKey = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ruvet.settings') ?? '{}').apiKey);
// "Rough cost per send: $0.03–$0.12 · 2 calls on Claude Opus 5.5" → { lo, hi, calls, label }
async function estimate(page) {
  const el = page.locator('#costEst');
  await expect(el).toBeVisible();
  await expect(el).toHaveText(/^Rough cost per send: .+ · \d+ calls? on .+$/);
  const text = await el.textContent();
  const nums = [...text.split(' · ')[0].matchAll(/\$(\d+\.\d\d)/g)].map((m) => +m[1]);
  const [, calls, label] = text.match(/· (\d+) calls? on (.+)$/);
  return { text, lo: nums.length > 1 ? nums[0] : 0, hi: nums.at(-1), calls: +calls, label };
}
async function toggleCritic(page) {
  await page.click('#optsBtn');
  await page.click('#toggles [data-toggle="full"]');
  await page.click('#optsBtn');
}
// With no key saved the app starts on the free offline provider; Test key and the cost line are for Claude only.
async function openClaudeSettings(page) {
  await page.click('#setBtn');
  await page.selectOption('#f-provider', 'anthropic');
}
async function pickModel(page, model) {
  await page.click('#setBtn');
  await page.selectOption('#f-model', model);
  await page.click('#saveBtn');
}

test.describe('Test key', () => {
  test('checks the key and model typed in the dialog, before saving, with one Models API lookup and no Claude call', async ({ page }) => {
    const app = await openWeb(page, { key: false });
    await openClaudeSettings(page);
    await page.fill('#f-apiKey', '  sk-ant-typed  ');
    await page.selectOption('#f-model', 'claude-sonnet-5-5');
    await page.click('#keyTestBtn');
    await expect(page.locator('#keyStatus')).toHaveText('Key works: Claude Sonnet 5.5 is available to it. This check costs nothing.');
    await expect(page.locator('#keyStatus')).toHaveClass('ok');
    expect(app.lookups.map((l) => [l.id, l.key])).toEqual([['claude-sonnet-5-5', 'sk-ant-typed']]);
    expect(app.lookups[0].headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(app.calls).toHaveLength(0);
    expect(await storedKey(page)).toBeFalsy();
    // Saving afterwards still works as before.
    await page.click('#saveBtn');
    expect(await storedKey(page)).toBe('sk-ant-typed');
  });

  test('with no key typed it asks for one and sends nothing', async ({ page }) => {
    const app = await openWeb(page, { key: false });
    await openClaudeSettings(page);
    await page.click('#keyTestBtn');
    await expect(page.locator('#keyStatus')).toHaveText('Enter your Anthropic API key first.');
    await expect(page.locator('#keyStatus')).toHaveClass('bad');
    expect(app.lookups).toHaveLength(0);
  });

  for (const [name, reply, message] of [
    ['a wrong key', { status: 401 }, 'Invalid API key. Check it in Settings.'],
    ['a key without access to the model', { status: 403 }, 'This key has no access to the selected model. Try another model in Settings.'],
    ['a model the API does not know', { status: 404 }, 'Model not found. Pick another model in Settings.'],
    ['a rate limit', { status: 429 }, 'Rate limit reached. Wait a moment and try again.'],
    ['no connection', { network: true }, 'Could not connect. Check your internet connection.'],
  ]) {
    test(`${name} gets its own message, asked once with no retry`, async ({ page }) => {
      const app = await openWeb(page, { models: () => reply });
      await page.click('#setBtn');
      await page.click('#keyTestBtn');
      await expect(page.locator('#keyStatus')).toHaveText(message);
      await expect(page.locator('#keyStatus')).toHaveClass('bad');
      await expect(page.locator('#keyTestBtn')).toBeEnabled();
      expect(app.lookups).toHaveLength(1);
    });
  }

  test('editing the key clears the last result, and a slow answer to an older key is not shown', async ({ page }) => {
    await openWeb(page, { models: (id, key) => (key === 'sk-ant-slow' ? { delay: 1500, then: { status: 401 } } : undefined) });
    await page.click('#setBtn');
    await page.fill('#f-apiKey', 'sk-ant-slow');
    await page.click('#keyTestBtn');
    await expect(page.locator('#keyStatus')).toHaveText('Checking…');
    await expect(page.locator('#keyTestBtn')).toBeDisabled();
    await page.fill('#f-apiKey', 'sk-ant-good');
    await expect(page.locator('#keyStatus')).toHaveText('');
    await expect(page.locator('#keyTestBtn')).toBeEnabled({ timeout: 5000 });
    await expect(page.locator('#keyStatus')).toHaveText('');
    await page.click('#keyTestBtn');
    await expect(page.locator('#keyStatus')).toHaveText(/^Key works: Claude Opus 5\.5/);
  });

  test('the artifact has no key, so it has no Test key button and no cost line', async ({ page }) => {
    await openArtifact(page);
    await page.click('#setBtn');
    await expect(page.locator('#settings')).toBeVisible();
    await expect(page.locator('#keyTestBtn')).toHaveCount(0);
    await expect(page.locator('#costEst')).toBeHidden();
  });
});

test.describe('rough cost before a run', () => {
  test('shows a range for one send, counting the calls it would make', async ({ page }) => {
    await openWeb(page);
    const e = await estimate(page);
    // Default: one target model with the critic on, Claude Opus 5.5 at medium effort.
    expect(e.calls).toBe(2);
    expect(e.label).toBe('Claude Opus 5.5');
    expect(e.lo).toBeGreaterThan(0);
    expect(e.lo).toBeLessThan(e.hi);
    expect(e.hi).toBeLessThan(1);
  });

  test('follows the critic switch, the target models and the model in Settings', async ({ page }) => {
    await openWeb(page);
    const opus = await estimate(page);
    await toggleCritic(page);
    await expect(page.locator('#costEst')).toContainText('· 1 call on Claude Opus 5.5');
    const alone = await estimate(page);
    expect(alone.hi).toBeLessThan(opus.hi);
    await toggleTarget(page, 'illustrious');
    await expect(page.locator('#costEst')).toContainText('· 2 calls on Claude Opus 5.5');
    await toggleCritic(page);
    await expect(page.locator('#costEst')).toContainText('· 4 calls on Claude Opus 5.5');
    const four = await estimate(page);
    expect(four.hi).toBeGreaterThan(opus.hi);

    await pickModel(page, 'claude-haiku-5-5');
    await expect(page.locator('#costEst')).toContainText('on Claude Haiku 5.5');
    const haiku = await estimate(page);
    expect(haiku.hi).toBeLessThan(four.hi / 10);
    await pickModel(page, 'claude-fable-5-2');
    await expect(page.locator('#costEst')).toContainText('on Claude Fable 5.2');
    expect((await estimate(page)).hi).toBeGreaterThan(four.hi);
  });

  test('a long idea and a higher effort raise it', async ({ page }) => {
    await openWeb(page);
    const short = await estimate(page);
    await page.fill('#input', 'A lantern festival on a river at night, seen from a bridge. '.repeat(400));
    await expect.poll(async () => (await estimate(page)).hi).toBeGreaterThan(short.hi);
    const long = await estimate(page);
    await page.click('#setBtn');
    await page.click('#settings .adv summary'); // effort is under Advanced
    await page.selectOption('#f-effort', 'high');
    await page.click('#saveBtn');
    await expect.poll(async () => (await estimate(page)).hi).toBeGreaterThan(long.hi);
  });

  test('is hidden on the free offline start and until a key is saved', async ({ page }) => {
    await openWeb(page, { key: false });
    await expect(page.locator('#optsText')).not.toBeEmpty();
    await page.waitForTimeout(600);
    await expect(page.locator('#costEst')).toBeHidden();
    await openClaudeSettings(page);
    await page.fill('#f-apiKey', 'sk-ant-test');
    await page.click('#saveBtn');
    await expect(page.locator('#costEst')).toBeVisible();
  });

  test('a local model and offline mode cost nothing, so they show no cost line and no Test key', async ({ page }) => {
    const app = await openWeb(page);
    await estimate(page);
    await page.click('#setBtn');
    await expect(page.locator('#keyTestBtn')).toBeVisible();
    await page.selectOption('#f-provider', 'local');
    await expect(page.locator('#keyTestBtn')).toBeHidden();
    await page.fill('#f-localModel', 'qwen3:14b');
    await page.click('#saveBtn');
    await expect(page.locator('#costEst')).toBeHidden();
    await page.click('#setBtn');
    await page.selectOption('#f-provider', 'offline');
    await expect(page.locator('#keyTestBtn')).toBeHidden();
    await page.click('#saveBtn');
    await expect(page.locator('#costEst')).toBeHidden();
    await page.click('#setBtn');
    await page.selectOption('#f-provider', 'anthropic');
    await expect(page.locator('#keyTestBtn')).toBeVisible();
    await page.click('#saveBtn');
    await estimate(page);
    expect(app.lookups).toHaveLength(0);
    expect(app.calls).toHaveLength(0);
  });

  test('stays in place after a run, and the run still reports the tokens the API gave', async ({ page }) => {
    await openWeb(page);
    await estimate(page);
    await send(page, 'An old repairman fixing a carousel', 1);
    await estimate(page);
    await expect(page.locator('.pill', { hasText: ' in · ' }).first()).toBeVisible();
  });
});
