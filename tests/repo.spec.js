// The repository itself: every relative link in the Markdown files points at a file that exists (and at a heading
// that exists, when it has an #anchor), and the release workflow's notes come from the right CHANGELOG section.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./helpers');
const { notesFor } = require('../tools/release-notes.js');

test.skip(({ isMobile }) => isMobile, 'no browser needed: one project is enough');

const DOCS = ['README.md', 'README.tr.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'COMPARISON.md', 'SECURITY.md'];
// GitHub's heading anchors: lower case, punctuation dropped, spaces to hyphens.
const slug = (h) => h.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');
const anchors = (file) => new Set(fs.readFileSync(path.join(ROOT, file), 'utf8')
  .split('\n').filter((l) => /^#{1,6} /.test(l)).map((l) => slug(l.replace(/^#+ /, ''))));

test('every relative link in the Markdown files resolves', () => {
  const broken = [];
  for (const file of DOCS) {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/```[\s\S]*?```/g, '');
    const links = [...text.matchAll(/\]\(([^)\s]+)\)/g), ...text.matchAll(/src="([^"]+)"/g)].map((m) => m[1]);
    for (const link of links) {
      if (/^[a-z]+:/i.test(link)) continue;
      const [target, hash] = link.split('#');
      const dest = target ? path.join(path.dirname(file), target) : file;
      if (!fs.existsSync(path.join(ROOT, dest))) { broken.push(`${file}: ${link} (no such file)`); continue; }
      if (hash && dest.endsWith('.md') && !anchors(dest).has(hash)) broken.push(`${file}: ${link} (no such heading)`);
    }
  }
  expect(broken).toEqual([]);
});

test('release notes come from the matching CHANGELOG section, else Unreleased', () => {
  const log = '# Changelog\n\n## Unreleased\n\n- next\n\n## 1.1.0 — 2026-12-20\n\n### Added\n- lint\n\n## 1.0.0 — 2026-11-11\n\n- first\n';
  expect(notesFor(log, 'v1.1.0')).toBe('### Added\n- lint');
  expect(notesFor(log, '1.0.0')).toBe('- first');
  expect(notesFor(log, 'v2.0.0')).toBe('- next');
  expect(notesFor('# Changelog\n', 'v1.0.0')).toBeNull();
  expect(notesFor(fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'), 'v1.0.0')).toBeTruthy();
});
