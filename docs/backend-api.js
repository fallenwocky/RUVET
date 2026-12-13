// Backend for the web app: calls the Claude API from the browser with the user's own key.
import Anthropic from './vendor/anthropic.js';
import * as DEMO from './demo.js';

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

window.RUVET_START({
  about: 'Web app — calls the Claude API with your own Anthropic API key. Usage is billed to that key.',
  fields: [
    { id: 'apiKey', label: 'Anthropic API key', type: 'password', placeholder: 'sk-ant-…', hint: 'Stored only on this device and sent directly to api.anthropic.com. Get a key at console.anthropic.com' },
    { id: 'model', label: 'Claude model', type: 'select', def: 'claude-opus-5-5', options: [
      ['claude-opus-5-5', 'Claude Opus 5.5 (recommended)'], ['claude-sonnet-5-5', 'Claude Sonnet 5.5 (fast, cheaper)'],
      ['claude-haiku-5-5', 'Claude Haiku 5.5 (cheapest)'], ['claude-fable-5-2', 'Claude Fable 5.2 (most capable)']] },
    { id: 'effort', label: 'Thinking effort', type: 'select', def: 'medium', options: [['low', 'low'], ['medium', 'medium'], ['high', 'high']] },
    { id: 'build', label: 'Prompt build', type: 'select', def: 'auto', options: [['auto', 'Match the target model (fewer tokens)'], ['universal', 'UNIVERSAL (all packs)']] },
  ],
  init: () => ({ images: true }),
  costNote: 'Calls are billed to your Anthropic API key at the selected model\'s rates; the token totals below are what the API reported.',
  async saveFile(name, text) {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  },
  // Prices for the selected model, or null when the app should show no estimate (no key yet, unknown model).
  price(cfg) {
    const p = cfg.apiKey ? PRICES[cfg.model] : null;
    if (!p) return null;
    const label = (this.fields.find((f) => f.id === 'model')?.options.find(([v]) => v === cfg.model)?.[1] ?? cfg.model).replace(/\s*\(.*\)$/, '');
    return { label, in: p[0], out: p[1], cacheRead: p[2], cacheWrite: p[0] * 1.25 };
  },
  // The cheapest possible check of a key: the Models API looks up the selected model. It uses no tokens, so it costs nothing.
  async testKey(cfg) {
    if (!cfg.apiKey) throw new Error('Enter your Anthropic API key first.');
    const client = new Anthropic({ apiKey: cfg.apiKey, dangerouslyAllowBrowser: true, maxRetries: 0 });
    const m = await client.models.retrieve(cfg.model);
    return { label: typeof m?.display_name === 'string' && m.display_name.trim() ? m.display_name.trim().slice(0, 60) : cfg.model };
  },
  needs: (cfg) => (cfg.apiKey || demoOn() ? null : 'Enter your Anthropic API key in Settings to start'),
  demo: {
    idea: DEMO.IDEA, targets: DEMO.TARGETS,
    start() { try { sessionStorage.setItem(DEMO_FLAG, '1'); return true; } catch { return false; } },
    active: (cfg) => !cfg.apiKey && demoOn(),
  },
  async loadPart(name) {
    if (!prompts.has(name)) {
      const r = await fetch(`prompts/sapphire/${name}.txt`);
      if (!r.ok) throw new Error(`Could not load the prompt file: ${name}`);
      prompts.set(name, await r.text());
    }
    return prompts.get(name);
  },
  async loadData(name) {
    const r = await fetch(`data/${name}.txt`);
    if (!r.ok) throw new Error(`Could not load the data file: ${name}`);
    return r.text();
  },
  async ask({ cfg, system, turns, onText, signal, quick }) {
    if (!cfg.apiKey) return demoAsk({ system, turns, onText, signal });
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
  },
  // null means the user cancelled; anything else is a message to show.
  describeError(e) {
    if (e instanceof Anthropic.APIUserAbortError || e instanceof DemoStop) return null;
    if (e instanceof Anthropic.AuthenticationError) return 'Invalid API key. Check it in Settings.';
    if (e instanceof Anthropic.PermissionDeniedError) return 'This key has no access to the selected model. Try another model in Settings.';
    if (e instanceof Anthropic.NotFoundError) return 'Model not found. Pick another model in Settings.';
    if (e instanceof Anthropic.RateLimitError) return 'Rate limit reached. Wait a moment and try again.';
    if (e instanceof Anthropic.APIConnectionError) return 'Could not connect. Check your internet connection.';
    if (e instanceof Anthropic.APIError) return `API error${e.status ? ` (${e.status})` : ''}: ${e.message}`;
    return e?.message || 'Unknown error';
  },
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
