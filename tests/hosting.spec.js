// The web app as a static site: GitHub Pages serves docs/ under a sub-path (https://<user>.github.io/RUVET/),
// so every file the app loads has to be addressed relative to the page, never from the site root.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { ROOT, openWeb, compiles, send } = require('./helpers');

const docs = path.join(ROOT, 'docs');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

test('the web app runs from a sub-path, as GitHub Pages serves it', async ({ page }) => {
  const requested = [];
  await page.route('https://pages.test/**', (r) => {
    const { pathname } = new URL(r.request().url());
    requested.push(pathname);
    if (!pathname.startsWith('/RUVET/')) return r.fulfill({ status: 404, body: 'not found' });
    const rel = decodeURIComponent(pathname.slice('/RUVET/'.length)) || 'index.html';
    const file = path.normalize(path.join(docs, rel));
    if (!file.startsWith(docs) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return r.fulfill({ status: 404, body: 'not found' });
    return r.fulfill({ status: 200, contentType: TYPES[path.extname(file)] ?? 'application/octet-stream', body: fs.readFileSync(file) });
  });
  const blocked = [];
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) blocked.push(m.text()); });
  const app = await openWeb(page, { url: 'https://pages.test/RUVET/' });
  await send(page, 'A lighthouse keeper feeding gulls at dawn', 1);
  expect(compiles(app.calls).length).toBe(1);
  // The prompt parts came from the sub-path, and nothing was asked of the site root.
  expect(requested).toContain('/RUVET/prompts/sapphire/core.txt');
  expect(requested.filter((p) => !p.startsWith('/RUVET/'))).toEqual([]);
  expect(blocked).toEqual([]);
});

test('no file of the web app points at the site root', () => {
  test.skip(test.info().project.name === 'phone', 'file checks');
  const bad = [];
  for (const f of ['index.html', 'manifest.webmanifest', 'sw.js', 'backend-api.js', 'app.js', 'offline.js', 'local.js', 'fonts/fonts.css']) {
    const text = fs.readFileSync(path.join(docs, f), 'utf8');
    for (const m of text.matchAll(/(?:href|src)="(\/[^"]*)"|url\((['"]?)(\/[^)'"]*)\2\)|fetch\(\s*[`'"](\/[^`'"]*)|"(?:start_url|scope|src)":\s*"(\/[^"]*)"/g)) bad.push(`${f}: ${m[1] ?? m[3] ?? m[4] ?? m[5]}`);
  }
  expect(bad).toEqual([]);
});
