const { app, BrowserWindow, Tray, net, nativeImage, shell, session, ipcMain, safeStorage, Menu, screen, systemPreferences, powerMonitor } = require('electron')
const fs = require('fs')
const path = require('path')
const { ElectronBlocker } = require('@ghostery/adblocker-electron')

// UA da Chrome pulito: WhatsApp e login Google rifiutano quello con "Electron"
const UA = app.userAgentFallback.replace(/\s(Electron|wolink)\/\S+/gi, '')
const userFile = n => path.join(app.getPath('userData'), n)
const partitionOf = id => 'persist:svc-' + id
const isSvcId = id => typeof id === 'string' && /^[a-z0-9-]{1,36}$/i.test(id)

// --- adblock (liste Ghostery scaricate al primo avvio, poi in cache su disco) ---
let blocker = null, adblockOn = true
const svcSessions = new Set(), dlSessions = new WeakSet()
// La libreria registra due handler IPC *globali* a ogni sessione abilitata: dal secondo servizio in poi
// ipcMain.handle lancia, l'errore usciva dal listener di web-contents-created e il webview non veniva mai creato
// (la pagina restava appesa). Gli handler sono identici per tutte le sessioni, quindi si rimpiazzano.
// disableBlockingInSession lancia se la sessione non era abilitata. Mai far fallire la creazione di un webview.
const COSMETIC_IPC = ['@ghostery/adblocker/inject-cosmetic-filters', '@ghostery/adblocker/is-mutation-observer-enabled']
const applyBlock = s => {
  if (!blocker) return
  try {
    if (adblockOn && !blocker.isBlockingEnabled(s)) {
      COSMETIC_IPC.forEach(c => ipcMain.removeHandler(c))
      blocker.enableBlockingInSession(s)
    } else if (!adblockOn && blocker.isBlockingEnabled(s)) blocker.disableBlockingInSession(s)
  } catch (e) { console.error('adblock:', e.message) }
}
ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, {
  path: userFile('adblock.bin'), read: fs.promises.readFile, write: fs.promises.writeFile
}).then(b => { blocker = b; svcSessions.forEach(applyBlock) }).catch(e => console.error('adblock non disponibile:', e.message))
ipcMain.on('adblock:set', (_, on) => { adblockOn = !!on; svcSessions.forEach(applyBlock) })

// --- notifiche: silenzia per servizio + non disturbare globale ---
const muted = new Set()
let dnd = false
ipcMain.on('mute:set', (_, id, on) => {
  if (!isSvcId(id)) return
  const s = session.fromPartition(partitionOf(id))
  on ? muted.add(s) : muted.delete(s)
})
ipcMain.on('dnd:set', (_, on) => { dnd = !!on })
let tray = null
ipcMain.on('badge:set', (_, n) => { n = Math.max(0, n | 0); app.setBadgeCount(n); tray?.setTitle(n ? ' ' + n : '') })
ipcMain.on('win:show', () => showWindow())
// aggiornamenti: guarda l'ultima release pubblica; non installa nulla, avvisa e apre la pagina
let upd = null
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false }
async function checkUpdate() {
  try {
    const r = await net.fetch('https://api.github.com/repos/10210STUDIO/wolink/releases/latest', { headers: { 'User-Agent': 'Wolink', Accept: 'application/vnd.github+json' } })
    const j = await r.json(), v = String(j.tag_name || '').replace(/^v/, '')
    if (/^\d+\.\d+\.\d+$/.test(v) && newer(v, app.getVersion())) { upd = { v, url: j.html_url }; win?.webContents.send('cmd', 'update', v) }
  } catch {} // offline o limite di richieste: riprova al prossimo giro
}
ipcMain.on('update:open', () => { if (upd && /^https:\/\/github\.com\/10210STUDIO\/wolink\//.test(upd.url)) shell.openExternal(upd.url) })
ipcMain.handle('update:get', () => upd && upd.v)
ipcMain.on('login:set', (_, on) => app.setLoginItemSettings({ openAtLogin: !!on }))
// blocco automatico: minuti di inattività dell'intero Mac (anche dentro i webview), e blocco schermo/sospensione
let autoLock = 0, lockedIdle = false
ipcMain.on('autolock:set', (_, min) => { autoLock = Number.isFinite(min) && min > 0 ? Math.min(min, 240) : 0 })
const lockNow = () => { if (autoLock && win && !win.isDestroyed()) win.webContents.send('cmd', 'lock') }
setInterval(() => {
  if (!autoLock) return
  const idle = powerMonitor.getSystemIdleTime() >= autoLock * 60
  if (idle && !lockedIdle) lockNow(); lockedIdle = idle
}, 15000)
app.whenReady().then(() => { powerMonitor.on('lock-screen', lockNow); powerMonitor.on('suspend', lockNow) })
ipcMain.handle('touchid:can', () => process.platform === 'darwin' && systemPreferences.canPromptTouchID())
ipcMain.handle('touchid:ask', async () => { try { await systemPreferences.promptTouchID('sbloccare Wolink'); return true } catch { return false } })
ipcMain.handle('login:get', () => app.getLoginItemSettings().openAtLogin)

// app native che Wolink può aprire dalla barra (elenco chiuso: il renderer passa solo la chiave)
const NATIVE_APPS = { Signal: '/Applications/Signal.app', iMessage: '/System/Applications/Messages.app' }
ipcMain.handle('app:open', async (_, key) => {
  const p = Object.hasOwn(NATIVE_APPS, key) && NATIVE_APPS[key]
  if (!p) return 'App non riconosciuta'
  if (!fs.existsSync(p)) return `${key} non è installato (${p})`
  return (await shell.openPath(p)) || '' // stringa vuota = ok
})

// cancella davvero cookie e dati di un servizio rimosso
ipcMain.handle('svc:wipe', async (_, id) => {
  if (!isSvcId(id)) return false
  const s = session.fromPartition(partitionOf(id))
  muted.delete(s); svcSessions.delete(s)
  await s.clearStorageData(); await s.clearCache()
  return true
})

// --- chiave API Anthropic cifrata col portachiavi di macOS ---
const readKey = async () => {
  try { return (await safeStorage.decryptStringAsync(Buffer.from(fs.readFileSync(userFile('ai.key'), 'utf8'), 'base64'))).result } catch { return '' }
}
ipcMain.handle('ai:hasKey', async () => !!(await readKey()))
ipcMain.handle('ai:setKey', async (_, k) => {
  if (!k) { fs.rmSync(userFile('ai.key'), { force: true }); return true }
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return false
  fs.writeFileSync(userFile('ai.key'), (await safeStorage.encryptStringAsync(k)).toString('base64'), { mode: 0o600 })
  return true
})
ipcMain.handle('ai:ask', async (_, question, context) => {
  const key = await readKey()
  if (!key) return { error: 'Manca la chiave API: aprila da Impostazioni.' }
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: 'claude-sonnet-5-5', max_tokens: 1024,
        system: "Sei l'assistente di Wolink. Rispondi in italiano, in modo breve, usando solo il testo della pagina fornito.",
        messages: [{ role: 'user', content: `Testo della pagina:\n${String(context).slice(0, 20000)}\n\nRichiesta: ${question}` }]
      })
    })
    const j = await r.json()
    return r.ok ? { text: j.content.map(c => c.text || '').join('') } : { error: j.error?.message || 'HTTP ' + r.status }
  } catch (e) { return { error: String(e) } }
})

// --- finestra: ricorda posizione, la chiusura nasconde (i servizi restano attivi) ---
let quitting = false, win = null
const boundsFile = userFile('window.json')
function loadBounds() {
  try {
    const b = JSON.parse(fs.readFileSync(boundsFile, 'utf8'))
    const onScreen = screen.getAllDisplays().some(d => {
      const w = d.workArea; return b.x + 50 >= w.x && b.x + 50 < w.x + w.width && b.y >= w.y && b.y < w.y + w.height
    })
    return onScreen ? b : { width: b.width, height: b.height }
  } catch { return {} }
}
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 700, minHeight: 500, ...loadBounds(),
    titleBarStyle: 'hiddenInset', backgroundColor: '#101011',
    webPreferences: { webviewTag: true, contextIsolation: true, nodeIntegration: false, preload: path.join(__dirname, 'preload.js') }
  })
  win.loadFile(path.join(__dirname, 'index.html'))
  win.on('close', e => {
    if (!quitting && process.platform === 'darwin') { e.preventDefault(); win.hide() }
    try { fs.writeFileSync(boundsFile, JSON.stringify(win.getBounds())) } catch {}
  })
  win.on('closed', () => { win = null })
}
const showWindow = () => { if (!win) createWindow(); else { win.show(); win.focus() } }
app.on('before-quit', () => { quitting = true })

app.on('web-contents-created', (_, wc) => {
  // la finestra host non deve poter creare webview con preload o node
  wc.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload
    prefs.nodeIntegration = false; prefs.contextIsolation = true; prefs.sandbox = true
    if (!/^https:\/\//.test(params.src) || !/^persist:svc-/.test(params.partition || '')) e.preventDefault()
  })
  if (wc.getType() !== 'webview') return
  wc.setUserAgent(UA)
  svcSessions.add(wc.session); applyBlock(wc.session)
  // target=_blank e window.open: link esterni nel browser di sistema
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  if (!dlSessions.has(wc.session)) {
    dlSessions.add(wc.session)
    // download senza finestre di dialogo: vanno in Download e si mostrano nel Finder a fine scarico
    wc.session.on('will-download', (_e, item) => {
      const dir = app.getPath('downloads'), ext = path.extname(item.getFilename()), base = path.basename(item.getFilename(), ext) || 'file'
      let dest = path.join(dir, base + ext)
      for (let i = 1; fs.existsSync(dest); i++) dest = path.join(dir, `${base} (${i})${ext}`)
      item.setSavePath(dest)
      item.once('done', (_ev, st) => { if (st === 'completed') shell.showItemInFolder(dest) })
    })
  }
})

// il comando parte solo a pagina caricata; il non-disturbare non porta la finestra in primo piano
function send(...a) {
  const fresh = !win
  if (a[0] !== 'dnd') showWindow()
  if (!win) return
  fresh ? win.webContents.once('did-finish-load', () => win?.webContents.send('cmd', ...a)) : win.webContents.send('cmd', ...a)
}
function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: app.name, submenu: [
      { role: 'about' }, { type: 'separator' },
      { label: 'Impostazioni…', accelerator: 'CmdOrCtrl+,', click: () => send('settings') },
      { label: 'Blocca Wolink', accelerator: 'CmdOrCtrl+L', click: () => send('lock') },
      { type: 'separator' }, { role: 'services' }, { type: 'separator' },
      { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }
    ] },
    { role: 'editMenu' },
    { label: 'Servizi', submenu: [
      { label: 'Cerca nella pagina', accelerator: 'CmdOrCtrl+F', click: () => send('find') },
      { label: 'Cambio rapido', accelerator: 'CmdOrCtrl+K', click: () => send('switch') },
      { label: 'Assistente AI', accelerator: 'CmdOrCtrl+J', click: () => send('ai') },
      { label: 'Gestisci workspace…', accelerator: 'CmdOrCtrl+Shift+W', click: () => send('workspaces') },
      { label: 'Non disturbare', accelerator: 'CmdOrCtrl+Shift+D', click: () => send('dnd') },
      { label: 'Ricarica servizio', accelerator: 'CmdOrCtrl+R', click: () => send('reload') },
      { type: 'separator' },
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => ({ label: 'Servizio ' + n, accelerator: 'CmdOrCtrl+' + n, click: () => send('goto', n) }))
    ] },
    { label: 'Vista', submenu: [{ label: 'Dimensione normale', accelerator: 'CmdOrCtrl+0', click: () => send('zoom', 0) }, { label: 'Ingrandisci', accelerator: 'CmdOrCtrl+Plus', click: () => send('zoom', 1) }, { label: 'Riduci', accelerator: 'CmdOrCtrl+-', click: () => send('zoom', -1) }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
    { role: 'windowMenu' }
  ]))
}

const ALLOWED = ['notifications', 'media', 'clipboard-sanitized-write', 'fullscreen']
app.whenReady().then(() => {
  require('./signal')({ getWin: () => win, canNotify: () => !dnd, showWindow })
  // notifiche/media concessi solo ai servizi; notifiche negate se silenziati o in "non disturbare".
  // Anche il *check* va filtrato: una pagina che ha già il permesso non richiede più nulla.
  app.on('session-created', s => {
    const ok = perm => ALLOWED.includes(perm) && !(perm === 'notifications' && (dnd || muted.has(s)))
    s.setPermissionRequestHandler((_wc, perm, cb) => cb(ok(perm)))
    s.setPermissionCheckHandler((_wc, perm) => ok(perm))
  })
  buildMenu(); createWindow()
  const ti = nativeImage.createFromPath(path.join(__dirname, 'build', 'trayTemplate.png')); ti.setTemplateImage(true)
  tray = new Tray(ti); tray.setToolTip('Wolink')
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Apri Wolink', click: showWindow }, { label: 'Controlla aggiornamenti', click: checkUpdate }, { type: 'separator' }, { label: 'Esci', click: () => app.quit() }]))
  tray.on('click', showWindow)
  setTimeout(checkUpdate, 8000); setInterval(checkUpdate, 6 * 3600e3)
  app.on('activate', showWindow)
})
app.on('window-all-closed', () => process.platform === 'darwin' || app.quit())
