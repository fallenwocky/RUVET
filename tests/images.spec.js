// Attaching images on phones: decoder fallbacks, HEIC, memory failures, and Claude views that cannot take images.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { ROOT, open, openArtifact, compiles, idle, send, pngWithText } = require('./helpers');

const PNG = fs.readFileSync(path.join(ROOT, 'docs', 'icons', 'icon-512.png'));
const file = (name, mimeType, buffer = PNG) => ({ name, mimeType, buffer });
const imageOf = (call) => call.body?.messages.at(-1).content.find((c) => c.type === 'image')?.source;

for (const kind of ['web', 'artifact']) {
  test.describe(kind, () => {
    test('the image button is always there and the file inputs can open a picker', async ({ page }) => {
      await open(kind, page);
      await expect(page.locator('#imgBtn')).toBeVisible();
      for (const id of ['file', 'reviewFile', 'restoreFile']) expect(await page.locator('#' + id).evaluate((el) => getComputedStyle(el).display)).not.toBe('none');
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#imgBtn')]);
      await chooser.setFiles(file('photo.png', 'image/png'));
      await expect(page.locator('#attach')).toBeVisible();
    });

    test('attaches when createImageBitmap is missing', async ({ page }) => {
      await page.addInitScript(() => { delete window.createImageBitmap; });
      const app = await open(kind, page);
      await page.setInputFiles('#file', file('photo.png', 'image/png'));
      await expect(page.locator('#attach')).toBeVisible();
      await send(page, 'What is this?', 1);
      expect(compiles(app.calls)[0].image).toBe(true);
    });

    test('attaches when createImageBitmap refuses the photo', async ({ page }) => {
      await page.addInitScript(() => { window.createImageBitmap = () => Promise.reject(new DOMException('too large', 'InvalidStateError')); });
      await open(kind, page);
      await page.setInputFiles('#file', file('photo.png', 'image/png'));
      await expect(page.locator('#attach')).toBeVisible();
    });

    test('a HEIC photo the browser cannot decode gets a message that says what to do', async ({ page }) => {
      await open(kind, page);
      await page.setInputFiles('#file', file('IMG_0001.HEIC', 'image/heic', Buffer.from('ftypheic not decodable here')));
      await expect(page.locator('#toast')).toContainText('HEIC');
      await expect(page.locator('#toast')).toContainText('Most Compatible');
      await expect(page.locator('#attach')).toBeHidden();
    });

    test('a render can be reviewed when createImageBitmap is missing', async ({ page }) => {
      await page.addInitScript(() => { delete window.createImageBitmap; });
      await open(kind, page);
      await send(page, 'An idea', 1);
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-act="review"]')]);
      await chooser.setFiles(file('render.png', 'image/png'));
      await expect(page.locator('.review')).toContainText('failed');
    });
  });
}

test('when re-encoding fails on the device, a small original is sent as it is', async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.toDataURL = () => 'data:,'; });
  const app = await open('web', page);
  await page.setInputFiles('#file', file('photo.png', 'image/png'));
  await expect(page.locator('#attach')).toBeVisible();
  await send(page, 'What is this?', 1);
  const src = imageOf(compiles(app.calls)[0]);
  expect(src.media_type).toBe('image/png');
  expect(Buffer.from(src.data, 'base64').equals(PNG)).toBe(true);
});

test.describe('a Claude view that cannot take images', () => {
  test('says so instead of hiding the button, and still reads PNG prompts', async ({ page }) => {
    const app = await openArtifact(page, { images: false });
    await expect(page.locator('#imgBtn')).toBeVisible();

    await page.setInputFiles('#file', file('photo.png', 'image/png'));
    await expect(page.locator('#toast')).toContainText('Images cannot be sent to Claude in this view');
    await expect(page.locator('#attach')).toBeHidden();

    await page.setInputFiles('#file', file('a1111.png', 'image/png', pngWithText('parameters', '1girl, solo\nNegative prompt: lowres')));
    await expect(page.locator('#input')).toHaveValue('positive: 1girl, solo\nnegative: lowres');
    await expect(page.locator('#toast')).toContainText('cannot be sent in this view');
    await expect(page.locator('#attach')).toBeHidden();

    await page.fill('#input', '');
    await send(page, 'An idea', 1);
    await page.click('[data-act="review"]');
    await expect(page.locator('#toast')).toContainText('Images cannot be sent to Claude in this view');
    expect(app.calls.every((c) => !c.image)).toBe(true);
  });
});

test.describe('when the app opens no picker', () => {
  test('a touch screen gets told what to do instead of silence', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'the hint is for touch screens');
    // Stand-in for a web view that ignores file inputs: the input does nothing when activated.
    await page.addInitScript(() => document.addEventListener('click', (e) => { if (e.target.closest?.('label[for]')) e.preventDefault(); }, true));
    await openArtifact(page);
    await page.click('#imgBtn');
    await expect(page.locator('#toast')).toContainText('Nothing opened?', { timeout: 4000 });
  });

  test('no hint when the picker opens and a file is chosen', async ({ page }) => {
    await openArtifact(page);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#imgBtn')]);
    await chooser.setFiles(file('photo.png', 'image/png'));
    await page.waitForTimeout(2200);
    await expect(page.locator('#toast')).not.toContainText('Nothing opened?');
  });

  test('on a phone, Review render also sits right under the prompt', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'the short row is for narrow screens');
    await openArtifact(page);
    await send(page, 'An idea', 1);
    const quick = page.locator('[data-act="qreview"]');
    await expect(quick).toBeVisible();
    await expect(quick).toHaveAttribute('for', 'reviewFile');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), quick.click()]);
    await chooser.setFiles(file('render.png', 'image/png'));
    await expect(page.locator('.review')).toContainText('failed');
  });

  test('the first copy points at Review render, once', async ({ page }) => {
    await openArtifact(page);
    await send(page, 'An idea', 1);
    await page.click('[data-act="copyp"]');
    await expect(page.locator('#toast')).toContainText('tap Review render', { timeout: 4000 });
    await page.waitForTimeout(500);
    await page.click('[data-act="copyp"]');
    await page.waitForTimeout(1800);
    await expect(page.locator('#toast')).not.toContainText('tap Review render');
  });

  test('the image button and Review render are labels for their file inputs', async ({ page }) => {
    await openArtifact(page);
    await expect(page.locator('#imgBtn')).toHaveAttribute('for', 'file');
    await send(page, 'An idea', 1);
    await expect(page.locator('[data-act="review"]')).toHaveAttribute('for', 'reviewFile');
  });
});

// Several renders of one prompt: each is reviewed, the best is kept and only it counts in memory.
for (const kind of ['web', 'artifact']) {
  test(`${kind}: several renders are reviewed and the best one is kept`, async ({ page }) => {
    // Render 1 shows a third of the request, render 2 all of it, render 3 two thirds.
    const shown = [['yes', 'no', 'no'], ['yes', 'yes', 'yes'], ['yes', 'yes', 'no']];
    let n = 0;
    const override = (system, user) => {
      if (!system.startsWith('You review a rendered image')) return undefined;
      const s = shown[n++ % 3];
      return JSON.stringify({ verdict: s.includes('no') ? 'failed' : 'worked', issues: s.includes('no') ? ['broken hands'] : [], kept: [], note: `render ${n}`,
        elements: [{ what: 'old repairman', shown: s[0] }, { what: 'fixing a carousel', shown: s[1] }, { what: 'night fair', shown: s[2] }] });
    };
    const app = await open(kind, page, { override });
    await send(page, 'An old repairman fixing a carousel at a night fair', 1);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-act="review"]')]);
    expect(chooser.isMultiple()).toBe(true);
    await chooser.setFiles([file('a.png', 'image/png'), file('b.png', 'image/png'), file('c.png', 'image/png')]);
    const review = page.locator('.review');
    await expect(review).toContainText('Best of 3 renders: render 2 is shown and counted');
    await expect(review).toContainText('worked');
    await expect(review).toContainText('fidelity 100%');
    await expect(review.locator('.bestof .kept')).toHaveText('2: worked · 100%');
    await expect(review).toContainText('1: failed · 33%');
    expect(app.calls.filter((c) => c.system.startsWith('You review')).length).toBe(3);
    const memory = await page.evaluate(() => JSON.parse(localStorage.getItem('ruvet.memory')));
    expect(memory.feedback).toHaveLength(1);
    expect(memory.feedback[0]).toMatchObject({ verdict: 'worked', fid: 100 });
    // The kept review survives a reload (which opens a new chat, so the old one is opened from the list).
    await page.reload();
    await expect(page.locator('#chats .open').first()).toBeAttached();
    await page.evaluate(() => document.querySelector('#chats .open').click());
    await expect(page.locator('.review')).toContainText('Best of 3 renders: render 2 is shown and counted');
  });
}
