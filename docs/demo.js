// The recorded demo: what the web app shows before an API key is entered. Each reply below was written in SAPPHIRE's
// own output format for the first example idea, so the real parser, lint and critic step run on it. Nothing here
// calls Claude, and only the example idea gets a reply.
export const IDEA = 'An old repairman fixing a carousel alone in a closed amusement park';
export const TARGETS = ['illustrious', 'flux'];

const TAG_CORE = '1boy, solo, old man, grey hair, stubble, wrinkled skin, green jumpsuit, brown gloves, kneeling, holding wrench, looking down, carousel, amusement park, night, lantern, light rays, from side, cowboy shot, depth of field, orange theme';
const TAG = {
  illustrious: ['masterpiece, best quality, absurdres, general, ', 'lowres, worst quality, low quality, bad anatomy, bad hands, extra digits, text, watermark, signature, crowd'],
  pony: ['score_9, score_8_up, score_7_up, source_anime, rating_safe, ', 'score_4, score_5, score_6, lowres, bad anatomy, bad hands, extra digits, text, watermark, crowd'],
};
TAG.noobai = TAG.illustrious;
const HYB_TAGS = '1boy, solo, old man, grey hair, stubble, green jumpsuit, brown gloves, kneeling, holding wrench, carousel, amusement park, night, lantern, from side, cowboy shot, orange theme';
const HYB_SENT = 'He kneels at the base of a carousel horse, tightening a bolt with the wrench in his right hand while his left hand steadies the pole. A lantern on the platform is the only light, warm on his face and on the chipped paint.';
const HYB = { anima: 'masterpiece, best quality, score_7, safe, ', anima_aesthetic: 'masterpiece, best quality, safe, ' };
const HYB_NEG = 'worst quality, low quality, blurry, bad hands, extra digits, 3d, realistic, crowd, text';
const DESC = 'An old repairman in a faded green jumpsuit kneels beside a carousel horse at night, tightening a bolt with a wrench in his right hand while his left hand steadies the brass pole. The park around him is closed and empty: the other horses stand still under unlit bulbs. A single lantern on the platform throws warm light up across his lined face and the chipped paint of the horse. Framed from mid-thigh up, seen from the side at eye level. Painterly anime illustration, soft edges, muted palette with one warm accent.';
const DESC_NEG = { flux: 'none: avoidance is phrased in the positive', 'gpt-image': 'none: avoidance is phrased in the positive', midjourney: 'none: see --no in the prompt' };

// The final prompt for each model, and the compiler's first draft: on tag and hybrid models the draft carries one
// planted fault (an anatomy pseudo-term) for the critic to catch, so the demo shows a FIX as well as a PASS.
function blocks(model) {
  if (TAG[model]) { const [base, neg] = TAG[model]; return { pos: base + TAG_CORE, neg, fault: true }; }
  if (HYB[model]) return { pos: `${HYB[model]}${HYB_TAGS}. ${HYB_SENT}`, neg: HYB_NEG, fault: true };
  return { pos: model === 'midjourney' ? `${DESC} --ar 2:3 --no crowd, text` : DESC, neg: DESC_NEG[model] ?? 'crowd, extra fingers, text', fault: false };
}
const fence = (head, body) => `#### ${head}\n\`\`\`text\n${body}\n\`\`\``;
const LEDGER = 'L | literal | mid-thigh | side | kneel | held | amusement park | lantern | night-clear | amber | painterly | absence | none';

export function compileReply(model) {
  const b = blocks(model), pos = b.fault ? b.pos.replace('kneeling, ', 'kneeling, perfect hands, ') : b.pos;
  return `### 🎬 The Last Repair\n**Setup:** ${model} · 2:3 · general · pose lock off\n**Risk:** 4 (low) · both hands given a job: wrench and pole\n**Scan:** cliché none · uncertain none · notes none\n${fence('🟢 Positive', pos)}\n${fence('🔴 Negative', b.neg)}\n**Render:** defaults · check the wrench grip\n**Ledger:** ${LEDGER}`;
}
export function criticReply(model) {
  const b = blocks(model);
  if (!b.fault) return '**Verdict:** PASS\n**Findings:** none. Every element of the request is in the prompt: the repairman, the repair, the carousel, the closed park, alone.';
  return `**Verdict:** FIX\n**Findings:**\n1. [HIGH] validity → "perfect hands" → remove: it names no hand state and does not fix anatomy; the hands already hold the wrench and the pole\n${fence('🟢 Positive', b.pos)}\n${fence('🔴 Negative', b.neg)}`;
}
