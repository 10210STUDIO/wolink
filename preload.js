const { contextBridge, ipcRenderer, webUtils } = require('electron')
contextBridge.exposeInMainWorld('wolink', {
  setBadge: n => ipcRenderer.send('badge:set', n),
  setMuted: (id, on) => ipcRenderer.send('mute:set', id, on),
  setDnd: on => ipcRenderer.send('dnd:set', on),
  setAdblock: on => ipcRenderer.send('adblock:set', on),
  setLogin: on => ipcRenderer.send('login:set', on),
  getLogin: () => ipcRenderer.invoke('login:get'),
  setAutoLock: m => ipcRenderer.send('autolock:set', m),
  canTouchId: () => ipcRenderer.invoke('touchid:can'), touchId: () => ipcRenderer.invoke('touchid:ask'),
  showWin: () => ipcRenderer.send('win:show'), openUpdate: () => ipcRenderer.send('update:open'), getUpdate: () => ipcRenderer.invoke('update:get'),
  openApp: k => ipcRenderer.invoke('app:open', k),
  sig: {
    state: () => ipcRenderer.invoke('sig:state'), msgs: k => ipcRenderer.invoke('sig:msgs', k), send: (k, t, f, o) => ipcRenderer.invoke('sig:send', k, t, f, o), voice: (k, buf, q) => ipcRenderer.invoke('sig:voice', k, buf, q),
    delChat: k => ipcRenderer.invoke('sig:delChat', k), edit: (k, m, t) => ipcRenderer.invoke('sig:edit', k, m, t), del: (k, m) => ipcRenderer.invoke('sig:del', k, m),
    pick: () => ipcRenderer.invoke('sig:pick'), pathOf: f => webUtils.getPathForFile(f), att: (k, m, a) => ipcRenderer.invoke('sig:att', k, m, a),
    attSave: (k, m, a) => ipcRenderer.invoke('sig:attSave', k, m, a), react: (k, m, e) => ipcRenderer.invoke('sig:react', k, m, e),
    link: () => ipcRenderer.invoke('sig:link'), cancel: () => ipcRenderer.invoke('sig:cancel'), unlink: () => ipcRenderer.invoke('sig:unlink'),
    retry: () => ipcRenderer.invoke('sig:retry'), muted: on => ipcRenderer.send('sig:muted', on), view: k => ipcRenderer.send('sig:view', k),
    onEvent: fn => ipcRenderer.on('sig:event', () => fn()), onOpen: fn => ipcRenderer.on('sig:open', (_, k) => fn(k))
  },
  wipe: id => ipcRenderer.invoke('svc:wipe', id),
  aiHasKey: () => ipcRenderer.invoke('ai:hasKey'),
  aiSetKey: k => ipcRenderer.invoke('ai:setKey', k),
  aiAsk: (q, c) => ipcRenderer.invoke('ai:ask', q, c),
  onCmd: fn => ipcRenderer.on('cmd', (_, ...a) => fn(...a))
})
