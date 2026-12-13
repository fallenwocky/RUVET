// RUVET. lint — the deterministic prompt checks, shared by the app (docs/app.js), the artifact and the
// command-line linter (bin/ruvet-lint.js). Plain script, no imports: in a browser it sets window.RUVET_LINTER,
// in Node it is require()d. It reads nothing outside its arguments, so the same prompt gets the same findings everywhere.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RUVET_LINTER = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TARGETS = [
    { id: 'tsubaki3', label: 'Tsubaki.3', build: 'TSUBAKI', pack: 'DESCRIPTION' },
    { id: 'flux', label: 'Flux', build: 'TSUBAKI', pack: 'DESCRIPTION' },
    { id: 'qwen-image', label: 'Qwen-Image', build: 'TSUBAKI', pack: 'DESCRIPTION' },
    { id: 'gpt-image', label: 'GPT-image', build: 'TSUBAKI', pack: 'DESCRIPTION' },
    { id: 'midjourney', label: 'Midjourney', build: 'TSUBAKI', pack: 'DESCRIPTION' },
    { id: 'illustrious', label: 'Illustrious', build: 'TAG', pack: 'TAG' },
    { id: 'noobai', label: 'NoobAI', build: 'TAG', pack: 'TAG' },
    { id: 'pony', label: 'Pony V6', build: 'TAG', pack: 'TAG' },
    { id: 'anima', label: 'Anima', build: 'ANIMA', pack: 'HYBRID' },
    { id: 'anima_aesthetic', label: 'Anima Aesthetic', build: 'ANIMA', pack: 'HYBRID' },
  ];
  const targetInfo = (id) => TARGETS.find((t) => t.id === id) ?? TARGETS[0];
  // Words that turn a negative into a note to the user instead of terms the model can take.
  const NEG_NOTES = ['platform default', 'platform defaults', 'pre-filled', 'prefilled', 'default negative', 'if present', 'if needed', 'keep', 'delete', 'remove', 'replace', 'append', 'add'];

  // ---------- Danbooru tag list ----------
  // docs/data/danbooru-tags.txt (built by tools/build_tags.py): one tag per line, most used first, then its aliases after |.
  function parseTags(text) {
    const known = new Set(), alias = new Map();
    for (const line of text.split('\n')) {
      if (!line || line[0] === '#') continue;
      const [tag, ...al] = line.split('|');
      known.add(tag);
      for (const a of al) if (!alias.has(a)) alias.set(a, tag);
    }
    return { known, alias, near: null };
  }
  // A tag one edit away (a letter missing, extra, wrong, or two swapped), found with a delete-one index; the most used tag wins.
  function nearTag(T, w) {
    // Short words and changes to the first letter give real words, not typos (light → night, angle → bangle).
    if (w.length < 6) return null;
    if (!T.near) {
      T.near = new Map();
      for (const t of T.known) if (t.length >= 5) for (let i = 0; i < t.length; i++) { const k = t.slice(0, i) + t.slice(i + 1); if (!T.near.has(k)) T.near.set(k, t); }
    }
    const ok = (t) => t && t !== w && t[0] === w[0] && t.split(' ').length === w.split(' ').length;
    // A letter too many first (smilling → smiling, which Danbooru files as smile), then the other one-edit slips.
    for (let i = 0; i < w.length; i++) {
      const d = w.slice(0, i) + w.slice(i + 1);
      if (T.known.has(d) && ok(d)) return d;
      if (ok(T.alias.get(d))) return T.alias.get(d);
    }
    if (ok(T.near.get(w))) return T.near.get(w);
    for (let i = 0; i < w.length; i++) { const n = T.near.get(w.slice(0, i) + w.slice(i + 1)); if (ok(n)) return n; }
    return null;
  }
  const TAG_SKIP = /^(masterpiece|(best|amazing|great|good|normal|high|low|worst|bad) quality|(very )?aesthetic|(very )?displeasing|newest|recent|mid|early|old|year \d{4}|safe|general|sensitive|nsfw|explicit|questionable|break|and|addcomm|addbase|addrow|addcol|(score|source|rating)( \w+)+|very awa|worst aesthetic|absurdres|highres|lowres)$/;
  // Aliases that prompts use on purpose and models know well.
  const ALIAS_OK = new Set(['text', 'hires']);
  // Prompt keywords (BREAK, AND and Regional Prompter's), written in capitals on purpose: neither tags nor findings.
  const CONTROL = new Set(['BREAK', 'AND', 'ADDCOMM', 'ADDBASE', 'ADDROW', 'ADDCOL']);
  // Kaomoji tags keep their underscore: Danbooru and the models know them as o_o, not "o o".
  const KAOMOJI = new Set(['o_o', '^_^', 'x_x', '3_3', '0_0', '>_<', 'u_u', '@_@', '=_=', '+_+', '._.', 't_t']);
  const KAOMOJI_SPACED = new Map([...KAOMOJI].map((k) => [k.replace(/_/g, ' '), k]));
  // LoRA and embedding calls, prompt editing [a:b:5] and wildcards {a|b}: syntax, not tag names.
  const SYNTAX = /[<>[\]{}|]/;
  // A single tag longer than this is not a tag: the regular-expression checks skip it, so pasted junk cannot make them slow.
  const LONG = 200;
  // Trailing closing brackets, cut with a loop: a pattern such as /\)+$/ takes quadratic time on a long run of them.
  const stripClose = (s) => { let k = s.length; while (k > 0 && s[k - 1] === ')') k--; return s.slice(0, k); };
  const stripOpen = (s) => { let k = 0; while (k < s.length && s[k] === '(') k++; return s.slice(k); };
  // One tag as the checks compare it: lowercase, without its brackets and its weight.
  const normTag = (t) => stripClose(stripOpen(t.toLowerCase())).replace(/:(\d*\.)?\d+$/, '').trim();
  function tagFindings(T, tags, negTags, skip) {
    const alias = new Set(), near = new Set(), maybe = new Set(), unknown = new Set();
    const check = (list, neg) => {
      for (const raw of list.slice(0, 80)) {
        if (raw.length > LONG) continue;
        let t = raw.toLowerCase().replace(/\\([()])/g, '$1').replace(/_/g, ' ').replace(/^\(+/, '').replace(/:\d+(\.\d+)?\)*$/, '').trim();
        if (!t.includes('(')) t = stripClose(t).trim();
        // o_o written with its underscore is the Danbooru tag; written "o o" it is an alias of it.
        if (KAOMOJI_SPACED.has(t) && raw.includes('_')) t = KAOMOJI_SPACED.get(t);
        if (!t || t.length > 60 || /[<>:[\]{}|]/.test(t) || TAG_SKIP.test(t) || skip.has(t) || t.split(' ').length > 5 || T.known.has(t)) continue;
        const a = T.alias.get(t);
        if (a && !ALIAS_OK.has(t)) { alias.add(`${t} → ${a}`); continue; }
        const n = a ? null : nearTag(T, t);
        // A slip inside a phrase (blonde hiar) is almost surely a typo; one word away from another word (feeling, feeding) may not be.
        if (n) (t.includes(' ') ? near : maybe).add(`${t} → ${n}`);
        else if (!neg && !a) unknown.add(t);
      }
    };
    check(tags, false); check(negTags, true);
    const out = [], list = (set, n) => [...set].slice(0, n).join(', ');
    if (alias.size) out.push(['warn', `Danbooru aliases — the model learned the main tag: ${list(alias, 5)}`]);
    if (near.size) out.push(['warn', `Possible misspellings: ${list(near, 5)}`]);
    if (maybe.size) out.push(['info', `Check the spelling: ${list(maybe, 5)}`]);
    if (unknown.size) out.push(['info', `Not in the Danbooru tag list (fine for names, artists and series; otherwise the model may not know it): ${list(unknown, 6)}`]);
    return out;
  }

  // The house style's Banned field (Memory tab) as a list: comma-separated, at most four words each; "*" stands for any
  // letters inside one word, so "cat *" catches cat ears and cat tail. Prose that the style helper wrote simply never matches.
  function bannedList(text) {
    return String(text ?? '').toLowerCase().split(/[,;\n]/).map((x) => x.replace(/_/g, ' ').trim().replace(/\s+/g, ' ').replace(/\*+/g, '*'))
      .filter((x) => x.split(' ').length <= 4 && x.replace(/[^a-z0-9]/g, '').length >= 2).slice(0, 30);
  }
  // A term with a "*" is matched by stepping once through the text with the set of places in the term still possible
  // (no backtracking): as a regular expression, "*a*a*a" against a long word took seconds.
  const isAlnum = (c) => (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9');
  function wildHit(term, flat) {
    const m = term.length, n = flat.length;
    // Every fixed piece has to be there, in order; most terms stop here.
    let at = 0;
    for (const piece of term.split('*')) { if (!piece) continue; const k = flat.indexOf(piece, at); if (k < 0) return false; at = k + piece.length; }
    const enter = (set, j) => { while (j < m && term[j] === '*') set.add(j++); set.add(j); };
    let cur = new Set();
    for (let i = 0; i <= n; i++) {
      if (i === 0 || !isAlnum(flat[i - 1])) enter(cur, 0);
      if (cur.has(m) && (i === n || !isAlnum(flat[i]))) return true;
      if (i === n || !cur.size) continue;
      const c = flat[i], next = new Set();
      for (const j of cur) {
        if (j === m) continue;
        if (term[j] === '*') { if (isAlnum(c) || c === '-') enter(next, j); } else if (term[j] === c) enter(next, j + 1);
      }
      cur = next;
    }
    return false;
  }
  function bannedHits(text, low) {
    const flat = low.replace(/_/g, ' ');
    return bannedList(text).filter((b) => (b.includes('*') ? wildHit(b, flat)
      : new RegExp('(^|[^a-z0-9])' + b.replace(/[.+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9]|$)').test(flat)));
  }

  // ---------- reading a pasted prompt or a PNG ----------
  function splitPasted(text) {
    // Line by line, each label anchored at the start of its line: linear time whatever is pasted.
    const part = { pos: [], neg: [] }; let cur = 'pos', started = false;
    for (let line of text.split('\n')) {
      const m = line.match(/^\s{0,40}(positive(?: prompt)?|prompt(?: \d{1,3})?|negative(?: prompt)?|settings)\s{0,10}:\s?/i), k = m?.[1].toLowerCase() ?? '';
      // A1111 / Forge infotext ends with a settings line ("Steps: 28, Sampler: …"): not part of either prompt.
      if (k === 'settings' || /^\s{0,40}Steps: \d{1,4}, [A-Za-z][\w ]{0,40}: /.test(line)) break;
      if (k.startsWith('neg') && cur === 'pos') { cur = 'neg'; line = line.slice(m[0].length); }
      else if (k && !k.startsWith('neg') && !started) line = line.slice(m[0].length);
      if (line.trim()) started = true;
      part[cur].push(line);
    }
    return { pos: part.pos.join('\n').trim(), neg: part.neg.join('\n').trim() };
  }
  // The prompt that A1111 / Forge (`parameters`) or ComfyUI (`prompt`) wrote into a PNG, as text that splitPasted reads; null if none.
  function promptFromPng(bytes) {
    const buf = bytes, dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), dec = new TextDecoder(), text = {};
    for (let p = 8; p + 12 <= buf.length;) {
      const len = dv.getUint32(p), type = dec.decode(buf.subarray(p + 4, p + 8)), data = buf.subarray(p + 8, p + 8 + len);
      if (type === 'tEXt' || type === 'iTXt') {
        const z = data.indexOf(0), key = dec.decode(data.subarray(0, z));
        if (type === 'tEXt') text[key] = new TextDecoder('latin1').decode(data.subarray(z + 1));
        else if (data[z + 1] === 0) { let q = z + 3; q = data.indexOf(0, q) + 1; q = data.indexOf(0, q) + 1; text[key] = dec.decode(data.subarray(q)); }
      }
      if (type === 'IEND') break;
      p += 12 + len;
    }
    if (text.parameters) {
      // Plain string search, not one regex over the whole chunk: a crafted file made that regex run for minutes.
      const t = text.parameters.slice(0, 200000); let body = t, settings = '';
      const last = t.lastIndexOf('\n');
      if (last >= 0 && t.startsWith('Steps: ', last + 1)) { settings = t.slice(last + 1).trim(); body = t.slice(0, last); }
      const n = body.indexOf('\nNegative prompt: '), pos = (n >= 0 ? body.slice(0, n) : body).trim(), neg = n >= 0 ? body.slice(n + 18).trim() : '';
      return `positive: ${pos}${neg ? `\nnegative: ${neg}` : ''}${settings ? `\nsettings: ${settings}` : ''}`;
    }
    if (text.prompt) {
      try {
        const texts = Object.values(JSON.parse(text.prompt)).filter((n) => /CLIPTextEncode/.test(n.class_type ?? '') && typeof n.inputs?.text === 'string' && n.inputs.text.trim()).map((n) => n.inputs.text.trim());
        if (texts.length) return texts.map((t, i) => `prompt ${i + 1}: ${t}`).join('\n').slice(0, 200000);
      } catch { /* not a ComfyUI graph */ }
    }
    return null;
  }

  // ---------- lint: deterministic checks against the target pack's syntax ----------
  // opts: meta { loras, cast } from the request, tags (parseTags of the tag list; without it there are no tag findings),
  // banned (the house style's Banned text). Returns { items: [{ lv: error|warn|info, m, cat }], count }.
  function lint(target, pos, neg, opts = {}) {
    const meta = opts.meta, TAGS = opts.tags ?? null;
    neg = neg ?? '';
    const pack = targetInfo(target).pack, L = [], low = pos.toLowerCase();
    const add = (lv, m, cat = 'dialect') => L.push({ lv, m, cat });
    for (const l of meta?.loras ?? []) {
      const dit = pack !== 'TAG';
      if (l.base === 'sdxl' && dit) add('error', `LoRA "${l.name}" is an SDXL LoRA; it does not run on ${targetInfo(target).label}`);
      else if (l.base === 'dit' && !dit) add('error', `LoRA "${l.name}" is a DiT LoRA; it does not run on ${targetInfo(target).label}`);
      else if (l.trigger && !low.includes(l.trigger.toLowerCase())) add('warn', `LoRA trigger missing from the prompt: ${l.trigger}`);
      if (l.type === 'style' && +l.weight > 1) add('warn', `Style LoRA "${l.name}" above 1.0 tends to break anatomy`);
    }
    const has = (w) => new RegExp('(^|[^a-z0-9])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9]|$)').test(low);
    const found = (list) => list.filter(has);
    const banned = bannedHits(opts.banned, low);
    if (banned.length) add('warn', `Your house style bans: ${banned.join(', ')}`, 'house');
    const weights = [...pos.matchAll(/\(([^()]+):(\d*\.?\d+)\)/g)];
    const pseudo = found(['perfect anatomy', 'perfect hands', 'correct anatomy', 'detailed hands', 'five fingers', 'anatomically correct']);
    if (pseudo.length) add('error', `Anatomy pseudo-terms do not fix anatomy: ${pseudo.join(', ')}`);
    const filler = found(['ultra detailed', 'ultra-detailed', 'highly detailed', '8k', '4k', 'stunning', 'intricate', 'ornate']);
    if (filler.length) add('warn', `Quality filler: ${filler.join(', ')}`, 'bloat');
    const cliche = found(['bokeh', 'sparkles', 'light particles', 'falling petals', 'lens flare', 'god rays', 'glowing eyes', 'rim light']);
    if (cliche.length) add('info', `Check these effects have a named source: ${cliche.join(', ')}`, 'bloat');
    // The negative is pasted into the model's field as it is, so a note to the user ("keep the platform default",
    // "delete nsfw if present") is not a term: the model reads every word of it. Every pack, every model.
    // A plus only as a word between words ("default + extra fingers"): Danbooru has +_+ and 6+girls.
    const nlow = neg.toLowerCase(), negHas = (w) => new RegExp('(^|[^a-z0-9])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9]|$)').test(nlow);
    if (neg.trim() && !/^none\b/i.test(neg.trim())) {
      const notes = NEG_NOTES.filter(negHas).concat(/[A-Za-z0-9)]( +\+ *| *\+ +)[A-Za-z(]/.test(neg) ? ['+'] : [], /["\u201c\u201d]/.test(neg) ? ['quotation marks'] : []);
      if (notes.length) add('error', `The negative holds instructions, not terms to paste: ${notes.join(', ')} — leave only the terms, comma-separated`);
    }
    let count;
    if (pack === 'DESCRIPTION') {
      const words = pos.split(/\s+/).filter(Boolean).length; count = `${words} words`;
      if (words > 150) add('warn', `${words} words — the pack's budget is 60–150`);
      if (words < 40) add('info', `${words} words — short for a description model`);
      if (weights.length) add('error', 'Weight syntax (tag:1.2) does nothing on a description model');
      const tagq = found(['masterpiece', 'best quality', 'absurdres']).concat(/score_\d/.test(low) ? ['score tags'] : []);
      if (tagq.length) add('error', `Tag-model quality strings in a description prompt: ${tagq.join(', ')}`);
      const commas = (pos.match(/,/g) || []).length, sentences = (pos.match(/[.!?](\s|$)/g) || []).length;
      if (words > 20 && commas > words * 0.2 && sentences < 3) add('warn', 'Reads like a tag pile — description models want connected sentences');
      const narr = found(['the image shows', 'this image', 'the scene shows', 'the scene depicts', 'in this scene', 'the artwork', 'the composition features', 'captures the', 'evokes', 'adding to the', 'atmosphere of', 'sense of']);
      if (narr.length) add('warn', `Narrates instead of describing: ${narr.join(', ')}`, 'bloat');
      const empty = found(['ethereal', 'mesmerizing', 'captivating', 'breathtaking', 'whimsical', 'dreamlike', 'majestic', 'vibrant', 'exquisite', 'gorgeous', 'beautiful', 'masterfully', 'incredibly', 'extremely', 'very', 'perfect']);
      if (empty.length) add('warn', `Words with nothing to draw: ${empty.join(', ')}`, 'bloat');
      const STOP = new Set(['about', 'above', 'across', 'against', 'along', 'around', 'behind', 'below', 'beside', 'between', 'while', 'where', 'which', 'their', 'there', 'these', 'those', 'three', 'through', 'toward', 'towards', 'under', 'light', 'frame', 'slightly', 'almost', 'with', 'from', 'that', 'this', 'into', 'over', 'only', 'left', 'right', 'hand', 'hands']);
      const freq = Object.create(null);
      for (const w of low.match(/[a-z]{4,}/g) ?? []) if (!STOP.has(w)) freq[w] = (freq[w] ?? 0) + 1;
      const rep = Object.entries(freq).filter(([, n]) => n >= 4).map(([w, n]) => `${w} ×${n}`);
      if (rep.length) add('warn', `Repeated words: ${rep.join(', ')}`, 'bloat');
      if (target === 'midjourney' && !/--ar\s+\d+:\d+/.test(pos)) add('info', 'Midjourney: the aspect ratio belongs in the prompt as --ar W:H');
      const realNeg = neg.trim() && !/^none\b/i.test(neg.trim());
      if (target === 'midjourney' && realNeg) add('warn', 'Midjourney has no negative field: negatives go into the prompt as --no a, b');
      if ((target === 'flux' || target === 'gpt-image') && realNeg) add('info', `${targetInfo(target).label} usually has no working negative prompt: phrase avoidance in the positive`);
      if (target !== 'midjourney' && /(^|\s)--(ar|no|stylize|chaos|v)\b/.test(pos)) add('error', 'Midjourney parameters in a prompt for another model');
    } else {
      let tagPart = pos, sentences = 0;
      if (pack === 'HYBRID') {
        const cut = pos.search(/\.\s+[A-Z]/);
        // Tags run up to the first full stop that is followed by a capital; everything after it is the sentences.
        if (cut > 0) { tagPart = pos.slice(0, cut); sentences = (pos.slice(cut + 1).match(/[.!?](\s|$)/g) || []).length; }
      }
      const tags = tagPart.split(',').map((t) => t.trim()).filter(Boolean);
      count = `${tags.length} tags` + (sentences ? ` + ${sentences} sentences` : '');
      const [lo, hi, cap, negCap] = pack === 'TAG' ? [25, 40, 55, 25] : [20, 35, 45, 20];
      if (tags.length > cap) add('error', `${tags.length} tags — over the cap of ${cap}`);
      else if (tags.length > hi) add('warn', `${tags.length} tags — the budget is ${lo}–${hi}`);
      else if (tags.length < lo - 8) add('info', `${tags.length} tags — thin for this pack (${lo}–${hi})`);
      if (sentences > 3) add('warn', `${sentences} sentences — the hybrid pack allows 3`);
      if (pack === 'TAG') {
        if (weights.some((w) => +w[2] > 1.4)) add('error', 'A weight above 1.4');
        if (weights.length > 4) add('warn', `${weights.length} weighted tags — the limit is 4`);
        const upper = tags.filter((t) => /[A-Z]/.test(t) && !CONTROL.has(t) && !SYNTAX.test(t));
        if (upper.length) add('warn', `Uppercase in tags: ${upper.slice(0, 3).join(', ')}`);
      } else if (weights.length > 2) add('warn', `${weights.length} weighted tags — the hybrid pack allows 2`);
      if (target === 'anima_aesthetic' && /score_\d/.test(low + ' ' + neg.toLowerCase())) add('error', 'Anima Aesthetic takes no score tags anywhere');
      if (target === 'pony' && !/score_9/.test(low)) add('warn', 'Pony expects the score_9, score_8_up, score_7_up base');
      const negTags = neg.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
      if (negTags.length > negCap) add('warn', `${negTags.length} negative tags — the cap is ${negCap}`);
      // Both sides compared the same way: ((solo)) in the positive and solo in the negative contradict.
      const norm = tags.map(normTag), word = (t) => t && !CONTROL.has(t.toUpperCase());
      const posSet = new Set(norm.filter(word));
      const clash = negTags.filter((t) => word(normTag(t)) && posSet.has(normTag(t)));
      if (clash.length) add('error', `Negative contradicts positive: ${clash.join(', ')}`);
      const dup = [...new Set(norm.filter((t, i) => word(t) && norm.indexOf(t) !== i))];
      if (dup.length) add('warn', `Repeated tags: ${dup.join(', ')}`, 'bloat');
      const ONE = { framing: ['portrait', 'upper body', 'cowboy shot', 'full body', 'wide shot'], angle: ['from side', 'from behind', 'from above', 'from below', 'straight-on'],
        gaze: ['looking at viewer', 'looking away', 'looking down', 'looking up', 'looking back', 'looking to the side', 'looking afar'],
        palette: ['blue theme', 'red theme', 'orange theme', 'green theme', 'purple theme', 'yellow theme', 'monochrome', 'greyscale', 'sepia'] };
      for (const [field, set] of Object.entries(ONE)) { const hit = set.filter((t) => norm.includes(t)); if (hit.length > 1) add('warn', `More than one ${field} tag: ${hit.join(', ')}`, 'bloat'); }
      if (norm.includes('closed eyes') && norm.some((t) => t.startsWith('looking '))) add('error', 'Closed eyes take no gaze tag');
      if (norm.includes('day') && norm.includes('night')) add('error', 'Day and night in the same prompt');
      const QUAL = ['masterpiece', 'best quality', 'absurdres', 'high quality', 'highres', 'very aesthetic', 'amazing quality', 'great quality', 'newest', 'ultra detailed', 'extremely detailed', 'detailed'];
      const q = norm.filter((t) => QUAL.includes(t));
      if (q.length > 3) add('warn', `Quality pile: ${q.join(', ')}`, 'bloat');
      const under = norm.filter((t) => t.includes('_') && !/^(score_|source_|rating_)/.test(t) && !KAOMOJI.has(t) && !SYNTAX.test(t));
      if (under.length) add('warn', `Underscores inside tags (use spaces): ${under.slice(0, 4).join(', ')}`);
      const paren = tags.filter((t) => t.length <= LONG && /\w \([^:)]+\)$/.test(t) && !t.includes('\\('));
      if (paren.length) add('warn', `Unescaped parentheses in tag names: ${paren.slice(0, 3).join(', ')}`);
      if ((target === 'anima' || target === 'anima_aesthetic') && norm.includes('general')) add('error', 'Anima\'s safety tag is "safe", not "general"');
      if (target === 'pony' && !norm.some((t) => t.startsWith('rating_'))) add('warn', 'Pony expects a rating_safe / rating_questionable / rating_explicit tag');
      if ((target === 'illustrious' || target === 'noobai') && !low.startsWith('masterpiece, best quality, absurdres')) add('info', 'Expected the base "masterpiece, best quality, absurdres" at the start (unless your model card says otherwise)');
      if (TAGS) {
        // Character names and LoRA triggers are the user's own words, not Danbooru tags.
        const skip = new Set([...(meta?.cast ?? []).map((c) => c.name), ...(meta?.loras ?? []).map((l) => l.trigger)].filter(Boolean).flatMap((x) => String(x).toLowerCase().split(',')).map((x) => x.trim()));
        for (const [lv, m] of tagFindings(TAGS, tags, negTags, skip)) add(lv, m, 'tags');
      }
    }
    return { items: L, count };
  }

  // ---------- fix: the repairs a machine cannot get wrong ----------
  // Tag and hybrid packs only (the tag part of a hybrid; its sentences are left as they are). Each comma-separated tag keeps
  // its own spacing and weight syntax; only the tag's name changes, or the tag goes. Judgement calls (a negative that
  // contradicts the positive, too many tags, two framings) stay findings for the user. Returns { pos, neg, changes: [text] }.
  // ruvet_comfy/lint.py is a line-by-line Python copy of this and lint(); tests/comfyui.spec.js checks they agree.
  const PSEUDO = ['perfect anatomy', 'perfect hands', 'correct anatomy', 'detailed hands', 'five fingers', 'anatomically correct'];
  function fixTags(text, pack, TAGS, isNeg, changes) {
    const kept = [], seen = new Set();
    for (const seg of text.split(',')) {
      const lead = seg.match(/^\s*/)[0], body = seg.slice(lead.length).trimEnd(), trail = seg.slice(lead.length + body.length);
      // LoRA and embedding calls, BREAK, prompt editing [a:b:5], wildcards {a|b} and multi-line tags are left alone.
      // So are control keywords (BREAK, AND, ADDCOMM…) and anything too long to be a tag.
      if (!body || /[<>[\]{}|\n\r]/.test(body) || CONTROL.has(body) || body.length > LONG) { kept.push(seg); continue; }
      const open = body.length - stripOpen(body).length, inner = body.slice(open), closed = stripClose(inner);
      const weight = closed.match(/:\d+(?:\.\d+)?$/)?.[0] ?? '', closing = inner.length - closed.length;
      // Only as many closing brackets as there are opening ones belong to the weight: "name (series)" keeps its own.
      const suf = closing > open ? ')'.repeat(open) : weight + ')'.repeat(closing), pre = body.slice(0, open);
      let core = body.slice(open, body.length - suf.length);
      if (!core.trim()) { kept.push(seg); continue; }
      const before = core;
      if (core.includes('_') && !/^(score|source|rating)_/i.test(core) && /[A-Za-z]/.test(core) && !KAOMOJI.has(core.toLowerCase()) && !(TAGS && TAGS.known.has(core.toLowerCase()))) core = core.replace(/_/g, ' ');
      if (pack === 'TAG' && /[A-Z]/.test(core)) core = core.toLowerCase();
      if (TAGS && !core.includes('\\') && !core.includes('(')) {
        const low = core.toLowerCase();
        if (!TAGS.known.has(low)) {
          const a = TAGS.alias.get(low);
          if (a && !ALIAS_OK.has(low)) core = a;
          else if (!a && low.includes(' ')) { const n = nearTag(TAGS, low); if (n) core = n; }
        }
      }
      if (/\w \([^:)]+\)$/.test(core) && !core.includes('\\(')) core = core.replace(/ \(([^:)]+)\)$/, ' \\($1\\)');
      const key = core.toLowerCase().replace(/\\([()])/g, '$1').trim();
      if (!isNeg && PSEUDO.includes(key)) { changes.push(`removed ${before} (anatomy pseudo-term)`); continue; }
      if (seen.has(key)) { changes.push(`removed ${before} (repeated)`); continue; }
      seen.add(key);
      if (core !== before) changes.push(`${before} → ${core}`);
      kept.push(lead + pre + core + suf + trail);
    }
    // A removed first tag must not leave the prompt starting with its neighbour's space.
    return text.match(/^\s*/)[0] + kept.join(',').replace(/^\s*/, '');
  }
  function fix(target, pos, neg, opts = {}) {
    const pack = targetInfo(target).pack, TAGS = opts.tags ?? null, changes = [];
    neg = neg ?? '';
    if (pack === 'DESCRIPTION') return { pos, neg, changes };
    let tagPart = pos, rest = '';
    if (pack === 'HYBRID') { const cut = pos.search(/\.\s+[A-Z]/); if (cut > 0) { tagPart = pos.slice(0, cut); rest = pos.slice(cut); } }
    const p = fixTags(tagPart, pack, TAGS, false, changes) + rest;
    const negChanges = [], n = fixTags(neg, pack, TAGS, true, negChanges);
    return { pos: p, neg: n, changes: changes.concat(negChanges.map((c) => `negative: ${c}`)) };
  }

  return { TARGETS, targetInfo, splitPasted, promptFromPng, parseTags, nearTag, tagFindings, bannedList, bannedHits, lint, fix };
});
