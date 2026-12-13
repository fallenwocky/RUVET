// RUVET. offline — writes prompts with no model at all: free, instant, and the same every time.
// It reads the idea, finds the words Danbooru knows, and fills in each model family's fixed parts (quality and
// rating tags, the standard negative, framing, light and style sentences). It knows far less than a model: it does
// not invent staging, a light source or a story. The output uses the same report format as SAPPHIRE, so the app's
// lint, critic (here: lint.js's fix), editor, library and A1111 copy work on it unchanged.
// Plain script, no imports: in a browser it sets window.RUVET_OFFLINE, in Node it is require()d.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./lint.js'));
  else root.RUVET_OFFLINE = factory(root.RUVET_LINTER);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (LINTER) {
  'use strict';

  const info = (id) => LINTER.targetInfo(id);
  const RATINGS = ['general', 'sensitive', 'nsfw', 'explicit'];
  const ratingIx = (r) => Math.max(0, RATINGS.indexOf(r));

  // ---------- per model: the fixed parts of a prompt (from the TAG, HYBRID and DESCRIPTION packs) ----------
  const TAG_NEG = 'lowres, worst quality, low quality, bad anatomy, bad hands, extra digits, fewer digits, text, watermark, signature, logo';
  const MODEL = {
    illustrious: { quality: 'masterpiece, best quality, absurdres', rating: RATINGS, neg: TAG_NEG },
    noobai: { quality: 'masterpiece, best quality, absurdres', rating: RATINGS, neg: TAG_NEG },
    pony: { quality: 'score_9, score_8_up, score_7_up, source_anime', rating: ['rating_safe', 'rating_questionable', 'rating_questionable', 'rating_explicit'],
      neg: `${TAG_NEG}, score_6, score_5, score_4, source_pony, source_furry, source_cartoon` },
    anima: { quality: 'masterpiece, best quality, score_7', rating: ['safe', 'sensitive', 'nsfw', 'explicit'],
      neg: 'worst quality, low quality, score_1, score_2, score_3, artist name, blurry, jpeg artifacts, bad hands, extra digits' },
    anima_aesthetic: { quality: 'masterpiece, best quality', rating: ['safe', 'sensitive', 'nsfw', 'explicit'],
      neg: 'worst quality, low quality, artist name, blurry, jpeg artifacts, bad hands, extra digits' },
    // Description models: what goes in the negative field, if the model has one.
    tsubaki3: { neg: 'extra fingers, duplicate, text' },
    'qwen-image': { neg: 'extra fingers, duplicate, blurry' },
    flux: { neg: 'none — avoidance is in the positive' },
    'gpt-image': { neg: 'none — avoidance is in the positive' },
    midjourney: { neg: 'none — see --no in the prompt' },
  };
  const SIZES = { TAG: { portrait: '832×1216', landscape: '1216×832', square: '1024×1024' }, HYBRID: { portrait: '896×1152', landscape: '1152×896', square: '1024×1024' } };
  const RATIO = { portrait: '2:3', landscape: '3:2', square: '1:1' };

  // ---------- reading the idea ----------
  // Words that are Danbooru tags but mean something else in a sentence ("side" is an alias of "from side").
  const STOP = new Set(('a an the and or but of in on at to for from by with without into onto over under near behind before after '
    + 'is are was were be been being has have had do does did not no yes this that these those it its his her their them they he she '
    + 'who whom which what where when why how there here very too so just only still even ever never always again also then than '
    + 'one two three four five six some any all each every other another own same such last first next new old young little big small '
    + 'side top back front left right up down out off away home alone together open closed dark light long short high low tall full '
    + 'idea picture scene image moment break where does break while').split(' '));
  const FEMALE = /\b(girls?|wom[ae]n|lad(?:y|ies)|witch(?:es)?|sisters?|mothers?|grandmothers?|queens?|princess(?:es)?|nuns?|maids?|schoolgirls?|brides?|waitress(?:es)?|actress(?:es)?|daughters?|aunts?|she|her)\b/;
  const MALE = /\b(boys?|m[ae]n|repairm[ae]n|fathers?|grandfathers?|kings?|princes?|monks?|priests?|gentlem[ae]n|salarym[ae]n|brothers?|sons?|uncles?|wizards?|butlers?|he|his|him)\b/;
  const PERSON = /\b(person|people|figure|knight|soldier|student|teacher|detective|chef|cook|pilot|diver|tailor|keeper|samurai|ninja|child|kid|traveller|traveler|guard|doctor|nurse|farmer|painter|musician|dancer|thief|hunter|mage|sorcer\w*|elf|android|robot girl|idol|clerk|driver|sailor|fisher\w*|baker|vendor|librarian|astronaut|courier|monk)s?\b/;
  const NUM = { two: 2, three: 3, four: 4, five: 5, six: 6, couple: 2, pair: 2, twins: 2 };
  const PLURAL_FEMALE = /\b(girls|women|ladies|witches|sisters|maids|nuns|schoolgirls|twins)\b/;
  const PLURAL_MALE = /\b(boys|men|brothers|monks|knights|soldiers)\b/;
  const CROWD = /\b(crowd|crowded|people|audience|everyone)\b/;
  const PUBLIC = /\b(street|station|train|bus|market|school|classroom|park|cafe|café|shop|store|city|platform|square|festival|mall|library)\b/;
  const SCENERY = /\b(landscape|scenery|city ?scape|skyline|ruins|forest|mountains?|ocean|sea|lake|valley|field|sky|island|desert|garden|harbou?r|village|castle|tower|lighthouse|bridge)\b/;
  const FULL = /\b(dancing|running|jumping|fighting|walking|kneeling|lying|falling|flying|skating|swimming|climbing|crouching|squatting)\b/;
  const TIME = [
    [/\b(night|midnight|moonlit|starry|after dark)\b/, 'night', 'Soft light from one nearby source picks the subject out of the surrounding dark.'],
    [/\b(sunset|dusk|evening|twilight|golden hour)\b/, 'sunset', 'Low warm sunlight comes from one side and throws long shadows.'],
    [/\b(dawn|sunrise|early morning)\b/, 'dawn', 'Pale early light from a low sun on one side, cool shadows.'],
    [/\b(noon|midday|afternoon|morning|day|daytime|sunny)\b/, 'day', 'Soft natural daylight from one side, gentle shadows.'],
  ];
  const WEATHER = [
    [/\b(rain|raining|rainy|downpour|storm)\b/, 'rain', 'Rain streaks the air and every surface is wet and reflective.'],
    [/\b(snow|snowing|snowy|blizzard)\b/, 'snow', 'Snow falls softly and settles on shoulders and ledges.'],
    [/\b(fog|foggy|mist|misty|haze)\b/, 'fog', 'Fog softens everything beyond the subject.'],
  ];
  // A medium named in the idea, as tags for tag models and as evidence for description models.
  const MEDIA = [
    [/\bwater ?colou?r/, 'watercolor \\(medium\\), traditional media', 'Watercolour: soft bleeding washes, visible paper grain, white paper in the highlights.'],
    [/\boil paint/, 'oil painting \\(medium\\), traditional media', 'Oil painting: visible brush strokes and thick broken colour.'],
    [/\b(sketch|pencil)/, 'sketch, greyscale', 'Pencil sketch: loose graphite lines on white paper, no colour.'],
    [/\b(ink|sumi-?e)\b/, 'ink \\(medium\\), monochrome', 'Ink drawing: confident brush lines and solid black fills.'],
    [/\bpixel ?art/, 'pixel art', 'Pixel art: a small grid of hard square pixels and a limited palette.'],
    [/\b(90s|1990s|retro|vintage anime)\b/, 'retro artstyle, 1990s \\(style\\)', '1990s anime cel look: hard-edged shadows, few flat tones, light film grain.'],
    [/\b(photo|photograph|realistic|photorealistic)\b/, 'realistic, photorealistic', 'Photographic look: natural skin texture and real lens depth of field.'],
  ];
  const DEFAULT_STYLE = 'Anime illustration: clean even linework, two or three flat tones per surface, hard-edged shadows.';

  // Everyday words for actions and things Danbooru files under another name.
  const SYN = { fixing: 'repairing', fixes: 'repairing', mending: 'repairing', asleep: 'sleeping', napping: 'sleeping', weeping: 'crying', tears: 'crying',
    smiling: 'smile', grinning: 'grin', laughing: 'laughing', sad: 'sad', angry: 'angry', tired: 'tired', scared: 'scared', moon: 'moon', stars: 'starry sky' };
  const INDOORS = /\b(library|classroom|room|kitchen|bedroom|office|cafe|café|shop|store|church|hall|bathroom|inside|interior|indoors|apartment|studio|laundromat|bakery|attic|basement|corridor|hallway)\b/;
  const OUTDOORS = /\b(street|park|garden|field|forest|beach|sea|ocean|sky|rooftop|roof|bridge|mountains?|city|outside|outdoors|gate|pier|harbou?r|alley|road|village|desert|lake|river|bus stop|platform)\b/;
  const words = (s) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' -]+/g, ' ').split(/\s+/).filter(Boolean);
  const singular = (w) => (w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.endsWith('ses') || w.endsWith('xes') ? w.slice(0, -2) : w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
  const escTag = (t) => t.replace(/ \(([^)]+)\)$/, ' \\($1\\)');
  const TAG_HIDE = /^(1girl|1boy|[2-6]girls|[2-6]boys|solo|multiple girls|multiple boys|scenery|no humans|night|sunset|dawn|day|rain|snow|fog|indoors|outdoors|old man|old woman)$/;

  // Danbooru tags named in the idea: the longest phrases first, each word used once. Single words must be tags in
  // their own right (an alias such as side → from side reads the sentence wrongly); phrases may be aliases.
  function tagsFrom(idea, T) {
    if (!T) return [];
    const w = words(idea), used = new Array(w.length).fill(false), found = [];
    const add = (t) => { if (!found.includes(t) && !TAG_HIDE.test(t)) found.push(t); };
    for (let n = 3; n >= 1; n--) {
      for (let i = 0; i + n <= w.length; i++) {
        if (used.slice(i, i + n).some(Boolean)) continue;
        const span = w.slice(i, i + n);
        if (n === 1 && (STOP.has(span[0]) || span[0].length < 3)) continue;
        if (n > 1 && (STOP.has(span[0]) || STOP.has(span[n - 1]))) continue;
        if (n === 1 && SYN[span[0]] && T.known.has(SYN[span[0]])) { used[i] = true; add(SYN[span[0]]); continue; }
        const phrase = span.join(' '), sing = [...span.slice(0, -1), singular(span[n - 1])].join(' ');
        let tag = null;
        for (const p of [phrase, sing]) {
          if (T.known.has(p)) { tag = p; break; }
          const a = T.alias.get(p);
          // A single word may follow an alias only when it is the plural of its own tag (books → book).
          if (a && (n > 1 || a === sing)) { tag = a; break; }
        }
        if (!tag) continue;
        for (let k = i; k < i + n; k++) used[k] = true;
        add(tag);
      }
    }
    return found.slice(0, 18);
  }

  function readIdea(idea) {
    const low = idea.toLowerCase();
    const count = Object.entries(NUM).find(([k]) => new RegExp(`\\b${k}\\b`).test(low))?.[1] ?? 1;
    const fem = FEMALE.test(low), male = MALE.test(low), person = fem || male || PERSON.test(low);
    const many = CROWD.test(low) || count > 1 || PLURAL_FEMALE.test(low) || PLURAL_MALE.test(low) || (fem && male);
    const subject = [];
    if (fem) subject.push(count > 1 && PLURAL_FEMALE.test(low) ? `${count}girls` : '1girl');
    if (male) subject.push(count > 1 && PLURAL_MALE.test(low) ? `${count}boys` : '1boy');
    if (person && !many) subject.push('solo');
    // Age is part of the subject tag on Danbooru: old man, old woman.
    if (/\b(old|elderly|aged)\b/.test(low) && !many) { if (male) subject.push('old man'); else if (fem) subject.push('old woman'); }
    if (!/underwater|space/.test(low)) { if (INDOORS.test(low)) subject.push('indoors'); else if (OUTDOORS.test(low) || SCENERY.test(low)) subject.push('outdoors'); }
    if (!person) subject.push('no humans', 'scenery');
    const time = TIME.find(([re]) => re.test(low));
    const weather = WEATHER.find(([re]) => re.test(low));
    const medium = MEDIA.find(([re]) => re.test(low));
    return { low, person, many, solo: person && !many, subject, time, weather, medium, full: FULL.test(low), scenery: SCENERY.test(low) && !person, publicPlace: PUBLIC.test(low) };
  }
  function orient(r, aspect) {
    if (aspect) return aspect;
    if (!r.person || r.scenery) return 'landscape';
    return r.many ? 'landscape' : 'portrait';
  }

  // ---------- framing for the variants: each one a structurally different reading ----------
  const FRAMES = [
    { name: 'literal', tags: 'cowboy shot, from side', person: 'Framed from mid-thigh up, seen from the side at eye level.', scene: 'A wide view at eye level, the subject in the lower third.' },
    { name: 'environment', tags: 'wide shot', person: 'A wide shot: the whole figure is small in the frame and the place around it tells the story.', scene: 'A wide establishing view that shows how far the place reaches.' },
    { name: 'detail', tags: 'upper body, from above', person: 'Framed from the chest up, seen from slightly above.', scene: 'A close view of one telling detail of the place, the rest soft behind it.' },
    { name: 'scale shift', tags: 'full body, from below', person: 'Seen from a low angle, full body, the figure tall against the background.', scene: 'Seen from a low angle so the place towers over the viewer.' },
    { name: 'after', tags: 'full body, from behind', person: 'Seen from behind, full body, looking into the scene.', scene: 'Seen from the edge of the place, looking in.' },
    { name: 'stillness in motion', tags: 'upper body, dutch angle', person: 'Framed from the waist up with a slight dutch angle.', scene: 'A tilted view that makes the still place feel uneasy.' },
  ];
  const frameFor = (r, i) => {
    if (i > 0) return FRAMES[i % FRAMES.length];
    // The first reading: full body when the idea's action needs the legs, a wide view for groups and places.
    if (!r.person || r.many) return { ...FRAMES[0], tags: 'wide shot', person: 'A medium-wide shot at eye level so every figure fits with room around them.' };
    if (r.full) return { ...FRAMES[0], tags: 'full body, from side', person: 'Full body, seen from the side at eye level.' };
    return FRAMES[0];
  };

  // ---------- writing the prompt ----------
  const sentence = (s) => { const t = s.trim().replace(/\s+/g, ' ').replace(/[.!?…]*$/, ''); return t ? t[0].toUpperCase() + t.slice(1) + '.' : ''; };
  const uniq = (list) => { const seen = new Set(); return list.filter((t) => { const k = t.toLowerCase().replace(/\\/g, ''); if (!t || seen.has(k)) return false; seen.add(k); return true; }); };
  const splitList = (s) => String(s ?? '').split(',').map((x) => x.trim()).filter(Boolean);

  function castTags(cast) {
    const out = [];
    for (const c of cast ?? []) {
      if (c.name) out.push(escTag(c.series ? `${c.name.toLowerCase()} (${c.series.toLowerCase()})` : c.name.toLowerCase()));
      out.push(...splitList(c.identity).map((t) => t.toLowerCase()), ...splitList(c.outfit).map((t) => t.toLowerCase()));
    }
    return out;
  }
  const castSentence = (cast) => (cast ?? []).map((c) => sentence([c.name, c.identity && `with ${c.identity}`, c.outfit && `wearing ${c.outfit}`].filter(Boolean).join(' '))).join(' ');
  const loraTriggers = (loras) => (loras ?? []).flatMap((l) => splitList(l.trigger));

  function negativeFor(target, r, pos, rating) {
    const m = MODEL[target];
    if (info(target).pack === 'DESCRIPTION') {
      if (/^none/.test(m.neg)) return m.neg;
      return uniq([...splitList(m.neg), ...(ratingIx(rating) > 0 ? ['child', 'aged down'] : [])]).join(', ');
    }
    const layers = [...splitList(m.neg)];
    if (!r.medium || !/realistic/.test(r.medium[1])) layers.push('3d', 'realistic');
    if (r.full || !r.person) layers.push('bad proportions');
    if (r.solo) layers.push('multiple views');
    if (r.solo && r.publicPlace) layers.push('crowd');
    if (ratingIx(rating) > 0) layers.push('child', 'loli', 'shota', 'aged down');
    // RESOLVE: never negate something the positive asks for.
    const have = new Set(splitList(pos).map((t) => t.toLowerCase().replace(/\\/g, '')));
    return uniq(layers).filter((t) => !have.has(t)).slice(0, 25).join(', ');
  }

  function positiveFor(target, idea, r, opts, frame) {
    const t = info(target), m = MODEL[target], rating = opts.rating ?? 'general';
    const tags = () => uniq([m.quality, m.rating[ratingIx(rating)], ...r.subject, ...castTags(opts.cast), ...loraTriggers(opts.loras),
      ...(opts.found ?? []).map(escTag), r.time?.[1], r.weather?.[1], frame.tags, r.medium?.[1]]
      .flatMap((x) => splitList(x))).join(', ');
    const lines = [sentence(idea), castSentence(opts.cast), r.person ? frame.person : frame.scene, r.time?.[2] ?? 'Soft light from one side, gentle shadows.',
      r.weather?.[2], r.medium?.[2] ?? DEFAULT_STYLE];
    if (t.pack === 'TAG') {
      // A1111-style LoRA calls go on tag models; their weights are the user's.
      const calls = (opts.loras ?? []).filter((l) => l.name).map((l) => `<lora:${l.name.replace(/[<>:,\s]+/g, '_')}:${+l.weight || 1}>`);
      return [tags(), ...calls].join(', ');
    }
    if (t.pack === 'HYBRID') { const prose = [sentence(idea), r.time?.[2] ?? ''].filter(Boolean).join(' '); return prose ? `${tags()}. ${prose}` : tags(); }
    let text = lines.filter(Boolean).join(' ');
    if (!/\b(sign|text|letter|writing|words|title|logo)\b/.test(r.low) && target !== 'midjourney') text += ' No text.';
    if (target === 'midjourney') text += ` --ar ${RATIO[orient(r, opts.aspect)]} --no text, watermark`;
    return text;
  }

  const fence = (head, body) => `#### ${head}\n\`\`\`text\n${body}\n\`\`\``;
  const titleOf = (idea) => words(idea).filter((w) => !STOP.has(w)).slice(0, 4).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || 'Untitled';
  const NOTE = '**Note:** written offline from fixed rules, with no model. It knows the words Danbooru knows and each model\'s fixed parts; it does not invent staging, a light source or a story. For a richer prompt, pick Claude or a local model in Settings.';

  // One idea → one report in SAPPHIRE's format. opts: target, rating, aspect, mode ('generate' | 'variants'), variants,
  // cast, loras, tags (a parseTags() result, or null to skip tag matching).
  function compile(idea, opts = {}) {
    const target = info(opts.target).id, t = info(target), r = readIdea(idea);
    const found = tagsFrom(idea, opts.tags), rating = RATINGS.includes(opts.rating) ? opts.rating : 'general';
    const aspect = orient(r, opts.aspect), size = (SIZES[t.pack] ?? {})[aspect] ?? RATIO[aspect];
    const n = opts.mode === 'variants' ? Math.min(6, Math.max(2, +opts.variants || 3)) : 1;
    const head = `**Setup:** ${target} · ${size} · ${rating} · offline, no model`;
    const scan = `**Scan:** tags found in the idea: ${found.length ? found.join(', ') : 'none'}`;
    const render = t.pack === 'TAG' ? '**Render:** Steps 28 · Euler a · check hands first' : t.pack === 'HYBRID' ? '**Render:** about 1 MP · CFG 4–5' : '**Render:** platform defaults';
    const block = (i) => {
      const frame = frameFor(r, i), pos = positiveFor(target, idea, r, { ...opts, rating, aspect, found }, frame);
      return `${fence('🟢 Positive', pos)}\n${fence('🔴 Negative', negativeFor(target, r, pos, rating))}`;
    };
    if (n === 1) return `### 🎬 ${titleOf(idea)}\n${head}\n${scan}\n${block(0)}\n${render}\n${NOTE}`;
    const parts = [];
    for (let i = 0; i < n; i++) parts.push(`### Variant ${i + 1} — ${frameFor(r, i).name}\n${block(i)}`);
    return `### 🎬 ${titleOf(idea)} — ${n} readings\n${head}\n${scan}\n${parts.join('\n')}\n${render}\n${NOTE}`;
  }

  // ---------- checking a prompt: lint.js's findings and its safe fix, in the critic's format ----------
  function blocksOf(text) {
    const pos = [], neg = []; let head = '';
    const lines = String(text).split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*#{1,6}\s/.test(lines[i]) || /^\s*\*\*[^*]{0,40}(positive|negative|pozitif|negatif)/i.test(lines[i])) head = lines[i];
      if (!/^\s*```/.test(lines[i])) continue;
      const body = [];
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) body.push(lines[i]);
      if (/negatif|negative/i.test(head)) neg.push(body.join('\n').trim()); else if (/pozitif|positive/i.test(head)) pos.push(body.join('\n').trim());
      head = '';
    }
    return { pos, neg };
  }
  const SEVERITY = { error: 'HIGH', warn: 'MED', info: 'LOW' };
  // Extra negatives for what came out broken on a render (repair mode); description models with no negative skip them.
  const REPAIR = [
    [/hand|finger/, 'bad hands, extra digits, fewer digits'], [/limb|arm|leg/, 'extra arms, extra legs'],
    [/duplicate|twin|clone|two of/, 'multiple views, duplicate'], [/face/, 'bad face, deformed'],
    [/text|letter|writing|gibberish/, 'text, watermark, signature'], [/plastic|3d|cgi/, '3d, realistic, shiny skin'],
  ];
  function check(target, pos, neg, { tags = null, repair = '' } = {}) {
    const t = info(target);
    let extra = [];
    if (repair) for (const [re, add] of REPAIR) if (re.test(repair.toLowerCase())) extra.push(...splitList(add));
    if (t.pack === 'DESCRIPTION' && /^none/i.test(String(neg).trim())) extra = [];
    const f = LINTER.fix(target, pos, neg ?? '', { tags });
    let n = f.neg;
    if (extra.length) n = uniq([...splitList(n), ...extra]).join(', ');
    const L = LINTER.lint(target, f.pos, n, { tags });
    const changes = [...f.changes, ...(n !== f.neg ? [`negative: added ${extra.filter((x) => !splitList(f.neg).includes(x)).join(', ')}`] : [])];
    const findings = [...changes.map((c) => `[MED] fix → ${c}`), ...L.items.map((x) => `[${SEVERITY[x.lv] ?? 'LOW'}] lint → ${x.m}`)];
    const verdict = changes.length ? 'FIX' : 'PASS';
    return { verdict, pos: f.pos, neg: n, findings, count: L.count };
  }

  // ---------- a backend that answers like the model would, so app.js needs no special path ----------
  class NeedsModel extends Error {}
  const NEEDS = 'This step needs a model: discussion, images and render reviews do not work offline. Pick Claude or a local model in Settings.';
  const SPARK = {
    who: ['A lighthouse keeper', 'A girl in a yellow raincoat', 'An old tailor', 'A tired night-shift nurse', 'A boy with a paper kite', 'A retired astronaut', 'A street cat', 'A young witch', 'A delivery courier', 'A librarian'],
    what: ['feeding gulls', 'asleep on a bus', 'repairing a radio', 'reading a letter', 'counting coins', 'painting a wall', 'waiting for a train', 'carrying a stack of books', 'watering plants', 'holding an umbrella'],
    where: ['inside a flooded lamp room', 'in an empty classroom', 'on a quiet pier', 'in a closed bakery', 'on a rooftop greenhouse', 'in a laundromat', 'at a snowy bus stop', 'in an overgrown train station', 'in a lantern-lit alley', 'on a ferry deck'],
    when: ['at dawn', 'at dusk', 'at night', 'on a rainy afternoon', 'in the first snow', 'at noon'],
  };
  function spark(seed = Date.now()) {
    let s = seed >>> 0;
    const rnd = (n) => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return s % n; };
    const out = new Set();
    while (out.size < 5) out.add(`${SPARK.who[rnd(10)]} ${SPARK.what[rnd(10)]} ${SPARK.where[rnd(10)]} ${SPARK.when[rnd(6)]}`);
    return [...out];
  }
  // compose() in app.js writes a header (`model: x`, `mode: y`…), a blank line, then the user's text.
  function readRequest(text) {
    const cut = text.indexOf('\n\n'), headText = cut < 0 ? text : text.slice(0, cut), body = cut < 0 ? '' : text.slice(cut + 2);
    const h = {};
    for (const line of headText.split('\n')) { const m = line.match(/^([a-z]+): (.*)$/); if (m) (h[m[1]] ??= []).push(m[2]); }
    const one = (k) => h[k]?.[0] ?? '';
    const json = (k) => { try { const v = JSON.parse(one(k) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
    return { mode: one('mode') || 'auto', target: one('model'), rating: one('rating'), aspect: one('aspect'), variants: one('variants'),
      cast: json('characters'), loras: json('loras'), image: !!h.image, feedback: h.feedback ?? [], text: body.trim() || (cut < 0 ? '' : '') };
  }
  // A pasted prompt rather than an idea: fenced, labelled, or a comma list with few spaces between commas.
  const looksLikePrompt = (s) => /```|^\s*(negative|positive)\s*(prompt)?\s*:/im.test(s) || (s.split(',').length >= 6 && s.split(',').every((p) => p.trim().split(/\s+/).length <= 5));

  function create({ loadData } = {}) {
    let tagsP = null;
    const tags = () => (tagsP ??= Promise.resolve(loadData?.('danbooru-tags')).then((t) => (t ? LINTER.parseTags(t) : null), () => null));
    const stream = async (text, onText, signal) => {
      // A short reveal, so the steps show; offline it is instant anyway.
      const step = Math.max(40, Math.ceil(text.length / 6));
      for (let i = step; i < text.length + step; i += step) {
        if (signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
        onText(text.slice(0, i)); await new Promise((r) => setTimeout(r, 15));
      }
      return { text, raw: undefined, truncated: false, refused: false, usage: null };
    };
    async function ask({ system, turns, onText = () => {}, signal }) {
      const last = turns.at(-1) ?? { text: '' }, user = String(last.text ?? '');
      if (system.startsWith('You invent picture ideas')) return { text: JSON.stringify(spark()), truncated: false };
      if (system.includes('SAPPHIRE CRITIC')) {
        const target = (user.match(/^Target model: (\S+)/) || [])[1];
        const b = blocksOf(user.slice(user.indexOf('SAPPHIRE output to audit')));
        if (!b.pos[0]) return stream('**Verdict:** PASS\n**Findings:** nothing to check: no prompt block found.', onText, signal);
        const c = check(target, b.pos[0], b.neg[0] ?? '', { tags: await tags() });
        const list = c.findings.length ? c.findings.map((f, i) => `${i + 1}. ${f}`).join('\n') : 'none';
        return stream(`**Verdict:** ${c.verdict}\n**Findings:**\n${list}${c.verdict === 'FIX' ? `\n${fence('🟢 Positive', c.pos)}\n${fence('🔴 Negative', c.neg)}` : ''}`, onText, signal);
      }
      if (!system.startsWith('# SAPPHIRE VISION ARCHITECT')) throw new NeedsModel(NEEDS);
      const req = readRequest(user);
      if (req.image || last.image || req.mode === 'image' || req.mode === 'discuss') throw new NeedsModel(NEEDS);
      if (!req.text) throw new NeedsModel('Type an idea or paste a prompt.');
      const T = await tags();
      if (req.mode === 'audit' || req.mode === 'repair' || (req.mode === 'auto' && looksLikePrompt(req.text))) {
        const p = LINTER.splitPasted(req.text);
        if (!p.pos) throw new NeedsModel('Paste the prompt to check.');
        const c = check(req.target, p.pos, p.neg, { tags: T, repair: req.mode === 'repair' ? req.text : '' });
        const list = c.findings.length ? c.findings.map((f) => `- ${f}`).join('\n') : '- none';
        return stream(`### 🔎 Offline check — ${info(req.target).label}\n**Verdict:** ${c.verdict}\n**Findings:**\n${list}\n${fence('🟢 Positive', c.pos)}\n${fence('🔴 Negative', c.neg || 'none')}\n${NOTE}`, onText, signal);
      }
      return stream(compile(req.text, { ...req, tags: T, mode: req.mode === 'variants' ? 'variants' : 'generate' }), onText, signal);
    }
    const describeError = (e) => (e?.name === 'AbortError' ? null : e?.message || 'Offline compile failed');
    return { ask, describeError, NeedsModel };
  }

  return { compile, check, spark, readIdea, tagsFrom, create, NeedsModel, NEEDS };
});
