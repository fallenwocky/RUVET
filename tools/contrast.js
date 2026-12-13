#!/usr/bin/env node
// The colour tokens in docs/styles.css, checked for WCAG 2.2 contrast: `node tools/contrast.js` prints a table for
// both themes; tests/contrast.spec.js fails on any pair under its minimum. Text needs 4.5:1; control borders, focus
// rings and filled-button edges (non-text, WCAG 1.4.11) need 3:1.
const fs = require('fs');
const path = require('path');

const CSS = path.join(__dirname, '..', 'docs', 'styles.css');

// [foreground token, background token, minimum ratio, where the pair is used]
const PAIRS = [
  ['text', 'bg', 4.5, 'body text'], ['text', 'panel', 4.5, 'cards, header, composer'], ['text', 'panel2', 4.5, 'inputs, summary chips'],
  ['text', 'code', 4.5, 'prompt text'], ['text', 'tint', 4.5, 'notices'], ['text', 'accent-soft', 4.5, 'chosen provider card'], ['text', 'neg-bg', 4.5, 'delete confirmation'],
  ['dim', 'bg', 4.5, 'secondary text'], ['dim', 'panel', 4.5, 'secondary text on cards'], ['dim', 'panel2', 4.5, 'secondary text on inputs'], ['dim', 'code', 4.5, 'block labels'], ['dim', 'accent-soft', 4.5, 'chosen card description'],
  ['accent', 'bg', 4.5, 'links'], ['accent', 'panel', 4.5, 'Copy / Save, links'], ['accent', 'panel2', 4.5, 'links on inputs'], ['accent', 'code', 4.5, 'Copy on a prompt block'],
  ['strong', 'panel', 4.5, 'bold in reports'], ['strong', 'bg', 4.5, 'bold in reviews'],
  ['on-accent', 'accent-fill', 4.5, 'primary buttons, send, chosen chips, your message'],
  ['pos', 'panel', 4.5, 'good pills, Worked'], ['pos', 'bg', 4.5, 'good pills on the page'], ['pos', 'code', 4.5, 'Positive label'], ['pos', 'pos-bg', 4.5, 'PASS badge, Free tag'],
  ['neg', 'panel', 4.5, 'bad pills, danger buttons'], ['neg', 'bg', 4.5, 'lint errors'], ['neg', 'code', 4.5, 'Negative label'], ['neg', 'neg-bg', 4.5, 'REJECT badge, armed delete'],
  ['warn', 'panel', 4.5, 'notes, mid pills'], ['warn', 'bg', 4.5, 'mid pills on the page'], ['warn', 'tint', 4.5, 'warning box'], ['warn', 'warn-bg', 4.5, 'FIX badge'],
  ['on-toast', 'toast', 4.5, 'toasts'],
  ['ctrl', 'bg', 3, 'control borders'], ['ctrl', 'panel', 3, 'control borders'], ['ctrl', 'panel2', 3, 'control borders on inputs'],
  ['accent', 'accent-soft', 3, 'chosen card border'], ['accent-fill', 'panel', 3, 'primary button edge'], ['accent-fill', 'bg', 3, 'primary button edge'],
];

function tokens(block) {
  const t = {};
  for (const m of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{3,8})\b/gi)) t[m[1]] = m[2].toLowerCase();
  return t;
}
// The light tokens (:root), the dark ones for the system setting, and the dark ones for data-theme="dark".
function themes(css = fs.readFileSync(CSS, 'utf8')) {
  const grab = (re) => { const m = css.match(re); if (!m) throw new Error(`no token block matching ${re}`); return tokens(m[1]); };
  return {
    light: grab(/:root\s*\{([^}]*--bg:[^}]*)\}/),
    dark: grab(/:root\[data-theme="dark"\]\s*\{([^}]*)\}/),
    darkSystem: grab(/@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([^}]*)\}/),
  };
}

const channel = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function luminance(hex) {
  let h = hex.slice(1); if (h.length <= 4) h = [...h].map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(h.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a, b) { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); }

function check(css) {
  const t = themes(css), rows = [];
  for (const theme of ['light', 'dark']) for (const [fg, bg, min, use] of PAIRS) {
    const a = t[theme][fg], b = t[theme][bg];
    rows.push({ theme, fg, bg, a, b, min, use, ratio: a && b ? ratio(a, b) : NaN });
  }
  return { themes: t, rows };
}

module.exports = { PAIRS, themes, ratio, check };

if (require.main === module) {
  const { rows } = check();
  console.log('| Theme | Foreground | Background | Ratio | Needs | Used for |\n| --- | --- | --- | --- | --- | --- |');
  for (const r of rows) console.log(`| ${r.theme} | \`--${r.fg}\` ${r.a} | \`--${r.bg}\` ${r.b} | ${r.ratio.toFixed(2)}:1${r.ratio >= r.min ? '' : ' ✗'} | ${r.min}:1 | ${r.use} |`);
  const bad = rows.filter((r) => !(r.ratio >= r.min));
  if (bad.length) { console.error(`${bad.length} pair(s) under their minimum`); process.exitCode = 1; }
}
