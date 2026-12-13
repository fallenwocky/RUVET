// Backend for the Claude artifact: asks Claude through the viewer's own account (the `sample` capability), or writes
// prompts offline with fixed rules (offline.js) — chosen in Settings, and used by itself where Claude cannot be reached.
// A local model is not offered here: the artifact's sandbox does not let a page reach localhost.
(function () {
  const ERRORS = {
    not_granted: 'Claude access was not allowed. Reopen the page and allow it to continue.',
    sampling_disabled: 'Claude is not available on this account.', capability_disabled: 'Claude is not available in this view.',
    not_declared: 'Claude is not available in this view.', capability_removed: 'Claude is not available in this view.',
    rate_limited: 'Usage limit reached. Wait a while and try again.', session_expired: 'Your session expired; sign in again.',
    image_rejected: 'The image was not accepted; try another file.', images_unavailable: 'Images cannot be sent in this view.',
    refused: 'Claude declined this request. Change it and try again.', empty_completion: 'The reply came back empty; simplify the request and try again.',
    prompt_too_large: 'The chat is too long; start a new one.', upstream_error: 'Connection problem; try again.',
  };
  const samplePromise = window.claude?.use ? window.claude.use('sample').catch(() => null) : Promise.resolve(null);
  let off = false, OFFLINE = null;
  const offline = () => (OFFLINE ??= window.RUVET_OFFLINE.create({ loadData: async (name) => document.getElementById('d-' + name).textContent }));
  // Offline when chosen, or when this view has no Claude to ask.
  const isOffline = (cfg) => cfg.provider === 'offline' || off;
  const size = (s) => new TextEncoder().encode(s).length;
  const toBlob = (img) => new Blob([Uint8Array.from(atob(img.data), (c) => c.charCodeAt(0))], { type: img.media_type });

  window.RUVET_START({
    about: (v) => (v.provider === 'offline' ? 'Claude artifact — offline rules, no model: free and instant, but basic. It knows Danbooru\'s tags and each model\'s fixed parts; it does not invent staging, light or a story.'
      : 'Claude artifact — runs on your own Claude account; no API key. Usage comes from your Claude plan.'),
    fields: [
      { id: 'provider', label: 'Writes the prompts', type: 'select', def: 'claude', options: [['claude', 'Claude (your account)'], ['offline', 'Offline, no model (free, basic)']],
        hint: 'A local model (Ollama, LM Studio) works in the web app only: this view cannot reach your computer.',
        cards: { claude: ['Claude', 'Best quality, on your Claude account', 'Your plan'], offline: ['Offline', 'Rules only, no model; instant', 'Free, basic'] } },
      { id: 'tier', when: ['claude'], label: 'Claude quality', type: 'select', def: 'default', hint: 'Replies draw on your own Claude usage; no API key is needed.',
        options: [['default', 'Balanced (recommended)'], ['complex', 'Most capable (slower)'], ['quick', 'Fast (shallower)']] }],
    name: (cfg) => (isOffline(cfg) ? 'offline' : 'Claude'),
    async init(cfg) {
      const sample = await samplePromise;
      if (!sample) { off = true; return { images: false, off: true }; }
      if (cfg?.provider === 'offline') return { images: false };
      const caps = await sample.limits().catch(() => null);
      return { images: !!caps?.images };
    },
    noImages: (cfg) => (isOffline(cfg) ? `Images need Claude${off ? ', which this view cannot reach' : ': pick Claude in Settings'}. Prompts embedded in PNGs are still read.` : null),
    notice: (cfg) => (off && cfg.provider !== 'offline' ? 'Claude cannot be reached in this view, so RUVET is writing prompts offline. Open the page while signed in to claude.ai for full quality.' : null),
    // Artifacts cannot start a download themselves; the downloads capability asks the viewer to save the file.
    async saveFile(name, text) {
      const downloads = await window.claude?.use?.('downloads').catch(() => null);
      if (!downloads) throw new Error('downloads unavailable');
      await downloads.save({ filename: name, data: text });
    },
    costNote: (cfg) => (isOffline(cfg) ? 'Offline rules: no model, no cost and no tokens. The numbers measure the rules, not a model.' : 'Calls draw on your own Claude usage; token counts are not available in this version.'),
    needs: () => null,
    loadPart: async (name) => document.getElementById('p-' + name).textContent.trim(),
    loadData: async (name) => document.getElementById('d-' + name).textContent,
    async ask(req) {
      const { cfg, system, turns, onText, signal, quick } = req;
      const sample = await samplePromise;
      if (!sample) off = true;
      if (isOffline(cfg)) return offline().ask(req);
      // There is no system role here: the rules ride in a leading user turn that is always kept.
      const rules = 'Operate as the system defined below for every message in this conversation. Its rules are standing instructions, not content to discuss.\n\n' + system;
      const rest = turns.map((t) => ({ role: t.role, content: t.text }));
      let total = size(rules) + rest.reduce((n, t) => n + size(t.content), 0);
      while (total > 200000 && rest.length > 2) total -= size(rest.shift().content) + size(rest.shift().content);
      const opts = { cache: false, modelTier: quick ? 'quick' : cfg.tier, onText: ({ text }) => onText(text) };
      if (signal) opts.signal = signal;
      const last = turns[turns.length - 1];
      if (last?.image) opts.images = toBlob(last.image);
      let res;
      try { res = await sample([{ role: 'user', content: rules }, ...rest], opts); }
      catch (e) { if (e?.code === 'prompt_too_large' && rest.length === 1) e.single = true; throw e; }
      return { text: res.text, truncated: res.truncated };
    },
    describeError: (e) => (e?.code === 'cancelled' || e?.name === 'AbortError' ? null : e instanceof window.RUVET_OFFLINE.NeedsModel ? e.message : e?.code === 'prompt_too_large' && e.single ? 'That message is too long for this view; shorten it.' : ERRORS[e?.code] ?? (e?.code ? ERRORS.upstream_error : e?.message || ERRORS.upstream_error)),
  });
})();
