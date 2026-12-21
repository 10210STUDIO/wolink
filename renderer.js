const $ = id => document.getElementById(id)
const store = (k, d) => JSON.parse(localStorage.getItem(k) || d)
let services = store('wolink.services', '[]') // {id,name,url,ws,muted,icon}
const SKINS = [['lanterna', 'Lanterna'], ['banco', 'Banco'], ['resina', 'Resina'], ['scrittoio', 'Scrittoio']]
const prefs = { adblock: true, dockBadge: true, dnd: false, skin: 'lanterna', autolock: 5, ...store('wolink.prefs', '{}') }
if (!SKINS.some(s => s[0] === prefs.skin)) prefs.skin = SKINS[0][0] // valore salvato non valido: si mostra (e si seleziona) il default
const applySkin = id => { document.body.dataset.skin = SKINS.some(s => s[0] === id) ? id : SKINS[0][0] }
let active = localStorage.getItem('wolink.active')
// blocco con Touch ID: l'overlay parte già chiuso sopra a tutto; se Touch ID non c'è più, non si resta fuori
async function unlock() { if (!prefs.touchid || !(await wolink.canTouchId())) { $('lock').hidden = true; return } if (await wolink.touchId()) $('lock').hidden = true }
const lock = () => { if (prefs.touchid) $('lock').hidden = false } // nessun prompt: il dito lo metti tu col pulsante
const applyAutoLock = () => wolink.setAutoLock(prefs.touchid ? prefs.autolock : 0)
$('unlock').onclick = unlock; applyAutoLock()
const showUpdate = v => { $('upd').hidden = false; $('upd').textContent = 'Wolink ' + v + ' è disponibile — clic per scaricarla'; $('upd').onclick = () => wolink.openUpdate() }
wolink.getUpdate().then(v => v && showUpdate(v))
lock()
let wsel = localStorage.getItem('wolink.ws') || '' // '' = tutti i workspace
const nodes = new Map(), counts = {}
let dragId = null

const save = () => localStorage.setItem('wolink.services', JSON.stringify(services))
const visible = () => services.filter(s => !wsel || s.ws === wsel)
const pages = () => visible().filter(s => !s.app) // servizi con una pagina: le scorciatoie ad app native non si selezionano
let wsmeta = Object.assign(Object.create(null), store('wolink.wsmeta', '{}')) // nome workspace -> { emoji, color }; le chiavi tengono vivi anche i workspace vuoti
const saveMeta = () => localStorage.setItem('wolink.wsmeta', JSON.stringify(wsmeta))
const ensureWs = n => { if (n && !(n in wsmeta)) { wsmeta[n] = {}; saveMeta() } } // un workspace creato da Aggiungi/Sposta sopravvive anche vuoto
const workspaces = () => [...new Set([...Object.keys(wsmeta), ...services.map(s => s.ws).filter(Boolean)])]
const current = () => { const e = $('wv-' + active); return e?.tagName === 'WEBVIEW' ? e : null } // i pannelli nativi (Signal) non sono webview


function updateBadges() {
  let total = 0
  for (const s of services) {
    const n = counts[s.id] || 0, b = nodes.get(s.id).badge
    b.textContent = n > 99 ? '99+' : n || ''; b.hidden = !n; b.classList.toggle('muted', !!s.muted)
    if (!s.muted) total += n
  }
  wolink.setBadge(prefs.dockBadge ? total : 0)
}

// dopo un cambio di workspace: un servizio visibile, oppure nessuna pagina attiva (workspace vuoto)
function syncView() {
  renderBar()
  if (pages().some(s => s.id === active)) return
  if (pages()[0]) return select(pages()[0].id)
  active = null
  document.querySelectorAll('.svc,webview,.sigpane').forEach(el => el.classList.remove('on'))
  nodes.forEach(n => n.sig?.show(false))
  $('empty').hidden = false; $('find').hidden = true
}

function renderBar() {
  $('list').replaceChildren(...visible().map(s => nodes.get(s.id).btn))
  const m = wsmeta[wsel] || {}
  $('ws').textContent = wsel ? (m.emoji || wsel[0].toUpperCase()) : '∗'
  $('ws').title = 'Workspace: ' + (wsel || 'tutti') + ' (clic = cambia, tasto destro = personalizza)'
  document.body.style.setProperty('--ws', wsel && m.color ? m.color : '')
  $('wslist').replaceChildren(...workspaces().map(w => Object.assign(document.createElement('option'), { value: w })))
}

function mount(s) {
  const btn = document.createElement('button')
  btn.className = 'svc'; btn.id = 'btn-' + s.id; btn.title = s.name; btn.draggable = true
  const letter = document.createElement('span'); letter.textContent = s.name[0].toUpperCase()
  const bdg = document.createElement('i'); bdg.className = 'badge'; bdg.id = 'b-' + s.id; bdg.hidden = true
  btn.append(letter, bdg)
  const setIcon = url => { const img = new Image(); img.src = url; img.onload = () => btn.firstElementChild.replaceWith(img) }
  if (s.icon) setIcon(s.icon)
  btn.classList.toggle('muted', !!s.muted)
  btn.onclick = () => s.app ? openNative(s.app) : select(s.id)
  btn.oncontextmenu = e => { e.preventDefault(); menu(e, s) }
  btn.ondragstart = () => { dragId = s.id; btn.classList.add('dragging') }
  btn.ondragend = () => btn.classList.remove('dragging')
  btn.ondragover = e => e.preventDefault()
  btn.ondrop = e => {
    e.preventDefault()
    if (!dragId || dragId === s.id) return
    const from = services.findIndex(x => x.id === dragId), [m] = services.splice(from, 1)
    services.splice(services.findIndex(x => x.id === s.id), 0, m)
    save(); renderBar()
  }
  if (s.app) { nodes.set(s.id, { btn, wv: null, badge: bdg }); return }
  if (s.native === 'signal') {
    const sig = createSignalPane(s, { setUnread: n => { counts[s.id] = n; updateBadges() }, error: m => alert(m), focus: () => select(s.id) })
    $('views').append(sig.el); nodes.set(s.id, { btn, wv: null, badge: bdg, sig }); wolink.sig.muted(!!s.muted); return
  }
  const wv = document.createElement('webview')
  wv.id = 'wv-' + s.id; wv.src = s.url
  wv.setAttribute('allowpopups', '') // senza, i link target=_blank vengono bloccati prima del gestore che li manda al browser
  wv.setAttribute('webpreferences', 'backgroundThrottling=no') // la finestra nascosta non deve rallentare le chat
  wv.setAttribute('partition', 'persist:svc-' + s.id) // sessione e cookie isolati per account
  wv.addEventListener('page-title-updated', e => { counts[s.id] = unread(e.title); updateBadges() })
  wv.addEventListener('page-favicon-updated', e => { s.icon = e.favicons[0]; save(); setIcon(s.icon) })
  wv.addEventListener('dom-ready', () => {
    wv.ready = true; wv.setAudioMuted(!!s.muted); wv.setZoomLevel(s.zoom || 0)
    // il clic su una notifica porta Wolink in primo piano su questo servizio
    wv.executeJavaScript(`(()=>{const N=window.Notification;if(!N||N.__wl)return;class W extends N{constructor(t,o){super(t,o);this.addEventListener('click',()=>console.log('__wolink_click__'))}};W.__wl=1;window.Notification=W})()`).catch(() => {})
  })
  wv.addEventListener('console-message', e => { if (e.message === '__wolink_click__') { wolink.showWin(); select(s.id) } })
  $('views').append(wv)
  nodes.set(s.id, { btn, wv, badge: bdg })
  wolink.setMuted(s.id, !!s.muted)
}

function select(id) {
  active = id; localStorage.setItem('wolink.active', id)
  document.querySelectorAll('.svc,webview,.sigpane').forEach(el => el.classList.toggle('on', el.id.endsWith('-' + id)))
  nodes.forEach((n, k) => n.sig?.show(k === id))
  $('empty').hidden = true
  current()?.focus()
}

async function remove(id) {
  services = services.filter(s => s.id !== id); save()
  const { btn, wv, sig } = nodes.get(id); btn.remove(); wv?.remove(); sig?.el.remove(); nodes.delete(id)
  delete counts[id]; updateBadges()
  if (wsel && !visible().length) wsel = ''
  renderBar()
  if (active === id) pages()[0] ? select(pages()[0].id) : ($('empty').hidden = false)
  if (sig) await sig.unlink()
  // prima si distrugge la pagina, poi si cancellano cookie e cache: altrimenti potrebbe riscriverli
  await new Promise(r => setTimeout(r, 300))
  try { if (!(await wolink.wipe(id))) throw new Error('wipe rifiutato') } catch (e) { alert('Servizio rimosso, ma non sono riuscito a cancellare i suoi dati di accesso: ' + e.message) }
}

async function openNative(key) {
  const err = await wolink.openApp(key)
  if (err) alert(err)
}

function addNative(name, ws) {
  if (services.some(s => s.native === NATIVE[name])) return alert(name + ' è già nella barra')
  const s = { id: crypto.randomUUID().slice(0, 8), name, native: NATIVE[name], ws: ws || '' }
  services.push(s); ensureWs(s.ws); save(); mount(s); renderBar(); select(s.id)
}

function addApp(name, ws) {
  if (services.some(s => s.app === name)) return alert(name + ' è già nella barra')
  const s = { id: crypto.randomUUID().slice(0, 8), name, app: name, ws: ws || '' }
  services.push(s); ensureWs(s.ws); save(); mount(s); renderBar(); openNative(name)
}

function add(name, url, ws) {
  if (!/^https:\/\//.test(url)) return alert('URL non valido: serve https://')
  const s = { id: crypto.randomUUID().slice(0, 8), name, url, ws: ws || '' }
  services.push(s); ensureWs(s.ws); save(); mount(s); renderBar(); select(s.id)
}

// piccola finestra di input (prompt() non esiste in Electron)
function ask(title, value = '') {
  $('qt').textContent = title; $('qin').value = value; $('qdlg').returnValue = ''; $('qdlg').showModal()
  return new Promise(res => $('qdlg').addEventListener('close', () => res($('qdlg').returnValue === 'ok' ? $('qin').value.trim() : null), { once: true }))
}

function menu(e, s) {
  const items = [
    [s.muted ? 'Riattiva notifiche' : 'Silenzia', () => {
      s.muted = !s.muted; save(); wolink.setMuted(s.id, s.muted); if (s.native) wolink.sig.muted(s.muted)
      const n = nodes.get(s.id); n.btn.classList.toggle('muted', s.muted); n.wv?.ready && n.wv.setAudioMuted(s.muted); updateBadges()
    }],
    ...(s.app || s.native ? [] : [['Ricarica', () => nodes.get(s.id).wv.reload()]]),
    ['Rinomina…', async () => { const n = await ask('Nome del servizio', s.name); if (n) { s.name = n; save(); nodes.get(s.id).btn.title = n; nodes.get(s.id).btn.firstElementChild.tagName === 'SPAN' && (nodes.get(s.id).btn.firstElementChild.textContent = n[0].toUpperCase()) } }],
    ['Sposta in workspace…', async () => { const w = await ask('Workspace (vuoto = nessuno)', s.ws); if (w !== null) { s.ws = w; ensureWs(w); save(); syncView() } }],
    ['Rimuovi', () => { if (confirm(`Rimuovere ${s.name} e i suoi dati di accesso?`)) remove(s.id) }]
  ]
  $('ctx').replaceChildren(...items.map(([t, fn]) => Object.assign(document.createElement('button'), { textContent: t, onclick: fn })))
  Object.assign($('ctx').style, { left: e.clientX + 'px', top: e.clientY + 'px' }); $('ctx').hidden = false
}
addEventListener('click', () => ($('ctx').hidden = true), true)

// workspace: clic sul tasto in alto cicla fra "tutti" e i workspace
$('ws').onclick = () => {
  const all = ['', ...workspaces()]; wsel = all[(all.indexOf(wsel) + 1) % all.length]
  localStorage.setItem('wolink.ws', wsel); syncView()
}

// gestione workspace: nome, emoji, colore, nuovo, elimina
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props)
function wsRow(orig, m = {}) {
  const r = el('div', { className: 'wsrow' }); r.dataset.orig = orig
  const emoji = el('input', { className: 'ws-emoji', value: m.emoji || '', maxLength: 4, placeholder: '🙂' })
  const color = el('input', { type: 'color', className: 'ws-color', value: m.color || '#6c8cff' })
  const name = el('input', { className: 'ws-name', value: orig || 'Nuovo', placeholder: 'Nome' })
  const cnt = el('small', { textContent: orig ? services.filter(s => s.ws === orig).length + ' serv.' : '' })
  const del = el('button', { type: 'button', textContent: '🗑', title: 'Elimina (i servizi restano, senza workspace)' })
  del.onclick = () => { r.classList.toggle('del'); r.dataset.del = r.classList.contains('del') ? '1' : '' }
  r.append(emoji, color, name, cnt, del); return r
}
function openWs() {
  $('wsrows').replaceChildren(...workspaces().map(w => wsRow(w, wsmeta[w])))
  $('wsdlg').returnValue = ''; $('wsdlg').showModal()
}
$('ws').oncontextmenu = e => { e.preventDefault(); openWs() }
$('wsnew').onclick = () => { const r = wsRow('', { color: '#6c8cff' }); $('wsrows').append(r); r.querySelector('.ws-name').select() }
$('wsdlg').addEventListener('close', () => {
  if ($('wsdlg').returnValue !== 'ok') return
  const rows = [...$('wsrows').children].filter(r => !r.dataset.del)
  const want = r => r.querySelector('.ws-name').value.trim()
  const taken = new Set(), map = new Map(), meta = Object.create(null)
  const claim = (r, n) => {
    taken.add(n); if (r.dataset.orig) map.set(r.dataset.orig, n)
    meta[n] = { emoji: r.querySelector('.ws-emoji').value.trim(), color: r.querySelector('.ws-color').value }
  }
  // prima chi tiene il proprio nome (o lo lascia vuoto), poi chi rinomina: se il nome nuovo è già preso si tiene il vecchio
  const keep = rows.filter(r => !want(r) || want(r) === r.dataset.orig), ren = rows.filter(r => !keep.includes(r))
  keep.forEach(r => r.dataset.orig && claim(r, r.dataset.orig))
  for (const r of ren) {
    const n = want(r), o = r.dataset.orig
    const pick = !taken.has(n) ? n : o && !taken.has(o) ? o : null
    if (pick) claim(r, pick)
  }
  services.forEach(s => { if (s.ws) s.ws = map.get(s.ws) || '' })
  wsel = wsel ? map.get(wsel) || '' : ''; localStorage.setItem('wolink.ws', wsel)
  wsmeta = meta; saveMeta(); save(); syncView()
})

// aggiungi
let preset = null
for (const n of [...Object.keys(PRESETS), ...APPS, ...Object.keys(NATIVE)].sort((a, b) => a.localeCompare(b, 'it', { sensitivity: 'base' }))) {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = APPS.includes(n) ? n + ' ↗' : n; b.title = APPS.includes(n) ? 'Apre l\'app installata sul Mac (senza badge)' : ''
  b.onclick = () => { preset = n; document.querySelectorAll('#presets button').forEach(x => x.classList.toggle('sel', x === b)); $('cname').value = $('curl').value = '' }
  $('presets').append(b)
}
$('pfilter').addEventListener('input', () => {
  const q = $('pfilter').value.trim().toLowerCase()
  document.querySelectorAll('#presets button').forEach(b => { b.hidden = !!q && !b.textContent.toLowerCase().includes(q) })
})
$('pfilter').addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault() }) // Invio non deve chiudere il dialogo
$('add').onclick = () => {
  $('pfilter').value = ''; $('pfilter').dispatchEvent(new Event('input')); preset = null; $('cname').value = $('curl').value = ''; $('cws').value = wsel
  document.querySelectorAll('#presets .sel').forEach(x => x.classList.remove('sel')); $('dlg').returnValue = ''; $('dlg').showModal()
}
$('dlg').addEventListener('close', () => {
  if ($('dlg').returnValue !== 'ok') return
  const ws = $('cws').value.trim()
  if (NATIVE[preset]) addNative(preset, ws)
  else if (APPS.includes(preset)) addApp(preset, ws)
  else if (preset) add(preset, PRESETS[preset], ws)
  else if ($('cname').value.trim()) add($('cname').value.trim(), $('curl').value.trim(), ws)
})

// ricerca nella pagina (⌘F)
const stopFind = () => { current()?.stopFindInPage('clearSelection'); $('find').hidden = true }
$('fin').addEventListener('input', () => $('fin').value ? current()?.findInPage($('fin').value) : current()?.stopFindInPage('clearSelection'))
$('fin').addEventListener('keydown', e => {
  if (e.key === 'Escape') return stopFind()
  if (e.key === 'Enter' && $('fin').value) current()?.findInPage($('fin').value, { forward: !e.shiftKey, findNext: true })
})

// cambio rapido (⌘K)
function openSwitch() {
  $('swin').value = ''; fillSwitch(); $('swdlg').showModal(); $('swin').focus()
}
function fillSwitch() {
  const q = $('swin').value.toLowerCase()
  const hits = services.filter(s => (s.name + ' ' + s.ws).toLowerCase().includes(q))
  $('swlist').replaceChildren(...hits.map((s, i) => Object.assign(document.createElement('button'), {
    textContent: s.name + (s.ws ? '  ·  ' + s.ws : ''), className: i ? '' : 'first', type: 'button',
    onclick: () => goTo(s)
  })))
}
function goTo(s) {
  $('swdlg').close()
  if (wsel && s.ws !== wsel) { wsel = ''; localStorage.setItem('wolink.ws', wsel); renderBar() }
  s.app ? openNative(s.app) : select(s.id)
}
$('swin').addEventListener('input', fillSwitch)
$('swin').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('swlist').firstChild?.click() } })

// assistente AI (⌘J)
async function askAI(q) {
  const out = $('aiout'); out.textContent = 'Leggo la pagina…'
  try {
    const text = await current().executeJavaScript('document.body.innerText')
    out.textContent = 'Penso…'
    const r = await wolink.aiAsk(q, text)
    out.textContent = r.error ? 'Errore: ' + r.error : r.text
  } catch (e) { out.textContent = 'Errore: ' + e.message }
}
$('aisum').onclick = () => askAI('Riassumi in punti brevi cosa c’è in questa pagina (messaggi, richieste, scadenze).')
$('aisend').onclick = () => $('aiq').value.trim() && askAI($('aiq').value.trim())

// impostazioni
const savePrefs = () => localStorage.setItem('wolink.prefs', JSON.stringify(prefs))
const applyDnd = () => { $('cfg').textContent = prefs.dnd ? '🌙' : '⚙'; $('cfg').title = prefs.dnd ? 'Non disturbare attivo' : 'Impostazioni'; wolink.setDnd(prefs.dnd) }
async function openSettings() {
  $('adb').checked = prefs.adblock; $('dock').checked = prefs.dockBadge; $('dndc').checked = prefs.dnd
  $('tid').checked = !!prefs.touchid; $('alock').value = String(prefs.autolock); $('tid').disabled = !(await wolink.canTouchId()); $('tid').title = $('tid').disabled ? 'Touch ID non disponibile su questo Mac' : ''
  $('skin').value = prefs.skin; $('login').checked = await wolink.getLogin(); $('key').value = ''; $('rmkey').checked = false
  $('keystate').textContent = (await wolink.aiHasKey()) ? '(salvata)' : '(non impostata)'
  $('cfgdlg').returnValue = ''; $('cfgdlg').showModal()
}
$('skin').replaceChildren(...SKINS.map(([v, n]) => el('option', { value: v, textContent: n })))
$('skin').onchange = () => applySkin($('skin').value) // anteprima dal vivo
$('cfg').onclick = openSettings
$('cfgdlg').addEventListener('close', async () => {
  if ($('cfgdlg').returnValue !== 'ok') return applySkin(prefs.skin) // annullato: torna alla skin salvata
  prefs.skin = $('skin').value; applySkin(prefs.skin)
  if ($('tid').checked && !prefs.touchid && !(await wolink.touchId())) $('tid').checked = false // si attiva solo se Touch ID funziona davvero
  Object.assign(prefs, { touchid: $('tid').checked, autolock: +$('alock').value, adblock: $('adb').checked, dockBadge: $('dock').checked, dnd: $('dndc').checked }); savePrefs()
  applyAutoLock(); wolink.setAdblock(prefs.adblock); wolink.setLogin($('login').checked); applyDnd(); updateBadges()
  const k = $('rmkey').checked ? '' : $('key').value.trim()
  if ((k || $('rmkey').checked) && !(await wolink.aiSetKey(k))) alert('Impossibile cifrare la chiave su questo Mac: non modificata.')
})

// comandi dal menu dell'app
wolink.onCmd((cmd, n) => {
  if (cmd === 'find') { $('find').hidden = false; $('fin').focus(); $('fin').select() }
  else if (cmd === 'switch') openSwitch()
  else if (cmd === 'ai') { $('ai').hidden = !$('ai').hidden; if (!$('ai').hidden) $('aiq').focus() }
  else if (cmd === 'settings') openSettings()
  else if (cmd === 'workspaces') openWs()
  else if (cmd === 'lock') lock()
  else if (cmd === 'dnd') { prefs.dnd = !prefs.dnd; savePrefs(); applyDnd() }
  else if (cmd === 'reload') current()?.reload()
  else if (cmd === 'zoom') { const s = services.find(x => x.id === active), wv = nodes.get(active)?.wv; if (s && wv?.ready) { s.zoom = n ? Math.max(-3, Math.min(5, (s.zoom || 0) + n * 0.5)) : 0; wv.setZoomLevel(s.zoom); save() } }
  else if (cmd === 'update') showUpdate(n)
  else if (cmd === 'goto' && visible()[n - 1]) visible()[n - 1].app ? openNative(visible()[n - 1].app) : select(visible()[n - 1].id)
})

if (wsel && !workspaces().includes(wsel)) wsel = '' // vecchio valore 'all' o workspace sparito
applySkin(prefs.skin); wolink.setAdblock(prefs.adblock); applyDnd()
services.forEach(s => { if (s.app === 'Signal') { delete s.app; s.native = 'signal' } }) // la scorciatoia 0.3.0 diventa il Signal integrato
services.forEach(mount); renderBar()
{ // all'avvio: il servizio attivo se è visibile, altrimenti il primo visibile, altrimenti stato vuoto (anche in un workspace vuoto)
  const first = pages().find(s => s.id === active) || pages()[0]
  first ? select(first.id) : syncView()
}
