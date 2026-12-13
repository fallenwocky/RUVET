// The interface's colour tokens meet WCAG AA in both themes: 4.5:1 for text, 3:1 for control borders and focus
// rings. Reads docs/styles.css; no browser needed. `node tools/contrast.js` prints the table.
const { test, expect } = require('@playwright/test');
const { PAIRS, check, ratio } = require('../tools/contrast.js');

test.skip(({ isMobile }) => isMobile, 'no browser needed: one project is enough');

test('the contrast check itself is right', () => {
  expect(ratio('#000000', '#ffffff').toFixed(2)).toBe('21.00');
  expect(ratio('#ffffff', '#ffffff').toFixed(2)).toBe('1.00');
  expect(ratio('#777777', '#ffffff').toFixed(2)).toBe('4.48');
});

test('every token pair meets its minimum in the light and dark themes', () => {
  const { rows } = check();
  expect(rows.length).toBe(PAIRS.length * 2);
  const bad = rows.filter((r) => !(r.ratio >= r.min)).map((r) => `${r.theme}: --${r.fg} ${r.a ?? '?'} on --${r.bg} ${r.b ?? '?'} is ${r.ratio.toFixed(2)}:1, needs ${r.min}:1 (${r.use})`);
  expect(bad).toEqual([]);
});

test('the dark theme is the same whether the system or the page asks for it', () => {
  const { themes } = check();
  expect(themes.darkSystem).toEqual(themes.dark);
  expect(Object.keys(themes.light).sort()).toEqual(Object.keys(themes.dark).sort());
});
