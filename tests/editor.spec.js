// Editing a result by hand, A1111-style weight keys, and the diff of what the critic or the user changed — on both versions.
const { test, expect } = require('@playwright/test');
const { open, compiles, send, TAG_FIXED } = require('./helpers');

async function onlyTarget(page, id) {
  await page.click('#optsBtn');
  await page.click(`#targets [data-target="${id}"]`);
  if (id !== 'tsubaki3') await page.click('#targets [data-target="tsubaki3"]');
  await page.click('#optsBtn');
}

for (const kind of ['web', 'artifact']) {
  test.describe(kind, () => {
    let app;
    test.beforeEach(async ({ page }) => {
      // Record what Copy puts on the clipboard.
      await page.addInitScript(() => { window.__copied = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied.push(t); } }, configurable: true }); });
      app = await open(kind, page);
    });

    test('the editor saves with Ctrl+Enter and cancels with Escape', async ({ page }) => {
      await onlyTarget(page, 'illustrious');
      await send(page, 'An old repairman fixing a carousel', 1);
      // Rendering comes after copying: its actions sit in their own row.
      await expect(page.locator('.actions.after [data-act="review"]')).toBeVisible();
      await expect(page.locator('.actions.after [data-act="worked"]')).toHaveAttribute('aria-pressed', 'false');
      await page.click('[data-act="edit"]');
      await page.locator('#edPos').fill(`${TAG_FIXED}, rain`);
      await page.locator('#edPos').press('Escape');
      await expect(page.locator('#edPos')).toHaveCount(0);
      await expect(page.locator('.final')).not.toContainText('rain');
      await page.click('[data-act="edit"]');
      await page.locator('#edPos').fill(`${TAG_FIXED}, rain`);
      await page.locator('#edPos').press('Control+Enter');
      await expect(page.locator('#edPos')).toHaveCount(0);
      await expect(page.locator('.final')).toContainText('edited by you');
      await expect(page.locator('.final')).toContainText('rain');
    });

    test('tag chips switch a tag off and back on, and switched-off tags stay with the edit', async ({ page }) => {
      await onlyTarget(page, 'illustrious');
      await send(page, 'An old repairman fixing a carousel', 1);
      await page.click('[data-act="edit"]');
      const chips = page.locator('#edChips');
      await chips.locator('[data-act="tagoff"]', { hasText: /^night$/ }).click();
      await expect(page.locator('#edPos')).toHaveValue(TAG_FIXED.replace(', night', ''));
      await expect(chips.locator('.chip.off')).toHaveText('night');
      // Back on, in the same place.
      await chips.locator('[data-act="tagon"]').click();
      await expect(page.locator('#edPos')).toHaveValue(TAG_FIXED);
      await expect(chips.locator('.chip.off')).toHaveCount(0);
      await chips.locator('[data-act="tagoff"]', { hasText: /^lantern$/ }).click();
      await page.click('[data-act="edsave"]');
      await page.click('[data-act="copyp"]');
      const copied = await page.evaluate(() => window.__copied.at(-1));
      expect(copied).toBe(TAG_FIXED.replace(', lantern', ''));
      // Opened again, the editor still offers the switched-off tag.
      await page.click('[data-act="edit"]');
      await expect(chips.locator('.chip.off')).toHaveText('lantern');
      await chips.locator('[data-act="tagon"]').click();
      // Brought back after a save, it goes at the end.
      await expect(page.locator('#edPos')).toHaveValue(TAG_FIXED.replace(', lantern', '') + ', lantern');
    });

    test('the editor completes Danbooru tags as you type', async ({ page }) => {
      await onlyTarget(page, 'illustrious');
      await send(page, 'An old repairman fixing a carousel', 1);
      await page.evaluate(() => window.RUVET_TEST.tagsReady());
      await page.click('[data-act="edit"]');
      const pos = page.locator('#edPos');
      // End would only reach the end of the wrapped line; put the caret at the end of the text.
      await pos.evaluate((el) => el.setSelectionRange(el.value.length, el.value.length));
      await pos.pressSequentially(', blonde h');
      await expect(page.locator('#edSug [data-act="sug"]').first()).toHaveText('blonde hair');
      await page.locator('#edSug [data-tag="blonde hair"]').click();
      await expect(pos).toHaveValue(`${TAG_FIXED}, blonde hair, `);
      // Inside a weight, the weight stays; an alias offers the tag the model learned; Tab takes the first one.
      await pos.fill('(blonde h:1.2), 1girl');
      await pos.evaluate((el) => { el.setSelectionRange(9, 9); el.dispatchEvent(new Event('input', { bubbles: true })); });
      await page.locator('#edSug [data-tag="blonde hair"]').click();
      await expect(pos).toHaveValue('(blonde hair:1.2), 1girl');
      await pos.fill('1girl, longh');
      await expect(page.locator('#edSug [data-act="sug"]').first()).toHaveText('long hair');
      await pos.press('Tab');
      await expect(pos).toHaveValue('1girl, long hair, ');
      await expect(pos).toBeFocused();
      await page.click('[data-act="edsave"]');
      await expect(page.locator('.final pre').first()).toHaveText('1girl, long hair');
    });

    test('the critic\'s fix shows what it removed', async ({ page }) => {
      await onlyTarget(page, 'illustrious');
      await send(page, 'An old repairman fixing a carousel', 1);
      const diff = page.locator('.final .diffsec');
      await expect(diff.locator('summary')).toHaveText('What the critic changed — 2 removed, 0 added');
      await diff.locator('summary').click();
      await expect(diff.locator('del')).toHaveText(['perfect hands', 'crowd']);
      await expect(diff.locator('ins')).toHaveCount(0);
    });

    test('a tag prompt can be edited, reweighted and copied, and the next request knows', async ({ page }) => {
      await onlyTarget(page, 'illustrious');
      await send(page, 'An old repairman fixing a carousel', 1);
      await page.click('[data-act="edit"]');
      const pos = page.locator('#edPos');
      await expect(pos).toHaveValue(TAG_FIXED);
      await expect(page.locator('#edLint')).toContainText('lint clean');

      // The lint follows the text as it is typed.
      await pos.fill(`${TAG_FIXED}, day`);
      await expect(page.locator('#edLint')).toContainText('Day and night in the same prompt');
      await pos.fill(TAG_FIXED);
      await expect(page.locator('#edLint')).not.toContainText('Day and night');

      // Weight + on the tag at the cursor, then the keyboard shortcut on it again.
      const at = TAG_FIXED.indexOf('lantern') + 2;
      await pos.evaluate((el, at) => { el.focus(); el.setSelectionRange(at, at); }, at);
      await page.click('[data-act="wup"]');
      await expect(pos).toHaveValue(TAG_FIXED.replace('lantern', '(lantern:1.1)'));
      await pos.press('Control+ArrowUp');
      await expect(pos).toHaveValue(TAG_FIXED.replace('lantern', '(lantern:1.2)'));
      await pos.press('Control+ArrowDown'); await pos.press('Control+ArrowDown');
      await expect(pos).toHaveValue(TAG_FIXED);
      await page.click('[data-act="wdown"]');
      await expect(pos).toHaveValue(TAG_FIXED.replace('lantern', '(lantern:0.9)'));

      await page.click('[data-act="edsave"]');
      await expect(page.locator('.final h4')).toHaveText('Final prompt — edited by you');
      await expect(page.locator('.final .code.pos code')).toHaveText(TAG_FIXED.replace('lantern', '(lantern:0.9)'));
      await expect(page.locator('.final .diffsec summary').last()).toHaveText('Your edits — 1 removed, 1 added');
      await page.locator('.actions [data-act="copyp"]').click();
      await expect.poll(() => page.evaluate(() => window.__copied.at(-1))).toContain('(lantern:0.9)');

      // The edit is kept with the chat and survives the storage check.
      const kept = await page.evaluate(() => { const s = window.RUVET_TEST.state(); return window.RUVET_TEST.cleanChat(JSON.parse(JSON.stringify(s.chat))).runs[0].outs.illustrious.edit; });
      expect(kept.pos).toContain('(lantern:0.9)');

      await send(page, 'Make it rain', 2);
      expect(compiles(app.calls).at(-1).user).toContain('the user edited the previous output by hand');
      expect(compiles(app.calls).at(-1).user).toContain('(lantern:0.9)');
    });

    test('an edit can be cancelled or taken back', async ({ page }) => {
      await onlyTarget(page, 'illustrious');
      await send(page, 'An old repairman fixing a carousel', 1);
      await page.click('[data-act="edit"]');
      await page.fill('#edPos', 'masterpiece, 1boy');
      await page.click('[data-act="edcancel"]');
      await expect(page.locator('.final h4')).toHaveText('Final prompt — corrected by the critic');
      await page.click('[data-act="edit"]');
      await page.fill('#edPos', 'masterpiece, best quality, absurdres, 1boy, solo');
      await page.click('[data-act="edsave"]');
      await expect(page.locator('.final h4')).toHaveText('Final prompt — edited by you');
      await page.click('[data-act="edit"]');
      await page.fill('#edPos', '   ');
      await page.click('[data-act="edsave"]');
      await expect(page.locator('#toast')).toHaveText('The positive prompt cannot be empty');
      await page.click('[data-act="edreset"]');
      await expect(page.locator('.final h4')).toHaveText('Final prompt — corrected by the critic');
      await expect(page.locator('.final .code.pos code')).toHaveText(TAG_FIXED);
    });

    test('a description prompt is edited as text, with a word diff and no weight buttons', async ({ page }) => {
      await send(page, 'An old repairman fixing a carousel', 1);
      await page.click('[data-act="edit"]');
      await expect(page.locator('[data-act="wup"]')).toHaveCount(0);
      const before = await page.locator('#edPos').inputValue();
      await page.fill('#edPos', before.replace('Watercolour', 'Gouache'));
      await page.click('[data-act="edsave"]');
      const diff = page.locator('.final .diffsec');
      await expect(diff.locator('summary')).toHaveText('Your edits — 1 removed, 1 added');
      await diff.locator('summary').click();
      await expect(diff.locator('del')).toHaveText('Watercolour,');
      await expect(diff.locator('ins')).toHaveText('Gouache,');
    });
  });
}

test('weight nudging and the token diff behave at the edges', async ({ page }) => {
  await open('web', page);
  const r = await page.evaluate(() => {
    const { nudgeWeight: n, diffTokens: d } = window.RUVET_TEST;
    return {
      empty: n('', 0, 0.1), comma: n('a, , b', 3, 0.1), plainParen: n('x, (b), c', 4, 0.1).text, cap: n('(a:2)', 1, 0.1).text, floor: n('(a:0.05)', 1, -0.1).text,
      backToPlain: n('(a:1.1)', 1, -0.1).text, escaped: n('hatsune miku \\(vocaloid\\), 1girl', 3, 0.1).text,
      same: d(['a', 'B c'], ['a', 'b  c']), long: d(Array(600).fill('x'), Array(600).fill('y')),
    };
  });
  expect(r.empty).toBeNull();
  expect(r.comma).toBeNull();
  expect(r.plainParen).toBe('x, (b:1.2), c');
  expect(r.cap).toBe('(a:2)');
  expect(r.floor).toBe('(a:0)');
  expect(r.backToPlain).toBe('a');
  expect(r.escaped).toBe('(hatsune miku \\(vocaloid\\):1.1), 1girl');
  expect(r.same.every((o) => o[0] === '=')).toBe(true);
  expect(r.long).toBeNull();
});
