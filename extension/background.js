const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const PREFERRED = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];
// Only Gemini 3.x fast models (2.x is retired). 3.5 Flash-Lite first: quickest.
const usable = m => /^gemini-3/.test(m) && /flash/i.test(m) && !/(tts|image|audio|live|embedding|thinking|robotics)/i.test(m);
const rank = m => m === 'gemini-3.5-flash-lite' ? 0 : m === 'gemini-3.5-flash' ? 1 : /^gemini-3\.5.*flash-lite/.test(m) ? 2 : /^gemini-3\.5/.test(m) ? 3 : /flash-lite/.test(m) ? 4 : 5;

// Toolbar icon / Alt+S toggles the floating window
chrome.action.onClicked.addListener(async tab => {
  try { await chrome.tabs.sendMessage(tab.id, { type: 'toggle' }); }
  catch {
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      await chrome.tabs.sendMessage(tab.id, { type: 'toggle' });
    } catch {} // chrome:// pages and the Web Store can't be used
  }
});

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  const reply = p => { p.then(r => respond(r), e => respond({ error: e.message, status: e.status })); return true; };
  if (msg.type === 'checkKey') return reply(findModels(msg.key).then(models => ({ models })));
  if (msg.type === 'capture') return reply(capture(sender.tab, msg.rect, msg.vw).then(b64 => ({ b64 })));
  if (msg.type === 'ask') return reply(ask(msg).then(text => ({ text })));
});

async function findModels(key) {
  const res = await fetch(`${API}?pageSize=200&key=${encodeURIComponent(key)}`);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error?.message || 'HTTP ' + res.status);
  const ok = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace('models/', ''));
  const all = ok.filter(usable).sort((a,b) => rank(a)-rank(b) || a.localeCompare(b));
  if (!all.length) throw new Error('No Gemini 3.5 Flash models on this key.');
  await chrome.storage.local.set({ key, models: all });
  return all;
}

async function capture(tab, rect, vw) {
  const url = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 80 });
  const bmp = await createImageBitmap(await (await fetch(url)).blob());
  const s = bmp.width / vw;
  const r = rect || { x: 0, y: 0, w: vw, h: bmp.height / s };
  const x = Math.round(r.x * s), y = Math.round(r.y * s);
  const w = Math.max(1, Math.min(Math.round(r.w * s), bmp.width - x));
  const h = Math.max(1, Math.min(Math.round(r.h * s), bmp.height - y));
  const k = Math.min(1, 1280 / w); // small image = faster upload and reply
  const c = new OffscreenCanvas(Math.round(w * k), Math.round(h * k));
  c.getContext('2d').drawImage(bmp, x, y, w, h, 0, 0, c.width, c.height);
  const buf = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 })).arrayBuffer());
  let str = '';
  for (let i = 0; i < buf.length; i += 0x8000) str += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(str);
}

// No slow 'thinking' where the model allows turning it off
function fastConfig(m) {
  const g = { temperature: 0.15, maxOutputTokens: 400 };
  if (!/lite/.test(m)) g.thinkingConfig = { thinkingLevel: 'minimal' };
  return g;
}

async function ask({ b64, pageText, mode, note, auto }) {
  const { key, models } = await chrome.storage.local.get(['key', 'models']);
  if (!key) throw new Error('Add your API key first.');
  const deadline = Date.now() + 17000;
  const task = mode === 'general'
    ? 'Read the screenshot and page text. Answer the visible question accurately. Put the answer first and give one short reason. Follow all restrictions; do not invent facts.'
    : 'You are playing Krillion, a rare-answer trivia game. Answer sets are built from dictionaries, encyclopedias and similar sources; the rarer an ACCEPTED answer, the more points, but an unaccepted answer scores 0. ' +
      'Step 1: Read the CURRENT active prompt exactly (e.g. "Name a pasta dish") plus every restriction (starts with a letter, country, era, etc.) from the screenshot and page text. Ignore menus, results, previous answers and loading screens. The page text may start with LIKELY PROMPT ON SCREEN; use it if it looks like the question. ' +
      (auto ? 'Only if there is definitely no question anywhere on screen, reply exactly WAITING_FOR_QUESTION. ' : 'The user pressed the button because a question IS showing: never reply WAITING_FOR_QUESTION, always answer the most likely current prompt. ') +
      'Step 2: Think of many valid answers and pick the most obscure one that is still definitely correct and documented (has its own encyclopedia/dictionary entry, standard spelling). Avoid anything popular or that most people would think of. Avoid answers already shown on screen. ' +
      'Output exactly 3 lines and nothing else: line 1 = your single best rarest answer, lines 2-3 = slightly less obscure but still uncommon backups. Just the answer text in its most standard spelling: no numbering, quotes, explanations or extra words.';
  const parts = [{ text:
    task + (note ? '\nExtra instruction: ' + note : '') +
    (pageText ? '\n\n--- VISIBLE PAGE TEXT ---\n' + pageText : '') }];
  if (b64) parts.push({ inline_data: { mime_type: 'image/jpeg', data: b64 } });

  let lastErr;
  const saved = (models || []).filter(usable).sort((a,b) => rank(a)-rank(b));
  const candidates = saved.length ? saved : PREFERRED;
  for (const m of candidates) {
    const remaining = deadline - Date.now();
    if (remaining < 1200) break;
    try {
      const call = cfg => fetch(`${API}/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(key)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts }], generationConfig: cfg }),
        signal: AbortSignal.timeout(Math.max(1000, Math.min(deadline - Date.now(), 8500)))
      });
      const cfg = fastConfig(m);
      let res = await call(cfg);
      if (res.status === 400 && cfg.thinkingConfig) { delete cfg.thinkingConfig; res = await call(cfg); }
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { const e = new Error(j.error?.message || 'HTTP ' + res.status); e.status = res.status; throw e; }
      const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
      if (text) return text;
      lastErr = new Error('Gemini returned no answer.');
    } catch (e) {
      lastErr = e;
      if (e.status !== 404 && e.status !== 400 && e.status !== 503 && e.name !== 'TimeoutError' && e.name !== 'AbortError') break;
    }
  }
  if (!lastErr) lastErr = new Error('The 17-second answer deadline was reached. Try again.');
  if (lastErr.status === 400 || lastErr.status === 403) lastErr.message = 'Your Gemini API key was rejected or lacks permission. Press Change key and test it.';
  else if (lastErr.status === 429) lastErr.message = 'Gemini rate limit reached. Wait briefly and try again.';
  else if (Date.now() >= deadline || lastErr.name === 'TimeoutError' || lastErr.name === 'AbortError') lastErr.message = 'Gemini did not answer within 17 seconds. Try again.';
  throw lastErr;
}
