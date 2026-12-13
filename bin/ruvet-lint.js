#!/usr/bin/env node
// ruvet-lint — RUVET.'s prompt lint on the command line. No Claude call, no network, no dependencies:
// the same checks the app runs (docs/lint.js) and the same Danbooru tag list (docs/data/danbooru-tags.txt).
'use strict';
const fs = require('fs');
const path = require('path');
const LINTER = require('../docs/lint.js');

const ROOT = path.join(__dirname, '..');
const LEVELS = { info: 1, warn: 2, error: 3, never: 4 };
const HELP = `Usage: ruvet-lint --model <id>[,<id>…] [options] [file …]

Checks image prompts against each model's dialect, RUVET.'s economy rules and the Danbooru tag list.
Reads each file, or standard input when no file is given (or for "-"). Folders are skipped.

A file can be
  plain text      the positive prompt; a line starting "Negative prompt:" starts the negative
                  (A1111 / Forge generation parameters work as they are; the settings line is skipped)
  a PNG           the prompt A1111, Forge or ComfyUI wrote into the image
  a RUVET result  Markdown with "🟢 Positive" and "🔴 Negative" code blocks (Copy or Save from the app)

Options
  -m, --model <ids>     target models, comma-separated (required); --models lists them
  -n, --negative <txt>  the negative prompt, when the input holds only the positive
      --banned <list>   words to flag, as in RUVET.'s house style: "neon, lens flare, cat *"
      --no-tags         skip the Danbooru tag check
      --fix             also print the prompt with the safe fixes applied (underscores, Danbooru aliases,
                        clear misspellings, repeated tags, anatomy pseudo-terms, parentheses, uppercase)
  -f, --format <fmt>    text (default), json, or github (annotations for GitHub Actions)
      --fail-on <lv>    exit 1 when a finding is at least this level: error (default), warn, info, never
  -h, --help            this text
  -v, --version         the version

Exit status: 0 no finding at the --fail-on level, 1 at least one, 2 a usage or input error.`;

function fail(msg) { process.stderr.write(`ruvet-lint: ${msg}\n`); process.exit(2); }

function parseArgs(argv) {
  const o = { models: [], files: [], format: 'text', failOn: 'error', tags: true, negative: null, banned: '', fix: false };
  const value = (i, name) => { if (i + 1 >= argv.length || (argv[i + 1].startsWith('-') && argv[i + 1] !== '-')) fail(`${name} needs a value`); return argv[i + 1]; };
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i], inline = null;
    if (a.startsWith('--') && a.includes('=')) { inline = a.slice(a.indexOf('=') + 1); a = a.slice(0, a.indexOf('=')); }
    const take = (name) => (inline !== null ? inline : value(i++, name));
    switch (a) {
      case '-h': case '--help': o.help = true; break;
      case '-v': case '--version': o.version = true; break;
      case '--models': o.list = true; break;
      case '-m': case '--model': o.models.push(...take(a).split(',').map((s) => s.trim()).filter(Boolean)); break;
      case '-n': case '--negative': o.negative = take(a); break;
      case '--banned': o.banned = take(a); break;
      case '--no-tags': o.tags = false; break;
      case '--fix': o.fix = true; break;
      case '-f': case '--format': o.format = take(a); break;
      case '--fail-on': o.failOn = take(a); break;
      case '--': o.files.push(...argv.slice(i + 1)); i = argv.length; break;
      default:
        if (a.startsWith('-') && a !== '-') fail(`unknown option ${a} (see --help)`);
        o.files.push(a);
    }
  }
  return o;
}

// The prompt (positive and negative) in one input, whatever form it came in.
function readPrompt(bytes) {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes.toString('latin1', 1, 4) === 'PNG') {
    const text = LINTER.promptFromPng(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    if (text === null) throw new Error('no prompt in this PNG (nothing from A1111, Forge or ComfyUI)');
    return LINTER.splitPasted(text);
  }
  const text = bytes.toString('utf8').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  // A RUVET result or a saved Markdown file: the fenced blocks under the Positive / Negative headings.
  const fence = (re) => { const m = text.match(re); return m ? m[1].trim() : null; };
  const pos = fence(/^#{1,6}[^\n]*\b(?:positive|pozitif)\b[^\n]*\n+```[^\n]*\n([\s\S]*?)\n```/im);
  if (pos !== null) return { pos, neg: fence(/^#{1,6}[^\n]*\b(?:negative|negatif)\b[^\n]*\n+```[^\n]*\n([\s\S]*?)\n```/im) ?? '' };
  return LINTER.splitPasted(text);
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) return process.stdout.write(HELP + '\n');
  if (o.version) return process.stdout.write(require('../package.json').version + '\n');
  if (o.list) return process.stdout.write(LINTER.TARGETS.map((t) => `${t.id.padEnd(16)}${t.label} (${t.pack.toLowerCase()})`).join('\n') + '\n');
  // Nothing to read but a terminal: show how to use it instead of waiting for typed input.
  if (!o.files.length && process.stdin.isTTY) { process.stderr.write(HELP + '\n'); process.exitCode = 2; return; }
  if (!o.models.length) fail('pick at least one model with --model (see --models)');
  const ids = new Set(LINTER.TARGETS.map((t) => t.id));
  for (const m of o.models) if (!ids.has(m)) fail(`unknown model "${m}"; one of: ${[...ids].join(', ')}`);
  if (!['text', 'json', 'github'].includes(o.format)) fail('--format is text, json or github');
  if (!(o.failOn in LEVELS)) fail('--fail-on is error, warn, info or never');

  const needTags = o.tags && o.models.some((m) => LINTER.targetInfo(m).pack !== 'DESCRIPTION');
  const tags = needTags ? LINTER.parseTags(fs.readFileSync(path.join(ROOT, 'docs', 'data', 'danbooru-tags.txt'), 'utf8')) : null;
  // A glob such as prompts/** also names folders: only files are read. Standard input is read once, however often "-" is given.
  const isDir = (f) => { try { return fs.statSync(f).isDirectory(); } catch { return false; } };
  const inputs = o.files.length ? o.files.filter((f) => f === '-' || !isDir(f)) : ['-'];
  if (!inputs.length) fail('no files to lint: only folders were given');
  let stdin = null;
  const readInput = (file) => (file === '-' ? (stdin ??= fs.readFileSync(0)) : fs.readFileSync(file));
  const results = [];
  let worst = 0, broken = false;
  for (const file of inputs) {
    const name = file === '-' ? '<stdin>' : file;
    let prompt;
    try { prompt = readPrompt(readInput(file)); }
    catch (e) { broken = true; results.push({ file: name, error: e.code === 'ENOENT' ? 'file not found' : e.message }); continue; }
    if (o.negative !== null) prompt.neg = o.negative;
    if (!prompt.pos) { broken = true; results.push({ file: name, error: 'the positive prompt is empty' }); continue; }
    for (const model of o.models) {
      const r = LINTER.lint(model, prompt.pos, prompt.neg, { tags, banned: o.banned });
      for (const it of r.items) worst = Math.max(worst, LEVELS[it.lv]);
      const res = { file: name, model, count: r.count, findings: r.items.map((it) => ({ level: it.lv, category: it.cat, message: it.m })) };
      if (o.fix) { const f = LINTER.fix(model, prompt.pos, prompt.neg, { tags }); res.fixed = { positive: f.pos, negative: f.neg, changes: f.changes }; }
      results.push(res);
    }
  }

  const out = process.stdout;
  if (o.format === 'json') out.write(JSON.stringify(results, null, 2) + '\n');
  else if (o.format === 'github') {
    // Workflow commands: each finding becomes an annotation on the file in the pull request.
    const esc = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
    const prop = (s) => esc(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
    const cmd = { error: 'error', warn: 'warning', info: 'notice' };
    for (const r of results) {
      if (r.error) { out.write(`::error file=${prop(r.file)}::${esc(r.error)}\n`); continue; }
      for (const f of r.findings) out.write(`::${cmd[f.level]} file=${prop(r.file)},title=${prop(`RUVET ${r.model}: ${f.category}`)}::${esc(f.message)}\n`);
    }
  } else {
    const mark = { error: '✗ error', warn: '! warn ', info: '· info ' };
    for (const r of results) {
      if (r.error) { out.write(`${r.file}: ${r.error}\n`); continue; }
      const label = LINTER.targetInfo(r.model).label;
      out.write(`${r.file} — ${label} (${r.count}): ${r.findings.length ? `${r.findings.length} finding${r.findings.length > 1 ? 's' : ''}` : 'no findings'}\n`);
      for (const f of r.findings) out.write(`  ${mark[f.level]}  ${f.message}\n`);
      if (r.fixed) {
        if (!r.fixed.changes.length) { out.write('  nothing to fix\n'); continue; }
        out.write(`  fixed (${r.fixed.changes.length}): ${r.fixed.changes.join('; ')}\n  positive: ${r.fixed.positive}\n`);
        if (r.fixed.negative) out.write(`  negative: ${r.fixed.negative}\n`);
      }
    }
  }
  process.exitCode = broken ? 2 : worst >= LEVELS[o.failOn] ? 1 : 0;
}

main();
