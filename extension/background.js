const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const PREFERRED = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash-lite', 'gemini-2.0-flash'];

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
  const rank = m => m === 'gemini-3.5-flash-lite' ? 0 : /^gemini-3.*flash-lite/.test(m) ? 1 : /^gemini-3.*flash/.test(m) ? 2 : /^gemini-2\\.5.*flash-lite/.test(m) ? 3 : /^gemini-2\\.5-flash/.test(m) ? 4 : /^gemini-2\\.0.*flash-lite/.test(m) ? 5 : /^gemini-2\\.0-flash/.test(m) ? 6 : 7;
  const all = ok.filter(m => /flash/i.test(m) && !/(tts|image|audio|live|embedding|thinking|robotics)/i.test(m)).sort((a,b) => rank(a)-rank(b) || a.localeCompare(b));
  if (!all.length) throw new Error('No usable models on this key.');
  await chrome.storage.local.set({ key, models: all });
  return all;
}

async function capture(tab, rect, vw) {
  const url = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
  if (!rect) return url.split(',')[1];
  const bmp = await createImageBitmap(await (await fetch(url)).blob());
  const s = bmp.width / vw;
  const x = Math.round(rect.x * s), y = Math.round(rect.y * s);
  const w = Math.max(1, Math.min(Math.round(rect.w * s), bmp.width - x));
  const h = Math.max(1, Math.min(Math.round(rect.h * s), bmp.height - y));
  const c = new OffscreenCanvas(w, h);
  c.getContext('2d').drawImage(bmp, x, y, w, h, 0, 0, w, h);
  const buf = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let str = '';
  for (let i = 0; i < buf.length; i += 0x8000) str += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(str);
}

async function ask({ b64, pageText, mode, note }) {
  const { key, models } = await chrome.storage.local.get(['key', 'models']);
  if (!key) throw new Error('Add your API key first.');
  const deadline = Date.now() + 17000;
  const task = mode === 'general'
    ? 'Read the screenshot and page text. Answer the visible question accurately. Put the answer first and give one short reason. Follow all restrictions; do not invent facts.'
    : 'You are helping with the Krillion rare-answer game. Identify the CURRENT active question and every restriction from the screenshot and page text. Ignore menus, results screens, and loading states. If there is no active question, reply exactly WAITING_FOR_QUESTION. Otherwise provide up to THREE specific, factually correct answers that satisfy every restriction, ranked by likely rarity. Prefer less-obvious but defensible answers over common obvious ones. Do not stretch facts or invent answers. Output only the answers, one per line, no numbering, no explanations. If no answer is defensible, reply exactly No confident rare valid answer. You cannot access Krillion\'s hidden accepted-answer list or actual rarity scores, so rarity is an estimate.';
  const parts = [{ text:
    task + (note ? '\nExtra instruction: ' + note : '') +
    (pageText ? '\n\n--- VISIBLE PAGE TEXT ---\n' + pageText : '') }];
  if (b64) parts.push({ inline_data: { mime_type: 'image/png', data: b64 } });

  let lastErr;
  const candidates = models && models.length ? models : PREFERRED;
  for (const m of candidates) {
    const remaining = deadline - Date.now();
    if (remaining < 1200) break;
    try {
      const res = await fetch(`${API}/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(key)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts }], generationConfig: { temperature: 0.15, maxOutputTokens: 160 } }),
        signal: AbortSignal.timeout(Math.min(remaining, 8500))
      });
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
