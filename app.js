(() => {
'use strict';

/* ---------- helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
let destroyed = false;
// Settings, models (with their keys and start commands), folders, look and order.
// In the desktop app they are kept encrypted next to the chats (prefs.enc); localStorage is only read once,
// to move over what an older version left there. In a plain browser preview they stay in localStorage.
const LEGACY_ONLY = new Set(['chats']);      // old chat copies: the chat loader moves and deletes these itself
const readLocal = k => { try { const v = localStorage.getItem(k); return v == null ? undefined : v; } catch { return undefined; } };
const prefsBridge = window.api && window.api.prefsLoad ? window.api : null;
let prefs = null, prefsLocked = '', prefsSaving = null, prefsAgain = false;
if (prefsBridge) {
  let r;
  try { r = prefsBridge.prefsLoad(); } catch { r = { ok: false, error: 'unreadable-data' }; }
  if (r && r.ok) { try { prefs = r.json ? JSON.parse(r.json) : {}; } catch { prefsLocked = 'unreadable-data'; } }
  else if (!r || r.error !== 'unavailable') prefsLocked = (r && r.error) || 'unreadable-data';
  if (prefsLocked) prefs = {};               // run on defaults and never save over the unreadable file
}
function savePrefs() {
  if (!prefs || prefsLocked || destroyed) return Promise.resolve(false);
  if (prefsSaving) { prefsAgain = true; return prefsSaving; }
  prefsSaving = prefsBridge.prefsSave(JSON.stringify(prefs)).catch(() => false).then(ok => {
    prefsSaving = null;
    if (prefsAgain) { prefsAgain = false; return savePrefs(); }
    return ok;
  });
  return prefsSaving;
}
if (prefs && !prefsLocked) {
  // move readable values from an older version into the encrypted file, then delete the readable copies
  const moved = [];
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!LEGACY_ONLY.has(k)) moved.push(k); } } catch {}
  if (moved.length) {
    for (const k of moved) if (!(k in prefs)) prefs[k] = readLocal(k);
    savePrefs().then(ok => { if (ok) for (const k of moved) { try { localStorage.removeItem(k); } catch {} } });
  }
}
const store = {
  get(k, d) {
    const v = prefs ? prefs[k] : readLocal(k);
    if (v == null) return d;
    try { return JSON.parse(v); } catch { return d; }
  },
  set(k, v) {
    if (destroyed) return;
    const j = JSON.stringify(v);
    if (prefs) { if (j === undefined) delete prefs[k]; else prefs[k] = j; savePrefs(); return; }
    try { localStorage.setItem(k, j); } catch {}
  }
};
const idb = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('hermit', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  return {
    async get(k) { const db = await open(); return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
    async close() { if (dbp) { try { (await dbp).close(); } catch {} dbp = null; } },
    async set(k, v) { if (destroyed) return; const db = await open(); return new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); }); }
  };
})();
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const icon = (name, cls) => '<svg class="i' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const LOOPBACK = new Set(['127.0.0.1', 'localhost']);
const bridge = window.api || null;   // present inside the desktop app
const app = $('#app'), mainEl = $('#main');

const PRESETS = [
  { name: 'llama.cpp (port 8080)', url: 'http://127.0.0.1:8080/v1' },
  { name: 'llama.cpp (default port 9931)', url: 'http://127.0.0.1:9931/v1' },
  { name: 'Ollama', url: 'http://127.0.0.1:11434/v1' },
  { name: 'KoboldCpp', url: 'http://127.0.0.1:5001/v1' },
  { name: 'LM Studio', url: 'http://127.0.0.1:1234/v1' },
  { name: 'Custom', url: '' }
];
// A fresh install starts with one placeholder. With no model name it uses whatever the server has loaded;
// people edit it or add their own models from the sidebar.
const SEED_MODELS = [
  { id: 'local', name: 'Local model', baseUrl: 'http://127.0.0.1:8080/v1', model: '', apiKey: '' }
];
const DEFAULTS = { system: '', temperature: 0.7, topP: 0.95, maxTokens: 0, ttlHours: 0 };
const MAX_IMAGES = 6;
const MAX_CMD = 4000;
const DND = 'application/x-hermit-chat';

/* ---------- appearance ---------- */
const SIDE_MIN = 168, SIDE_MAX = 520, SIDE_SNAP = 120, MAIN_MIN = 380;   // sidebar width limits; below SIDE_SNAP it folds to icons
const LOOK_DEF = { theme: 'void', size: 15, reply: 'sans', msg: 'clean', density: 'cozy', width: 'medium', corners: 'soft', collapse: 'rail', motion: 'full', think: 'show', side: 'expanded', sideW: 268 };
const LOOK_OPTS = { theme: ['void', 'graphite', 'paper'], reply: ['sans', 'serif', 'mono'], msg: ['clean', 'bubbles', 'terminal'], density: ['compact', 'cozy', 'roomy'], width: ['narrow', 'medium', 'wide'], corners: ['sharp', 'soft', 'round'], collapse: ['rail', 'hidden'], motion: ['full', 'reduced'], think: ['show', 'hide'], side: ['expanded', 'rail', 'hidden'] };
function loadLook() {
  const raw = store.get('look', null);
  const l = Object.assign({}, LOOK_DEF);
  if (raw && typeof raw === 'object') {
    for (const k in LOOK_OPTS) if (LOOK_OPTS[k].includes(raw[k])) l[k] = raw[k];
    if (+raw.size >= 13 && +raw.size <= 19) l.size = +raw.size;
    if (+raw.sideW >= SIDE_MIN && +raw.sideW <= SIDE_MAX) l.sideW = Math.round(+raw.sideW);
  } else if (store.get('sideHidden', false)) l.side = 'hidden';   // setting from an older build
  return l;
}
let look = loadLook();
const saveLook = () => store.set('look', look);

/* ---------- state ---------- */
function normModel(m) {
  return {
    id: String(m.id || uid()), name: String(m.name || m.model || 'Model').slice(0, 60),
    baseUrl: String(m.baseUrl || ''), model: String(m.model || ''), apiKey: String(m.apiKey || ''),
    cmd: typeof m.cmd === 'string' ? m.cmd.slice(0, MAX_CMD) : ''
  };
}
let settings = Object.assign({}, DEFAULTS, store.get('settings', {}));
let models = (store.get('models', null) || SEED_MODELS).filter(m => m && typeof m === 'object').map(normModel);
let folders = (store.get('folders', []) || []).filter(f => f && f.id).map(f => ({ id: String(f.id), name: String(f.name || 'Folder').slice(0, 60), open: f.open !== false }));
let activeModelId = store.get('activeModel', models[0] && models[0].id);
let chats = [], loaded = false;
let activeId = store.get('active', null);
let newChatFolder = null;          // folder the next new chat goes into
let serverState = {};              // baseUrl -> { ok, ids:Set, running:[] }
let busy = false, abortCtl = null, streamId = null, stopRequested = false, stick = true, raf = 0;
let pending = [];                  // images (data URLs) waiting to be sent

// In the desktop app chats are saved encrypted (chats.enc, see main.js). The browser preview, and a system
// where encryption isn't available, keep them in IndexedDB as before.
const vault = bridge && bridge.chatsLoad ? bridge : null;
let vaultMode = !!vault;
let vaultLocked = '';        // the encrypted file couldn't be opened: never save over it
let saveErrShown = false, saving = false, saveAgain = false;
const saveFailed = () => { if (!saveErrShown) { saveErrShown = true; toast({ kind: 'bad', title: 'Could not save chats to disk.', text: 'Check that the drive has free space. hermit tries again on the next message.' }); } };
async function writeChats() {
  if (vaultMode) { if (!(await vault.chatsSave(JSON.stringify(chats)))) throw new Error('not saved'); return; }
  await idb.set('chats', chats);
}
function saveChats() {
  store.set('active', activeId);
  if (!loaded || destroyed || vaultLocked) return;   // never overwrite saved chats before they have been read
  if (saving) { saveAgain = true; return; }
  saving = true;
  (async () => {
    try { do { saveAgain = false; await writeChats(); } while (saveAgain && !destroyed); saveErrShown = false; }
    catch { saveFailed(); }
    finally { saving = false; }
  })();
}
const saveModels = () => { store.set('models', models); store.set('activeModel', activeModelId); };
const saveFolders = () => store.set('folders', folders);
// chat order set by dragging; null means newest first, grouped by date
let chatOrder = (() => { const o = store.get('chatOrder', null); return Array.isArray(o) ? o.filter(x => typeof x === 'string') : null; })();
const saveChatOrder = () => store.set('chatOrder', chatOrder ? chatOrder.filter(id => chats.some(c => c.id === id)) : null);
const getChat = () => chats.find(c => c.id === activeId) || null;
const trimUrl = u => String(u || '').trim().replace(/\/+$/, '');
const cleanErr = e => String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
function isLocalUrl(u) {
  try { const x = new URL(u); return x.protocol === 'http:' && LOOPBACK.has(x.hostname); } catch { return false; }
}
const authHeaders = m => m && m.apiKey ? { Authorization: 'Bearer ' + m.apiKey } : {};

/* ---------- network ---------- */
async function getJSON(url, headers) {
  if (!isLocalUrl(url)) throw new Error('Only 127.0.0.1 / localhost addresses are allowed.');
  if (bridge) return bridge.getJSON(url, headers);
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(url, { headers, redirect: 'error', signal: ctl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
async function streamPost(url, body, headers, onText) {
  if (!isLocalUrl(url)) throw new Error('Only 127.0.0.1 / localhost addresses are allowed.');
  if (bridge) {
    streamId = uid();
    try { await bridge.stream(streamId, url, body, headers, onText); }
    finally { streamId = null; }
    return;
  }
  abortCtl = new AbortController();
  try {
    const r = await fetch(url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: JSON.stringify(body), redirect: 'error', signal: abortCtl.signal });
    if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error('HTTP ' + r.status + (t ? ': ' + t.slice(0, 300) : '')); }
    const reader = r.body.getReader(); const dec = new TextDecoder();
    for (;;) { const { done, value } = await reader.read(); if (done) break; onText(dec.decode(value, { stream: true })); }
  } catch (e) {
    if (e.name !== 'AbortError') throw e;
  } finally { abortCtl = null; }
}
function stopStream() {
  if (bridge && streamId) bridge.abort(streamId);
  if (abortCtl) abortCtl.abort();
}

/* ---------- markdown (escaped first, links not clickable) ---------- */
function inline(s) {
  s = esc(s);
  const codes = [];
  s = s.replace(/`([^`\n]+)`/g, (m, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<span class="link" title="$2">$1</span>');
  s = s.replace(/\u0000(\d+)\u0000/g, (m, i) => '<code>' + codes[+i] + '</code>');
  return s;
}
const BLOCK_START = /^(```|#{1,6}\s|>\s?|\s*[-*+]\s+|\s*\d+[.)]\s+)/;
function md(src) {
  const lines = String(src).replace(/\r/g, '').split('\n');
  const out = []; let i = 0;
  while (i < lines.length) {
    const line = lines[i]; let m;
    if ((m = line.match(/^\s*```\s*([^\s`]*)/))) {
      const lang = m[1]; const buf = []; i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push('<div class="code"><div class="code-h"><span>' + esc(lang || 'text') + '</span><button type="button" data-copy>' + icon('copy', 'sm') + '<span>Copy</span></button></div><pre><code>' + esc(buf.join('\n')) + '</code></pre></div>');
      continue;
    }
    if ((m = line.match(/^(#{1,6})\s+(.*)$/))) { const n = m[1].length; out.push('<h' + n + '>' + inline(m[2]) + '</h' + n + '>'); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
    if (/^>\s?/.test(line)) {
      const buf = []; while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      out.push('<blockquote>' + md(buf.join('\n')) + '</blockquote>'); continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const buf = []; while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) buf.push(lines[i++].replace(/^\s*[-*+]\s+/, ''));
      out.push('<ul>' + buf.map(x => '<li>' + inline(x) + '</li>').join('') + '</ul>'); continue;
    }
    if ((m = line.match(/^\s*(\d+)[.)]\s+/))) {
      const start = parseInt(m[1], 10) || 1;
      const buf = []; while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) buf.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ''));
      out.push('<ol' + (start !== 1 ? ' start="' + start + '"' : '') + '>' + buf.map(x => '<li>' + inline(x) + '</li>').join('') + '</ol>'); continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
      const cells = r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
      const head = cells(line); i += 2; const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push('<div class="tbl"><table><thead><tr>' + head.map(c => '<th>' + inline(c) + '</th>').join('') + '</tr></thead><tbody>' +
        rows.map(r => '<tr>' + r.map(c => '<td>' + inline(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>');
      continue;
    }
    if (line.trim() === '') { i++; continue; }
    const buf = [lines[i++]];
    while (i < lines.length && lines[i].trim() !== '' && !BLOCK_START.test(lines[i])) buf.push(lines[i++]);
    out.push('<p>' + buf.map(inline).join('<br>') + '</p>');
  }
  return out.join('');
}
function splitThink(t) {
  t = t || '';
  const o = t.indexOf('<think>');
  if (o === -1) return { think: '', answer: t, open: false };
  const c = t.indexOf('</think>', o);
  if (c === -1) return { think: t.slice(o + 7), answer: t.slice(0, o), open: true };
  return { think: t.slice(o + 7, c), answer: t.slice(0, o) + t.slice(c + 8), open: false };
}

/* ---------- models and running detection ---------- */
const OLLAMA_PORT = '11434', LMSTUDIO_PORT = '1234';
const portOf = u => { try { return new URL(u).port; } catch { return ''; } };
const NOISE = new Set(['instruct', 'abliterated', 'it', 'chat', 'uncensored', 'gguf', 'hf']);
function modelKey(id) {
  let s = String(id || '').toLowerCase().trim().replace(/^hf\.co\//, '');
  s = s.split(/[\\/]/).pop();
  s = s.replace(/\.gguf$/, '').replace(/:[^:]*$/, '');
  s = s.replace(/[-_.](i?q\d\w*|f16|bf16|f32)$/i, '').replace(/[-_]gguf$/, '');
  return s;
}
function sameModel(a, b) {
  const ka = modelKey(a), kb = modelKey(b);
  if (!ka || !kb) return false;
  return ka === kb || (ka.length > 5 && kb.includes(ka)) || (kb.length > 5 && ka.includes(kb));
}
function prettyName(id) {
  let s = String(id || '').trim().replace(/^hf\.co\//i, '');
  s = s.split(/[\\/]/).pop().replace(/\.gguf$/i, '').replace(/:[^:]*$/, '');
  s = s.replace(/[-_.](i?q\d\w*|f16|bf16|f32)$/i, '').replace(/[-_]gguf$/i, '');
  const us = s.indexOf('_'); if (us > 0 && /[a-z]/i.test(s[us + 1] || '')) s = s.slice(us + 1);
  const words = s.split(/[-_\s]+/).filter(w => w && !NOISE.has(w.toLowerCase()) && !/^\d{4}$/.test(w));
  const out = words.join(' ') || String(id);
  return out.charAt(0).toUpperCase() + out.slice(1);
}

const watchUrls = () => [...new Set(models.map(m => trimUrl(m.baseUrl)).concat(PRESETS.filter(p => p.url).map(p => trimUrl(p.url))).filter(Boolean))];
const rowFor = (url, id) => models.find(m => trimUrl(m.baseUrl) === url && sameModel(m.model, id)) || null;
const runId = (url, id) => 'run:' + url + '|' + id;
function runningList() {
  const out = [];
  for (const [url, st] of Object.entries(serverState)) {
    if (!st.ok) continue;
    for (const id of st.running) {
      const row = rowFor(url, id);
      out.push({ url, id, row, name: row ? row.name : prettyName(id), target: row ? row.id : runId(url, id) });
    }
  }
  return out;
}
let virtualModel = store.get('virtualModel', null);   // last picked running model that has no saved row
function runEntry(r) {
  const auth = models.find(m => trimUrl(m.baseUrl) === r.url);
  return { id: r.target, name: r.name, baseUrl: r.url, model: r.id, apiKey: auth ? auth.apiKey : '', cmd: '', virtual: true };
}
function virtualFor(id) {
  const r = runningList().find(x => x.target === id && !x.row);
  if (r) return runEntry(r);
  if (virtualModel && virtualModel.id === id) return Object.assign({}, virtualModel, { cmd: '', virtual: true });
  return null;
}
const modelById = id => models.find(m => m.id === id) || (String(id).startsWith('run:') ? virtualFor(id) : null);
const activeModel = () => modelById(activeModelId) || models[0] || null;
function modelItems() {
  const out = models.slice();
  for (const r of runningList()) if (!r.row && !out.some(x => x.id === r.target)) out.push(runEntry(r));
  const cur = activeModel();
  if (cur && cur.virtual && !out.some(x => x.id === cur.id)) out.push(cur);
  return out;
}

// Messages only go to the model the user picked: send() refuses when another model is loaded instead.
const resolveTarget = mdl => ({ baseUrl: trimUrl(mdl.baseUrl), model: mdl.model, name: mdl.name });

// st: live | warn | off | wait
function statusOf(m) {
  if (!m) return { st: 'off', meta: '', tip: '' };
  if (m.virtual) {
    const on = runningList().some(r => r.target === m.id);
    return on ? { st: 'live', meta: 'Running', tip: 'Running on ' + m.baseUrl } : { st: 'off', meta: 'Off', tip: 'Not running anymore' };
  }
  const url = trimUrl(m.baseUrl), s = serverState[url];
  if (!s) return { st: 'wait', meta: '', tip: 'Checking whether it is running' };
  if (!s.ok) return { st: 'off', meta: 'Off', tip: 'Not running. Start it in a terminal, then wait a moment.' };
  if (!m.model) {
    // no model name: talk to whatever the server has loaded (Ollama always needs a name)
    return portOf(url) === OLLAMA_PORT
      ? { st: 'warn', meta: 'No model set', tip: 'Ollama needs a model name. Open Edit model and enter one.' }
      : { st: 'live', meta: 'Running', tip: 'Uses the model loaded on ' + url };
  }
  if (portOf(url) === OLLAMA_PORT) {
    const want = String(m.model).toLowerCase();
    const has = s.ids.has(want) || s.ids.has(want + ':latest');
    return has ? { st: 'live', meta: 'Ready', tip: 'Ready on Ollama' } : { st: 'warn', meta: 'Not pulled', tip: 'Ollama is running but this model is not downloaded. Run: ollama pull ' + m.model };
  }
  if (s.running.some(id => sameModel(id, m.model))) return { st: 'live', meta: 'Running', tip: 'Running on ' + url };
  if (s.running.length) {
    const r = runningList().find(x => x.url === url);
    const other = r ? { id: r.target, name: r.name } : null;
    return { st: 'warn', meta: 'Not loaded', tip: (other ? other.name : prettyName(s.running[0])) + ' is loaded on its server instead.', other };
  }
  return { st: 'live', meta: 'Running', tip: 'Server is running on ' + url };
}

let checking = false, lastSig = '';
async function checkServers(force) {
  if (checking || destroyed) return;
  checking = true;
  const next = {};
  try {
    await Promise.all(watchUrls().map(async u => {
      const m = models.find(x => trimUrl(x.baseUrl) === u);
      try {
        const j = await getJSON(u + '/models', authHeaders(m));
        const list = (j.data || j.models || []).map(x => String(x.id || x.name || x.model || '')).filter(Boolean);
        let running = list;
        if (portOf(u) === OLLAMA_PORT) {
          try {
            const ps = await getJSON(u.replace(/\/v1$/, '') + '/api/ps', authHeaders(m));
            running = (ps.models || []).map(x => String(x.name || x.model || '')).filter(Boolean);
          } catch { running = []; }
        } else if (portOf(u) === LMSTUDIO_PORT) {
          // LM Studio lists every downloaded model; its own API says which ones are loaded.
          try {
            const v0 = await getJSON(u.replace(/\/v1$/, '') + '/api/v0/models', authHeaders(m));
            if (Array.isArray(v0.data)) running = v0.data.filter(x => x && x.state === 'loaded').map(x => String(x.id || '')).filter(Boolean);
          } catch {}
        }
        next[u] = { ok: true, ids: new Set(list.map(x => x.toLowerCase())), running };
      } catch { next[u] = { ok: false, ids: new Set(), running: [] }; }
    }));
  } finally { checking = false; }
  const sig = JSON.stringify(Object.keys(next).sort().map(k => [k, next[k].ok, [...next[k].ids].sort(), next[k].running]));
  serverState = next;
  if (force || sig !== lastSig) {
    lastSig = sig;
    renderModels(); syncChrome();
    if (!$('#modelMenu').classList.contains('hide')) openMenu(true);
  }
}

/* ---------- sidebar: models ---------- */
let renaming = null;
const dirty = { models: false, chats: false };
function renderModels() {
  if (renaming && renaming.list === 'models') { dirty.models = true; return; }
  const box = $('#modelList'); box.textContent = '';
  const items = modelItems();
  if (!items.length) { box.appendChild(el('div', 'side-note', 'No models yet. Press + to add the one you run.')); return; }
  for (const m of items) {
    const s = statusOf(m);
    const row = el('div', 'row model' + (m.id === activeModelId ? ' active' : ''));
    row.dataset.model = m.id;
    row.innerHTML = '<button type="button" class="hit"' + (m.virtual ? '' : ' draggable="true"') + '><span class="st ' + s.st + '"></span><span class="nm"></span><span class="meta"></span></button>' +
      '<button type="button" class="ib more" aria-haspopup="menu" aria-label="Model options">' + icon('dots', 'sm') + '</button>';
    $('.nm', row).textContent = m.name;
    $('.meta', row).textContent = s.meta;
    $('.hit', row).title = m.name + '\n' + s.tip + (m.virtual ? '\nNot saved yet. Right-click to save it.' : '\nDrag to reorder (or Alt+Up/Down).');
    if (m.id === activeModelId) $('.hit', row).setAttribute('aria-current', 'true');
    $('.hit', row).setAttribute('aria-label', m.name + (s.meta ? ', ' + s.meta : ''));
    box.appendChild(row);
  }
}

/* ---------- sidebar: folders and chats ---------- */
function groupOf(t) {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  const today = d.getTime(), day = 864e5;
  if (t >= today) return 'Today';
  if (t >= today - day) return 'Yesterday';
  if (t >= today - 7 * day) return 'Previous 7 days';
  if (t >= today - 30 * day) return 'Previous 30 days';
  return 'Older';
}
function chatRow(c, folderId) {
  const row = el('div', 'row chat' + (folderId ? ' nested' : '') + (c.id === activeId ? ' active' : ''));
  row.dataset.chat = c.id;
  row.dataset.in = folderId || '';
  row.innerHTML = '<button type="button" class="hit" draggable="true"><span class="nm"></span></button>' +
    '<button type="button" class="ib more" aria-haspopup="menu" aria-label="Chat options">' + icon('dots', 'sm') + '</button>';
  $('.nm', row).textContent = c.title || 'Untitled';
  $('.hit', row).title = (c.title || 'Untitled') + (c.modelName ? '\n' + c.modelName : '') + '\nDrag to reorder or onto a folder.';
  if (c.id === activeId) $('.hit', row).setAttribute('aria-current', 'page');
  return row;
}
function folderRow(f, count, open) {
  const row = el('div', 'row folder' + (open ? ' open' : ''));
  row.dataset.folder = f.id;
  row.innerHTML = '<button type="button" class="hit" draggable="true" aria-expanded="' + open + '">' + icon(open ? 'folder-open' : 'folder', 'sm fi') + '<span class="nm"></span><span class="meta"></span></button>' +
    '<button type="button" class="ib more" aria-haspopup="menu" aria-label="Folder options">' + icon('dots', 'sm') + '</button>';
  $('.nm', row).textContent = f.name;
  $('.meta', row).textContent = count ? String(count) : '';
  $('.hit', row).title = f.name + ' (' + (count === 1 ? '1 chat' : count + ' chats') + ')\nDrag to reorder.';
  return row;
}
function sortedChats() {
  const recent = chats.slice().sort((a, b) => (b.updated || 0) - (a.updated || 0));
  if (!chatOrder) return recent;
  const pos = new Map(chatOrder.map((id, i) => [id, i]));
  // chats made after the order was set start at the top
  return recent.filter(c => !pos.has(c.id)).concat(chats.filter(c => pos.has(c.id)).sort((a, b) => pos.get(a.id) - pos.get(b.id)));
}
function renderChats() {
  if (renaming && renaming.list === 'chats') { dirty.chats = true; return; }
  const box = $('#chatList'); box.textContent = '';
  const q = $('#filter').value.trim().toLowerCase();
  const match = c => !q || (c.title || '').toLowerCase().includes(q) || (c.modelName || '').toLowerCase().includes(q);
  const sorted = sortedChats();
  $('#sortRecent').classList.toggle('hide', !chatOrder);
  const known = new Set(folders.map(f => f.id));
  let shown = 0;
  for (const f of folders) {
    const inside = sorted.filter(c => c.folder === f.id);
    const hits = q ? inside.filter(match) : inside;
    if (q && !hits.length && !f.name.toLowerCase().includes(q)) continue;
    const open = q ? true : f.open;
    box.appendChild(folderRow(f, inside.length, open));
    shown++;
    if (!open) continue;
    hits.forEach(c => box.appendChild(chatRow(c, f.id)));
    if (!inside.length) { const n = el('div', 'side-note nested', 'Empty. Drag chats here.'); n.dataset.in = f.id; box.appendChild(n); }
  }
  let group = '';
  for (const c of sorted) {
    if (c.folder && known.has(c.folder)) continue;
    if (!match(c)) continue;
    const g = chatOrder ? '' : groupOf(c.updated || c.created || 0);
    if (g !== group) { group = g; const h = el('div', 'sec'); h.appendChild(el('span', '', g)); h.dataset.in = ''; box.appendChild(h); }
    box.appendChild(chatRow(c, null));
    shown++;
  }
  if (!shown) box.appendChild(el('div', 'side-note', q ? 'No chats match "' + $('#filter').value.trim() + '".' : 'No chats yet. They show up here after your first message.'));
}

/* inline rename, shared by models, folders and chats */
function startRename(row, list, value, commit) {
  const hit = $('.hit', row); if (!hit) return;
  if (renaming) return;
  renaming = { list };
  const inp = el('input', 'rename');
  inp.value = value; inp.spellcheck = false; inp.maxLength = 80; inp.setAttribute('aria-label', 'New name');
  hit.classList.add('hide'); $('.more', row).classList.add('hide'); row.classList.add('editing');
  row.insertBefore(inp, hit);
  inp.focus(); inp.select();
  let done = false;
  const finish = save => {
    if (done) return; done = true;
    const v = inp.value.trim();
    renaming = null;
    if (save && v && v !== value) commit(v);
    dirty.models = dirty.chats = false;
    renderModels(); renderChats(); syncChrome();
  };
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
  });
  inp.addEventListener('blur', () => finish(true));
}
const chatRowEl = id => $('#chatList .row.chat[data-chat="' + CSS.escape(id) + '"]');
function renameChat(id) {
  const c = chats.find(x => x.id === id); if (!c) return;
  const f = c.folder ? folders.find(x => x.id === c.folder) : null;
  if (f && !f.open) { f.open = true; saveFolders(); }
  if ($('#filter').value) $('#filter').value = '';
  expandSide(); renderChats();
  const row = chatRowEl(id); if (!row) return;
  row.scrollIntoView({ block: 'nearest' });
  startRename(row, 'chats', c.title || '', v => { c.title = v.slice(0, 80); saveChats(); });
}
function renameFolder(id) {
  const f = folders.find(x => x.id === id); if (!f) return;
  const row = $('#chatList .row.folder[data-folder="' + CSS.escape(id) + '"]'); if (!row) return;
  row.scrollIntoView({ block: 'nearest' });
  startRename(row, 'chats', f.name, v => { f.name = v.slice(0, 60); saveFolders(); });
}
function renameModel(id) {
  const m = models.find(x => x.id === id); if (!m) return;
  const row = $('#modelList .row[data-model="' + CSS.escape(id) + '"]'); if (!row) return;
  startRename(row, 'models', m.name, v => { m.name = v.slice(0, 60); saveModels(); });
}

function newFolder(withChat) {
  const f = { id: uid(), name: 'New folder', open: true };
  folders.push(f); saveFolders();
  if (withChat) { const c = chats.find(x => x.id === withChat); if (c) { c.folder = f.id; saveChats(); } }
  $('#filter').value = '';
  expandSide(); renderChats(); syncChrome();
  renameFolder(f.id);
}
function moveChat(id, folderId) {
  const c = chats.find(x => x.id === id); if (!c) return;
  const f = folderId ? folders.find(x => x.id === folderId) : null;
  if ((c.folder || null) === (f ? f.id : null)) return;
  if (f) { c.folder = f.id; if (!f.open) { f.open = true; saveFolders(); } } else delete c.folder;
  saveChats(); renderChats(); syncChrome();
}
/* reordering: drag rows, or Alt+Up / Alt+Down on a focused row */
function placeChat(id, targetId, where, folderId) {
  const c = chats.find(x => x.id === id); if (!c || id === targetId) return;
  const first = !chatOrder;
  const order = sortedChats().map(x => x.id).filter(x => x !== id);
  let i = order.indexOf(targetId); i = i < 0 ? 0 : i + (where === 'after' ? 1 : 0);
  order.splice(i, 0, id);
  chatOrder = order; saveChatOrder();
  const f = folderId ? folders.find(x => x.id === folderId) : null;
  if ((c.folder || null) !== (f ? f.id : null)) { if (f) c.folder = f.id; else delete c.folder; saveChats(); }
  renderChats(); syncChrome();
  if (first) toast({ kind: 'ok', title: 'Chats now stay in the order you set.', text: 'New chats still start at the top. To sort by most recent again, press the clock next to Chats.' });
}
function sortByRecent() { chatOrder = null; saveChatOrder(); renderChats(); }
function placeIn(list, id, targetId, where) {
  const item = list.find(x => x.id === id); if (!item || id === targetId) return list;
  const rest = list.filter(x => x.id !== id);
  let i = rest.findIndex(x => x.id === targetId); i = i < 0 ? rest.length : i + (where === 'after' ? 1 : 0);
  rest.splice(i, 0, item); return rest;
}
const placeModel = (id, targetId, where) => { models = placeIn(models, id, targetId, where); saveModels(); renderModels(); };
const placeFolder = (id, targetId, where) => { folders = placeIn(folders, id, targetId, where); saveFolders(); renderChats(); };
// Alt+Up / Alt+Down: move the focused row one place among its neighbours
function nudgeRow(row, dir) {
  const where = dir < 0 ? 'before' : 'after';
  const near = (sel, same) => { const all = $$(sel, row.parentNode).filter(same); const i = all.indexOf(row); return all[i + dir] || null; };
  let next, refocus;
  if (row.dataset.model) {
    next = near('.row.model', r => models.some(m => m.id === r.dataset.model)); if (!next) return;
    placeModel(row.dataset.model, next.dataset.model, where); refocus = '#modelList .row[data-model="' + CSS.escape(row.dataset.model) + '"] .hit';
  } else if (row.dataset.folder) {
    next = near('.row.folder', () => true); if (!next) return;
    placeFolder(row.dataset.folder, next.dataset.folder, where); refocus = '#chatList .row.folder[data-folder="' + CSS.escape(row.dataset.folder) + '"] .hit';
  } else if (row.dataset.chat) {
    next = near('.row.chat', r => r.dataset.in === row.dataset.in); if (!next) return;
    placeChat(row.dataset.chat, next.dataset.chat, where, row.dataset.in || null); refocus = '#chatList .row.chat[data-chat="' + CSS.escape(row.dataset.chat) + '"] .hit';
  }
  const f = refocus && $(refocus); if (f) f.focus();
}
function deleteFolder(id) {
  for (const c of chats) if (c.folder === id) delete c.folder;
  folders = folders.filter(f => f.id !== id);
  if (newChatFolder === id) newChatFolder = null;
  saveFolders(); saveChats(); renderChats(); syncChrome();
}
function deleteChat(id) {
  if (busy && id === activeId) { toast({ kind: 'bad', title: 'Stop the reply before deleting this chat.' }); return; }
  chats = chats.filter(c => c.id !== id);
  if (activeId === id) activeId = null;
  saveChats(); renderChats(); renderThread(); syncChrome();
}

/* ---------- menus ---------- */
let ctxOwner = null;
function openCtx(items, rect, owner) {
  closeMenu();
  const box = $('#ctx'); box.textContent = '';
  for (const it of items) {
    if (it === '-') { box.appendChild(document.createElement('hr')); continue; }
    if (it.head) { box.appendChild(el('div', 'ctx-h', it.head)); continue; }
    const b = el('button', 'ci' + (it.danger ? ' danger' : '') + (it.sub ? ' sub' : ''));
    b.type = 'button'; b.setAttribute('role', 'menuitem');
    b.innerHTML = icon(it.icon || 'dots', 'sm') + '<span></span>';
    $('span', b).textContent = it.label;
    b.addEventListener('click', e => {
      e.stopPropagation();
      if (it.confirm && b.dataset.armed !== '1') { b.dataset.armed = '1'; $('span', b).textContent = it.confirm; return; }
      closeCtx(); it.run();
    });
    box.appendChild(b);
  }
  box.classList.remove('hide');
  const w = box.offsetWidth, h = box.offsetHeight;
  let x = rect.width ? rect.left - 4 : rect.left, y = rect.width ? rect.bottom + 4 : rect.top;
  x = Math.max(8, Math.min(x, innerWidth - w - 8));
  if (y + h > innerHeight - 8) y = Math.max(8, (rect.width ? rect.top - 4 : rect.top) - h);
  box.style.left = x + 'px'; box.style.top = y + 'px';
  if (ctxOwner) ctxOwner.setAttribute('aria-expanded', 'false');
  ctxOwner = owner || null;
  if (ctxOwner) ctxOwner.setAttribute('aria-expanded', 'true');
  const first = $('.ci', box); if (first) first.focus({ preventScroll: true });
}
function closeCtx() {
  const box = $('#ctx'); if (box.classList.contains('hide')) return;
  box.classList.add('hide');
  if (ctxOwner) { ctxOwner.setAttribute('aria-expanded', 'false'); ctxOwner = null; }
}
function menuKeys(e, box) {
  const items = $$('button', box);
  if (!items.length) return;
  const i = items.indexOf(document.activeElement);
  let n = -1;
  if (e.key === 'ArrowDown') n = (i + 1) % items.length;
  else if (e.key === 'ArrowUp') n = (i - 1 + items.length) % items.length;
  else if (e.key === 'Home') n = 0;
  else if (e.key === 'End') n = items.length - 1;
  else if (e.key === 'Tab') { e.preventDefault(); return; }
  if (n >= 0) { e.preventDefault(); items[n].focus(); }
}
function chatMenu(c) {
  const items = [{ label: 'Rename', icon: 'pencil', run: () => renameChat(c.id) }];
  const others = folders.filter(f => f.id !== c.folder);
  if (others.length) {
    items.push({ head: 'Move to folder' });
    others.forEach(f => items.push({ label: f.name, icon: 'folder', sub: true, run: () => moveChat(c.id, f.id) }));
  }
  items.push({ label: 'New folder with this chat', icon: 'folder-plus', run: () => newFolder(c.id) });
  if (c.folder) items.push({ label: 'Take out of folder', icon: 'move', run: () => moveChat(c.id, null) });
  items.push('-', { label: 'Delete chat', icon: 'trash', danger: true, confirm: 'Click again to delete', run: () => deleteChat(c.id) });
  return items;
}
function folderMenu(f) {
  return [
    { label: 'New chat in this folder', icon: 'plus', run: () => { newChat(); newChatFolder = f.id; syncChrome(); } },
    { label: 'Rename', icon: 'pencil', run: () => renameFolder(f.id) },
    '-',
    { label: 'Delete folder', icon: 'trash', danger: true, confirm: 'Click again. Its chats stay.', run: () => deleteFolder(f.id) }
  ];
}
function modelMenuItems(m) {
  if (m.virtual) return [{ label: 'Save as a model', icon: 'plus', run: () => openModelDlg(null, m) }];
  return [
    m.cmd ? { label: 'Copy start command', icon: 'term', run: () => copyStartCommand(m) } : { label: 'Add start command', icon: 'term', run: () => openModelDlg(m.id, null, 'cmd') },
    { label: 'Edit model', icon: 'sliders', run: () => openModelDlg(m.id) },
    { label: 'Rename', icon: 'pencil', run: () => renameModel(m.id) },
    '-',
    { label: 'Delete model', icon: 'trash', danger: true, confirm: 'Click again to delete', run: () => removeModel(m.id) }
  ];
}

// model picker under the message box
function openMenu(keepFocus) {
  closeCtx();
  const menu = $('#modelMenu'); menu.textContent = '';
  const items = modelItems();
  for (const m of items) {
    const s = statusOf(m);
    const b = el('button', 'mi'); b.type = 'button';
    b.setAttribute('role', 'menuitemradio'); b.dataset.model = m.id;
    b.setAttribute('aria-checked', String(m.id === activeModelId));
    b.innerHTML = '<span class="st ' + s.st + '"></span><span class="tx"><b></b><small></small></span>' + icon('check', 'sm ck');
    $('b', b).textContent = m.name; $('small', b).textContent = s.tip;
    menu.appendChild(b);
  }
  if (items.length) menu.appendChild(document.createElement('hr'));
  const cur = activeModel();
  if (cur && !cur.virtual) {
    const b = el('button', 'add'); b.type = 'button'; b.dataset.do = 'cmd';
    b.innerHTML = icon('term', 'sm') + '<span></span>';
    $('span', b).textContent = cur.cmd ? 'Copy start command for ' + cur.name : 'Add start command for ' + cur.name;
    menu.appendChild(b);
  }
  const add = el('button', 'add'); add.type = 'button'; add.dataset.do = 'add'; add.innerHTML = icon('plus', 'sm') + '<span>Add a model</span>';
  menu.appendChild(add);
  menu.classList.remove('hide'); $('#chip').setAttribute('aria-expanded', 'true');
  if (!keepFocus) { const f = $('.mi[aria-checked="true"]', menu) || $('button', menu); if (f) f.focus(); }
}
function closeMenu() { $('#modelMenu').classList.add('hide'); $('#chip').setAttribute('aria-expanded', 'false'); }

/* ---------- toast ---------- */
let toastT = 0;
function toast(o) {
  const t = $('#toast'); t.textContent = '';
  t.className = 'toast' + (o.kind ? ' ' + o.kind : '');
  t.setAttribute('role', o.kind === 'bad' ? 'alert' : 'status'); t.setAttribute('aria-live', o.kind === 'bad' ? 'assertive' : 'polite');
  t.insertAdjacentHTML('beforeend', icon(o.kind === 'ok' ? 'check' : o.kind === 'bad' ? 'warn' : (o.icon || 'term')));
  const tx = el('div', 'tx');
  tx.appendChild(el('b', '', o.title));
  if (o.text) tx.appendChild(el('span', '', o.text));
  if (o.code) tx.appendChild(el('code', '', o.code));
  if (o.action) {
    const b = el('button', 'btn', o.action[0]); b.type = 'button';
    b.addEventListener('click', () => { hideToast(); o.action[1](); });
    tx.appendChild(b);
  }
  const x = el('button', 'ib'); x.type = 'button'; x.title = 'Dismiss'; x.setAttribute('aria-label', 'Dismiss'); x.innerHTML = icon('x', 'sm');
  x.addEventListener('click', hideToast);
  t.append(tx, x);
  t.classList.remove('hide');
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  if (o.sticky) clearTimeout(toastT); else armToast(o.action ? 9000 : 5500);
}
function armToast(ms) { clearTimeout(toastT); toastT = setTimeout(hideToast, ms); }
function hideToast() { clearTimeout(toastT); $('#toast').classList.add('hide'); }

/* ---------- start command (typed by the user; hermit only copies it) ---------- */
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch {
    try {
      const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch { return false; }
  }
}
function flash(btn) {
  const sp = $('span', btn), u = $('use', btn);
  if (!sp || btn.dataset.flash) return;
  btn.dataset.flash = '1';
  const o = sp.textContent, oh = u && u.getAttribute('href');
  sp.textContent = 'Copied'; if (u) u.setAttribute('href', '#i-check');
  setTimeout(() => { sp.textContent = o; if (u) u.setAttribute('href', oh); delete btn.dataset.flash; }, 1300);
}
function copyStartCommand(m = activeModel()) {
  closeCtx(); closeMenu();
  if (!m) { openModelDlg(null); return; }
  if (m.virtual) {
    toast({ title: m.name + ' is not saved as a model yet.', text: 'Save it, then add the command you use to start it.', action: ['Save as a model', () => openModelDlg(null, m, 'cmd')] });
    return;
  }
  if (!m.cmd.trim()) {
    toast({ title: 'No start command saved for ' + m.name + '.', text: 'Add the command you type in a terminal to start it. hermit only copies it and never runs it.', action: ['Add start command', () => openModelDlg(m.id, null, 'cmd')] });
    return;
  }
  copyText(m.cmd).then(ok => toast(ok
    ? { kind: 'ok', title: 'Copied the start command for ' + m.name + '.', text: 'Paste it into PowerShell and press Enter.', code: m.cmd }
    : { kind: 'bad', title: 'Could not copy the start command.', text: 'Open Edit model and copy it from the Start command box.' }));
}

/* ---------- top bar, composer and empty screen ---------- */
function syncChrome() {
  const m = activeModel(), s = statusOf(m), c = getChat();
  $('#chipName').textContent = m ? m.name : 'No model';
  $('#chipDot').className = 'st ' + (m ? s.st : 'off');
  $('#chip').title = m ? m.name + '\n' + s.tip : 'Pick a model';
  $('#input').placeholder = !m ? 'Add a model to start'
    : s.st === 'off' ? 'Start ' + m.name + ' to send a message'
      : s.st === 'warn' ? (s.other ? 'Switch to ' + s.other.name + ' or load ' + m.name + ' to send' : 'Load ' + m.name + ' to send')
        : (c && c.messages.length ? 'Reply to ' : 'Message ') + m.name;
  renderFine(m, s);
  renderCmdBtn(m, s);
  renderCrumb(c, m);
  renderHello(m, s, c);
  mainEl.classList.toggle('is-empty', !c || !c.messages.length);
  autoGrow();
}
function renderFine(m, s) {
  const f = $('#fine'); f.textContent = ''; f.className = 'fine';
  const say = (ic, text) => { f.insertAdjacentHTML('beforeend', icon(ic)); f.appendChild(el('span', '', text)); };
  const link = (label, todo) => { const b = el('button', 'lb', label); b.type = 'button'; b.dataset.do = todo; f.appendChild(b); return b; };
  if (!m) { f.classList.add('warn'); say('warn', 'No model yet.'); link('Add a model', 'add'); return; }
  if (s.st === 'off' || s.st === 'warn') {
    f.classList.add('warn');
    say('warn', s.st === 'off' ? m.name + ' isn’t running, so messages can’t be sent.' : s.other ? s.other.name + ' is loaded, not ' + m.name + '.' : s.tip);
    if (s.other) link('Switch to ' + s.other.name, 'switch').dataset.id = s.other.id;
    if (m.cmd) link('Copy start command', 'cmd'); else if (!m.virtual) link('Add its start command', 'addcmd');
    return;
  }
  say('lock', 'Runs on this PC. Nothing is sent online.');
}
function renderCmdBtn(m, s) {
  const b = $('#cmdBtn');
  b.classList.toggle('hide', !m);
  if (!m) return;
  // the label only shows while the server is down; once it answers, the button shrinks to its icon
  b.classList.toggle('off', s.st === 'off' && !!m.cmd);
  const label = m.cmd ? 'Copy the command that starts ' + m.name : m.virtual ? 'Save ' + m.name + ' to add its start command' : 'Add a start command for ' + m.name;
  b.title = label; b.setAttribute('aria-label', label);
}
function renderCrumb(c, m) {
  const box = $('#crumb'); box.textContent = '';
  const fid = c ? c.folder : newChatFolder;
  const f = fid ? folders.find(x => x.id === fid) : null;
  if (f) {
    const cf = el('span', 'cf'); cf.innerHTML = icon('folder', 'sm'); cf.appendChild(el('span', '', f.name));
    box.appendChild(cf); box.insertAdjacentHTML('beforeend', icon('right', 'sm sep'));
  }
  const ct = el('span', 'ct');
  ct.append(el('span', '', c ? (c.title || 'Untitled') : 'New chat'));
  box.appendChild(ct);
}
const lastChatFor = id => chats.filter(c => c.modelId === id).sort((a, b) => (b.updated || 0) - (a.updated || 0))[0] || null;
function renderHello(m, s, c) {
  if (c && c.messages.length) return;
  const h = $('#helloH'), p = $('#helloP'), acts = $('#helloActs');
  acts.textContent = '';
  const btn = (label, todo, cls, ic) => { const b = el('button', 'btn' + (cls ? ' ' + cls : '')); b.type = 'button'; b.dataset.do = todo; if (ic) b.innerHTML = icon(ic, 'sm'); b.appendChild(el('span', '', label)); acts.appendChild(b); return b; };
  if (!m) {
    h.textContent = 'Add a model to start';
    p.textContent = 'hermit talks to a model server running on this PC, like llama.cpp, Ollama, KoboldCpp or LM Studio.';
    btn('Add a model', 'add', 'primary', 'plus');
    return;
  }
  if (s.st === 'live') { h.textContent = m.name + ' is ready'; p.textContent = 'Ask anything. It runs on this PC, so nothing you type leaves it.'; }
  else if (s.st === 'wait') { h.textContent = 'Looking for ' + m.name; p.textContent = 'Checking whether its server is running on this PC.'; }
  else {
    const warn = s.st === 'warn';
    h.textContent = m.name + (warn ? ' isn’t loaded' : ' isn’t running');
    p.textContent = warn ? (s.other ? s.other.name : 'Another model') + ' is loaded on its server instead. Switch to it, or start ' + m.name + ' first.'
      : m.cmd ? 'Copy its start command, paste it into PowerShell, and it shows up here as ready.'
        : m.virtual ? 'Start it again in a terminal and it shows up here as ready.'
          : 'Start it in a terminal and it shows up here as ready. Save its start command and hermit can copy it for you next time.';
    if (warn && s.other) btn('Switch to ' + s.other.name, 'switch', 'primary', 'retry').dataset.id = s.other.id;
    if (m.cmd) btn('Copy start command', 'cmd', warn && s.other ? '' : 'primary', 'term');
    else if (!m.virtual) btn('Add start command', 'addcmd', '', 'term');
  }
  const last = lastChatFor(m.id);
  if (last) { const b = btn('Continue', 'open', '', 'retry'); b.dataset.id = last.id; b.appendChild(el('span', 'ct', last.title || 'Untitled')); }
}

/* ---------- thread ---------- */
// With reasoning hidden, a reply that is still thinking shows one of these words instead, changing every few seconds.
const THINK_WORDS = ['Thinking', 'Processing', 'Considering', 'Working it out', 'Elaborating', 'Weighing options', 'Connecting the dots', 'Mulling it over', 'Reasoning', 'Almost there'];
const THINK_EVERY = 2600;
let thinkT0 = 0;
const thinkWord = () => THINK_WORDS[Math.floor((performance.now() - thinkT0) / THINK_EVERY) % THINK_WORDS.length];
const scrollDown = () => { const s = $('#scroll'); s.scrollTop = s.scrollHeight; };
const actBtn = (act, ic, label) => '<button type="button" data-act="' + act + '">' + icon(ic, 'sm') + '<span>' + label + '</span></button>';
function renderBody(m, streaming) {
  const s = splitThink(m.content);
  const think = ((m.reasoning || '') + s.think).trim();
  const answer = s.answer.trim();
  let h = '';
  const still = streaming && !answer;
  if (think && still && look.think === 'hide') {
    h += '<div class="thinking" role="status"><span class="tw">' + thinkWord() + '</span><span class="dots"><i></i><i></i><i></i></span></div>';
  } else if (think) {
    h += '<details class="think"' + (still ? ' open' : '') + '><summary>' + icon('right', 'sm') + (still ? 'Thinking' : 'Reasoning') + '</summary><div class="think-body">' + md(think) + '</div></details>';
  }
  if (answer) h += md(answer);
  if (m.stopped && !answer && !think) h += '<p class="muted">Stopped before the first word.</p>';
  if (m.error) {
    const parts = String(m.error).split('\n\n');
    h += '<div class="err">' + icon('warn') + '<div><b>' + esc(parts[0]) + '</b>' + (parts.length > 1 ? '<span>' + esc(parts.slice(1).join('\n\n')) + '</span>' : '') + '</div></div>';
  }
  if (streaming && !answer && !think) h += '<span class="typing"></span>';
  return h;
}
function actsFor(m, isLast) {
  const a = el('div', 'acts');
  let h = '';
  if (splitThink(m.content).answer.trim()) h += actBtn('copy', 'copy', 'Copy');
  if (isLast) h += actBtn('retry', 'retry', 'Retry');
  if (m.stats) String(m.stats).split(', ').forEach(x => { h += '<span class="stat">' + esc(x) + '</span>'; });
  if (m.stopped) h += '<span class="stat">Stopped</span>';
  a.innerHTML = h;
  return a;
}
function buildMsg(c, m, idx, isLast) {
  const wrap = el('div', 'msg ' + (m.role === 'user' ? 'user' : 'bot') + (isLast ? ' last' : ''));
  wrap.dataset.idx = idx;
  if (m.role === 'user') {
    if (m.images && m.images.length) {
      const g = el('div', 'imgs');
      m.images.forEach(u => { const im = document.createElement('img'); im.src = u; im.alt = 'Attached image'; g.appendChild(im); });
      wrap.appendChild(g);
    }
    if (m.content) {
      wrap.appendChild(el('div', 'bubble', m.content));
      const a = el('div', 'acts'); a.innerHTML = actBtn('copy', 'copy', 'Copy'); wrap.appendChild(a);
    }
    return wrap;
  }
  const streaming = busy && isLast;
  const who = el('div', 'who');
  who.appendChild(el('span', 'nm', m.modelName || c.modelName || 'Model'));
  const body = el('div', 'body'); const mdEl = el('div', 'md'); mdEl.innerHTML = renderBody(m, streaming); body.appendChild(mdEl);
  wrap.append(who, body);
  if (!streaming) wrap.appendChild(actsFor(m, isLast));
  return wrap;
}
function renderThread() {
  const box = $('#thread'); box.textContent = '';
  const c = getChat();
  if (c) c.messages.forEach((m, i) => box.appendChild(buildMsg(c, m, i, i === c.messages.length - 1)));
  if (stick) scrollDown();
}
function updateLast() {
  raf = 0;
  const c = getChat(); if (!c) return;
  const m = c.messages[c.messages.length - 1];
  const node = $('#thread').lastElementChild;
  if (!node || !m || m.role !== 'assistant') return;
  const mdEl = $('.md', node); if (!mdEl) return;
  const d = $('details.think', mdEl);
  const userOpened = d && d.dataset.user === '1' ? d.open : null;
  mdEl.innerHTML = renderBody(m, true);
  const nd = $('details.think', mdEl);
  if (nd && userOpened !== null) { nd.open = userOpened; nd.dataset.user = '1'; }
  if (stick) scrollDown();
}
const schedule = () => { if (!raf) raf = requestAnimationFrame(updateLast); };
// keeps the thinking word changing even when the model sends nothing for a while
setInterval(() => {
  const w = $('#thread .thinking .tw'); if (!w) return;
  const next = thinkWord();
  if (w.textContent !== next) { const n = el('span', 'tw', next); w.replaceWith(n); }
}, 400);

/* ---------- actions ---------- */
// Use another model in the chat that is open (a new chat if none is).
function useModel(id) {
  if (busy) { toast({ title: 'Stop the reply to switch models.', kind: 'bad' }); return; }
  if (!getChat()) { selectModel(id); return; }
  activeModelId = id;
  const v = String(id).startsWith('run:') ? virtualFor(id) : null;
  if (v) { virtualModel = { id: v.id, name: v.name, baseUrl: v.baseUrl, model: v.model, apiKey: v.apiKey }; store.set('virtualModel', virtualModel); }
  saveModels(); renderModels(); syncChrome(); $('#input').focus();
}
function selectModel(id) {
  if (busy) { toast({ title: 'Stop the reply to switch models.', kind: 'bad' }); return; }
  activeModelId = id;
  const v = String(id).startsWith('run:') ? virtualFor(id) : null;
  if (v) { virtualModel = { id: v.id, name: v.name, baseUrl: v.baseUrl, model: v.model, apiKey: v.apiKey }; store.set('virtualModel', virtualModel); }
  saveModels();
  activeId = null; newChatFolder = null; stick = true; store.set('active', null);
  renderModels(); renderChats(); renderThread(); syncChrome();
  $('#input').focus();
}
function openChat(id) {
  if (busy) return;
  const c = chats.find(x => x.id === id); if (!c) return;
  if (activeId !== id && pending.length) { pending = []; renderPending(); }
  activeId = id; newChatFolder = null; stick = true;
  if (c.modelId && (models.some(m => m.id === c.modelId) || String(c.modelId).startsWith('run:'))) { activeModelId = c.modelId; saveModels(); }
  store.set('active', activeId);
  renderModels(); renderChats(); renderThread(); syncChrome();
}
function newChat() {
  if (busy) return;
  activeId = null; newChatFolder = null; stick = true; store.set('active', null);
  renderChats(); renderThread(); syncChrome(); $('#input').focus();
}
function removeModel(id) {
  models = models.filter(m => m.id !== id);
  if (activeModelId === id) activeModelId = models[0] ? models[0].id : null;
  saveModels(); renderModels(); renderChats(); syncChrome();
}
function autoGrow() {
  const t = $('#input');
  t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 240) + 'px';
  const blocked = !busy && sendBlocked();
  $('#send').disabled = !busy && (blocked || (!t.value.trim() && !pending.length));
  if (!busy) { const m = activeModel(); $('#send').title = blocked ? (!m ? 'Add a model first' : m.name + (statusOf(m).st === 'warn' ? ' isn’t loaded' : ' isn’t running')) : 'Send (Enter)'; }
}
// off: its server can't be reached. warn: another model is loaded. wait: not checked yet, so send() checks first.
function sendBlocked() { const m = activeModel(); if (!m) return true; const st = statusOf(m).st; return st === 'off' || st === 'warn'; }
const sleep = ms => new Promise(r => setTimeout(r, ms));
let gating = false;
async function gateModel() {
  let m = activeModel();
  if (!m) { toast({ kind: 'bad', title: 'Add a model first.', text: 'hermit sends messages to a model running on this PC.', action: ['Add a model', () => openModelDlg(null)] }); return false; }
  if (statusOf(m).st !== 'live') {
    // it may have been started a moment ago: look again before refusing
    gating = true;
    try { for (let i = 0; checking && i < 50; i++) await sleep(100); await checkServers(true); }
    finally { gating = false; }
    m = activeModel();
    if (!m) return false;
  }
  const s = statusOf(m);
  if (s.st === 'live') return true;
  const o = s.other;
  toast({
    kind: 'bad',
    title: s.st === 'warn' ? m.name + ' isn’t loaded.' : s.st === 'wait' ? 'Couldn’t check ' + m.name + '.' : m.name + ' isn’t running.',
    text: (o ? o.name + ' is loaded on its server instead. Switch to it, or start ' + m.name + ' first.' : 'Start it in a terminal, then send again.') + ' Your message stays in the box.',
    action: o ? ['Switch to ' + o.name, () => useModel(o.id)]
      : m.cmd ? ['Copy start command', () => copyStartCommand(m)]
        : !m.virtual ? ['Add start command', () => openModelDlg(m.id, null, 'cmd')] : null
  });
  return false;
}
function setBusy(b) {
  busy = b;
  const s = $('#send');
  s.innerHTML = icon(b ? 'stop' : 'up');
  s.title = b ? 'Stop (Esc)' : 'Send (Enter)';
  s.setAttribute('aria-label', b ? 'Stop' : 'Send');
  $('#dock').classList.toggle('busy', b);
  autoGrow();
}
function stop() { if (!busy) return; stopRequested = true; stopStream(); }

// Earlier turns go to the server in order, always alternating user and assistant (Gemma and Mistral
// templates refuse two user messages in a row). A question whose reply was stopped before any answer is
// left out: stopping means "never mind". A reply that failed is left out and the user messages on either
// side of it are sent as one.
function buildHistory(chat, last) {
  const turns = [];
  const earlier = chat.messages.filter(m => m !== last);
  const keep = [];
  for (let i = 0; i < earlier.length; i++) {
    const m = earlier[i], next = earlier[i + 1];
    if (m.role === 'user' && next && next.role === 'assistant' && next.stopped && !splitThink(next.content).answer.trim()) { i++; continue; }
    keep.push(m);
  }
  for (const m of keep) {
    const prev = turns[turns.length - 1];
    if (m.role === 'assistant') {
      const a = splitThink(m.content).answer.trim();
      if (!a) continue;
      if (prev && prev.role === 'assistant') prev.text += '\n\n' + a; else turns.push({ role: 'assistant', text: a, images: [] });
      continue;
    }
    const text = m.content || '', images = Array.isArray(m.images) ? m.images : [];
    if (!text && !images.length) continue;
    if (prev && prev.role === 'user') { prev.text = [prev.text, text].filter(Boolean).join('\n\n'); prev.images = prev.images.concat(images); }
    else turns.push({ role: 'user', text, images: images.slice() });
  }
  const msgs = [];
  if (settings.system.trim()) msgs.push({ role: 'system', content: settings.system.trim() });
  for (const t of turns) {
    if (t.role === 'user' && t.images.length) {
      const parts = [];
      if (t.text) parts.push({ type: 'text', text: t.text });
      t.images.forEach(u => parts.push({ type: 'image_url', image_url: { url: u } }));
      msgs.push({ role: 'user', content: parts });
    } else msgs.push({ role: t.role, content: t.text });
  }
  return msgs;
}

async function complete(chat) {
  const mdl = activeModel();
  const last = chat.messages[chat.messages.length - 1];
  if (!mdl) { last.error = 'No model selected.\n\nAdd one with the + next to Models, then press Retry.'; return; }
  const tgt = resolveTarget(mdl);
  last.modelName = tgt.name;
  if (!chat.modelName) chat.modelName = tgt.name;
  const body = { model: tgt.model, messages: buildHistory(chat, last), stream: true, temperature: +settings.temperature, top_p: +settings.topP };
  if (+settings.maxTokens > 0) body.max_tokens = +settings.maxTokens;

  let buf = '', chunks = 0, streamErr = null, timings = null, tFirst = 0;
  const t0 = performance.now();
  let lastSave = t0;
  const feed = text => {
    buf += text; let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const p = line.slice(5).trim();
      if (!p || p === '[DONE]') continue;
      let j; try { j = JSON.parse(p); } catch { continue; }
      if (j.error) { streamErr = j.error.message || JSON.stringify(j.error); continue; }
      if (j.timings) timings = j.timings;
      const d = j.choices && j.choices[0] && j.choices[0].delta;
      if (!d) continue;
      const r = d.reasoning_content || d.reasoning;
      if (r) { last.reasoning = (last.reasoning || '') + r; chunks++; }
      if (d.content) { last.content += d.content; chunks++; }
      if (chunks && !tFirst) tFirst = performance.now();
    }
    schedule();
    const now = performance.now();
    if (now - lastSave > 3000) { lastSave = now; saveChats(); }   // keep partial replies if hermit closes mid-answer
  };

  try {
    await streamPost(tgt.baseUrl + '/chat/completions', body, authHeaders(mdl), feed);
    feed('\n');
    if (streamErr) throw new Error(streamErr);
    if (stopRequested) last.stopped = true;
    else if (!chunks) last.error = 'The server sent back no text.\n\nCheck that the model finished loading on ' + tgt.baseUrl + ', then press Retry.';
  } catch (e) {
    let msg = cleanErr(e);
    const jm = msg.match(/\{[\s\S]*\}\s*$/);
    if (jm) { try { const j = JSON.parse(jm[0]); const em = j.error && (j.error.message || j.error); if (em) msg = String(em); } catch {} }
    const hasImg = chat.messages.some(m => m.images && m.images.length);
    last.error = /fetch|ECONNREFUSED|NetworkError|Failed to/i.test(msg)
      ? 'Could not reach ' + tgt.baseUrl + '.\n\nStart the model in a terminal' + (mdl.cmd ? ' (the terminal button at the top copies its command)' : '') + ', then press Retry.'
      : hasImg && /image|mmproj|multimodal|vision/i.test(msg)
        ? 'This model can’t read images.\n\nStart a vision model with its mmproj file, or start a new chat without images.\n\nServer said: ' + msg
        : 'The server returned an error.\n\n' + msg;
  }
  const tEnd = performance.now();
  if (chunks) {
    // llama.cpp reports generation speed itself; otherwise time from the first token, so prompt reading isn't counted
    const tps = timings && timings.predicted_per_second > 0 ? timings.predicted_per_second : chunks / Math.max((tEnd - (tFirst || t0)) / 1000, 0.01);
    last.stats = tps.toFixed(1) + ' tok/s, ' + ((tEnd - t0) / 1000).toFixed(1) + 's';
  }
}

async function send() {
  if (busy || gating) return;
  const input = $('#input');
  if (!input.value.trim() && !pending.length) return;
  closeMenu();
  if (!(await gateModel()) || busy) return;
  const text = input.value.trim();
  const imgs = pending.slice();
  if (!text && !imgs.length) return;
  let c = getChat();
  if (!c) {
    const mdl = activeModel();
    const tgt = mdl ? resolveTarget(mdl) : null;
    c = { id: uid(), title: 'New chat', modelId: mdl ? mdl.id : null, modelName: tgt ? tgt.name : '', created: Date.now(), updated: Date.now(), messages: [] };
    if (newChatFolder && folders.some(f => f.id === newChatFolder)) c.folder = newChatFolder;
    chats.push(c); activeId = c.id; newChatFolder = null;
  }
  if (!c.messages.length) c.title = text ? text.replace(/\s+/g, ' ').slice(0, 48) : 'Image';
  c.messages.push(imgs.length ? { role: 'user', content: text, images: imgs } : { role: 'user', content: text });
  pending = []; renderPending();
  c.messages.push({ role: 'assistant', content: '', reasoning: '' });
  c.updated = Date.now();
  input.value = '';
  await run(c);
}
function announce(text) { const r = $('#sr'); r.textContent = ''; setTimeout(() => { r.textContent = text; }, 60); }
async function run(c) {
  stick = true; stopRequested = false; thinkT0 = performance.now();
  const who = (activeModel() || {}).name || 'The model';
  setBusy(true); saveChats(); renderChats(); renderThread(); syncChrome();
  $('#thread').setAttribute('aria-busy', 'true'); announce(who + ' is replying.');
  try { await complete(c); }
  finally {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    c.updated = Date.now(); stopRequested = false;
    setBusy(false); saveChats(); renderChats(); renderThread(); syncChrome();
    $('#thread').removeAttribute('aria-busy');
    const last = c.messages[c.messages.length - 1];
    if (last && last.role === 'assistant') {
      const said = splitThink(last.content).answer.replace(/\s+/g, ' ').trim();
      announce(last.error ? 'Reply failed: ' + String(last.error).split('\n')[0] : said ? who + ' replied: ' + said.slice(0, 900) : who + ' stopped.');
    }
  }
}
async function regenerate() {
  if (busy || gating) return;
  if (!(await gateModel())) return;
  const c = getChat(); if (!c || busy) return;
  const last = c.messages[c.messages.length - 1];
  if (!last || last.role !== 'assistant') return;
  c.messages[c.messages.length - 1] = { role: 'assistant', content: '', reasoning: '' };
  run(c);
}

/* ---------- sidebar layout ---------- */
const ATTRS = ['theme', 'reply', 'msg', 'density', 'width', 'corners', 'motion', 'side'];
function apply() {
  for (const k of ATTRS) app.dataset[k] = look[k];
  app.style.setProperty('--fs', look.size + 'px');
  // the sidebar keeps its width until the chat area would get narrower than MAIN_MIN
  app.style.setProperty('--side-w', Math.max(SIDE_MIN, Math.min(look.sideW, innerWidth - MAIN_MIN)) + 'px');
  $('#size').value = look.size; $('#sizeOut').textContent = look.size + ' px';
  $$('#drawer .seg').forEach(seg => $$('button', seg).forEach(b => b.setAttribute('aria-pressed', String(look[seg.dataset.key] === b.dataset.v))));
  const t = $('#toggleSide');
  t.title = (look.side === 'expanded' ? 'Collapse' : 'Expand') + ' sidebar (Ctrl+B)';
  t.setAttribute('aria-expanded', String(look.side === 'expanded'));
  $('#side').inert = look.side === 'hidden';
}
function toggleSide() { look.side = look.side === 'expanded' ? look.collapse : 'expanded'; saveLook(); apply(); }
function expandSide() { if (look.side !== 'expanded') { look.side = 'expanded'; saveLook(); apply(); } }
function openLook() { closeCtx(); closeMenu(); $('#drawer').classList.add('open'); $('#drawer').setAttribute('aria-hidden', 'false'); setTimeout(() => { const b = $('#drawer .seg button[aria-pressed="true"]'); if (b) b.focus(); }, 60); }
function closeLook() { $('#drawer').classList.remove('open'); $('#drawer').setAttribute('aria-hidden', 'true'); }

/* ---------- logo (mark.js) ---------- */
function drawMarks() {
  if (!window.Mark) return;
  $('#brandMark').innerHTML = Mark.svg(40, { weight: 7 });
  $('#barMark').innerHTML = Mark.svg(24);
  $('#helloMark').innerHTML = Mark.svg(84);
}

/* ---------- images ---------- */
async function toDataUrl(file) {
  const bmp = await createImageBitmap(file);
  const max = 1536, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(bmp, 0, 0, w, h);
  if (bmp.close) bmp.close();
  return cv.toDataURL('image/jpeg', 0.88);
}
async function addFiles(list) {
  const files = [...(list || [])].filter(f => f && /^image\//.test(f.type));
  if (!files.length) return;
  for (const f of files) {
    if (pending.length >= MAX_IMAGES) { toast({ kind: 'bad', title: 'Up to ' + MAX_IMAGES + ' images per message.' }); break; }
    if (f.size > 40 * 1024 * 1024) { toast({ kind: 'bad', title: (f.name || 'That image') + ' is over 40 MB.' }); continue; }
    try { pending.push(await toDataUrl(f)); }
    catch { toast({ kind: 'bad', title: 'Could not read ' + (f.name || 'that image') + '.' }); }
  }
  renderPending(); $('#input').focus();
}
function renderPending() {
  const box = $('#pending'); box.textContent = '';
  box.classList.toggle('hide', !pending.length);
  pending.forEach((u, i) => {
    const d = el('div', 'pimg');
    const im = document.createElement('img'); im.src = u; im.alt = 'Image to send';
    const x = el('button'); x.type = 'button'; x.title = 'Remove image'; x.setAttribute('aria-label', 'Remove image'); x.dataset.rm = i; x.innerHTML = icon('x');
    d.append(im, x); box.appendChild(d);
  });
  autoGrow();
}

/* ---------- model dialog ---------- */
let editingId = null, dlgFromVirtual = null;
function openModelDlg(id, prefill, focus) {
  closeCtx(); closeMenu(); hideToast();
  editingId = id || null;
  const m = id ? models.find(x => x.id === id) : null;
  const p = m || prefill || null;
  dlgFromVirtual = !m && prefill && prefill.virtual ? prefill.id : null;
  $('#mTitle').textContent = m ? 'Edit ' + m.name : 'Add model';
  $('#mName').value = p ? p.name : '';
  $('#mUrl').value = p ? p.baseUrl : PRESETS[0].url;
  $('#mModel').value = p ? p.model : '';
  $('#mCmd').value = m ? m.cmd : '';
  $('#mKey').value = p ? (p.apiKey || '') : '';
  const del = $('#mDelete');
  del.classList.toggle('hide', !m); del.textContent = 'Delete model'; del.dataset.armed = '';
  $('#mErr').textContent = '';
  $('#mModelList').textContent = ''; $('#mPick').textContent = 'List models';
  syncPreset();
  $('#modelDlg').showModal();
  (focus === 'cmd' ? $('#mCmd') : $('#mName')).focus();
}
function syncPreset() {
  const u = trimUrl($('#mUrl').value);
  const idx = PRESETS.findIndex(p => p.url && trimUrl(p.url) === u);
  $('#mPreset').value = String(idx === -1 ? PRESETS.length - 1 : idx);
}
async function pickFromServer() {
  const u = trimUrl($('#mUrl').value); $('#mErr').textContent = '';
  if (!isLocalUrl(u)) { $('#mErr').textContent = 'The address must start with http://127.0.0.1: or http://localhost:'; return; }
  $('#mPick').textContent = 'Looking...';
  try {
    const j = await getJSON(u + '/models', $('#mKey').value ? { Authorization: 'Bearer ' + $('#mKey').value } : {});
    const ids = (j.data || j.models || []).map(x => x.id || x.name || x.model).filter(Boolean);
    const dl = $('#mModelList'); dl.textContent = '';
    ids.forEach(id => { const o = document.createElement('option'); o.value = id; dl.appendChild(o); });
    if (!ids.length) $('#mErr').textContent = 'The server is running but lists no models.';
    else { if (!$('#mModel').value) $('#mModel').value = ids[0]; $('#mModel').focus(); }
    $('#mPick').textContent = ids.length ? ids.length + ' found' : 'List models';
  } catch {
    $('#mPick').textContent = 'List models';
    $('#mErr').textContent = 'Could not reach ' + u + '. Start the server first, then press List models.';
  }
}
function saveModelDlg(ev) {
  ev.preventDefault();
  const name = $('#mName').value.trim(), url = trimUrl($('#mUrl').value), model = $('#mModel').value.trim(), key = $('#mKey').value;
  const cmd = $('#mCmd').value.trim();
  if (!isLocalUrl(url)) { $('#mErr').textContent = 'The address must start with http://127.0.0.1: or http://localhost:'; return; }
  if (!model) { $('#mErr').textContent = 'Enter a model ID, or press List models to pick one.'; return; }
  if (cmd.length > MAX_CMD) { $('#mErr').textContent = 'The start command is too long (' + MAX_CMD + ' characters at most).'; return; }
  const data = { name: (name || prettyName(model)).slice(0, 60), baseUrl: url, model, apiKey: key, cmd };
  if (editingId) {
    const m = models.find(x => x.id === editingId);
    if (m) Object.assign(m, data);
  } else {
    const m = Object.assign({ id: uid() }, data);
    models.push(m);
    if (dlgFromVirtual) for (const c of chats) if (c.modelId === dlgFromVirtual) c.modelId = m.id;
    activeModelId = m.id;
    if (dlgFromVirtual) saveChats();
  }
  saveModels(); $('#modelDlg').close();
  renderModels(); renderChats(); if (!busy) renderThread(); syncChrome();
  checkServers(true);
}
function deleteModelDlg() {
  const b = $('#mDelete');
  if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Click again to delete'; return; }
  const id = editingId;
  $('#modelDlg').close();
  removeModel(id);
}

/* ---------- settings ---------- */
function openSettings() {
  closeCtx(); closeMenu();
  $('#sSystem').value = settings.system; $('#sTemp').value = settings.temperature;
  $('#sTopP').value = settings.topP; $('#sMax').value = settings.maxTokens;
  $('#sTtl').value = String(settings.ttlHours || 0);
  $('#sErr').textContent = '';
  $('#wipeBtn').textContent = 'Delete all chats'; $('#wipeBtn').dataset.armed = '';
  $('#destroyBtn').textContent = 'Erase everything and close'; $('#destroyBtn').dataset.armed = '';
  $('#settings').showModal();
}
function saveSettings(ev) {
  ev.preventDefault();
  const t = parseFloat($('#sTemp').value), p = parseFloat($('#sTopP').value), mx = parseInt($('#sMax').value, 10);
  if (!(t >= 0 && t <= 2)) { $('#sErr').textContent = 'Temperature must be between 0 and 2.'; return; }
  if (!(p > 0 && p <= 1)) { $('#sErr').textContent = 'Top P must be above 0 and at most 1.'; return; }
  settings = { system: $('#sSystem').value, temperature: t, topP: p, maxTokens: mx > 0 ? mx : 0, ttlHours: parseInt($('#sTtl').value, 10) || 0 };
  store.set('settings', settings); $('#settings').close();
  showTtl(); purgeExpired();
}
function exportChats() {
  const data = { app: 'hermit', version: 1, chats, folders, models: models.map(m => Object.assign({}, m, { apiKey: '' })) };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = 'hermit-export-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function importChats(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const j = JSON.parse(r.result);
      const arr = Array.isArray(j) ? j : j.chats;
      if (!Array.isArray(arr)) throw new Error('bad');
      if (!Array.isArray(j) && Array.isArray(j.folders)) {
        for (const f of j.folders) {
          if (!f || !f.id || folders.some(x => x.id === String(f.id))) continue;
          folders.push({ id: String(f.id), name: String(f.name || 'Folder').slice(0, 60), open: f.open !== false });
        }
        saveFolders();
      }
      let n = 0;
      for (const c of arr) {
        if (!c || !Array.isArray(c.messages)) continue;
        const messages = c.messages.filter(m => m && (m.role === 'user' || m.role === 'assistant')).map(m => {
          const o = { role: m.role, content: String(m.content || ''), reasoning: String(m.reasoning || '') };
          if (m.modelName) o.modelName = String(m.modelName);
          if (m.stats) o.stats = String(m.stats);
          if (m.error) o.error = String(m.error);
          if (m.stopped) o.stopped = true;
          const im = Array.isArray(m.images) ? m.images.filter(u => typeof u === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,/.test(u)).slice(0, MAX_IMAGES) : [];
          if (m.role === 'user' && im.length) o.images = im;
          return o;
        });
        if (!messages.length) continue;
        const clean = { id: String(c.id || uid()), title: String(c.title || 'Imported chat').slice(0, 80), modelId: c.modelId ? String(c.modelId) : null, modelName: c.modelName ? String(c.modelName) : '', created: +c.created || Date.now(), updated: +c.updated || Date.now(), messages };
        if (c.folder && folders.some(f => f.id === String(c.folder))) clean.folder = String(c.folder);
        const ex = chats.findIndex(x => x.id === clean.id);
        if (ex >= 0) { if (busy && chats[ex].id === activeId) continue; chats[ex] = clean; } else chats.push(clean);
        n++;
      }
      saveChats(); renderChats(); if (!busy) renderThread(); syncChrome();
      $('#sErr').textContent = n === 1 ? 'Imported 1 chat.' : 'Imported ' + n + ' chats.';
    } catch { $('#sErr').textContent = 'That file is not a hermit export.'; }
  };
  r.readAsText(file);
}

/* ---------- auto-delete and erase ---------- */
const TTL_LABEL = { 1: 'Auto-delete 1h', 24: 'Auto-delete 1d', 168: 'Auto-delete 7d' };
function showTtl() {
  const h = settings.ttlHours || 0, n = $('#ttlNote');
  n.textContent = TTL_LABEL[h] || '';
  n.title = h ? 'Chats delete themselves ' + (h === 1 ? '1 hour' : h === 24 ? '1 day' : '7 days') + ' after their last message' : '';
}
function purgeExpired() {
  const h = settings.ttlHours || 0;
  if (!h || !loaded) return;
  const cutoff = Date.now() - h * 3600e3;
  const keep = chats.filter(c => (busy && c.id === activeId) || (c.updated || c.created || 0) >= cutoff);
  if (keep.length === chats.length) return;
  const activeGone = activeId && !keep.some(c => c.id === activeId);
  chats = keep;
  if (activeGone) activeId = null;
  saveChats(); renderChats(); if (activeGone) { renderThread(); syncChrome(); }
}
async function selfDestruct() {
  const b = $('#destroyBtn');
  if (b.dataset.armed !== '1') {
    b.dataset.armed = '1'; b.textContent = 'Click again: erase all and close';
    setTimeout(() => { if (b.dataset.armed === '1' && !b.disabled) { b.dataset.armed = ''; b.textContent = 'Erase everything and close'; } }, 5000);
    return;
  }
  b.disabled = true; b.textContent = 'Erasing...';
  stopStream();
  destroyed = true;
  chats = []; pending = []; models = []; folders = []; activeId = null;
  try { localStorage.clear(); sessionStorage.clear(); } catch {}
  await idb.close();
  await new Promise(r => { try { const q = indexedDB.deleteDatabase('hermit'); q.onsuccess = q.onerror = q.onblocked = () => r(); } catch { r(); } });
  if (bridge && bridge.selfDestruct) { try { await bridge.selfDestruct(); } catch {} return; }
  $('#settings').close();
  document.body.textContent = 'hermit has been erased. Close this window.';
}
function wipe() {
  const b = $('#wipeBtn');
  if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Click again to delete all chats'; return; }
  if (busy) stop();
  chats = []; activeId = null; saveChats(); renderChats(); renderThread(); syncChrome();
  b.dataset.armed = ''; b.textContent = 'All chats deleted';
}

/* ---------- events ---------- */
const hasType = (e, t) => !!(e.dataTransfer && [...e.dataTransfer.types].includes(t));
const rectOf = node => node.getBoundingClientRect();
const pointAt = e => ({ left: e.clientX, top: e.clientY, right: e.clientX, bottom: e.clientY, width: 0, height: 0 });

function bind() {
  // model dialog
  const sel = $('#mPreset');
  PRESETS.forEach((p, i) => { const o = document.createElement('option'); o.value = String(i); o.textContent = p.name; sel.appendChild(o); });
  sel.addEventListener('change', () => { const p = PRESETS[+sel.value]; if (p.url) $('#mUrl').value = p.url; $('#mModelList').textContent = ''; $('#mPick').textContent = 'List models'; });
  $('#mUrl').addEventListener('input', syncPreset);
  $('#mPick').addEventListener('click', pickFromServer);
  $('#modelForm').addEventListener('submit', saveModelDlg);
  $('#mCancel').addEventListener('click', () => $('#modelDlg').close());
  $('#mClose').addEventListener('click', () => $('#modelDlg').close());
  $('#mDelete').addEventListener('click', deleteModelDlg);

  // sidebar: models
  $('#addModel').addEventListener('click', () => openModelDlg(null));
  const ml = $('#modelList');
  ml.addEventListener('click', e => {
    const row = e.target.closest('.row[data-model]'); if (!row || e.target.closest('input')) return;
    const m = modelById(row.dataset.model) || modelItems().find(x => x.id === row.dataset.model); if (!m) return;
    const more = e.target.closest('.more');
    if (more) { e.stopPropagation(); openCtx(modelMenuItems(m), rectOf(more), more); return; }
    if (e.target.closest('.hit')) selectModel(m.id);
  });
  ml.addEventListener('contextmenu', e => {
    const row = e.target.closest('.row[data-model]'); if (!row || e.target.closest('input')) return;
    const m = modelById(row.dataset.model) || modelItems().find(x => x.id === row.dataset.model); if (!m) return;
    e.preventDefault(); openCtx(modelMenuItems(m), pointAt(e));
  });
  ml.addEventListener('dblclick', e => { const row = e.target.closest('.row[data-model]'); if (row && e.target.closest('.hit') && models.some(m => m.id === row.dataset.model)) renameModel(row.dataset.model); });
  ml.addEventListener('keydown', e => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.target.closest('.hit')) { e.preventDefault(); nudgeRow(e.target.closest('.row'), e.key === 'ArrowUp' ? -1 : 1); } });
  ml.addEventListener('keydown', e => { if (e.key === 'F2' && e.target.closest('.hit')) { const row = e.target.closest('.row'); if (models.some(m => m.id === row.dataset.model)) { e.preventDefault(); renameModel(row.dataset.model); } } });

  // sidebar: folders and chats
  $('#newChat').addEventListener('click', newChat);
  $('#newFolder').addEventListener('click', () => newFolder());
  $('#filter').addEventListener('input', renderChats);
  $('#filter').addEventListener('keydown', e => { if (e.key === 'Escape' && e.target.value) { e.stopPropagation(); e.target.value = ''; renderChats(); } });
  $('.search').addEventListener('click', () => { if (look.side !== 'expanded') { expandSide(); setTimeout(() => $('#filter').focus(), 340); } });
  $('#chatsHead').dataset.in = '';
  const cl = $('#chatList');
  const menuFor = row => {
    if (row.dataset.folder) { const f = folders.find(x => x.id === row.dataset.folder); return f ? folderMenu(f) : null; }
    const c = chats.find(x => x.id === row.dataset.chat); return c ? chatMenu(c) : null;
  };
  cl.addEventListener('click', e => {
    const row = e.target.closest('.row'); if (!row || e.target.closest('input')) return;
    const more = e.target.closest('.more');
    if (more) { e.stopPropagation(); const items = menuFor(row); if (items) openCtx(items, rectOf(more), more); return; }
    if (!e.target.closest('.hit')) return;
    if (row.dataset.folder) {
      const f = folders.find(x => x.id === row.dataset.folder); if (!f || $('#filter').value.trim()) return;
      f.open = !f.open; saveFolders(); renderChats();
      const again = $('#chatList .row.folder[data-folder="' + CSS.escape(f.id) + '"] .hit'); if (again) again.focus();
      return;
    }
    openChat(row.dataset.chat);
  });
  cl.addEventListener('contextmenu', e => {
    const row = e.target.closest('.row'); if (!row || e.target.closest('input')) return;
    const items = menuFor(row); if (!items) return;
    e.preventDefault(); openCtx(items, pointAt(e));
  });
  cl.addEventListener('dblclick', e => {
    const row = e.target.closest('.row'); if (!row || !e.target.closest('.hit')) return;
    if (row.dataset.chat) renameChat(row.dataset.chat); else if (row.dataset.folder) renameFolder(row.dataset.folder);
  });
  cl.addEventListener('keydown', e => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.target.closest('.hit')) { e.preventDefault(); nudgeRow(e.target.closest('.row'), e.key === 'ArrowUp' ? -1 : 1); } });
  $('#sortRecent').addEventListener('click', sortByRecent);
  cl.addEventListener('keydown', e => {
    if (e.key !== 'F2' || !e.target.closest('.hit')) return;
    const row = e.target.closest('.row'); e.preventDefault();
    if (row.dataset.chat) renameChat(row.dataset.chat); else if (row.dataset.folder) renameFolder(row.dataset.folder);
  });

  // drag in the sidebar: chats onto folders or between chats, folders between folders, models between models.
  // Dropping a chat on the Chats heading or a date takes it out of its folder.
  const DND_ROW = 'application/x-hermit-row';
  const box = $('#chatsBox');
  let drag = null;                                   // { kind: 'chat' | 'folder' | 'model', id }
  const half = (e, node) => { const r = node.getBoundingClientRect(); return e.clientY < r.top + r.height / 2 ? 'before' : 'after'; };
  const clearDrop = () => $$('.drop-target,.drop-before,.drop-after', $('#side')).forEach(x => x.classList.remove('drop-target', 'drop-before', 'drop-after'));
  const ours = e => drag && (hasType(e, DND) || hasType(e, DND_ROW));
  const startDrag = (e, kind, id, row) => {
    drag = { kind, id };
    e.dataTransfer.setData(kind === 'chat' ? DND : DND_ROW, id);
    e.dataTransfer.effectAllowed = 'move';
    row.classList.add('dragging'); closeCtx();
  };
  const endDrag = () => { drag = null; clearDrop(); $$('.dragging', $('#side')).forEach(x => x.classList.remove('dragging')); };
  const chatDrop = e => {
    if (!drag || !box.contains(e.target)) return null;
    const row = e.target.closest('.row');
    if (drag.kind === 'folder') {
      const f = row && row.dataset.folder ? row : null;
      return f && f.dataset.folder !== drag.id ? { act: 'folder', node: f, where: half(e, f), target: f.dataset.folder } : null;
    }
    if (drag.kind !== 'chat') return null;
    if (row && row.dataset.chat) return row.dataset.chat === drag.id ? null : { act: 'place', node: row, where: half(e, row), target: row.dataset.chat, folder: row.dataset.in || null };
    const t = e.target.closest('[data-folder],[data-in]');
    if (!t) return null;
    const folder = t.dataset.folder != null ? t.dataset.folder : t.dataset.in;
    return { act: 'into', folder: folder || null, node: folder ? $('#chatList .row.folder[data-folder="' + CSS.escape(folder) + '"]') : $('#chatsHead') };
  };
  const mark = t => { if (!t || !t.node) return; t.node.classList.add(t.act === 'into' ? 'drop-target' : 'drop-' + t.where); };
  box.addEventListener('dragstart', e => {
    const row = e.target.closest('.row.chat,.row.folder'); if (!row) return;
    if (row.dataset.chat) startDrag(e, 'chat', row.dataset.chat, row); else startDrag(e, 'folder', row.dataset.folder, row);
  });
  box.addEventListener('dragend', endDrag);
  box.addEventListener('dragover', e => {
    if (!ours(e)) return;
    const t = chatDrop(e);
    clearDrop();
    if (!t) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    mark(t);
  });
  box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) clearDrop(); });
  box.addEventListener('drop', e => {
    if (!ours(e)) return;
    e.preventDefault();
    const t = chatDrop(e), d = drag;
    endDrag();
    if (!t || !d) return;
    if (t.act === 'folder') placeFolder(d.id, t.target, t.where);
    else if (t.act === 'place') placeChat(d.id, t.target, t.where, t.folder);
    else moveChat(d.id, t.folder);
  });
  // (ml is #modelList, declared above)
  const modelDrop = e => {
    if (!drag || drag.kind !== 'model') return null;
    const row = e.target.closest('.row.model');
    return row && row.dataset.model !== drag.id ? { act: 'model', node: row, where: half(e, row), target: row.dataset.model } : null;
  };
  ml.addEventListener('dragstart', e => { const row = e.target.closest('.row.model'); if (row && models.some(m => m.id === row.dataset.model)) startDrag(e, 'model', row.dataset.model, row); else e.preventDefault(); });
  ml.addEventListener('dragend', endDrag);
  ml.addEventListener('dragover', e => { if (!ours(e)) return; const t = modelDrop(e); clearDrop(); if (!t) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; mark(t); });
  ml.addEventListener('dragleave', e => { if (!ml.contains(e.relatedTarget)) clearDrop(); });
  ml.addEventListener('drop', e => { if (!ours(e)) return; e.preventDefault(); const t = modelDrop(e), d = drag; endDrag(); if (t && d) placeModel(d.id, t.target, t.where); });
  $('#sideScroll').addEventListener('scroll', closeCtx, { passive: true });

  // top bar
  $('#toggleSide').addEventListener('click', toggleSide);
  $('#cmdBtn').addEventListener('click', () => copyStartCommand());
  $('#refresh').addEventListener('click', e => {
    const b = e.currentTarget; b.classList.remove('spin'); void b.offsetWidth; b.classList.add('spin');
    setTimeout(() => b.classList.remove('spin'), 700);
    checkServers(true);
  });

  // thread
  $('#thread').addEventListener('click', e => {
    const cp = e.target.closest('[data-copy]');
    if (cp) { copyText(cp.closest('.code').querySelector('code').textContent).then(ok => { if (ok) flash(cp); }); return; }
    const act = e.target.closest('[data-act]'); if (!act) return;
    const c = getChat(); if (!c) return;
    const m = c.messages[+act.closest('.msg').dataset.idx]; if (!m) return;
    if (act.dataset.act === 'copy') copyText(m.role === 'assistant' ? splitThink(m.content).answer.trim() : m.content).then(ok => { if (ok) flash(act); });
    if (act.dataset.act === 'retry') regenerate();
  });
  $('#thread').addEventListener('toggle', e => { if (e.target.matches && e.target.matches('details.think')) e.target.dataset.user = '1'; }, true);
  $('#scroll').addEventListener('scroll', () => { const s = $('#scroll'); stick = s.scrollHeight - s.scrollTop - s.clientHeight < 80; }, { passive: true });

  // buttons on the empty screen and under the message box
  const doAction = (todo, node) => {
    const m = activeModel();
    if (todo === 'cmd') copyStartCommand(m);
    else if (todo === 'addcmd' && m) openModelDlg(m.id, null, 'cmd');
    else if (todo === 'add') openModelDlg(null);
    else if (todo === 'open' && node) openChat(node.dataset.id);
    else if (todo === 'switch' && node) useModel(node.dataset.id);
  };
  $('#helloActs').addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b) doAction(b.dataset.do, b); });
  $('#fine').addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b) doAction(b.dataset.do, b); });
  $('#starters').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $('#input').value = b.textContent; autoGrow(); $('#input').focus(); });

  // composer
  const input = $('#input');
  input.addEventListener('input', autoGrow);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) send(); } });
  $('#send').addEventListener('click', () => { if (busy) stop(); else send(); });
  $('#attach').addEventListener('click', () => $('#imgFile').click());
  $('#imgFile').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
  $('#pending').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { pending.splice(+b.dataset.rm, 1); renderPending(); } });
  // Word and Excel put a picture of the selection on the clipboard next to the text: paste the text.
  input.addEventListener('paste', e => {
    const cd = e.clipboardData; if (!cd) return;
    const files = cd.files;
    if (files && files.length && !cd.getData('text/plain')) { e.preventDefault(); addFiles(files); }
  });
  document.addEventListener('dragover', e => { if (!hasType(e, 'Files')) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; $('#composer').classList.add('drop'); });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) $('#composer').classList.remove('drop'); });
  document.addEventListener('drop', e => {
    $('#composer').classList.remove('drop');
    if (hasType(e, DND)) return;
    e.preventDefault();
    if (hasType(e, 'Files')) addFiles(e.dataTransfer.files);
  });

  // model picker
  $('#chip').addEventListener('click', e => { e.stopPropagation(); $('#modelMenu').classList.contains('hide') ? openMenu() : closeMenu(); });
  $('#modelMenu').addEventListener('click', e => {
    e.stopPropagation();
    const mi = e.target.closest('.mi');
    if (mi) { closeMenu(); selectModel(mi.dataset.model); return; }
    const b = e.target.closest('[data-do]'); if (!b) return;
    closeMenu();
    const cur = activeModel();
    if (b.dataset.do === 'cmd' && cur) { if (cur.cmd) copyStartCommand(cur); else openModelDlg(cur.id, null, 'cmd'); }
    if (b.dataset.do === 'add') openModelDlg(null);
  });
  $('#modelMenu').addEventListener('keydown', e => menuKeys(e, $('#modelMenu')));
  $('#ctx').addEventListener('keydown', e => menuKeys(e, $('#ctx')));
  document.addEventListener('click', e => {
    if (!$('#modelMenu').classList.contains('hide') && !e.target.closest('#modelMenu')) closeMenu();
    if (!$('#ctx').classList.contains('hide') && !e.target.closest('#ctx')) closeCtx();
  });
  addEventListener('blur', closeCtx);

  // toast stays while the pointer is on it
  $('#toast').addEventListener('mouseenter', () => clearTimeout(toastT));
  $('#toast').addEventListener('mouseleave', () => armToast(2500));

  // appearance drawer
  $('#openLook').addEventListener('click', () => $('#drawer').classList.contains('open') ? closeLook() : openLook());
  $('#closeLook').addEventListener('click', closeLook);
  $('#resetLook').addEventListener('click', () => { look = Object.assign({}, LOOK_DEF, { side: look.side, sideW: look.sideW }); saveLook(); apply(); });
  $('#drawer').addEventListener('click', e => {
    const b = e.target.closest('.seg button');
    if (b) {
      const k = b.parentElement.dataset.key; look[k] = b.dataset.v;
      if (k === 'collapse' && look.side !== 'expanded') look.side = b.dataset.v;
      saveLook(); apply();
      return;
    }
  });
  $('#size').addEventListener('input', e => { look.size = +e.target.value; saveLook(); apply(); });

  // sidebar resize: drag the edge; drag far left to collapse to icons
  const rz = $('#resizer');
  rz.addEventListener('pointerdown', e => {
    e.preventDefault(); rz.setPointerCapture(e.pointerId); app.classList.add('resizing');
    const left = $('#side').getBoundingClientRect().left;
    const move = ev => {
      const w = ev.clientX - left;
      if (w < SIDE_SNAP) { look.side = 'rail'; apply(); }
      else { look.side = 'expanded'; look.sideW = Math.round(Math.min(SIDE_MAX, Math.max(SIDE_MIN, w))); apply(); }
    };
    const up = () => { rz.removeEventListener('pointermove', move); rz.removeEventListener('pointerup', up); app.classList.remove('resizing'); saveLook(); };
    rz.addEventListener('pointermove', move); rz.addEventListener('pointerup', up);
  });
  rz.addEventListener('dblclick', () => { look.sideW = LOOK_DEF.sideW; saveLook(); apply(); });

  // settings
  $('#openSettings').addEventListener('click', openSettings);
  $('#settingsForm').addEventListener('submit', saveSettings);
  $('#sCancel').addEventListener('click', () => $('#settings').close());
  $('#sClose').addEventListener('click', () => $('#settings').close());
  $('#exportBtn').addEventListener('click', exportChats);
  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', e => { const f = e.target.files[0]; if (f) importChats(f); e.target.value = ''; });
  $('#wipeBtn').addEventListener('click', wipe);
  $('#destroyBtn').addEventListener('click', selfDestruct);

  // keyboard
  document.addEventListener('keydown', e => {
    if ($('dialog[open]')) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && e.shiftKey && k === 'n') { e.preventDefault(); newFolder(); }
    else if (mod && k === 'n') { e.preventDefault(); newChat(); }
    else if (mod && k === 'b') { e.preventDefault(); toggleSide(); }
    else if (mod && e.key === ',') { e.preventDefault(); openLook(); }
    else if (e.key === 'Escape') {
      if (!$('#ctx').classList.contains('hide')) { const o = ctxOwner; closeCtx(); if (o) o.focus(); }
      else if (!$('#modelMenu').classList.contains('hide')) { closeMenu(); $('#chip').focus(); }
      else if ($('#drawer').classList.contains('open')) closeLook();
      else if (!$('#toast').classList.contains('hide')) hideToast();
      else if (busy) stop();
    }
  });
  addEventListener('resize', () => { closeCtx(); if (!app.classList.contains('resizing')) apply(); });
}

/* ---------- start ---------- */
bind();
apply();
saveModels();          // rewrites models saved by an older build without their old color field
drawMarks();
renderModels(); renderChats(); renderThread(); syncChrome(); renderPending();
showTtl();
checkServers(true);
$('#input').focus();
(async () => {
  let enc = null;
  if (vaultMode) {
    let r;
    try { r = await vault.chatsLoad(); } catch { r = { ok: false, error: 'unreadable-data' }; }
    if (r && r.ok) { try { enc = r.json ? JSON.parse(r.json) : []; } catch { vaultLocked = 'unreadable-data'; } }
    else if (r && r.error === 'unavailable') vaultMode = false;
    else vaultLocked = (r && r.error) || 'unreadable-data';
  }
  // Readable copies: older builds kept chats in IndexedDB (or, very old ones, in localStorage) before encryption.
  // (in the desktop app, only look if that database exists, so an empty one isn't made again on every start)
  let saved;
  try {
    const exists = !vaultMode || !indexedDB.databases || (await indexedDB.databases()).some(d => d.name === 'hermit');
    saved = exists ? await idb.get('chats') : undefined;
  } catch { saved = undefined; }
  const old = (() => { const v = readLocal('chats'); try { return v == null ? null : JSON.parse(v); } catch { return null; } })();
  const legacy = (Array.isArray(saved) ? saved : []).concat(Array.isArray(old) ? old : []);
  const hadLegacy = saved != null || old != null;
  const byId = new Map();     // the newest copy of each chat wins
  for (const c of (Array.isArray(enc) ? enc : []).concat(legacy)) {
    if (!c || !Array.isArray(c.messages) || !c.messages.length) continue;
    const k = String(c.id || uid()); c.id = k;
    const cur = byId.get(k);
    if (!cur || (+c.updated || 0) > (+cur.updated || 0)) byId.set(k, c);
  }
  const list = [...byId.values()];
  const made = chats;   // chats started before the saved ones finished loading
  chats = list.concat(made.filter(c => !byId.has(c.id)));
  for (const c of chats) {
    if (!c.modelName) { const a = c.messages.slice().reverse().find(m => m.role === 'assistant' && m.modelName); c.modelName = a ? a.modelName : ''; }
    if (!c.modelId && c.modelName) { const r = models.find(m => m.name === c.modelName); if (r) c.modelId = r.id; }
  }
  loaded = true;
  if (vaultLocked) {
    toast({ kind: 'bad', sticky: true, title: 'Your saved chats can’t be opened.',
      text: 'The file is damaged, was encrypted under another Windows account or PC, or its key file is missing. hermit won’t save over it, so new chats aren’t saved for now.' });
  } else if (vaultMode) {
    // move readable chats into the encrypted file, then delete the readable copies
    try {
      if (!(await vault.chatsSave(JSON.stringify(chats)))) throw new Error('not saved');
      if (hadLegacy) { await idb.close(); await vault.chatsScrubLegacy(); try { localStorage.removeItem('chats'); } catch {} }
    } catch { saveFailed(); }
  } else {
    saveChats();
    if (!Array.isArray(saved)) { try { localStorage.removeItem('chats'); } catch {} }
  }
  if (activeId && !chats.some(c => c.id === activeId)) activeId = null;
  renderChats(); if (!busy) renderThread(); syncChrome();
  purgeExpired();
})();

/* ---------- window frame: hermit draws its own buttons and resize edges in the desktop app ---------- */
(() => {
  const api = window.api;
  if (!api || !api.win) return;
  const body = document.body, q = s => document.querySelector(s);
  body.classList.add('framed', 'focused');
  q('#wc').hidden = false; q('#rz').hidden = false;
  q('#wMin').addEventListener('click', () => api.win('min'));
  q('#wMax').addEventListener('click', () => api.win('max'));
  q('#wClose').addEventListener('click', () => api.win('close'));
  q('#bar').addEventListener('dblclick', e => { if (!e.target.closest('button')) api.win('max'); });
  api.onWinState(s => {
    body.classList.toggle('max', s.max); body.classList.toggle('focused', s.focused);
    const b = q('#wMax'), label = s.max ? 'Restore' : 'Maximize';
    b.title = label; b.setAttribute('aria-label', label);
    b.querySelector('use').setAttribute('href', s.max ? '#i-wrestore' : '#i-wmax');
  });
  api.win('state');
  for (const h of document.querySelectorAll('#rz i')) {
    h.addEventListener('pointerdown', e => {
      if (e.button !== 0 || body.classList.contains('max')) return;
      e.preventDefault(); h.setPointerCapture(e.pointerId);
      api.resizeStart(h.dataset.edge);
      let raf = 0;
      const move = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; api.resizeMove(); }); };
      const end = () => {
        h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', end); h.removeEventListener('lostpointercapture', end);
        if (raf) cancelAnimationFrame(raf); api.resizeMove(); api.resizeEnd();
      };
      h.addEventListener('pointermove', move); h.addEventListener('pointerup', end); h.addEventListener('lostpointercapture', end);
    });
  }
})();
setInterval(() => { if (!document.hidden) checkServers(); }, 5000);
setInterval(purgeExpired, 60000);
})();
