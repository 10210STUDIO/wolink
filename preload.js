const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('wolink', {
  setBadge: n => ipcRenderer.send('badge:set', n),
  setMuted: (id, on) => ipcRenderer.send('mute:set', id, on),
  setAdblock: on => ipcRenderer.send('adblock:set', on),
  aiHasKey: () => ipcRenderer.invoke('ai:hasKey'),
  aiSetKey: k => ipcRenderer.invoke('ai:setKey', k),
  aiAsk: (q, c) => ipcRenderer.invoke('ai:ask', q, c),
  onCmd: fn => ipcRenderer.on('cmd', (_, ...a) => fn(...a))
})
