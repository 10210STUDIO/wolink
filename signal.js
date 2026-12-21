// Signal dentro Wolink: Wolink si collega come dispositivo secondario (come Signal Desktop) usando
// `signal-cli`, avviato come processo separato in modalità JSON-RPC. Qui ci sono solo il processo,
// lo storico locale e gli IPC: la cifratura e il protocollo li fa signal-cli.
const { app, ipcMain, safeStorage, Notification, dialog } = require('electron')
const { spawn, execFile } = require('child_process')
const fs = require('fs')
const path = require('path')
const QR = require('qrcode')

const MAX_MSGS = 5000 // messaggi tenuti per chat
const BIN_CANDIDATES = [process.env.WOLINK_SIGNAL_CLI, '/opt/homebrew/bin/signal-cli', '/usr/local/bin/signal-cli', '/opt/local/bin/signal-cli'].filter(Boolean)
const ENV = { ...process.env, PATH: ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', process.env.PATH || ''].join(':') }

module.exports = function setupSignal({ getWin, canNotify, showWindow }) {
  const dir = path.join(app.getPath('userData'), 'signal-cli')
  const storeFile = path.join(app.getPath('userData'), 'signal-chats.bin')
  const bin = BIN_CANDIDATES.find(p => fs.existsSync(p)) || ''
  const st = { status: bin ? 'unlinked' : 'nobin', account: '', qr: '', error: '' }
  let proc = null, linkProc = null, stopping = false, restarts = 0, nextId = 1
  const pending = new Map()
  let chats = {}            // key -> {key,title,group,unread,ts,msgs:[]}
  let names = {}            // key -> titolo noto (rubrica e gruppi)
  let viewing = null, muted = false, saveTimer = null

  // --- storico locale: cifrato col portachiavi di macOS (API asincrone); senza cifratura resta solo in memoria ---
  let storeOk = false, dirty = false, writing = Promise.resolve()
  const canStore = () => storeOk
  // Storico portato da un altro client (signal-import.json + cartella signal-import/): si unisce una volta e il file viene rinominato.
  const importJson = path.join(app.getPath('userData'), 'signal-import.json'), importDir = path.join(app.getPath('userData'), 'signal-import')
  function importFile() {
    if (!fs.existsSync(importJson)) return
    try {
      const inc = JSON.parse(fs.readFileSync(importJson, 'utf8'))
      for (const [key, ic] of Object.entries(inc)) {
        const c = chats[key] ||= { key, group: ic.group, title: ic.title, unread: 0, ts: 0, msgs: [] }
        const have = new Set(c.msgs.map(m => m.id))
        for (const m of ic.msgs) if (!have.has(m.id)) c.msgs.push(m)
        c.msgs.sort((a, b) => a.ts - b.ts); c.ts = Math.max(c.ts, ic.ts || 0)
      }
      fs.renameSync(importJson, importJson + '.done'); dirty = true; save()
    } catch (e) { console.error('import storico:', e.message) }
  }
  async function load() {
    try { storeOk = await safeStorage.isAsyncEncryptionAvailable() } catch { storeOk = false }
    if (!storeOk) return
    try {
      const r = await safeStorage.decryptStringAsync(fs.readFileSync(storeFile))
      chats = JSON.parse(r.result); if (r.shouldReEncrypt) save()
    } catch { chats = {} }
    importFile()
  }
  function flush() {
    if (!storeOk || !dirty) return writing
    dirty = false
    const json = JSON.stringify(chats)
    writing = writing.then(async () => {
      try { const buf = await safeStorage.encryptStringAsync(json); fs.writeFileSync(storeFile + '.tmp', buf, { mode: 0o600 }); fs.renameSync(storeFile + '.tmp', storeFile) } catch { dirty = true }
    })
    return writing
  }
  function save() { dirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(flush, 800) }
  const emit = () => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send('sig:event') }

  const unreadTotal = () => Object.values(chats).reduce((n, c) => n + (c.unread || 0), 0)
  const view = () => ({
    status: st.status, account: st.account, qr: st.qr, error: st.error, total: unreadTotal(), canStore: canStore(),
    chats: Object.values(chats).sort((a, b) => b.ts - a.ts).map(c => ({
      key: c.key, title: c.title, group: !!c.group, unread: c.unread || 0, ts: c.ts,
      last: c.msgs.length ? (c.msgs[c.msgs.length - 1].text || (c.msgs[c.msgs.length - 1].att?.length ? '📎 allegato' : '')) : ''
    })),
    contacts: Object.entries(names).filter(([k]) => !chats[k]).map(([key, title]) => ({ key, title, group: key.startsWith('g:') }))
      .sort((a, b) => a.title.localeCompare(b.title, 'it', { sensitivity: 'base' }))
  })
  const setStatus = (status, error = '') => { st.status = status; st.error = error; emit() }

  // --- processo JSON-RPC ---
  function rpc(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (!proc) return reject(new Error('Signal non è collegato'))
      const id = String(nextId++)
      const t = setTimeout(() => { pending.delete(id); reject(new Error('timeout')) }, 30000)
      pending.set(id, { resolve: v => { clearTimeout(t); resolve(v) }, reject: e => { clearTimeout(t); reject(e) } })
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params, id }) + '\n')
    })
  }

  function handleLine(line) {
    let m; try { m = JSON.parse(line) } catch { return }
    if (m.id != null && pending.has(String(m.id))) {
      const p = pending.get(String(m.id)); pending.delete(String(m.id))
      return m.error ? p.reject(new Error(m.error.message || 'errore')) : p.resolve(m.result)
    }
    if (m.method === 'receive') {
      const env = m.params?.envelope || m.params?.result?.envelope
      if (env) onEnvelope(env)
    }
  }

  function startDaemon() {
    if (proc || !st.account) return
    stopping = false
    const p = spawn(bin, ['-d', dir, '-a', st.account, 'jsonRpc'], { env: ENV, stdio: ['pipe', 'pipe', 'pipe'] })
    proc = p
    let buf = '', errTail = ''
    p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { handleLine(buf.slice(0, i).trim()); buf = buf.slice(i + 1) } })
    p.stderr.on('data', d => { errTail = (errTail + d).slice(-400) })
    p.on('error', e => { proc = null; setStatus('error', 'Impossibile avviare signal-cli: ' + e.message) })
    p.on('exit', code => {
      if (proc === p) proc = null
      for (const x of pending.values()) x.reject(new Error('Signal si è interrotto'))
      pending.clear()
      if (stopping) return
      if (restarts < 3) { restarts++; setStatus('connecting'); setTimeout(startDaemon, 3000 * restarts) }
      else setStatus('error', `signal-cli si è fermato (codice ${code}). ${errTail.trim().split('\n').pop() || ''}`)
    })
    setStatus('connecting')
    setTimeout(async () => { // se dopo 2 s è ancora vivo, è collegato
      if (proc !== p) return
      restarts = 0; setStatus('ready')
      try { await rpc('sendSyncRequest') } catch {}
      setTimeout(refreshNames, 4000); refreshNames()
    }, 2000)
  }

  async function refreshNames() {
    try {
      for (const c of (await rpc('listContacts')) || []) {
        const key = 'p:' + (c.number || c.uuid); if (!c.number && !c.uuid) continue
        const nm = c.nickName || [c.givenName, c.familyName].filter(Boolean).join(' ') || c.name || [c.profile?.givenName, c.profile?.familyName].filter(Boolean).join(' ') || c.number
        names[key] = nm; if (chats[key]) chats[key].title = nm
      }
      for (const g of (await rpc('listGroups')) || []) {
        if (!g.id) continue
        const key = 'g:' + g.id, nm = g.name || 'Gruppo'
        names[key] = nm; if (chats[key]) chats[key].title = nm
      }
      delete names['p:' + st.account]
      save(); emit()
    } catch {}
  }

  // --- messaggi in arrivo / sincronizzati dal telefono ---
  const findMsg = (key, ts) => chats[key]?.msgs.find(x => x.ts === ts)
  function onEnvelope(env) {
    const sm = env.syncMessage?.sentMessage, edit = env.editMessage || sm?.editMessage
    const m = env.dataMessage || sm || edit?.dataMessage
    if (!m) return
    const out = !!sm, g = m.groupInfo?.groupId
    const peer = out ? (sm.destinationNumber || sm.destination || sm.destinationUuid) : (env.sourceNumber || env.source || env.sourceUuid)
    if (!g && !peer) return
    const key = g ? 'g:' + g : 'p:' + peer
    const who = out ? 'me' : (env.sourceName || peer)

    if (m.reaction) { // reazione a un messaggio esistente: non è un messaggio nuovo
      const t = findMsg(key, m.reaction.targetSentTimestamp)
      if (t) { t.react ||= {}; m.reaction.isRemove ? delete t.react[who] : (t.react[who] = m.reaction.emoji); save(); emit() }
      return
    }
    if (m.remoteDelete) {
      const t = findMsg(key, m.remoteDelete.timestamp)
      if (t) { t.text = ''; t.att = []; t.del = true; save(); emit() }
      return
    }
    if (edit) {
      const t = findMsg(key, edit.targetSentTimestamp)
      if (t) { t.text = typeof m.message === 'string' ? m.message : t.text; t.edited = true; save(); emit() }
      return
    }

    const att = [...(m.attachments || []), ...(m.sticker?.attachment ? [m.sticker.attachment] : [])].map(a => ({ id: a.id || '', name: a.filename || a.contentType || 'allegato', type: a.contentType || '', size: a.size || 0 }))
    let text = typeof m.message === 'string' ? m.message : ''
    // menzioni: il testo ha un segnaposto (U+FFFC) per ognuna; da destra a sinistra così gli indici restano validi
    for (const x of [...(m.mentions || [])].sort((a, b) => b.start - a.start)) text = text.slice(0, x.start) + '@' + (x.name || names['p:' + (x.number || x.uuid)] || x.number || 'utente') + text.slice(x.start + x.length)
    if (!text && !att.length) return // ricevute, digitazione ecc.
    const c = chats[key] ||= { key, group: !!g, title: names[key] || (g ? 'Gruppo' : (!out && env.sourceName) || peer), unread: 0, ts: 0, msgs: [] }
    if (!g && !out && env.sourceName && !names[key]) c.title = env.sourceName
    const ts = m.timestamp || env.timestamp || Date.now()
    const id = `${ts}:${out ? 'me' : peer}`
    if (c.msgs.some(x => x.id === id)) return
    const q = m.quote && { text: m.quote.text || '', who: (m.quote.authorNumber || m.quote.author) === st.account ? 'Tu' : (names['p:' + (m.quote.authorNumber || m.quote.author)] || m.quote.authorNumber || '') }
    c.msgs.push({ id, ts, out, by: out ? '' : peer, from: out ? '' : (env.sourceName || env.sourceNumber || ''), text, att, ...(q ? { quote: q } : {}) })
    c.msgs.sort((a, b) => a.ts - b.ts); if (c.msgs.length > MAX_MSGS) c.msgs.splice(0, c.msgs.length - MAX_MSGS)
    c.ts = Math.max(c.ts, ts)
    const w = getWin(), looking = viewing === key && w && w.isVisible() && w.isFocused()
    if (!out && !looking) {
      c.unread = (c.unread || 0) + 1
      if (!muted && canNotify() && Notification.isSupported()) {
        const n = new Notification({ title: c.title, body: text || '📎 allegato', silent: false })
        n.on('click', () => { showWindow(); w?.webContents.send('sig:open', key) })
        n.show()
      }
    }
    save(); emit()
  }

  // --- collegamento (QR) ---
  function startLink() {
    if (linkProc) return
    st.qr = ''; setStatus('linking')
    const p = spawn(bin, ['-d', dir, 'link', '-n', 'Wolink'], { env: ENV, stdio: ['ignore', 'pipe', 'pipe'] })
    linkProc = p
    let buf = '', err = ''
    p.stdout.on('data', async d => {
      buf += d
      const mm = buf.match(/sgnl:\/\/linkdevice\?\S+/)
      if (mm && !st.qr) { try { st.qr = await QR.toDataURL(mm[0], { margin: 1, width: 320 }); emit() } catch (e) { setStatus('error', 'QR non generato: ' + e.message) } }
    })
    p.stderr.on('data', d => { err = (err + d).slice(-400) })
    p.on('error', e => { linkProc = null; setStatus('error', e.message) })
    p.on('exit', code => {
      if (linkProc !== p) return
      linkProc = null
      if (code === 0) detectAccount(true)
      else if (st.status === 'linking') setStatus('unlinked', code === null ? '' : 'Collegamento non riuscito o scaduto. ' + err.trim().split('\n').pop())
    })
  }
  const cancelLink = () => { const p = linkProc; linkProc = null; p?.kill(); if (st.status === 'linking') { st.qr = ''; setStatus('unlinked') } }

  function detectAccount(afterLink) {
    execFile(bin, ['-d', dir, '-o', 'json', 'listAccounts'], { env: ENV, timeout: 20000 }, (e, out) => {
      let acc = ''
      try { acc = JSON.parse(out)[0]?.number || '' } catch {}
      if (!acc) return afterLink ? setStatus('error', 'Collegamento riuscito ma account non trovato') : undefined
      st.account = acc; st.qr = ''
      startDaemon()
    })
  }

  function stopDaemon() { stopping = true; const p = proc; proc = null; p?.kill() }

  async function unlink() {
    cancelLink(); stopDaemon()
    await new Promise(r => execFile(bin, ['-d', dir, '-a', st.account, 'deleteLocalAccountData', '--ignore-registered'], { env: ENV, timeout: 20000 }, () => r()))
    dirty = false; clearTimeout(saveTimer); await writing
    fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(storeFile, { force: true }); fs.rmSync(importDir, { recursive: true, force: true })
    chats = {}; names = {}; st.account = ''; st.qr = ''; setStatus('unlinked')
  }

  // --- IPC ---
  ipcMain.handle('sig:state', () => view())
  ipcMain.handle('sig:msgs', (_, key) => chats[key]?.msgs || [])
  ipcMain.handle('sig:link', () => { if (bin && st.status !== 'ready') startLink() })
  ipcMain.handle('sig:cancel', () => cancelLink())
  ipcMain.handle('sig:unlink', () => unlink())
  ipcMain.handle('sig:retry', () => { restarts = 0; if (st.account) startDaemon(); else detectAccount(true) })
  ipcMain.on('sig:muted', (_, on) => { muted = !!on })
  ipcMain.on('sig:view', (_, key) => {
    viewing = typeof key === 'string' ? key : null
    if (viewing && chats[viewing]?.unread) { chats[viewing].unread = 0; save(); emit() }
  })
  const destOf = key => key.startsWith('g:') ? { groupId: key.slice(2) } : key.startsWith('p:') ? { recipient: [key.slice(2)] } : null
  const MAX_FILE = 100 * 1024 * 1024
  // opts: { quote: {id, by, text} } risposta a un messaggio · { voice: true } nota vocale
  async function doSend(key, text, files, opts = {}) {
    text = String(text || '').trim(); files = Array.isArray(files) ? files.filter(f => typeof f === 'string') : []
    if ((!text && !files.length) || typeof key !== 'string') return { error: 'messaggio vuoto' }
    if (st.status !== 'ready') return { error: 'Signal non è collegato' }
    const dest = destOf(key); if (!dest) return { error: 'chat non valida' }
    for (const f of files) { try { const x = fs.statSync(f); if (!x.isFile() || x.size > MAX_FILE) return { error: `${path.basename(f)}: file non valido o oltre 100 MB` } } catch { return { error: `${path.basename(f)}: file non leggibile` } } }
    const qm = opts.quote && chats[key]?.msgs.find(x => x.id === opts.quote.id)
    try {
      const r = await rpc('send', { ...dest, message: text, ...(files.length ? { attachments: files } : {}), ...(opts.voice ? { voiceNote: true } : {}),
        ...(qm ? { quoteTimestamp: qm.ts, quoteAuthor: qm.out ? st.account : qm.by, quoteMessage: qm.text || '' } : {}) })
      const ts = r?.timestamp || Date.now()
      const c = chats[key] ||= { key, group: key.startsWith('g:'), title: names[key] || key.slice(2), unread: 0, ts: 0, msgs: [] }
      c.msgs.push({ id: `${ts}:me`, ts, out: true, by: '', from: '', text, att: files.map(f => ({ id: '', name: opts.voice ? 'Messaggio vocale' : path.basename(f), type: opts.voice ? 'audio/mp4' : '', size: fs.statSync(f).size })),
        ...(qm ? { quote: { text: qm.text || '', who: qm.out ? 'Tu' : (qm.from || qm.by) } } : {}) }); c.ts = Math.max(c.ts, ts)
      if (c.msgs.length > MAX_MSGS) c.msgs.splice(0, c.msgs.length - MAX_MSGS)
      save(); emit()
      return { ok: true }
    } catch (e) { return { error: e.message } }
  }
  ipcMain.handle('sig:send', (_, key, text, files, opts) => doSend(key, text, files, { quote: opts?.quote && typeof opts.quote.id === 'string' ? { id: opts.quote.id } : null }))
  ipcMain.handle('sig:voice', async (_, key, buf, quoteId) => {
    if (!(buf instanceof Uint8Array) || !buf.length || buf.length > MAX_FILE) return { error: 'registrazione non valida' }
    const f = path.join(app.getPath('temp'), `wolink-voice-${Date.now()}.m4a`)
    try { fs.writeFileSync(f, buf, { mode: 0o600 }); return await doSend(key, '', [f], { voice: true, quote: typeof quoteId === 'string' ? { id: quoteId } : null }) }
    finally { fs.rmSync(f, { force: true }) }
  })
  // elimina la chat solo in Wolink (signal-cli non può cancellare la conversazione sul telefono); torna se arriva un nuovo messaggio
  ipcMain.handle('sig:delChat', (_, key) => {
    const c = typeof key === 'string' && chats[key]; if (!c) return { error: 'chat non trovata' }
    for (const m of c.msgs) for (const a of m.att || []) if (a.file) fs.rmSync(path.join(importDir, path.basename(a.file)), { force: true })
    delete chats[key]; if (viewing === key) viewing = null; save(); emit(); return { ok: true }
  })
  // modifica / eliminazione per tutti: solo i propri messaggi
  ipcMain.handle('sig:edit', async (_, key, msgId, text) => {
    const m = chats[key]?.msgs.find(x => x.id === msgId), dest = typeof key === 'string' && destOf(key); text = String(text || '').trim()
    if (!m || !m.out || m.del || !text || !dest || st.status !== 'ready') return { error: 'modifica non possibile' }
    try { await rpc('send', { ...dest, message: text, editTimestamp: m.ts }); m.text = text; m.edited = true; save(); emit(); return { ok: true } } catch (e) { return { error: e.message } }
  })
  ipcMain.handle('sig:del', async (_, key, msgId) => {
    const m = chats[key]?.msgs.find(x => x.id === msgId), dest = typeof key === 'string' && destOf(key)
    if (!m || !m.out || !dest || st.status !== 'ready') return { error: 'eliminazione non possibile' }
    try { await rpc('remoteDelete', { ...dest, targetTimestamp: m.ts }); m.text = ''; m.att = []; m.del = true; save(); emit(); return { ok: true } } catch (e) { return { error: e.message } }
  })
  ipcMain.handle('sig:pick', async () => {
    const r = await dialog.showOpenDialog(getWin(), { properties: ['openFile', 'multiSelections'] })
    return r.canceled ? [] : r.filePaths
  })
  async function fetchAtt(key, msgId, attId) {
    const m = chats[key]?.msgs.find(x => x.id === msgId), a = m?.att?.find(x => x.id === attId)
    if (!a || !a.id || !/^[\w.-]+$/.test(a.id)) throw new Error('allegato non disponibile')
    if (a.file) return { buf: fs.readFileSync(path.join(importDir, path.basename(a.file))), att: a } // allegato importato, già su disco
    const params = key.startsWith('g:') ? { id: a.id, groupId: key.slice(2) } : { id: a.id, recipient: m.out ? st.account : key.slice(2) }
    const r = await rpc('getAttachment', params)
    if (!r?.data) throw new Error('allegato non scaricabile')
    return { buf: Buffer.from(r.data, 'base64'), att: a }
  }
  ipcMain.handle('sig:att', async (_, key, msgId, attId) => {
    try {
      const { buf, att } = await fetchAtt(key, msgId, attId)
      if (buf.length > 12 * 1024 * 1024) return { error: 'troppo grande per l\'anteprima' }
      return { url: `data:${/^(image|audio)\/[\w.+-]+$/.test(att.type) ? att.type : 'application/octet-stream'};base64,${buf.toString('base64')}` }
    } catch (e) { return { error: e.message } }
  })
  ipcMain.handle('sig:attSave', async (_, key, msgId, attId) => {
    try {
      const { buf, att } = await fetchAtt(key, msgId, attId)
      const r = await dialog.showSaveDialog(getWin(), { defaultPath: path.basename(att.name || 'allegato') })
      if (r.canceled || !r.filePath) return { ok: false }
      fs.writeFileSync(r.filePath, buf); return { ok: true }
    } catch (e) { return { error: e.message } }
  })
  ipcMain.handle('sig:react', async (_, key, msgId, emoji) => {
    const m = chats[key]?.msgs.find(x => x.id === msgId), dest = typeof key === 'string' && destOf(key)
    if (!m || !dest || typeof emoji !== 'string' || [...emoji].length > 2 || st.status !== 'ready') return { error: 'reazione non valida' }
    const remove = m.react?.me === emoji
    try {
      await rpc('sendReaction', { ...dest, emoji, targetAuthor: m.out ? st.account : m.by, targetTimestamp: m.ts, ...(remove ? { remove: true } : {}) })
      m.react ||= {}; remove ? delete m.react.me : (m.react.me = emoji); save(); emit(); return { ok: true }
    } catch (e) { return { error: e.message } }
  })

  load().then(() => { emit(); if (bin) detectAccount(false) }) // se esiste già un account collegato, parte da solo
  let flushed = false
  app.on('before-quit', e => {
    stopDaemon(); linkProc?.kill()
    if (flushed || !dirty) return
    e.preventDefault(); clearTimeout(saveTimer) // prima si salva lo storico, poi si esce davvero
    flush().finally(() => { flushed = true; app.quit() })
  })
}
