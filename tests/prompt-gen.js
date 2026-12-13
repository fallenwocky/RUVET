// Generated tag prompts for tests/comfyui.spec.js: real tags, aliases and odd input, mutated the way people type them
// (underscores, uppercase, a letter missing or swapped, weights, brackets, line breaks). Seeded, so a failure can be replayed.
const fs = require('fs');
const path = require('path');
const LINTER = require('../docs/lint.js');

const TAGS = LINTER.parseTags(fs.readFileSync(path.join(__dirname, '..', 'docs', 'data', 'danbooru-tags.txt'), 'utf8'));
// A small seeded generator, so a failing case can be replayed.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const KNOWN = [...TAGS.known].slice(0, 3000), ALIASES = [...TAGS.alias.keys()].slice(0, 1500);
const EXTRA = ['masterpiece', 'best quality', 'absurdres', 'perfect hands', 'detailed hands', 'score_9', 'score_8_up', 'rating_safe', 'source_anime', 'general', 'safe',
  'BREAK', '<lora:Ink_Wash:0.8>', '[cat:dog:5]', '{red|blue} hair', 'hatsune miku (vocaloid)', 'saber \\(fate\\)', '^_^', 'o_o', 'day', 'night', 'closed eyes',
  'looking at viewer', 'looking away', 'full body', 'portrait', 'blue theme', 'monochrome', 'lens flare', 'bokeh', 'neon lights', 'cat ears', '8k', 'ultra detailed',
  'Blue Eyes', 'Hatsune Miku', 'blonde hiar', 'smilling', 'longhair', 'İstanbul', 'ſcore_9', 'blonde hair😀', '😀😀😀😀😀😀', 'ΣΑΣ', 'x y', 'a b', '﻿solo', 'none'];
const SENT = ['She stands by the door.', 'The lamp is the only light!', 'Rain falls on the street?', 'Her left hand rests on the handle.', 'Light comes from the window.'];
function mutate(r, t) {
  const k = r();
  if (k < 0.08) return t.replace(/ /g, '_');
  if (k < 0.13) return t.toUpperCase();
  if (k < 0.2 && t.length > 6) { const i = 1 + Math.floor(r() * (t.length - 2)); return t.slice(0, i) + t.slice(i + 1); }
  if (k < 0.25 && t.length > 6) { const i = 1 + Math.floor(r() * (t.length - 3)); return t.slice(0, i) + t[i + 1] + t[i] + t.slice(i + 2); }
  if (k < 0.32) return `(${t}:${(0.6 + r()).toFixed(r() < 0.5 ? 1 : 2)})`;
  if (k < 0.36) return `((${t}))`;
  if (k < 0.39) return `${t} \n`;
  return t;
}
function prompt(r, pack) {
  const n = Math.floor(r() * 60), seps = [', ', ',', ' , ', ',  ', ',\n'], out = [];
  for (let i = 0; i < n; i++) {
    const pool = r() < 0.6 ? KNOWN : r() < 0.6 ? ALIASES : EXTRA;
    let t = mutate(r, pool[Math.floor(r() * pool.length)]);
    if (r() < 0.06 && out.length) t = out[Math.floor(r() * out.length)];
    out.push(t);
  }
  let p = out.map((t, i) => (i ? seps[Math.floor(r() * seps.length)] : '') + t).join('');
  if (r() < 0.1) p = '  ' + p + ', ';
  if (pack !== 'TAG' && r() < 0.6) p += '. ' + Array.from({ length: 1 + Math.floor(r() * 5) }, () => SENT[Math.floor(r() * SENT.length)]).join(' ');
  if (r() < 0.05) p += ' --ar 2:3';
  return p;
}

module.exports = { TAGS, rng, prompt };
