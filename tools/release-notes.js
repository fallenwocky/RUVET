#!/usr/bin/env node
// Prints the CHANGELOG.md section for one version, for the release workflow: `node tools/release-notes.js v1.1.0`.
// It takes "## 1.1.0" (with or without a date after it); with no such section, the "## Unreleased" one.
'use strict';
const fs = require('fs');
const path = require('path');

function notesFor(changelog, tag) {
  const version = String(tag ?? '').replace(/^v/, '').trim();
  const sections = changelog.split(/^(?=## )/m).filter((s) => s.startsWith('## '));
  const head = (s) => s.slice(3, s.indexOf('\n') >= 0 ? s.indexOf('\n') : undefined).trim();
  const pick = (version && sections.find((s) => head(s).split(/\s/)[0].replace(/^v/, '') === version))
    ?? sections.find((s) => /^unreleased\b/i.test(head(s)));
  if (!pick) return null;
  return pick.slice(pick.indexOf('\n') + 1).trim();
}

if (require.main === module) {
  const text = fs.readFileSync(path.join(__dirname, '..', 'CHANGELOG.md'), 'utf8');
  const notes = notesFor(text, process.argv[2]);
  if (!notes) { process.stderr.write('No matching section in CHANGELOG.md\n'); process.exit(1); }
  process.stdout.write(notes + '\n');
}
module.exports = { notesFor };
