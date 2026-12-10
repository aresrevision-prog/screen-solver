(() => {
  if (window.top !== window || window.__ssLoaded) return;
  window.__ssLoaded = true;

  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;right:16px;bottom:16px;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    * { box-sizing: border-box; font: 13px/1.45 system-ui, sans-serif; }
    #bubble { width: 44px; height: 44px; border-radius: 50%; border: 0; background: #4f8cff; color: #fff; font-size: 20px; font-weight: 700;
      cursor: pointer; box-shadow: 0 4px 14px rgba(0,0,0,.35); }
    #panel { width: 340px; max-height: 70vh; display: flex; flex-direction: column; background: #14161b; color: #e8eaf0;
      border-radius: 12px; box-shadow: 0 8px 28px rgba(0,0,0,.45); overflow: hidden; }
    #bar { display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; background: #1d2028; cursor: move; user-select: none; }
    #bar b { font-weight: 700; }
    #body { padding: 10px; overflow: auto; }
    .row { display: flex; gap: 6px; margin-bottom: 6px; }
    button { flex: 1; padding: 8px; border: 0; border-radius: 8px; background: #4f8cff; color: #fff; font-weight: 600; cursor: pointer; }
    button.alt { background: #2a2e38; }
    button:disabled { opacity: .5; cursor: default; }
    #bar button { flex: 0; padding: 2px 9px; background: transparent; font-size: 16px; }
    input { width: 100%; background: #1d2028; color: inherit; border: 1px solid #333846; border-radius: 8px; padding: 7px; margin-bottom: 6px; }
    #status { color: #9aa3b5; min-height: 18px; margin: 4px 0; }
    #status.err { color: #ff7a7a; }
    #out { background: #1d2028; border-radius: 8px; padding: 10px; word-wrap: break-word; }
    #out:empty { display: none; }
    code { background: #2a2e38; padding: 0 4px; border-radius: 4px; }
    a { color: #7aa7ff; cursor: pointer; }
    [hidden] { display: none !important; }
    .chk { display: flex; align-items: center; gap: 6px; margin: 0 0 6px; color: #c8cede; cursor: pointer; }
    .chk input { width: auto; margin: 0; }
  </style>
  <button id="bubble" title="screen-solver (Alt+S)">?</button>
  <div id="panel" hidden>
    <div id="bar"><b>screen-solver</b><span><button id="min" title="Minimise">–</button></span></div>
    <div id="body">
      <div id="setup" hidden>
        <p>Paste your free Gemini API key to start. Get one at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>.</p>
        <input id="key" type="password" placeholder="Paste key here" autocomplete="off">
        <div class="row"><button id="start">Start</button></div>
        <div id="setupMsg" style="color:#9aa3b5"></div>
      </div>
      <div id="main" hidden>
        <div class="row"><button id="mSolve">Krillion</button><button id="mMark" class="alt">General</button></div>
        <div class="row"><button id="go">Suggest answers</button><button id="area" class="alt">Select area</button></div>
        <label class="chk"><input type="checkbox" id="auto"> Auto-read each new question</label>
        <label class="chk"><input type="checkbox" id="fill" checked> Type rarest answer into the box</label>
        <input id="note" placeholder="Optional: e.g. 'only Q3' or 'explain simply'">
        <div id="status"></div>
        <div id="out"></div>
        <div class="row" style="margin-top:6px;align-items:center"><button id="copy" class="alt" hidden>Copy</button><a id="chg" style="flex:0;white-space:nowrap;margin-left:auto">Change key</a></div>
      </div>
    </div>
  </div>`;
  document.documentElement.appendChild(host);

  const $ = id => root.getElementById(id);
  const store = chrome.storage.local;
  let mode = 'krillion', lastText = '', busyNow = false;

  // Stop the page's keyboard shortcuts stealing typing in our boxes
  ['keydown', 'keyup', 'keypress'].forEach(t => host.addEventListener(t, e => e.stopPropagation()));

  const setStatus = (t, err) => { $('status').textContent = t; $('status').className = err ? 'err' : ''; };
  const busy = b => { busyNow = b; ['go', 'area'].forEach(id => $(id).disabled = b); };
  const send = msg => new Promise(r => chrome.runtime.sendMessage(msg, res => r(res || { error: chrome.runtime.lastError?.message || 'No response' })));

  function render(text) {
    lastText = text;
    const out = $('out'); out.replaceChildren();
    const lines = text.split(/\n+/).map(s => s.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter(Boolean);
    lines.forEach((answer, i) => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px;margin:6px 0;border-radius:8px;background:' + (i === 0 && mode === 'krillion' ? '#2b3d2b;border:1px solid #4caf50' : '#252a34');
      const label = document.createElement('span');
      label.style.cssText = 'flex:1;min-width:0;overflow-wrap:anywhere;font-size:15px;font-weight:650';
      answer = answer.replace(/^\*\*(.*)\*\*$/, '$1').replace(/^["']|["']$/g, '');
      label.textContent = (i === 0 && mode === 'krillion' ? '★ ' : '') + answer;
      label.style.cursor = 'pointer'; label.title = 'Click to copy'; label.onclick = () => btn.click();
      const use = document.createElement('button'); use.textContent = 'Use';
      use.style.cssText = 'flex:0 0 auto;padding:6px 10px';
      use.onclick = () => setStatus(fillBox(answer) ? 'Typed: ' + answer + ' — press Enter.' : 'No answer box found.', false);
      const btn = document.createElement('button'); btn.textContent = 'Copy';
      btn.style.cssText = 'flex:0 0 auto;padding:6px 10px;background:#343b49';
      btn.onclick = async () => {
        try { await navigator.clipboard.writeText(answer); btn.textContent = 'Copied'; setStatus('Copied: ' + answer); }
        catch { setStatus('Clipboard access was blocked by the browser.', true); }
      };
      row.append(label, use, btn); out.append(row);
    });
    $('copy').hidden = true;
  }

  // Open / close
  function open() {
    $('bubble').hidden = true; $('panel').hidden = false;
    store.get(['key', 'pos']).then(({ key, pos }) => {
      $('setup').hidden = !!key; $('main').hidden = !key;
      if (pos) place(pos.x, pos.y);
    });
  }
  function close() {
    $('panel').hidden = true; $('bubble').hidden = false;
    Object.assign(host.style, { left: 'auto', top: 'auto', right: '16px', bottom: '16px' });
  }
  $('bubble').onclick = open;
  $('min').onclick = close;
  chrome.runtime.onMessage.addListener(m => { if (m.type === 'toggle') $('panel').hidden ? open() : close(); });

  // Drag the window by its title bar
  let drag = null;
  function place(x, y) {
    x = Math.max(0, Math.min(innerWidth - 120, x)); y = Math.max(0, Math.min(innerHeight - 40, y));
    Object.assign(host.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' });
  }
  $('bar').onpointerdown = e => {
    if (e.target.closest('button')) return;
    const r = host.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    $('bar').setPointerCapture(e.pointerId);
  };
  $('bar').onpointermove = e => drag && place(e.clientX - drag.dx, e.clientY - drag.dy);
  $('bar').onpointerup = () => {
    if (!drag) return; drag = null;
    const r = host.getBoundingClientRect(); store.set({ pos: { x: r.left, y: r.top } });
  };

  // Key setup
  $('start').onclick = async () => {
    const key = $('key').value.replace(/\s/g, '');
    if (!key) return $('setupMsg').textContent = 'Paste your key first.';
    $('start').disabled = true; $('setupMsg').textContent = 'Checking key…';
    const r = await send({ type: 'checkKey', key });
    $('start').disabled = false;
    if (r.error) return $('setupMsg').textContent = "That key didn't work: " + r.error;
    $('setupMsg').textContent = ''; $('setup').hidden = true; $('main').hidden = false;
    setStatus('Ready. Open Krillion and press Suggest answers.');
  };
  $('key').onkeydown = e => { if (e.key === 'Enter') $('start').click(); };
  $('chg').onclick = () => { $('main').hidden = true; $('setup').hidden = false; $('key').value = ''; $('key').focus(); };

  // Mode
  function setMode(m) {
    mode = m; store.set({ mode: m });
    $('mSolve').className = m === 'krillion' ? '' : 'alt'; $('mMark').className = m === 'general' ? '' : 'alt';
    $('go').textContent = m === 'general' ? 'Solve screen' : 'Suggest answers';
  }
  $('mSolve').onclick = () => setMode('krillion');
  $('mMark').onclick = () => setMode('general');

  // Walk the page including shadow DOM and same-origin iframes
  function deepRoots() {
    const roots = [document], out = [];
    while (roots.length) {
      const r = roots.pop(); out.push(r);
      for (const el of r.querySelectorAll('*')) {
        if (el === host) continue;
        if (el.shadowRoot) roots.push(el.shadowRoot);
        if (el.tagName === 'IFRAME') try { if (el.contentDocument) roots.push(el.contentDocument); } catch {}
      }
    }
    return out;
  }
  // Shadow roots have no innerText, so read their top-level elements
  const rootText = r => r.body ? r.body.innerText : [...r.children].filter(c => c.tagName !== 'STYLE' && c.tagName !== 'SCRIPT').map(c => c.innerText || '').join('\n');
  const deepAll = sel => deepRoots().flatMap(r => [...r.querySelectorAll(sel)]);
  const visible = el => { const b = el.getBoundingClientRect(); return b.width > 2 && b.height > 2 && b.bottom > 0 && b.top < innerHeight; };

  // Find the question on screen: short visible text, prompt-like wording, big font
  function findPrompt() {
    let best = null, bestScore = 0;
    for (const el of deepAll('h1,h2,h3,h4,p,div,span,label,legend')) {
      if ([...el.children].some(c => c.innerText?.trim())) continue; // leaf text only
      const t = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (t.length < 6 || t.length > 160 || !visible(el)) continue;
      let sc = parseFloat(getComputedStyle(el).fontSize) / 8;
      if (/^(name|list|give|think of|what|which|who|where|a |an |any )/i.test(t)) sc += 6;
      if (/\?$/.test(t)) sc += 2;
      if (/^\d+$|^(score|points|time|share|play|settings|menu|leaderboard)/i.test(t)) sc -= 5;
      if (sc > bestScore) { bestScore = sc; best = t; }
    }
    return best;
  }

  // Read all page text, plus anything typed into boxes (for marking)
  function pageText() {
    let t = deepRoots().map(r => rootText(r)).join('\n').replace(/\n{3,}/g, '\n\n');
    const p = findPrompt(); if (p) t = 'LIKELY PROMPT ON SCREEN: ' + p + '\n\n' + t;
    const typed = [...document.querySelectorAll('input:not([type=hidden]):not([type=password]), textarea, select')]
      .filter(el => el.value && el.type !== 'submit' && el.type !== 'button' && ((el.type !== 'checkbox' && el.type !== 'radio') || el.checked))
      .map((el, i) => {
        const label = el.labels?.[0]?.innerText || el.getAttribute('aria-label') || el.placeholder || el.name || 'box ' + (i + 1);
        return `- ${label.trim().slice(0, 80)}: ${String(el.value).slice(0, 500)}`;
      });
    if (typed.length) t += '\n\n--- TYPED INTO BOXES ---\n' + typed.join('\n');
    return t.slice(0, 60000);
  }

  // Find the game's answer box and type into it (works with React-style inputs)
  function findBox() {
    const ok = el => el && !host.contains(el) && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.disabled && !el.readOnly &&
      (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|)$/.test(el.type)) || el.isContentEditable);
    const a = document.activeElement;
    if (ok(a)) return a;
    return deepAll('input, textarea, [contenteditable="true"]').find(ok) || null;
  }
  function fillBox(v) {
    const el = findBox(); if (!el) return false;
    el.focus();
    if (el.isContentEditable) el.textContent = v;
    else {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  // Auto mode: when the question text changes and an answer box is showing, solve once
  let lastSig = '', lastChange = 0, pending = '';
  const sig = () => deepRoots().map(r => rootText(r)).join(' ').replace(/\d+/g, '').replace(/\s+/g, ' ').slice(0, 4000);
  // Poll (sees inside shadow DOM too); solve once the new screen has settled for 300ms
  setInterval(() => {
    if (!$('auto').checked || mode !== 'krillion' || $('main').hidden || busyNow || document.hidden) return;
    const s = sig();
    if (s === lastSig) { pending = ''; return; }
    if (s !== pending) { pending = s; lastChange = Date.now(); return; }
    if (Date.now() - lastChange >= 300 && findBox()) { lastSig = s; pending = ''; run(null, true); }
  }, 150);
  $('auto').onchange = () => { store.set({ auto: $('auto').checked }); if ($('auto').checked) lastSig = ''; };
  $('fill').onchange = () => store.set({ fill: $('fill').checked });

  const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60))));

  async function run(rect, isAuto) {
    if (busyNow) return;
    busy(true); setStatus('Reading tab…');
    host.style.visibility = 'hidden'; await frame();
    const cap = await send({ type: 'capture', rect, vw: innerWidth });
    host.style.visibility = 'visible';
    if (cap.error) { busy(false); return setStatus("Couldn't read this tab: " + cap.error, true); }
    setStatus(mode === 'mark' ? 'Marking…' : 'Solving…');
    const seen = rect ? null : findPrompt();
    if (seen) setStatus('Read: ' + seen.slice(0, 80) + ' — solving…');
    const r = await send({ type: 'ask', b64: cap.b64, pageText: rect ? '' : pageText(), mode, auto: !!isAuto, note: $('note').value.trim() });
    busy(false);
    if (r.error) return setStatus(r.error, true);
    if (r.text === 'WAITING_FOR_QUESTION') { $('out').replaceChildren(); $('copy').hidden = true; return setStatus('No active Krillion question detected. Waiting for the question screen.'); }
    render(r.text); store.set({ last: r.text });
    const best = $('out').querySelector('span')?.textContent.replace(/^★ /, '');
    let copied = false;
    if (best) try { await navigator.clipboard.writeText(best); copied = true; } catch {}
    if (mode === 'krillion' && best && $('fill').checked && fillBox(best)) setStatus('Typed rarest answer: ' + best + ' — press Enter.');
    else setStatus(copied ? 'Copied: ' + best + ' — paste it in.' : 'Done.');
    lastSig = sig();
  }
  $('go').onclick = () => run(null);

  // Drag a box around one question
  $('area').onclick = () => {
    if (busyNow) return;
    host.style.visibility = 'hidden';
    const o = document.createElement('div');
    o.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;cursor:crosshair;background:rgba(0,0,0,.25);touch-action:none';
    const box = document.createElement('div');
    box.style.cssText = 'all:initial;position:fixed;border:2px solid #4f8cff;background:rgba(79,140,255,.15);display:none;pointer-events:none';
    const tip = document.createElement('div');
    tip.textContent = 'Drag around the question · Esc to cancel';
    tip.style.cssText = 'all:initial;position:fixed;top:12px;left:50%;transform:translateX(-50%);background:#111;color:#fff;font:14px system-ui,sans-serif;padding:6px 12px;border-radius:6px;pointer-events:none';
    o.append(box, tip); document.documentElement.appendChild(o);
    let sx, sy, d = false;
    const rect = e => ({ x: Math.min(sx, e.clientX), y: Math.min(sy, e.clientY), w: Math.abs(e.clientX - sx), h: Math.abs(e.clientY - sy) });
    const upd = e => { const r = rect(e); Object.assign(box.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' }); };
    const done = () => { o.remove(); removeEventListener('keydown', esc, true); host.style.visibility = 'visible'; };
    const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); done(); setStatus('Cancelled.'); } };
    addEventListener('keydown', esc, true);
    o.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; d = true; box.style.display = 'block'; upd(e); o.setPointerCapture(e.pointerId); e.preventDefault(); });
    o.addEventListener('pointermove', e => d && upd(e));
    o.addEventListener('pointerup', e => {
      if (!d) return; d = false;
      const r = rect(e); done();
      if (r.w < 5 || r.h < 5) return setStatus('Cancelled.');
      run(r);
    });
  };

  $('copy').onclick = () => navigator.clipboard.writeText(lastText).then(() => setStatus('Copied.'), () => setStatus('Copy blocked on this page.', true));

  store.get(['mode', 'last', 'auto', 'fill']).then(({ mode: m, last, auto, fill }) => {
    setMode(m || 'krillion'); if (last) render(last);
    $('auto').checked = !!auto; $('fill').checked = fill !== false;
  });
})();
