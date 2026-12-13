// RUVET. local — talks to a model running on the user's own computer: Ollama's native /api/chat, or any server with an
// OpenAI-compatible /v1/chat/completions (LM Studio, llama.cpp's server, vLLM…). Free; nothing leaves the machine.
// Plain script, no imports: in a browser it sets window.RUVET_LOCAL (backend-api.js imports it for that), in Node it
// is require()d, so the stream parsing is tested without a browser. `fetch` is passed in, so tests can mock it.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RUVET_LOCAL = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_URL = { ollama: 'http://127.0.0.1:11434', openai: 'http://127.0.0.1:1234/v1' };
  const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

  class LocalError extends Error {
    constructor(kind, message, extra = {}) { super(message); this.name = 'LocalError'; this.kind = kind; Object.assign(this, extra); }
  }

  // ---------- where to send it ----------
  // http only for this computer; anything else needs https. No user name or password inside the address.
  function endpoint(cfg = {}) {
    const kind = cfg.localKind === 'openai' ? 'openai' : 'ollama';
    const raw = String(cfg.localUrl || DEFAULT_URL[kind]).trim();
    let u;
    try { u = new URL(raw); } catch { throw new LocalError('url', `"${raw.slice(0, 80)}" is not a server address. Use one like ${DEFAULT_URL[kind]}`); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new LocalError('url', 'The local server address has to start with http:// or https://');
    if (u.username || u.password) throw new LocalError('url', 'Leave the user name and password out of the server address; use the key field instead.');
    if (u.protocol === 'http:' && !LOOPBACK.has(u.hostname)) throw new LocalError('url', 'Plain http is allowed only for this computer (localhost or 127.0.0.1). Use https:// for a server elsewhere.');
    u.search = ''; u.hash = '';
    let base = u.href.replace(/\/+$/, '');
    if (kind === 'ollama') base = base.replace(/\/api(\/chat)?$/, '');
    // LM Studio and llama.cpp serve the OpenAI routes under /v1; a bare host:port gets it added.
    else { base = base.replace(/\/chat\/completions$/, ''); if (u.pathname === '/' || u.pathname === '') base += '/v1'; }
    return { kind, base, url: base + (kind === 'ollama' ? '/api/chat' : '/chat/completions') };
  }

  // ---------- what to send ----------
  // The app's turns: { role, text, image?: { media_type, data } }. Only the text of assistant turns is sent (never the
  // Claude API's own content blocks), and an image only where the turn carries one.
  function messages(kind, system, turns) {
    const out = [{ role: 'system', content: system }];
    for (const t of turns) {
      if (t.role === 'assistant') { out.push({ role: 'assistant', content: String(t.text ?? '') }); continue; }
      const text = String(t.text ?? ''), img = t.image;
      if (!img) out.push({ role: 'user', content: text });
      else if (kind === 'ollama') out.push({ role: 'user', content: text, images: [img.data] });
      else out.push({ role: 'user', content: [{ type: 'text', text }, { type: 'image_url', image_url: { url: `data:${img.media_type};base64,${img.data}` } }] });
    }
    return out;
  }
  function body(cfg, ep, system, turns) {
    const b = { model: String(cfg.localModel ?? '').trim(), messages: messages(ep.kind, system, turns), stream: true };
    if (ep.kind === 'ollama') b.options = { num_ctx: [8192, 16384, 32768].includes(+cfg.localCtx) ? +cfg.localCtx : 16384 };
    return b;
  }

  // ---------- reading the reply ----------
  // Reasoning models (Qwen3, DeepSeek-R1…) write their thinking between <think> tags; it is not part of the answer.
  // A block still open while streaming is cut to the end, and a closing tag with no opening one ends a preamble.
  function stripThink(text) {
    let s = String(text).replace(/<think>[\s\S]*?<\/think>/gi, '');
    const open = s.search(/<think>/i);
    if (open >= 0) s = s.slice(0, open);
    const close = s.search(/<\/think>/i);
    if (close >= 0) s = s.slice(close + '</think>'.length);
    return s.replace(/^\s+/, '');
  }
  // One NDJSON line from Ollama: { message: { content }, done, done_reason, prompt_eval_count, eval_count } or { error }.
  function parseOllama(line) {
    const s = line.trim();
    if (!s) return null;
    let j; try { j = JSON.parse(s); } catch { return null; }
    if (!j || typeof j !== 'object') return null;
    if (j.error) throw new LocalError('server', String(j.error).slice(0, 300));
    const r = { text: typeof j.message?.content === 'string' ? j.message.content : '' };
    if (j.done) {
      r.done = true; r.truncated = j.done_reason === 'length';
      if (Number.isFinite(j.prompt_eval_count) || Number.isFinite(j.eval_count)) r.usage = { in: +j.prompt_eval_count || 0, out: +j.eval_count || 0 };
    }
    return r;
  }
  // One server-sent-events line from an OpenAI-compatible server: `data: {choices:[{delta:{content}, finish_reason}]}` or `data: [DONE]`.
  function parseSSE(line) {
    const m = line.match(/^data:\s?(.*)$/);
    if (!m) return null;
    const s = m[1].trim();
    if (s === '[DONE]') return { text: '', done: true };
    let j; try { j = JSON.parse(s); } catch { return null; }
    if (!j || typeof j !== 'object') return null;
    if (j.error) throw new LocalError('server', String(j.error.message ?? j.error).slice(0, 300));
    const c = Array.isArray(j.choices) ? j.choices[0] : null, r = { text: typeof c?.delta?.content === 'string' ? c.delta.content : '' };
    if (c?.finish_reason) { r.finish = c.finish_reason; r.truncated = c.finish_reason === 'length'; }
    if (j.usage && (Number.isFinite(j.usage.prompt_tokens) || Number.isFinite(j.usage.completion_tokens))) r.usage = { in: +j.usage.prompt_tokens || 0, out: +j.usage.completion_tokens || 0 };
    return r;
  }
  // The body's lines, as they arrive. A line split across two chunks is joined first.
  async function* lines(stream) {
    const reader = stream.getReader(), dec = new TextDecoder();
    let buf = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) { yield buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1); }
      }
      buf += dec.decode();
      if (buf) yield buf.replace(/\r$/, '');
    } finally { reader.releaseLock?.(); }
  }
  // Every line of a reply folded into one result, calling onText with the answer so far (thinking removed).
  async function read(kind, stream, onText = () => {}) {
    const parse = kind === 'ollama' ? parseOllama : parseSSE;
    let raw = '', shown = null, truncated = false, usage = null;
    for await (const line of lines(stream)) {
      const r = parse(line);
      if (!r) continue;
      if (r.text) { raw += r.text; const s = stripThink(raw); if (s !== shown) { shown = s; onText(s); } }
      if (r.truncated) truncated = true;
      if (r.usage) usage = r.usage;
      if (r.done && kind === 'ollama') break;
    }
    return { text: stripThink(raw).trim(), truncated, refused: false, usage };
  }

  // ---------- the request ----------
  function create({ fetch: doFetch = (...a) => globalThis.fetch(...a) } = {}) {
    async function ask({ cfg, system, turns, onText, signal }) {
      const ep = endpoint(cfg), b = body(cfg, ep, system, turns);
      if (!b.model) throw new LocalError('model', 'Enter the local model\'s name in Settings.');
      const headers = { 'content-type': 'application/json' };
      // The optional key goes only to the server address the user entered.
      if (cfg.localKey) headers.authorization = `Bearer ${String(cfg.localKey).trim()}`;
      let res;
      try {
        res = await doFetch(ep.url, { method: 'POST', headers, body: JSON.stringify(b), signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store' });
      } catch (e) {
        if (e?.name === 'AbortError') throw e;
        throw new LocalError('network', String(e?.message ?? e), { url: ep.base });
      }
      if (!res.ok) {
        let detail = '';
        try { const t = await res.text(); try { const j = JSON.parse(t); detail = String(j?.error?.message ?? j?.error ?? j?.message ?? ''); } catch { detail = t; } } catch { /* no body */ }
        throw new LocalError('http', detail.slice(0, 300), { status: res.status, url: ep.base, model: b.model, server: ep.kind });
      }
      if (!res.body) throw new LocalError('server', 'The local server sent no reply body.');
      try { return await read(ep.kind, res.body, onText); }
      catch (e) {
        if (e?.name === 'AbortError' || e instanceof LocalError) throw e;
        throw new LocalError('network', String(e?.message ?? e), { url: ep.base, midway: true });
      }
    }
    return { ask, describeError, owns: (e) => e instanceof LocalError };
  }

  function describeError(e) {
    if (e?.name === 'AbortError') return null;
    if (!(e instanceof LocalError)) return e?.message || 'Unknown error';
    if (e.kind === 'network') return e.midway ? `The connection to the local server at ${e.url} broke off. Try again.`
      : `Couldn't reach the local server at ${e.url}. Is it running? For Ollama in a browser, allow this page's address with OLLAMA_ORIGINS (see README).`;
    if (e.kind === 'http') {
      if (e.status === 404) return e.server === 'ollama'
        ? `Model "${e.model}" was not found on the local server. Pull it first: ollama pull ${e.model}`
        : `Not found (404) at ${e.url}: check the model name and the server address (LM Studio's ends in /v1).${e.message ? ` ${e.message}` : ''}`;
      if (e.status === 401 || e.status === 403) return `The local server refused the request (${e.status}). Check the key in Settings, or the server's allowed origins.`;
      return `Local server error (${e.status})${e.message ? `: ${e.message}` : ''}`;
    }
    return e.message;
  }

  return { create, endpoint, messages, body, stripThink, parseOllama, parseSSE, lines, read, describeError, LocalError, DEFAULT_URL };
});
