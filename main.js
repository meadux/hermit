'use strict';
// hermit - desktop shell. Network is locked to this computer (127.0.0.1 / localhost).
const { app, BrowserWindow, ipcMain, Menu, session, safeStorage, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const http = require('http');

const LOOPBACK = new Set(['127.0.0.1', 'localhost']);

// A built copy of hermit refuses to start with a debugger or inspector attached: those would expose decrypted chats.
const DEBUG_FLAGS = /^--(remote-debugging-(port|pipe)|inspect(-brk)?|inspect-port|js-flags)(=|$)/;
if (app.isPackaged && process.argv.some(a => DEBUG_FLAGS.test(a))) app.exit(1);

// Keep chats saved by older builds, which used the "Local Chat" folder name.
// For testing on a copy of the data, an unpacked hermit started with --hermit-test can use HERMIT_DATA_DIR,
// another folder named "Local Chat". A built copy ignores both.
const dataOverride = !app.isPackaged && process.argv.includes('--hermit-test') ? process.env.HERMIT_DATA_DIR : '';
app.setPath('userData', dataOverride && path.basename(dataOverride) === 'Local Chat' ? dataOverride : path.join(app.getPath('appData'), 'Local Chat'));

// Taskbar identity. The portable exe unpacks hermit into a new temporary folder on every run, and the window
// belongs to that temporary copy. Without these details Windows pins the temporary file, which is gone once
// hermit closes. A fixed app ID plus a relaunch command makes a pin point at the real exe instead.
const APP_ID = 'local.hermit.app';
const LAUNCHER = app.isPackaged ? (process.env.PORTABLE_EXECUTABLE_FILE || process.execPath) : '';
if (process.platform === 'win32' && LAUNCHER) app.setAppUserModelId(APP_ID);

// One window only: a second copy would find the chat database locked and look empty.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

// Self-destruct: if a wipe could not finish last time, finish it before anything opens the data folder.
const WIPE_FLAG = 'wipe-pending';
const DATA_DIR_NAME = 'Local Chat';
(function finishPendingWipe() {
  const dir = app.getPath('userData');
  if (!gotLock || path.basename(dir) !== DATA_DIR_NAME) return;
  try { if (fs.existsSync(path.join(dir, WIPE_FLAG))) fs.rmSync(dir, { recursive: true, force: true }); } catch {}
})();

// Turn off Chromium background traffic and block every DNS lookup except localhost.
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('disable-sync');
app.commandLine.appendSwitch('no-pings');
app.commandLine.appendSwitch('no-proxy-server');
app.commandLine.appendSwitch('disable-features', 'Translate,MediaRouter,OptimizationHints,AutofillServerCommunication,SpareRendererForSitePerProcess');
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost');

// Only hermit's own page may use these channels.
const PAGE_URL = pathToFileURL(path.join(__dirname, 'index.html')).href;
const fromApp = e => { const f = e && e.senderFrame; return !!f && !f.parent && f.url.split('#')[0] === PAGE_URL; };
const NOT_ALLOWED = 'Blocked: not hermit\'s own page.';

function isLocal(url) {
  try { const u = new URL(url); return u.protocol === 'http:' && LOOPBACK.has(u.hostname); } catch { return false; }
}
function safeHeaders(h) {
  const out = {};
  if (h && typeof h === 'object' && typeof h.Authorization === 'string') out.Authorization = h.Authorization;
  return out;
}
function errText(e) {
  return e && e.message ? e.message : String(e);
}

// Requests to the model go out on a plain connection that can only reach this computer:
// no proxy (whatever the environment says), no redirects, and "localhost" never goes through DNS or the hosts file.
const localAgent = new http.Agent({ keepAlive: false });
function loopbackLookup(host, opts, cb) {
  if (typeof opts === 'function') { cb = opts; opts = {}; }
  const list = [{ address: '127.0.0.1', family: 4 }, { address: '::1', family: 6 }];
  if (opts && opts.all) cb(null, list); else cb(null, list[0].address, list[0].family);
}
function localRequest(url, { method = 'GET', headers = {}, body = null, signal, timeout } = {}) {
  return new Promise((resolve, reject) => {
    if (!isLocal(url)) { reject(new Error('Blocked: only 127.0.0.1 / localhost is allowed.')); return; }
    const u = new URL(url);
    const req = http.request({
      host: u.hostname === 'localhost' ? 'localhost' : '127.0.0.1',
      port: u.port || 80, path: u.pathname + u.search, method, headers,
      agent: localAgent, lookup: loopbackLookup, signal
    }, resolve);
    if (timeout) req.setTimeout(timeout, () => req.destroy(new Error('Timed out after ' + timeout / 1000 + ' s')));
    req.on('error', reject);
    req.end(body);
  });
}
function readAll(res) {
  return new Promise((resolve, reject) => {
    const parts = []; res.on('data', d => parts.push(d)); res.on('end', () => resolve(Buffer.concat(parts).toString('utf8'))); res.on('error', reject);
  });
}

const aborts = new Map();
const abortAll = () => { for (const ac of aborts.values()) { try { ac.abort(); } catch {} } };

ipcMain.handle('get-json', async (e, url, headers) => {
  if (!fromApp(e)) throw new Error(NOT_ALLOWED);
  if (!isLocal(url)) throw new Error('Blocked: only 127.0.0.1 / localhost is allowed.');
  try {
    const r = await localRequest(url, { headers: safeHeaders(headers), timeout: 6000 });
    const text = await readAll(r);
    if (r.statusCode < 200 || r.statusCode > 299) throw new Error('HTTP ' + r.statusCode);
    return JSON.parse(text);
  } catch (e) { throw new Error(errText(e)); }
});

ipcMain.handle('stream', async (e, id, url, body, headers) => {
  if (!fromApp(e)) throw new Error(NOT_ALLOWED);
  if (!isLocal(url)) throw new Error('Blocked: only 127.0.0.1 / localhost is allowed.');
  const ac = new AbortController();
  aborts.set(id, ac);
  try {
    const data = Buffer.from(JSON.stringify(body), 'utf8');
    const r = await localRequest(url, {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json', 'Content-Length': data.length }, safeHeaders(headers)),
      body: data,
      signal: ac.signal
    });
    if (r.statusCode < 200 || r.statusCode > 299) {
      const t = await readAll(r).catch(() => '');
      throw new Error('HTTP ' + r.statusCode + (t ? ': ' + t.slice(0, 300) : ''));
    }
    const dec = new TextDecoder();
    for await (const value of r) {
      if (!e.sender.isDestroyed()) e.sender.send('stream-data', id, dec.decode(value, { stream: true }));
    }
    const tail = dec.decode();
    if (tail && !e.sender.isDestroyed()) e.sender.send('stream-data', id, tail);
    return { ok: true };
  } catch (err) {
    if (ac.signal.aborted || (err && err.name === 'AbortError')) return { ok: true, aborted: true };
    throw new Error(errText(err));
  } finally {
    aborts.delete(id);
  }
});

ipcMain.on('abort', (e, id) => { if (!fromApp(e)) return; const ac = aborts.get(id); if (ac) ac.abort(); });

// Window buttons and edge resizing. The window has no Windows frame (so its corners can be rounder),
// so the page draws the buttons and resize edges and asks for these.
const winOf = e => (fromApp(e) ? BrowserWindow.fromWebContents(e.sender) : null);
const sendState = win => { if (!win.isDestroyed()) win.webContents.send('win-state', { max: win.isMaximized() || win.isFullScreen(), focused: win.isFocused() }); };
ipcMain.on('win', (e, action) => {
  const win = winOf(e); if (!win) return;
  if (action === 'min') win.minimize();
  else if (action === 'max') { if (win.isMaximized()) win.unmaximize(); else win.maximize(); }
  else if (action === 'close') win.close();
  else if (action === 'state') sendState(win);
});
const EDGES = new Set(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']);
let sizing = null;
ipcMain.on('resize-start', (e, edge) => {
  const win = winOf(e); if (!win || !EDGES.has(edge) || win.isMaximized() || win.isFullScreen()) return;
  sizing = { win, edge, from: screen.getCursorScreenPoint(), b: win.getBounds() };
});
ipcMain.on('resize-move', (e) => {
  if (!sizing || winOf(e) !== sizing.win || sizing.win.isDestroyed()) return;
  const { win, edge, from, b } = sizing, p = screen.getCursorScreenPoint();
  const [minW, minH] = win.getMinimumSize();
  const dx = p.x - from.x, dy = p.y - from.y;
  let { x, y, width, height } = b;
  if (edge.includes('e')) width = Math.max(minW, b.width + dx);
  if (edge.includes('s')) height = Math.max(minH, b.height + dy);
  if (edge.includes('w')) { width = Math.max(minW, b.width - dx); x = b.x + b.width - width; }
  if (edge.includes('n')) { height = Math.max(minH, b.height - dy); y = b.y + b.height - height; }
  win.setBounds({ x, y, width, height });
});
ipcMain.on('resize-end', () => { sizing = null; });

// ---------- encrypted chats ----------
// Chats live in one file, chats.enc, sealed with AES-256-GCM. Its key is random and is stored in chat-key,
// encrypted by Windows for this user account (DPAPI, through safeStorage), so nobody needs to type a password.
// Copying the folder to another PC or account, or reading it from a backup, gives only unreadable bytes.
const VAULT_MAGIC = Buffer.from('HRMT', 'ascii');
const VAULT_AAD = Buffer.from('hermit-chats-v1', 'utf8');
const PREFS_AAD = Buffer.from('hermit-prefs-v1', 'utf8');   // settings, models, folders: same key, separate file
const vaultFiles = () => { const d = app.getPath('userData'); return { key: path.join(d, 'chat-key'), data: path.join(d, 'chats.enc'), prefs: path.join(d, 'prefs.enc') }; };
let vaultKey = null, vaultErr = '', vaultClosed = false;
async function writeAtomic(file, buf) {
  const tmp = file + '.tmp';
  const fh = await fs.promises.open(tmp, 'w');
  try { await fh.writeFile(buf); await fh.sync(); } finally { await fh.close(); }
  await fs.promises.rename(tmp, file);
}
function writeAtomicSync(file, buf) {
  const tmp = file + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeFileSync(fd, buf); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}
function openVault() {
  if (vaultKey || vaultErr) return;
  const f = vaultFiles();
  if (!safeStorage.isEncryptionAvailable()) { vaultErr = 'unavailable'; return; }
  try {
    if (fs.existsSync(f.key)) {
      const k = Buffer.from(safeStorage.decryptString(fs.readFileSync(f.key)), 'base64');
      if (k.length !== 32) throw new Error('bad key');
      vaultKey = k;
    } else if (fs.existsSync(f.data) || fs.existsSync(f.prefs)) {
      vaultErr = 'missing-key';           // never make a new key over files sealed with the old one
    } else {
      const k = crypto.randomBytes(32);
      writeAtomicSync(f.key, safeStorage.encryptString(k.toString('base64')));
      vaultKey = k;
    }
  } catch { vaultErr = 'unreadable-key'; }
}
function seal(text, aad = VAULT_AAD) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', vaultKey, iv);
  c.setAAD(aad);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([VAULT_MAGIC, Buffer.from([1]), iv, c.getAuthTag(), body]);
}
function unseal(buf, aad = VAULT_AAD) {
  if (buf.length < 33 || !buf.subarray(0, 4).equals(VAULT_MAGIC) || buf[4] !== 1) throw new Error('not a hermit file');
  const d = crypto.createDecipheriv('aes-256-gcm', vaultKey, buf.subarray(5, 17));
  d.setAAD(aad);
  d.setAuthTag(buf.subarray(17, 33));
  return Buffer.concat([d.update(buf.subarray(33)), d.final()]).toString('utf8');
}
ipcMain.handle('chats-load', async (e) => {
  if (!fromApp(e)) return { ok: false, error: 'blocked' };
  openVault();
  if (vaultErr) return { ok: false, error: vaultErr };
  const f = vaultFiles();
  if (!fs.existsSync(f.data)) return { ok: true, json: null };
  try { return { ok: true, json: unseal(await fs.promises.readFile(f.data)) }; }
  catch { vaultErr = 'unreadable-data'; return { ok: false, error: vaultErr }; }
});
// Saves run one at a time and in the order they were asked for.
let saveChain = Promise.resolve();
ipcMain.handle('chats-save', (e, json) => {
  if (!fromApp(e) || typeof json !== 'string') return false;
  const run = saveChain.catch(() => {}).then(async () => {
    if (vaultClosed) return false;
    openVault();
    if (vaultErr) return false;
    await writeAtomic(vaultFiles().data, seal(json));
    return true;
  });
  saveChain = run;
  return run.catch(() => false);
});
// Settings load synchronously so the window opens with the right theme and sidebar; they are small.
let prefsErr = '';
ipcMain.on('prefs-load', (e) => {
  if (!fromApp(e)) { e.returnValue = { ok: false, error: 'blocked' }; return; }
  openVault();
  if (vaultErr) { e.returnValue = { ok: false, error: vaultErr }; return; }
  const f = vaultFiles().prefs;
  try { e.returnValue = fs.existsSync(f) ? { ok: true, json: unseal(fs.readFileSync(f), PREFS_AAD) } : { ok: true, json: null }; }
  catch { prefsErr = 'unreadable-data'; e.returnValue = { ok: false, error: prefsErr }; }
});
let prefsChain = Promise.resolve();
ipcMain.handle('prefs-save', (e, json) => {
  if (!fromApp(e) || typeof json !== 'string') return false;
  const run = prefsChain.catch(() => {}).then(async () => {
    if (vaultClosed || prefsErr) return false;
    openVault();
    if (vaultErr) return false;
    await writeAtomic(vaultFiles().prefs, seal(json, PREFS_AAD));
    return true;
  });
  prefsChain = run;
  return run.catch(() => false);
});
// After chats from an older build have been moved into chats.enc, delete the readable copy they came from.
ipcMain.handle('chats-scrub-legacy', async (e) => {
  if (!fromApp(e)) return false;
  try { await session.defaultSession.clearStorageData({ storages: ['indexdb'] }); return true; } catch { return false; }
});

// Erase every chat, image and setting, delete the data folder, then quit.
ipcMain.handle('self-destruct', async (e) => {
  if (!fromApp(e)) return false;
  vaultClosed = true;
  abortAll();
  const dir = app.getPath('userData');
  try { await session.defaultSession.clearStorageData(); } catch {}
  try { await session.defaultSession.clearCache(); } catch {}
  if (path.basename(dir) === DATA_DIR_NAME) {
    try { fs.writeFileSync(path.join(dir, WIPE_FLAG), '1'); } catch {}
    // cmd would expand % and act on & | ^ in the path; for such a path the next start finishes the wipe instead
    if (process.platform === 'win32' && /^[^"%^&|<>!\r\n]+$/.test(dir)) {
      // Files are locked while hermit runs, so a hidden helper deletes the folder a few seconds after exit.
      try {
        spawn('cmd.exe', ['/d', '/c', 'ping -n 4 127.0.0.1 >nul & rmdir /s /q "' + dir + '"'],
          { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref();
      } catch {}
    }
  }
  setTimeout(() => app.exit(0), 200);
  return true;
});

let mainWin = null;
function createWindow() {
  const win = new BrowserWindow({
    width: 1240, height: 800, minWidth: 520, minHeight: 380,
    // hermit draws its own window (rounded corners, buttons, resize edges): Windows can't round past 8px
    frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: true,
    title: 'hermit',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,          // spellcheck would download dictionaries from the internet
      webviewTag: false
    }
  });
  win.setMenuBarVisibility(false);
  if (process.platform === 'win32' && LAUNCHER) {
    win.setAppDetails({ appId: APP_ID, appIconPath: LAUNCHER, appIconIndex: 0, relaunchCommand: '"' + LAUNCHER + '"', relaunchDisplayName: 'hermit' });
  }
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (ev) => ev.preventDefault());
  win.webContents.on('will-attach-webview', (ev) => ev.preventDefault());
  // A reload drops the page that was reading the reply; stop the model instead of letting it run on.
  win.webContents.on('did-start-loading', abortAll);
  win.on('closed', () => { abortAll(); if (mainWin === win) mainWin = null; });
  for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'focus', 'blur']) win.on(ev, () => sendState(win));
  win.loadFile(path.join(__dirname, 'index.html'));
  mainWin = win;
}

app.on('second-instance', () => {
  if (!mainWin) return;
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.focus();
});

app.whenReady().then(() => {
  if (!gotLock) return;
  const ses = session.defaultSession;
  // Spellchecker dictionaries are fetched from Google by default: disable and point the URL at nothing.
  ses.setSpellCheckerEnabled(false);
  ses.setSpellCheckerLanguages([]);
  ses.setSpellCheckerDictionaryDownloadURL('http://127.0.0.1:1/');
  // Deny every permission except clipboard writes (Copy buttons).
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'clipboard-sanitized-write'));
  ses.setPermissionCheckHandler((_wc, perm) => perm === 'clipboard-sanitized-write');
  // Hard block: anything that is not a local file or a loopback address is cancelled.
  ses.webRequest.onBeforeRequest((details, cb) => {
    const u = details.url;
    if (u.startsWith('file:') || u.startsWith('data:') || u.startsWith('blob:') || u.startsWith('devtools:')) return cb({});
    cb({ cancel: !isLocal(u) });
  });

  // No visible menu bar; these keep the usual editing and zoom shortcuts working.
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'zoomIn' }, { role: 'zoomIn', accelerator: 'CommandOrControl+=', visible: false }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'togglefullscreen' }] }
  ]));
  createWindow();
});

app.on('window-all-closed', () => app.quit());
