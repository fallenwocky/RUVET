// The command-line linter (bin/ruvet-lint.js) and the GitHub Action that wraps it. They share docs/lint.js with the app,
// so the last test checks that the app and the command line give the same findings for the same prompt.
const { test, expect } = require('@playwright/test');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ROOT, pngWithText } = require('./helpers');

test.skip(({ isMobile }) => isMobile, 'no browser needed: one project is enough');

const BIN = path.join(ROOT, 'bin', 'ruvet-lint.js');
const FIX = path.join(ROOT, 'tests', 'fixtures', 'prompts');
const run = (args, input) => {
  const r = spawnSync(process.execPath, [BIN, ...args], { input, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const tmp = (name, data) => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ruvet-')), name); fs.writeFileSync(f, data); return f; };

test('a clean prompt passes, even at --fail-on warn', () => {
  const r = run(['-m', 'illustrious', '--fail-on', 'warn', path.join(FIX, 'clean-illustrious.txt')]);
  expect(r.out).toContain('Illustrious (28 tags): no findings');
  expect(r.code).toBe(0);
});

test('reads A1111 parameters from text: negative split off, settings line skipped', () => {
  const r = run(['-m', 'illustrious', '-f', 'json', '-'], 'masterpiece, best quality, absurdres, 1girl, solo, longhair\nNegative prompt: lowres, solo\nSteps: 28, Sampler: Euler a, CFG scale: 5, Size: 832x1216\n');
  const [res] = JSON.parse(r.out);
  const msgs = res.findings.map((f) => f.message).join('\n');
  expect(res.count).toBe('6 tags');
  expect(msgs).toContain('Negative contradicts positive: solo');
  expect(msgs).toContain('longhair → long hair');
  expect(msgs).not.toContain('Steps');
  expect(r.code).toBe(1);
});

test('reads the prompt out of an A1111 PNG', () => {
  const png = tmp('render.png', pngWithText('parameters', 'masterpiece, best quality, absurdres, 1girl, blonde hiar\nNegative prompt: lowres\nSteps: 20, Sampler: Euler a, CFG scale: 7'));
  const r = run(['-m', 'noobai', '-f', 'json', png]);
  expect(JSON.parse(r.out)[0].findings.map((f) => f.message).join('\n')).toContain('blonde hiar → blonde hair');
});

test('a PNG without a prompt is an input error, not a pass', () => {
  const r = run(['-m', 'noobai', path.join(ROOT, 'docs', 'icons', 'icon-192.png')]);
  expect(r.out).toContain('no prompt in this PNG');
  expect(r.code).toBe(2);
});

test('reads a RUVET result: the Positive and Negative blocks', () => {
  const r = run(['-m', 'illustrious', '-f', 'json', path.join(FIX, 'ruvet-result.md')]);
  const msgs = JSON.parse(r.out)[0].findings.map((f) => f.message).join('\n');
  expect(msgs).toContain('Anatomy pseudo-terms do not fix anatomy: perfect hands');
  expect(msgs).toContain('Negative contradicts positive: crowd');
  expect(msgs).not.toContain('Bus Stop');
});

test('several models at once, each with its own rules', () => {
  const r = run(['-m', 'pony,anima', '-f', 'json', '-'], 'masterpiece, best quality, general, 1girl, solo');
  const res = JSON.parse(r.out);
  expect(res.map((x) => x.model)).toEqual(['pony', 'anima']);
  expect(res[0].findings.map((f) => f.message).join('\n')).toContain('Pony expects the score_9');
  expect(res[1].findings.map((f) => f.message).join('\n')).toContain('safety tag is "safe", not "general"');
});

test('--banned uses the house style rules, wildcards included', () => {
  const r = run(['-m', 'flux', '--banned', 'neon, cat *', '-f', 'json', '-'], 'A girl with cat ears under a neon sign, rain on the window behind her, soft light from the left.');
  expect(JSON.parse(r.out)[0].findings.find((f) => f.category === 'house').message).toBe('Your house style bans: neon, cat *');
});

test('--negative replaces the negative; --no-tags skips the tag list', () => {
  const r = run(['-m', 'illustrious', '-n', '1girl', '--no-tags', '-f', 'json', '-'], 'masterpiece, best quality, absurdres, 1girl, longhair');
  const msgs = JSON.parse(r.out)[0].findings.map((f) => f.message).join('\n');
  expect(msgs).toContain('Negative contradicts positive: 1girl');
  expect(msgs).not.toContain('longhair');
});

test('--format github writes one annotation per finding, escaped', () => {
  const r = run(['-m', 'flux', '-f', 'github', '-'], 'The image shows a breathtaking forest at dawn.');
  const lines = r.out.trim().split('\n');
  expect(lines.length).toBeGreaterThanOrEqual(3);
  for (const l of lines) expect(l).toMatch(/^::(error|warning|notice) file=<stdin>,title=RUVET flux%3A \w+::/);
});

test('exit codes and --fail-on', () => {
  const warnOnly = 'The image shows a quiet forest at dawn, mist between the trunks and one deer drinking from the stream in the low light.';
  expect(run(['-m', 'flux', '-'], warnOnly).code).toBe(0);
  expect(run(['-m', 'flux', '--fail-on', 'warn', '-'], warnOnly).code).toBe(1);
  expect(run(['-m', 'flux', '--fail-on', 'never', '-'], 'A girl, (smile:1.2), by a window.').code).toBe(0);
  expect(run(['-m', 'flux', '-'], 'A girl, (smile:1.2), by a window.').code).toBe(1);
});

test('usage errors exit 2 and say why', () => {
  expect(run(['x.txt']).err).toContain('pick at least one model');
  const bad = run(['-m', 'sdxl', 'x.txt']);
  expect(bad.code).toBe(2);
  expect(bad.err).toContain('unknown model "sdxl"');
  expect(run(['-m', 'flux', '--bogus']).code).toBe(2);
  expect(run(['-m', 'flux', '/no/such/file.txt']).out).toContain('file not found');
  expect(run(['-m', 'flux', '-'], '   \n').out).toContain('the positive prompt is empty');
  expect(run(['--models']).out).toContain('anima_aesthetic');
  expect(run(['--help']).out).toContain('Usage: ruvet-lint');
});

test('hostile input stays fast and harmless', () => {
  const t0 = Date.now();
  const r = run(['-m', 'illustrious,flux', '-f', 'json', '-'], `${'(('.repeat(5000)}x:9${'))'.repeat(5000)}, ${'Negative prompt: '.repeat(2000)}\n${'a, '.repeat(20000)}`);
  expect(Date.now() - t0).toBeLessThan(15_000);
  expect([0, 1]).toContain(r.code);
  expect(() => JSON.parse(r.out)).not.toThrow();
});

test('folders are skipped, standard input is read once, wildcards stay fast', () => {
  // A glob such as prompts/** names folders too: they are skipped, not an EISDIR error.
  const dir = path.dirname(tmp('a.txt', 'masterpiece, best quality, absurdres, 1girl, solo'));
  const r = run(['-m', 'illustrious', '--no-tags', '-f', 'json', dir, path.join(dir, 'a.txt')]);
  expect(r.code).toBe(0);
  expect(JSON.parse(r.out).map((x) => x.file)).toEqual([path.join(dir, 'a.txt')]);
  const only = run(['-m', 'illustrious', dir]);
  expect(only.code).toBe(2);
  expect(only.err).toContain('only folders');
  // "-" twice: the same prompt both times.
  const twice = JSON.parse(run(['-m', 'noobai', '--no-tags', '-f', 'json', '-', '-'], 'masterpiece, 1girl').out);
  expect(twice.map((x) => x.count)).toEqual(['2 tags', '2 tags']);
  const t0 = Date.now();
  const w = run(['-m', 'flux', '--banned', '*a*a*a, *xy', '-f', 'json', '-'], 'a'.repeat(3000) + 'b ' + '-a'.repeat(50000));
  expect(Date.now() - t0).toBeLessThan(5000);
  expect(JSON.parse(w.out)[0].findings.map((f) => f.message)).toContain('Your house style bans: *a*a*a');
});

test('the Action keeps regular files only and takes tags: False', () => {
  const yml = fs.readFileSync(path.join(ROOT, 'action.yml'), 'utf8');
  expect(yml).toContain('[ -f "$f" ]');
  expect(yml).toMatch(/tr '\[:upper:\]' '\[:lower:\]'/);
});

test('the app and the command line give the same findings', async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
  await page.goto('/');
  await page.evaluate(() => window.RUVET_TEST.tagsReady());
  const cases = [
    ['illustrious', 'masterpiece, best quality, absurdres, 1girl, solo, longhair, blonde hiar, perfect hands, cowboy shot, full body', 'lowres, solo'],
    ['anima', 'masterpiece, best quality, score_7, general, 1girl, solo, rain. She waits at the stop. The lamp is the only light.', 'worst quality'],
    ['flux', 'The image shows a breathtaking, very beautiful forest. The forest is vibrant, the forest evokes calm, the forest glows.', 'blurry'],
    ['midjourney', 'A lighthouse at dawn, waves on the rocks below.', 'blurry'],
  ];
  for (const [model, pos, neg] of cases) {
    const app = await page.evaluate(([t, p, n]) => window.RUVET_LINT(t, p, n).items.map((i) => [i.lv, i.cat, i.m]), [model, pos, neg]);
    const cli = JSON.parse(run(['-m', model, '-n', neg, '-f', 'json', '-'], pos).out)[0].findings.map((f) => [f.level, f.category, f.message]);
    expect(cli, model).toEqual(app);
  }
});
