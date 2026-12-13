// The recorded demo (docs/demo.js): a visitor without an API key can watch the whole pipeline, and nothing reaches Claude.
const { test, expect } = require('@playwright/test');
const { openWeb, openArtifact, idle, send } = require('./helpers');

const IDEA = 'An old repairman fixing a carousel alone in a closed amusement park';

test('without a key, the demo plays the example on a tag and a description model, with no Claude call', async ({ page }) => {
  const app = await openWeb(page, { key: false });
  await page.click('[data-act="demo"]');
  await expect(page.locator('#input')).toHaveValue(IDEA);
  await expect(page.locator('.demonote')).toBeVisible();
  await expect(page.locator('.warnbox')).toHaveCount(0);
  await expect(page.locator('#optsText')).toContainText('Illustrious + Flux');
  await page.click('#sendBtn');
  await idle(page, 1);

  // The real parser, lint and critic step ran on the recorded replies: a FIX on the tag model, a PASS on Flux.
  await page.click('[data-tab="illustrious"]');
  await expect(page.locator('.pipe')).toHaveText(/Compile.*Critic · FIX.*Fix applied/);
  await expect(page.locator('.final code').first()).not.toContainText('perfect hands');
  await expect(page.locator('.sum')).toContainText('dialect clean');
  await page.click('[data-tab="flux"]');
  await expect(page.locator('.pipe')).toHaveText(/Compile.*Lint · clean.*Critic · PASS/);
  expect(app.calls).toHaveLength(0);
});

test('the demo answers only the recorded example, and says how to use your own ideas', async ({ page }) => {
  const app = await openWeb(page, { key: false });
  await page.click('[data-act="demo"]');
  await page.fill('#input', 'A lighthouse keeper feeding gulls');
  await page.click('#sendBtn');
  await expect(page.locator('#toast')).toContainText('Enter your Anthropic API key in Settings');
  await expect(page.locator('#thread > .run')).toHaveCount(0);
  expect(app.calls).toHaveLength(0);
});

test('a follow-up in the demo is not answered from the recording', async ({ page }) => {
  const app = await openWeb(page, { key: false });
  await page.click('[data-act="demo"]');
  await page.click('#sendBtn');
  await idle(page, 1);
  await page.fill('#input', `${IDEA}, but at dawn`);
  await page.click('#sendBtn');
  await expect(page.locator('#toast')).toContainText('only plays the recorded example');
  await expect(page.locator('#thread > .run')).toHaveCount(1);
  expect(app.calls).toHaveLength(0);
});

test('opening the app with ?demo starts the demo; a saved key ends it and uses Claude', async ({ page }) => {
  const app = await openWeb(page, { key: false, url: '/?demo' });
  await expect(page.locator('.demonote')).toBeVisible();
  await expect(page.locator('[data-act="demo"]')).toHaveCount(0);
  await page.locator('.demonote [data-act="settings"]').click();
  await page.fill('#f-apiKey', 'sk-ant-test');
  await page.click('#saveBtn');
  await expect(page.locator('.demonote')).toHaveCount(0);
  await send(page, 'An old repairman fixing a carousel', 1);
  expect(app.calls.length).toBeGreaterThan(0);
});

test('stopping the demo mid-reply stops it quietly', async ({ page }) => {
  await openWeb(page, { key: false });
  await page.click('[data-act="demo"]');
  await page.click('#sendBtn');
  await page.waitForTimeout(1200); // the send button stops a run only after 800 ms
  await page.click('#sendBtn');
  await expect(page.locator('body')).not.toHaveClass(/busy/, { timeout: 10_000 });
  await expect(page.locator('#toast')).not.toContainText('error');
});

test('every recorded final prompt passes the lint on every model', async ({ page }) => {
  await openWeb(page, { key: false });
  await page.evaluate(() => window.RUVET_TEST.tagsReady());
  const findings = await page.evaluate(async () => {
    const D = await import('./demo.js'), out = {};
    for (const t of window.RUVET_LINTER.TARGETS) {
      const c = D.criticReply(t.id), src = c.includes('FIX') ? c : D.compileReply(t.id);
      const pos = src.match(/Positive\n```text\n([\s\S]*?)\n```/)[1], neg = src.match(/Negative\n```text\n([\s\S]*?)\n```/)[1];
      out[t.id] = window.RUVET_LINT(t.id, pos, neg).items.map((i) => i.m);
    }
    return out;
  });
  for (const [model, items] of Object.entries(findings)) expect(items, model).toEqual([]);
});

test('the artifact, which runs on the viewer\'s own Claude, has no demo', async ({ page }) => {
  await openArtifact(page);
  await expect(page.locator('.empty')).toBeVisible();
  await expect(page.locator('[data-act="demo"]')).toHaveCount(0);
  await expect(page.locator('.demonote')).toHaveCount(0);
});
