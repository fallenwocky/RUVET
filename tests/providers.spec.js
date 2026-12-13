// What writes the prompts: Claude, a local model (Ollama or an OpenAI-compatible server, both mocked here), or the
// offline rules. The free modes must work with no key and never reach api.anthropic.com.
const { test, expect } = require('@playwright/test');
const { openWeb, openLocal, openArtifact, idle, send, toggleTarget, LOCAL_BASE } = require('./helpers');

const compilesOf = (calls) => calls.filter((c) => c.system.startsWith('# SAPPHIRE VISION ARCHITECT'));
const criticsOf = (calls) => calls.filter((c) => c.system.includes('SAPPHIRE CRITIC'));
const checked = (page) => page.locator('.providers [aria-checked="true"]');

test.describe('offline, no model', () => {
  test('a first visit with no key starts offline and writes a checked prompt with no network call', async ({ page }) => {
    const requests = [];
    page.on('request', (r) => requests.push(r.url()));
    const app = await openWeb(page, { key: false });
    await expect(checked(page)).toHaveAttribute('data-provider', 'offline');
    await expect(page.locator('.warnbox')).toHaveCount(0);
    await toggleTarget(page, 'illustrious');
    await send(page, 'An old repairman fixing a carousel alone in a closed amusement park', 1);
    await expect(page.locator('.pipe').first()).toHaveText(/Compile.*Lint.*Critic · (PASS|FIX)/);
    await page.click('[data-tab="illustrious"]');
    await expect(page.locator('.code.pos').first()).toContainText('masterpiece, best quality, absurdres');
    await expect(page.locator('.md').first()).toContainText('offline, no model');
    expect(app.calls).toHaveLength(0);
    expect(requests.filter((u) => u.includes('anthropic'))).toEqual([]); // not even the SDK bundle
  });

  test('discussion needs a model and says so; the idea stays in the box', async ({ page }) => {
    await openWeb(page, { key: false });
    await page.click('[data-mode="discuss"]');
    await page.fill('#input', 'Where does this idea break?');
    await page.click('#sendBtn');
    await expect(page.locator('#toast')).toContainText('needs a model');
    await expect(page.locator('#input')).toHaveValue('Where does this idea break?');
    await expect(page.locator('body')).not.toHaveClass(/busy/);
  });

  test('sparks work offline; images say they need a model', async ({ page }) => {
    await openWeb(page, { key: false });
    await page.click('#sparkBtn');
    await expect(page.locator('#sparks [data-idea]')).toHaveCount(5);
    await page.setInputFiles('#file', { name: 'p.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgo=', 'base64') });
    await expect(page.locator('#toast')).toContainText('Images need a model');
  });

  test('with a key saved, the Offline card switches to the rules and Claude is not called', async ({ page }) => {
    const app = await openWeb(page);
    await expect(checked(page)).toHaveAttribute('data-provider', 'anthropic');
    await page.click('[data-provider="offline"]');
    await expect(page.locator('#settings')).not.toBeVisible();
    await expect(checked(page)).toHaveAttribute('data-provider', 'offline');
    await send(page, 'A girl reading in the rain at night', 1);
    expect(app.calls).toHaveLength(0);
    // The choice is kept.
    await page.reload();
    await expect(checked(page)).toHaveAttribute('data-provider', 'offline');
  });
});

test.describe('the provider picker', () => {
  test('is a radio group: arrows move the choice, a card that needs set-up opens Settings at that field', async ({ page }) => {
    await openWeb(page, { key: false });
    await expect(page.locator('.providers')).toHaveAttribute('role', 'radiogroup');
    await expect(page.locator('.prov')).toHaveCount(3);
    await page.focus('[data-provider="offline"]');
    await page.keyboard.press('ArrowLeft');
    await expect(checked(page)).toHaveAttribute('data-provider', 'local');
    await expect(page.locator('[data-provider="local"]')).toBeFocused();
    await expect(page.locator('#settings')).not.toBeVisible();
    await expect(page.locator('.provnote.setup')).toContainText('local model');
    await page.keyboard.press('Enter');
    await expect(page.locator('#settings')).toBeVisible();
    await expect(page.locator('#f-localModel')).toBeFocused();
    await page.fill('#f-localModel', 'qwen3:14b');
    await page.click('#saveBtn');
    await expect(page.locator('.provnote.setup')).toHaveCount(0);

    await page.click('[data-provider="anthropic"]');
    await expect(page.locator('#f-apiKey')).toBeFocused();
    await page.fill('#f-apiKey', 'sk-ant-test');
    await page.click('#saveBtn');
    await expect(checked(page)).toHaveAttribute('data-provider', 'anthropic');
    await expect(page.locator('.provnote.setup')).toHaveCount(0);
  });

  test('Settings shows only the fields of the chosen provider, live, and keeps the others', async ({ page }) => {
    await openWeb(page);
    await page.click('#setBtn');
    await expect(page.locator('#f-apiKey')).toBeVisible();
    await expect(page.locator('#f-localModel')).toBeHidden();
    await expect(page.locator('#settings .about')).toContainText('Claude API');
    await page.selectOption('#f-provider', 'local');
    await expect(page.locator('#f-apiKey')).toBeHidden();
    await expect(page.locator('#f-localModel')).toBeVisible();
    await page.click('#settings .adv summary'); // the context size is under Advanced
    await expect(page.locator('#f-localCtx')).toBeVisible();
    await expect(page.locator('#f-localUrl')).toHaveAttribute('placeholder', 'http://127.0.0.1:11434');
    await expect(page.locator('#settings .about')).toContainText('your own computer');
    await page.selectOption('#f-localKind', 'openai');
    await expect(page.locator('#f-localCtx')).toBeHidden();
    await expect(page.locator('#f-localUrl')).toHaveAttribute('placeholder', 'http://127.0.0.1:1234/v1');
    await page.selectOption('#f-provider', 'offline');
    await expect(page.locator('#f-localModel')).toBeHidden();
    await expect(page.locator('#f-build')).toBeHidden();
    await page.click('#saveBtn');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ruvet.settings')));
    expect(saved).toMatchObject({ provider: 'offline', apiKey: 'sk-ant-test', localKind: 'openai' });
  });

  test('the Anthropic key goes only to api.anthropic.com, never to a local server', async ({ page }) => {
    const app = await openLocal(page, { settings: { apiKey: 'sk-ant-secret', localKey: 'local-key' } });
    await send(page, 'An idea', 1);
    expect(app.calls).toHaveLength(0);
    for (const c of app.local) {
      expect(JSON.stringify(c.headers)).not.toContain('sk-ant-secret');
      expect(JSON.stringify(c.body)).not.toContain('sk-ant-secret');
      expect(c.headers.authorization).toBe('Bearer local-key');
    }
  });
});

for (const kind of ['ollama', 'openai']) {
  test.describe(`local model · ${kind}`, () => {
    test('compiles, lints, audits and applies the fix; thinking is never shown', async ({ page }) => {
      const app = await openLocal(page, { kind });
      await expect(checked(page)).toHaveAttribute('data-provider', 'local');
      await toggleTarget(page, 'illustrious');
      await send(page, 'An old repairman fixing a carousel', 1);
      await expect(page.locator('.pipe')).toHaveText(/Compile.*Lint · clean.*Critic · PASS/);
      await page.click('[data-tab="illustrious"]');
      await expect(page.locator('.pipe')).toHaveText(/Compile.*Critic · FIX.*Fix applied/);
      await expect(page.locator('.final code').first()).not.toContainText('perfect hands');
      await expect(page.locator('#thread')).not.toContainText('Planning the prompt');
      await expect(page.locator('.sum .pill[title="qwen3:14b tokens for this result"]')).toBeVisible();

      expect(app.calls).toHaveLength(0);
      expect(compilesOf(app.local)).toHaveLength(2);
      expect(criticsOf(app.local)).toHaveLength(2);
      const c = app.local[0];
      expect(c.url).toBe(kind === 'ollama' ? `${LOCAL_BASE.ollama}/api/chat` : `${LOCAL_BASE.openai}/v1/chat/completions`);
      expect(c.body.model).toBe('qwen3:14b');
      expect(c.body.stream).toBe(true);
      expect(c.body.messages[0].role).toBe('system');
      if (kind === 'ollama') expect(c.body.options).toEqual({ num_ctx: 16384 }); else expect(c.body.options).toBeUndefined();
    });

    test('a follow-up replays the conversation as plain text', async ({ page }) => {
      const app = await openLocal(page, { kind });
      await send(page, 'An old repairman fixing a carousel', 1);
      await send(page, 'Make it dusk', 2);
      const follow = compilesOf(app.local).at(-1).body.messages;
      expect(follow.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
      expect(typeof follow[2].content).toBe('string');
      expect(follow[2].content).not.toContain('<think>');
    });

    test('a reply cut off by the context is marked, and the critic is skipped', async ({ page }) => {
      const app = await openLocal(page, { kind, override: (system) => (system.startsWith('# SAPPHIRE') ? { stop: 'length' } : undefined) });
      await send(page, 'An idea', 1);
      await expect(page.locator('.note')).toContainText('cut short');
      await expect(page.locator('.note')).toContainText('critic was skipped');
      expect(criticsOf(app.local)).toHaveLength(0);
    });
  });
}

test.describe('local model · failures', () => {
  test('a server that is not running says how to start it', async ({ page }) => {
    await openLocal(page, { override: () => ({ network: true }) });
    await page.fill('#input', 'An idea'); await page.click('#sendBtn');
    await expect(page.locator('#toast')).toContainText('Couldn\'t reach the local server at http://127.0.0.1:11434');
    await expect(page.locator('#toast')).toContainText('OLLAMA_ORIGINS');
    await expect(page.locator('body')).not.toHaveClass(/busy/);
    await expect(page.locator('#input')).toHaveValue('An idea');
  });

  test('a model that is not pulled says which command pulls it', async ({ page }) => {
    await openLocal(page, { override: () => ({ status: 404, message: 'model "qwen3:14b" not found, try pulling it first' }) });
    await page.fill('#input', 'An idea'); await page.click('#sendBtn');
    await expect(page.locator('#toast')).toContainText('ollama pull qwen3:14b');
  });

  test('a cut critic reply is shown but its blocks are not applied', async ({ page }) => {
    await openLocal(page, { override: (system) => (system.includes('SAPPHIRE CRITIC') ? { stop: 'length' } : undefined) });
    await toggleTarget(page, 'illustrious'); await toggleTarget(page, 'tsubaki3');
    await send(page, 'An old repairman fixing a carousel', 1);
    await expect(page.locator('.note')).toContainText('critic\'s reply was cut short');
    await expect(page.locator('.pipe')).not.toContainText('Fix applied');
    await expect(page.locator('.final')).toHaveCount(0);
  });

  test('an address that is not this computer is refused before any request', async ({ page }) => {
    const app = await openLocal(page, { settings: { localUrl: 'http://192.168.1.20:11434' } });
    await page.fill('#input', 'An idea'); await page.click('#sendBtn');
    await expect(page.locator('#toast')).toContainText('only for this computer');
    expect(app.local).toHaveLength(0);
  });
});

test.describe('the artifact', () => {
  test('offers Claude and Offline, and says why a local model is not here', async ({ page }) => {
    const app = await openArtifact(page);
    await expect(page.locator('.prov')).toHaveCount(2);
    await expect(checked(page)).toHaveAttribute('data-provider', 'claude');
    await page.click('#setBtn');
    await expect(page.locator('#settings')).toContainText('this view cannot reach your computer');
    await page.selectOption('#f-provider', 'offline');
    await expect(page.locator('#f-tier')).toBeHidden();
    await page.click('#saveBtn');
    await send(page, 'An idea', 1);
    expect(app.calls).toHaveLength(0);
  });

  test('falls back to offline by itself where Claude cannot be reached', async ({ page }) => {
    await openArtifact(page, { claude: false });
    await expect(page.locator('.provnote')).toContainText('Claude cannot be reached in this view');
    await send(page, 'A ruined castle on a mountain at sunset', 1);
    await expect(page.locator('.pipe')).toHaveText(/Compile.*Critic · (PASS|FIX)/);
    await idle(page, 1);
  });
});
