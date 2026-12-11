'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const handlers = new Map();
ipcRenderer.on('stream-data', (_e, id, chunk) => { const h = handlers.get(id); if (h) h(chunk); });

contextBridge.exposeInMainWorld('api', {
  getJSON: (url, headers) => ipcRenderer.invoke('get-json', url, headers),
  stream: (id, url, body, headers, onChunk) => {
    handlers.set(id, onChunk);
    return ipcRenderer.invoke('stream', id, url, body, headers).finally(() => handlers.delete(id));
  },
  abort: (id) => ipcRenderer.send('abort', id),
  win: (action) => ipcRenderer.send('win', String(action)),
  onWinState: (cb) => ipcRenderer.on('win-state', (_e, s) => cb({ max: !!(s && s.max), focused: !!(s && s.focused) })),
  resizeStart: (edge) => ipcRenderer.send('resize-start', String(edge)),
  resizeMove: () => ipcRenderer.send('resize-move'),
  resizeEnd: () => ipcRenderer.send('resize-end'),
  chatsLoad: () => ipcRenderer.invoke('chats-load'),
  chatsSave: (json) => ipcRenderer.invoke('chats-save', String(json)),
  chatsScrubLegacy: () => ipcRenderer.invoke('chats-scrub-legacy'),
  // read once, before the page draws anything, so settings are in place from the first frame
  prefsLoad: () => ipcRenderer.sendSync('prefs-load'),
  prefsSave: (json) => ipcRenderer.invoke('prefs-save', String(json)),
  selfDestruct: () => ipcRenderer.invoke('self-destruct')
});
