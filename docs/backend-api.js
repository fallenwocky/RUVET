// Backend for the web app. Three ways to write prompts, picked in Settings:
//   anthropic — the Claude API from the browser with the user's own key (paid, best quality);
//   local     — a model on the user's own computer: Ollama, or an OpenAI-compatible server such as LM Studio (free);
//   offline   — no model at all: fixed rules in offline.js (free, basic).
// The Anthropic SDK is loaded only when Claude is used, so the free modes never download it.
import './local.js';
import * as DEMO from './demo.js';

const LOCAL = window.RUVET_LOCAL.create({ fetch: (...a) => fetch(...a) });
let OFFLINE = null;
const offline = () => (OFFLINE ??= window.RUVET_OFFLINE.create({ loadData }));
let Anthropic = null, sdkAsk = null;
const sdk = () => (sdkAsk ??= import('./vendor/anthropic.js').then((m) => (Anthropic = m.default), (e) => { sdkAsk = null; throw e; }));

// Models that accept the server-side refusal fallback.
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2']);
const prompts = new Map();

// List prices in US dollars per million tokens: [input, output, cache read]. A cache write costs 1.25 × input.
// Used only for the rough estimate shown before a run; the API's own usage figures stay the record.
// Checked on 2026-12-13. Haiku 5.5's cache-read price is taken as 0.1 × input, as for the other models.
const PRICES = {
  'claude-opus-5-5': [4, 20, 0.2], 'claude-sonnet-5-5': [2, 10, 0.1],
  'claude-haiku-5-5': [0.1, 0.5, 0.01], 'claude-fable-5-2': [8, 40, 0.2],
};

// The recorded demo (demo.js): before a key is entered, the example idea plays back recorded replies, with no Claude
// call. It lasts for the browser tab; opening the app with ?demo starts it too, so a link can go straight to it.
const DEMO_FLAG = 'ruvet.demo';
const demoOn = () => { try { return sessionStorage.getItem(DEMO_FLAG) === '1'; } catch { return false; } };
try { if (new URLSearchParams(location.search).has('demo')) sessionStorage.setItem(DEMO_FLAG, '1'); } catch { /* storage blocked: no demo */ }
class DemoStop extends Error {}
const DEMO_ONLY = 'The demo only plays the recorded example. Enter your Anthropic API key in Settings to use your own ideas.';
const wait = (ms, signal) => new Promise((res, rej) => {
  if (signal?.aborted) return rej(new DemoStop());
  const t = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); rej(new DemoStop()); }, { once: true });
});
async function demoAsk({ system, turns, onText, signal }) {
  const user = turns.at(-1)?.text ?? '';
  // Only the first compile and its critic pass: a follow-up, a render review or any other idea needs Claude.
  if (turns.length !== 1 || !user.includes(DEMO.IDEA)) throw new Error(DEMO_ONLY);
  let text;
  if (system.includes('SAPPHIRE CRITIC')) text = DEMO.criticReply((user.match(/^Target model: (\S+)/) || [])[1]);
  else if (system.startsWith('# SAPPHIRE VISION ARCHITECT')) text = DEMO.compileReply((user.match(/^model: (\S+)/m) || [])[1]);
  else throw new Error(DEMO_ONLY);
  // Streamed in pieces, as a real reply would be, so the stepper and the streaming text show.
  const step = Math.ceil(text.length / 14);
  for (let i = step; i < text.length + step; i += step) { await wait(70, signal); onText(text.slice(0, i)); }
  return { text, raw: text, truncated: false, refused: false, usage: null };
}

// A first visit with no saved key starts offline, so the app works at once; a saved key (or ?demo) means Claude.
const savedKey = (() => { try { return !!JSON.parse(localStorage.getItem('ruvet.settings'))?.apiKey; } catch { return false; } })();
const PROVIDERS = ['anthropic', 'local', 'offline'];
const provider = (cfg) => (PROVIDERS.includes(cfg.provider) ? cfg.provider : 'offline');
const isLocal = (v) => v.provider === 'local';

async function askClaude({ cfg, system, turns, onText, signal, quick }) {
  if (!cfg.apiKey) return demoAsk({ system, turns, onText, signal });
  try { await sdk(); } catch { throw new Error('Could not load the Claude client. Check your internet connection and reload.'); }
  const client = new Anthropic({ apiKey: cfg.apiKey, dangerouslyAllowBrowser: true });
  const messages = turns.map((t) => {
    if (t.role === 'assistant') return { role: 'assistant', content: t.raw ?? t.text };
    const content = [];
    if (t.image) content.push({ type: 'image', source: { type: 'base64', media_type: t.image.media_type, data: t.image.data } });
    content.push({ type: 'text', text: t.text });
    return { role: 'user', content };
  });
  const params = {
    model: cfg.model,
    max_tokens: quick ? 8000 : 32000,
    thinking: { type: 'adaptive' },
    output_config: { effort: quick ? 'low' : cfg.effort },
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages,
  };
  const stream = FALLBACK_MODELS.has(cfg.model)
    ? client.beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
    : client.messages.stream(params);
  const abort = () => stream.abort();
  if (signal?.aborted) abort(); else signal?.addEventListener('abort', abort, { once: true });
  stream.on('text', (_delta, snapshot) => onText(snapshot));
  try {
    const msg = await stream.finalMessage();
    return {
      text: msg.content.filter((b) => b.type === 'text').map((b) => b.text).join(''),
      raw: msg.content,
      truncated: msg.stop_reason === 'max_tokens',
      refused: msg.stop_reason === 'refusal',
      usage: msg.usage ? { in: (msg.usage.input_tokens ?? 0) + (msg.usage.cache_read_input_tokens ?? 0) + (msg.usage.cache_creation_input_tokens ?? 0), out: msg.usage.output_tokens ?? 0 } : null,
    };
  } finally { signal?.removeEventListener('abort', abort); }
}

async function loadData(name) {
  const r = await fetch(`data/${name}.txt`);
  if (!r.ok) throw new Error(`Could not load the data file: ${name}`);
  return r.text();
}

window.RUVET_START({
  about: (v) => ({
    anthropic: 'Web app — calls the Claude API with your own Anthropic API key. Usage is billed to that key.',
    local: 'Web app — uses a model running on your own computer (Ollama, LM Studio…). Free; nothing leaves the machine. Smaller models follow the format less well than Claude.',
    offline: 'Web app — offline rules, no model: free and instant, but basic. It knows Danbooru\'s tags and each model\'s fixed parts; it does not invent staging, light or a story.',
  })[provider(v)],
  fields: [
    { id: 'provider', label: 'Writes the prompts', type: 'select', def: savedKey || demoOn() ? 'anthropic' : 'offline', options: [
      ['anthropic', 'Claude API (your key, paid)'], ['local', 'Local model (Ollama, LM Studio, free)'], ['offline', 'Offline, no model (free, basic)']],
    cards: {
      anthropic: ['Claude API', 'Best quality, with your own API key', 'Paid'],
      local: ['Local model', 'Runs on your computer: Ollama, LM Studio', 'Free'],
      offline: ['Offline', 'Rules only, no model; instant', 'Free, basic'],
    } },
    { id: 'apiKey', when: ['anthropic'], label: 'Anthropic API key', type: 'password', placeholder: 'sk-ant-…', hint: 'Stored only on this device and sent only to api.anthropic.com. Get a key at console.anthropic.com' },
    { id: 'model', when: ['anthropic'], label: 'Claude model', type: 'select', def: 'claude-opus-5-5', options: [
      ['claude-opus-5-5', 'Claude Opus 5.5 (recommended)'], ['claude-sonnet-5-5', 'Claude Sonnet 5.5 (fast, cheaper)'],
      ['claude-haiku-5-5', 'Claude Haiku 5.5 (cheapest)'], ['claude-fable-5-2', 'Claude Fable 5.2 (most capable)']] },
    { id: 'effort', when: ['anthropic'], label: 'Thinking effort', type: 'select', def: 'medium', options: [['low', 'low'], ['medium', 'medium'], ['high', 'high']] },
    { id: 'localKind', when: ['local'], label: 'Local server', type: 'select', def: 'ollama', options: [['ollama', 'Ollama'], ['openai', 'OpenAI-compatible server (LM Studio, llama.cpp…)']] },
    { id: 'localModel', when: ['local'], label: 'Model name', type: 'text', placeholder: 'qwen3:14b', hint: 'Required. The name as `ollama list` (or LM Studio\'s server tab) shows it, e.g. qwen3:14b.' },
    { id: 'localUrl', when: ['local'], label: 'Server address', type: 'text', placeholder: (v) => window.RUVET_LOCAL.DEFAULT_URL[v.localKind === 'openai' ? 'openai' : 'ollama'],
      hint: 'Empty means the default shown. Only this computer (localhost, 127.0.0.1) can be reached from the web app. Ollama needs this page allowed in OLLAMA_ORIGINS; LM Studio needs CORS on (see README).' },
    { id: 'localKey', when: ['local'], label: 'Server key (optional)', type: 'password', placeholder: 'only if your server asks for one', hint: 'Sent only to the server address above.' },
    { id: 'localCtx', when: (v) => isLocal(v) && v.localKind !== 'openai', label: 'Context size', type: 'select', def: '16384', options: [['8192', '8192 tokens'], ['16384', '16384 tokens (recommended)'], ['32768', '32768 tokens (more memory)']],
      hint: 'RUVET\'s instructions are long and Ollama\'s default context is small, so the start would be cut off. Sent to Ollama as num_ctx.' },
    { id: 'build', when: ['anthropic', 'local'], label: 'Prompt build', type: 'select', def: 'auto', options: [['auto', 'Match the target model (fewer tokens)'], ['universal', 'UNIVERSAL (all packs)']] },
  ],
  name: (cfg) => ({ anthropic: 'Claude', local: cfg.localModel || 'the local model', offline: 'offline' })[provider(cfg)],
  init: (cfg) => ({ images: provider(cfg) !== 'offline' }),
  noImages: (cfg) => (provider(cfg) === 'offline' ? 'Images need a model: pick Claude or a local vision model in Settings. Prompts embedded in PNGs are still read.' : null),
  costNote: (cfg) => ({
    anthropic: 'Calls are billed to your Anthropic API key at the selected model\'s rates; the token totals below are what the API reported.',
    local: 'Calls run on your own computer and cost nothing; the token totals below are what the local server reported.',
    offline: 'Offline rules: no model, no cost and no tokens. The numbers measure the rules, not a model.',
  })[provider(cfg)],
  async saveFile(name, text) {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  },
  // Prices for the selected model, or null when the app should show no estimate (a free provider, no key yet, unknown model).
  price(cfg) {
    const p = provider(cfg) === 'anthropic' && cfg.apiKey ? PRICES[cfg.model] : null;
    if (!p) return null;
    const label = (this.fields.find((f) => f.id === 'model')?.options.find(([v]) => v === cfg.model)?.[1] ?? cfg.model).replace(/\s*\(.*\)$/, '');
    return { label, in: p[0], out: p[1], cacheRead: p[2], cacheWrite: p[0] * 1.25 };
  },
  // The cheapest possible check of a key: the Models API looks up the selected model. It uses no tokens, so it costs nothing.
  canTestKey: (v) => provider(v) === 'anthropic',
  async testKey(cfg) {
    if (!cfg.apiKey) throw new Error('Enter your Anthropic API key first.');
    // The SDK loads only when Claude is used, so the free modes never download it; load it here too.
    try { await sdk(); } catch { throw new Error('Could not load the Claude client. Check your internet connection and reload.'); }
    const client = new Anthropic({ apiKey: cfg.apiKey, dangerouslyAllowBrowser: true, maxRetries: 0 });
    const m = await client.models.retrieve(cfg.model);
    return { label: typeof m?.display_name === 'string' && m.display_name.trim() ? m.display_name.trim().slice(0, 60) : cfg.model };
  },
  needs(cfg) {
    const p = provider(cfg);
    if (p === 'anthropic') return cfg.apiKey || demoOn() ? null : 'Enter your Anthropic API key in Settings to use Claude';
    if (p === 'local') return cfg.localModel ? null : 'Enter the name of your local model in Settings';
    return null;
  },
  needsField: (cfg) => ({ anthropic: 'apiKey', local: 'localModel' })[provider(cfg)] ?? null,
  demo: {
    idea: DEMO.IDEA, targets: DEMO.TARGETS,
    // The demo is Claude's recorded replies, so starting it switches to Claude for this browser.
    start(cfg) { try { sessionStorage.setItem(DEMO_FLAG, '1'); } catch { return false; } cfg.provider = 'anthropic'; return true; },
    active: (cfg) => provider(cfg) === 'anthropic' && !cfg.apiKey && demoOn(),
    offer: (cfg) => !cfg.apiKey && !demoOn(),
  },
  async loadPart(name) {
    if (!prompts.has(name)) {
      const r = await fetch(`prompts/sapphire/${name}.txt`);
      if (!r.ok) throw new Error(`Could not load the prompt file: ${name}`);
      prompts.set(name, await r.text());
    }
    return prompts.get(name);
  },
  loadData,
  ask(req) {
    const p = provider(req.cfg);
    if (p === 'local') return LOCAL.ask(req);
    if (p === 'offline') return offline().ask(req);
    return askClaude(req);
  },
  // null means the user cancelled; anything else is a message to show.
  describeError(e) {
    if (e instanceof DemoStop || e?.name === 'AbortError') return null;
    if (LOCAL.owns(e)) return LOCAL.describeError(e);
    if (e instanceof window.RUVET_OFFLINE.NeedsModel) return e.message;
    if (Anthropic) {
      if (e instanceof Anthropic.APIUserAbortError) return null;
      if (e instanceof Anthropic.AuthenticationError) return 'Invalid API key. Check it in Settings.';
      if (e instanceof Anthropic.PermissionDeniedError) return 'This key has no access to the selected model. Try another model in Settings.';
      if (e instanceof Anthropic.NotFoundError) return 'Model not found. Pick another model in Settings.';
      if (e instanceof Anthropic.RateLimitError) return 'Rate limit reached. Wait a moment and try again.';
      if (e instanceof Anthropic.APIConnectionError) return 'Could not connect. Check your internet connection.';
      if (e instanceof Anthropic.APIError) return `API error${e.status ? ` (${e.status})` : ''}: ${e.message}`;
    }
    return e?.message || 'Unknown error';
  },
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
