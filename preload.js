const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('wolink', {
  setBadge: n => ipcRenderer.send('badge:set', n),
  setMuted: (id, on) => ipcRenderer.send('mute:set', id, on),
  setDnd: on => ipcRenderer.send('dnd:set', on),
  setAdblock: on => ipcRenderer.send('adblock:set', on),
  setLogin: on => ipcRenderer.send('login:set', on),
  getLogin: () => ipcRenderer.invoke('login:get'),
  openApp: k => ipcRenderer.invoke('app:open', k),
  wipe: id => ipcRenderer.invoke('svc:wipe', id),
  aiHasKey: () => ipcRenderer.invoke('ai:hasKey'),
  aiSetKey: k => ipcRenderer.invoke('ai:setKey', k),
  aiAsk: (q, c) => ipcRenderer.invoke('ai:ask', q, c),
  onCmd: fn => ipcRenderer.on('cmd', (_, ...a) => fn(...a))
})
