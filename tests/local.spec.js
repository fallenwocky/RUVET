// The local-model client (docs/local.js), called directly in Node with a mocked fetch: which address it accepts, what
// it sends to Ollama and to OpenAI-compatible servers, how it reads their streams, and what each failure says.
const { test, expect } = require('@playwright/test');
const L = require('../docs/local.js');

test.skip(({ isMobile }) => isMobile, 'no browser needed: one project is enough');

const streamOf = (chunks) => new ReadableStream({ start(c) { for (const x of chunks) c.enqueue(new TextEncoder().encode(x)); c.close(); } });
const TURNS = [
  { role: 'user', text: 'hi', image: { media_type: 'image/png', data: 'AAA=' } },
  // The Claude API's own content blocks (thinking with its signature) must never reach another server.
  { role: 'assistant', text: 'yo', raw: [{ type: 'thinking', thinking: 'secret plan', signature: 'sig' }] },
  { role: 'user', text: 'again' },
];
const OLLAMA = ['{"message":{"content":"<think>hm"}}\n{"message":{"con', 'tent":"m</think>"}}\n{"message":{"content":"Hello "}}\n',
  '{"message":{"content":"world"},"done":true,"done_reason":"length","prompt_eval_count":900,"eval_count":40}\n'];
const SSE = ['data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n', 'data: {"choices":[{"delta":{"content":"Hi"}}]}\r\n\r\n: keep-alive\n',
  'data: {"choices":[{"delta":{"content":" there"},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":2}}\n\ndata: [DONE]\n\n'];

test('the server address: defaults, paths, and only this computer over plain http', () => {
  expect(L.endpoint({})).toEqual({ kind: 'ollama', base: 'http://127.0.0.1:11434', url: 'http://127.0.0.1:11434/api/chat' });
  expect(L.endpoint({ localKind: 'openai' }).url).toBe('http://127.0.0.1:1234/v1/chat/completions');
  expect(L.endpoint({ localKind: 'openai', localUrl: 'http://localhost:8080' }).url).toBe('http://localhost:8080/v1/chat/completions');
  expect(L.endpoint({ localKind: 'openai', localUrl: 'http://localhost:1234/v1/' }).url).toBe('http://localhost:1234/v1/chat/completions');
  expect(L.endpoint({ localUrl: 'http://localhost:11434/api' }).url).toBe('http://localhost:11434/api/chat');
  expect(L.endpoint({ localUrl: 'http://[::1]:11434' }).url).toBe('http://[::1]:11434/api/chat');
  expect(L.endpoint({ localUrl: 'https://gpu.example.com/ollama' }).url).toBe('https://gpu.example.com/ollama/api/chat');
  for (const bad of ['http://192.168.1.5:11434', 'http://localhost.evil.com', 'ftp://localhost', 'javascript:alert(1)', 'not a url', 'http://user:pw@localhost:1']) {
    expect(() => L.endpoint({ localUrl: bad }), bad).toThrow();
  }
});

test('thinking is removed: closed blocks, one still open while streaming, and a stray closing tag', () => {
  expect(L.stripThink('<think>plan</think>\n\nAnswer')).toBe('Answer');
  expect(L.stripThink('<think>still planning')).toBe('');
  expect(L.stripThink('A <think>x</think>B<think>y')).toBe('A B');
  expect(L.stripThink('reasoning with no opening tag</think>Final')).toBe('Final');
  expect(L.stripThink('No thinking at all')).toBe('No thinking at all');
});

test('messages: the system prompt first, images in each server\'s own form, assistant turns as plain text', () => {
  const o = L.messages('ollama', 'SYS', TURNS), a = L.messages('openai', 'SYS', TURNS);
  expect(o).toEqual([{ role: 'system', content: 'SYS' }, { role: 'user', content: 'hi', images: ['AAA='] }, { role: 'assistant', content: 'yo' }, { role: 'user', content: 'again' }]);
  expect(a[1].content).toEqual([{ type: 'text', text: 'hi' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAA=' } }]);
  expect(a[3]).toEqual({ role: 'user', content: 'again' });
  expect(JSON.stringify([o, a])).not.toContain('secret plan');
});

test('reads Ollama\'s NDJSON: lines split across chunks, thinking dropped, cut-off and token counts', async () => {
  const seen = [];
  const r = await L.read('ollama', streamOf(OLLAMA), (t) => seen.push(t));
  expect(r).toEqual({ text: 'Hello world', truncated: true, refused: false, usage: { in: 900, out: 40 } });
  expect(seen.some((t) => /think|hm/.test(t))).toBe(false);
  expect(seen.at(-1)).toBe('Hello world');
  expect(await L.read('ollama', streamOf(['{"error":"model \\"x\\" not found"}\n'])).catch((e) => e.message)).toContain('not found');
});

test('reads server-sent events: CRLF, comments, [DONE], finish reason and usage', async () => {
  expect(await L.read('openai', streamOf(SSE))).toEqual({ text: 'Hi there', truncated: false, refused: false, usage: { in: 10, out: 2 } });
  const cut = await L.read('openai', streamOf(['data: {"choices":[{"delta":{"content":"Half"},"finish_reason":"length"}]}\n\n', 'data: [DONE]\n\n']));
  expect(cut.truncated).toBe(true);
  // Lines that are not JSON are skipped, not fatal.
  expect((await L.read('openai', streamOf(['data: {broken\n\n', 'data: {"choices":[{"delta":{"content":"ok"}}]}\n\n']))).text).toBe('ok');
});

test('the request: Ollama gets num_ctx, both get the model and stream; no cookies, no redirects, no referrer', async () => {
  let got;
  const ollama = L.create({ fetch: async (url, init) => { got = { url, init, body: JSON.parse(init.body) }; return new Response(streamOf(OLLAMA)); } });
  const r = await ollama.ask({ cfg: { localModel: 'qwen3:14b', localCtx: '32768', localKey: 'k1' }, system: 'S', turns: TURNS });
  expect(r.text).toBe('Hello world');
  expect(got.url).toBe('http://127.0.0.1:11434/api/chat');
  expect(got.body).toEqual({ model: 'qwen3:14b', messages: L.messages('ollama', 'S', TURNS), stream: true, options: { num_ctx: 32768 } });
  expect([got.init.method, got.init.credentials, got.init.redirect, got.init.referrerPolicy]).toEqual(['POST', 'omit', 'error', 'no-referrer']);
  expect(got.init.headers.authorization).toBe('Bearer k1');
  // An unknown context size falls back to the default.
  await ollama.ask({ cfg: { localModel: 'm', localCtx: '999999' }, system: 'S', turns: [] });
  expect(got.body.options).toEqual({ num_ctx: 16384 });

  const openai = L.create({ fetch: async (url, init) => { got = { url, init, body: JSON.parse(init.body) }; return new Response(streamOf(SSE)); } });
  await openai.ask({ cfg: { localKind: 'openai', localModel: 'm' }, system: 'S', turns: [{ role: 'user', text: 'x' }] });
  expect(got.url).toBe('http://127.0.0.1:1234/v1/chat/completions');
  expect(got.body).toEqual({ model: 'm', messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'x' }], stream: true });
  expect(got.init.headers.authorization).toBeUndefined();
});

test('each failure says what to do; a stop is a cancel', async () => {
  const fail = async (fetch, cfg = { localModel: 'm' }) => L.describeError(await L.create({ fetch }).ask({ cfg, system: 'S', turns: [] }).catch((e) => e));
  expect(await fail(async () => { throw new TypeError('Failed to fetch'); })).toBe('Couldn\'t reach the local server at http://127.0.0.1:11434. Is it running? For Ollama in a browser, allow this page\'s address with OLLAMA_ORIGINS (see README).');
  expect(await fail(async () => new Response('{"error":"model \\"m\\" not found, try pulling it first"}', { status: 404 }))).toBe('Model "m" was not found on the local server. Pull it first: ollama pull m');
  expect(await fail(async () => new Response('Not Found', { status: 404 }), { localKind: 'openai', localModel: 'm' })).toContain('LM Studio\'s ends in /v1');
  expect(await fail(async () => new Response('{"error":{"message":"bad key"}}', { status: 401 }))).toContain('Check the key in Settings');
  expect(await fail(async () => new Response('{"error":"out of memory"}', { status: 500 }))).toBe('Local server error (500): out of memory');
  expect(await fail(async () => { throw new Error('unused'); }, {})).toContain('model\'s name');
  expect(await fail(async () => { throw new Error('unused'); }, { localModel: 'm', localUrl: 'http://10.0.0.2:11434' })).toContain('only for this computer');
  expect(await fail(async () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }); })).toBeNull();

  const ctl = new AbortController();
  const slow = L.create({ fetch: async (u, init) => new Response(new ReadableStream({ start(c) {
    c.enqueue(new TextEncoder().encode('{"message":{"content":"a"}}\n'));
    init.signal.addEventListener('abort', () => c.error(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  } })) });
  const e = await slow.ask({ cfg: { localModel: 'm' }, system: 'S', turns: [], signal: ctl.signal, onText: () => ctl.abort() }).catch((x) => x);
  expect(L.describeError(e)).toBeNull();
});
