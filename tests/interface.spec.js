// The interface around the pipeline: Settings as a dialog (and a bottom sheet on phones), its danger zone, the
// provider cards, the options summary, example chips, the polite live region, the drawer and touch target sizes.
const { test, expect } = require('@playwright/test');
const { open, openWeb, openLocal, idle, send } = require('./helpers');

test.describe('the Settings dialog', () => {
  test('a click inside its padding keeps it open; the backdrop, the Close button and Cancel close it', async ({ page }) => {
    await openWeb(page);
    const dialog = page.locator('#settings');
    await page.click('#setBtn');
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    // Just inside the dialog's top edge and its left edge: both are the form's padding, whose click target is the
    // dialog's content, not the backdrop.
    await page.mouse.click(box.x + 30, box.y + 4);
    await expect(dialog).toBeVisible();
    await page.mouse.click(box.x + 4, box.y + box.height / 2);
    await expect(dialog).toBeVisible();
    // The backdrop: the top-left corner of the page is outside the dialog on a phone (a bottom sheet) and on desktop.
    expect(box.y).toBeGreaterThan(10);
    await page.mouse.click(5, 5);
    await expect(dialog).not.toBeVisible();

    await page.click('#setBtn');
    await expect(page.getByRole('button', { name: 'Close settings' })).toBeVisible();
    await page.click('#setClose');
    await expect(dialog).not.toBeVisible();

    await page.click('#setBtn');
    await page.selectOption('#f-provider', 'offline');
    await page.click('#setCancel');
    await expect(dialog).not.toBeVisible();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ruvet.settings')).provider ?? 'anthropic')).toBe('anthropic');
  });

  test('fields come in groups, with the rarely changed ones under Advanced', async ({ page }) => {
    await openLocal(page);
    await page.click('#setBtn');
    await expect(page.locator('#settings fieldset[data-group="provider"] legend')).toHaveText('What writes the prompts');
    await expect(page.locator('#settings fieldset[data-group="model"] legend')).toHaveText('Local model');
    await expect(page.locator('#f-localModel')).toBeVisible();
    await expect(page.locator('#f-localCtx')).toBeHidden();
    await page.click('#settings .adv summary');
    await expect(page.locator('#f-localCtx')).toBeVisible();
    // A hint is the field's description, not part of its name.
    await expect(page.locator('#f-localModel')).toHaveAccessibleName('Model name');
    await expect(page.locator('#f-localModel')).toHaveAccessibleDescription(/ollama list/);
    await page.selectOption('#f-provider', 'offline');
    await expect(page.locator('#settings fieldset[data-group="model"]')).toBeHidden();
    await expect(page.locator('#settings .adv')).toBeHidden();
  });

  test('on a phone it opens as a bottom sheet', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone layout');
    await openWeb(page);
    await page.click('#setBtn');
    const box = await page.locator('#settings').boundingBox(), vp = page.viewportSize();
    expect(Math.round(box.width)).toBe(vp.width);
    expect(Math.abs(box.y + box.height - vp.height)).toBeLessThan(2);
  });
});

test.describe('the danger zone', () => {
  test('Delete all data first says what goes, and can be called off', async ({ page }) => {
    await openWeb(page);
    await send(page, 'An idea', 1);
    await page.click('#setBtn');
    await expect(page.locator('#wipeConfirm')).toBeHidden();
    await expect(page.locator('#wipeBtn')).toHaveText('Delete all data…');
    await page.click('#wipeBtn');
    const confirm = page.locator('#wipeConfirm');
    await expect(confirm).toBeVisible();
    for (const what of ['every chat', 'library', 'kit', 'memory', 'test bench', 'API key', 'cannot be undone']) await expect(confirm).toContainText(what);
    await expect(page.locator('#wipeBtn')).toHaveText('Delete everything');
    await expect(page.locator('#wipeBtn')).toHaveAccessibleDescription(/every chat/);
    await page.click('#wipeCancel');
    await expect(confirm).toBeHidden();
    await expect(page.locator('#wipeBtn')).toHaveText('Delete all data…');
    await expect(page.locator('#wipeBtn')).toBeFocused();
    // Closing the dialog also disarms it.
    await page.click('#wipeBtn');
    await page.keyboard.press('Escape');
    await page.click('#setBtn');
    await expect(confirm).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('ruvet.settings'))).toContain('sk-ant-test');
    await expect(page.locator('#thread > .run')).toHaveCount(1);
  });

  test('it sits apart from Save', async ({ page }) => {
    await openWeb(page);
    await page.click('#setBtn');
    await expect(page.locator('.danger #wipeBtn')).toBeVisible();
    await expect(page.locator('.danger #saveBtn')).toHaveCount(0);
    await expect(page.locator('.danger h3')).toHaveText('Danger zone');
  });
});

test.describe('the provider cards', () => {
  test('are radios with a cost tag and a check mark; arrows, Home and End move the choice', async ({ page }) => {
    await openWeb(page, { key: false });
    const cards = page.locator('.providers [role="radio"]');
    await expect(cards).toHaveCount(3);
    await expect(page.locator('.providers')).toHaveAccessibleName('What writes the prompts');
    await expect(page.locator('[data-provider="anthropic"] .cost')).toHaveText('Paid');
    await expect(page.locator('[data-provider="local"] .cost')).toHaveText('Free');
    await expect(page.locator('[data-provider="offline"] .cost')).toHaveText('Free, basic');
    // One tab stop: only the chosen card is in the tab order.
    await expect(page.locator('.providers [tabindex="0"]')).toHaveCount(1);
    await expect(page.locator('.providers [tabindex="0"]')).toHaveAttribute('data-provider', 'offline');
    await expect(page.locator('[data-provider="offline"] .check')).toBeVisible();

    await page.focus('[data-provider="offline"]');
    await page.keyboard.press('Home');
    await expect(page.locator('[data-provider="anthropic"]')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('[data-provider="anthropic"]')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-provider="local"]')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-provider="offline"]')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('ArrowDown'); // wraps round
    await expect(page.locator('[data-provider="anthropic"]')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('End');
    await expect(page.locator('[data-provider="offline"]')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('[data-provider="offline"]')).toBeFocused();
    await expect(page.locator('.providers [aria-checked="true"]')).toHaveCount(1);
    await expect(page.locator('#settings')).not.toBeVisible();
  });
});

test.describe('the options summary names what writes the prompts', () => {
  test('Claude: the model chosen in Settings', async ({ page }) => {
    await openWeb(page);
    await expect(page.locator('#optsText .sc.w')).toHaveText('Claude Opus 5.5');
    await page.click('#setBtn');
    await page.selectOption('#f-model', 'claude-sonnet-5-5');
    await page.click('#saveBtn');
    await expect(page.locator('#optsText .sc.w')).toHaveText('Claude Sonnet 5.5');
    // The chips read as a list: the hidden separators keep the button's name readable.
    await expect(page.locator('#optsBtn')).toHaveAccessibleName(/Claude Sonnet 5\.5 · Tsubaki\.3 · general · critic on/);
  });

  test('offline, and a local model by its name', async ({ page }) => {
    await openWeb(page, { key: false });
    await expect(page.locator('#optsText .sc.w')).toHaveText('Offline');
    await page.click('[data-provider="local"]');
    await expect(page.locator('#optsText .sc.w')).toHaveText('The local model');
    await page.fill('#f-localModel', 'qwen3:14b');
    await page.click('#saveBtn');
    await expect(page.locator('#optsText .sc.w')).toHaveText('qwen3:14b');
  });

  test('the artifact: Claude', async ({ page }) => {
    await open('artifact', page);
    await expect(page.locator('#optsText .sc.w')).toHaveText('Claude');
  });
});

for (const kind of ['web', 'artifact']) {
  test(`${kind}: example ideas sit under the input on a new chat and fill it`, async ({ page }) => {
    await open(kind, page);
    const ex = page.locator('#examples');
    await expect(ex).toBeVisible();
    await page.click('#examples [data-ex="1"]');
    await expect(page.locator('#input')).toHaveValue('A witch who missed the last train');
    await expect(page.locator('[data-mode="variants"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#input')).toBeFocused();
    await page.click('[data-mode="generate"]');
    await page.click('#sendBtn');
    await idle(page, 1);
    await expect(ex).toBeHidden();
    await page.click('#newBtn');
    await expect(ex).toBeVisible();
  });
}

test.describe('copying', () => {
  test('each prompt block has its own labelled Copy, and "Copied" is announced politely', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openWeb(page);
    await send(page, 'An idea', 1);
    const block = page.locator('.code.pos').first();
    await expect(block.getByRole('button', { name: 'Copy the positive prompt' })).toBeVisible();
    await expect(page.locator('.code.neg').first().getByRole('button', { name: 'Copy the negative prompt' })).toBeVisible();
    await block.getByRole('button', { name: 'Copy the positive prompt' }).click();
    const region = page.locator('[aria-live="polite"]');
    await expect(region).toHaveCount(1);
    await expect(region).toHaveAttribute('role', 'status');
    await expect(region.locator('#toast')).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await block.locator('code').textContent());
  });

  test('the critic\'s verdict is a badge in the stepper', async ({ page }) => {
    await openWeb(page);
    await send(page, 'An idea', 1);
    await expect(page.locator('.pipe .vb')).toHaveText('PASS');
    await expect(page.locator('.pipe .vb')).toHaveClass(/\bpass\b/);
  });
});

test.describe('phones', () => {
  test('the open history drawer makes the rest of the page inert until it closes', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'the drawer is a sidebar on desktop');
    await openWeb(page);
    expect(await page.evaluate(() => document.getElementById('app').inert)).toBe(false);
    await page.click('#menuBtn');
    await expect(page.locator('#drawer')).toHaveClass(/open/);
    expect(await page.evaluate(() => document.getElementById('app').inert)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('#drawer')).not.toHaveClass(/open/);
    expect(await page.evaluate(() => document.getElementById('app').inert)).toBe(false);
    await expect(page.locator('#menuBtn')).toBeFocused();
  });

  test('controls are at least 44px under a coarse pointer, and fields are 16px', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch screens');
    await openWeb(page, { key: false });
    test.skip(!(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)), 'this browser does not report a coarse pointer');
    const small = async (where) => page.evaluate((where) => {
      const sel = '#menuBtn, #newBtn, #setBtn, #imgBtn, #sparkBtn, #sendBtn, #optsBtn, #views button, #modes .chip, #examples .chip, .prov, .actions .btn, .quick .btn, .code .cbar button, .tabs button, details.sec > summary';
      return [...document.querySelectorAll(sel)].filter((el) => el.offsetParent !== null).map((el) => [el, el.getBoundingClientRect()])
        .filter(([, r]) => Math.min(r.width, r.height) < 43.5).map(([el, r]) => `${where}: ${el.id || el.className || el.tagName} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }, where);
    const found = await small('first screen');
    await page.click('[data-provider="anthropic"]');
    await page.fill('#f-apiKey', 'sk-ant-test');
    await page.click('#saveBtn');
    await send(page, 'An idea', 1);
    found.push(...await small('result'));
    expect(found).toEqual([]);
    await page.click('#optsBtn');
    expect(await page.evaluate(() => [...document.querySelectorAll('#composer select, #input')].map((el) => getComputedStyle(el).fontSize))).toEqual(Array(7).fill('16px'));
  });
});
