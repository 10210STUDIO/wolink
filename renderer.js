const PRESETS = {
  WhatsApp: 'https://web.whatsapp.com', Telegram: 'https://web.telegram.org/a/',
  Slack: 'https://app.slack.com/client', Discord: 'https://discord.com/app',
  Gmail: 'https://mail.google.com', Messenger: 'https://www.messenger.com',
  Instagram: 'https://www.instagram.com/direct/inbox/', Teams: 'https://teams.microsoft.com',
  LinkedIn: 'https://www.linkedin.com/messaging/', X: 'https://x.com/messages'
}
const $ = id => document.getElementById(id)
const store = (k, d) => JSON.parse(localStorage.getItem(k) || d)
let services = store('wolink.services', '[]') // {id,name,url,ws,muted,icon}
let prefs = store('wolink.prefs', '{"adblock":true}')
let active = localStorage.getItem('wolink.active')
let wsel = localStorage.getItem('wolink.ws') || 'all'
const nodes = new Map(), counts = {}
let dragId = null

const save = () => localStorage.setItem('wolink.services', JSON.stringify(services))
const visible = () => services.filter(s => wsel === 'all' || s.ws === wsel)
const workspaces = () => [...new Set(services.map(s => s.ws).filter(Boolean))]
const current = () => $('wv-' + active)

// "(3) Chat", "Inbox (3) - Gmail", "[3] ...", "* Slack" (puntino = c'è qualcosa)
const unread = t => { const m = /\((\d+)\)|\[(\d+)\]/.exec(t); return m ? +(m[1] || m[2]) : /^[•*●]/.test(t) ? 1 : 0 }

function updateBadges() {
  let total = 0
  for (const s of services) {
    const n = counts[s.id] || 0, b = $('b-' + s.id)
    b.textContent = n > 99 ? '99+' : n || ''; b.hidden = !n; b.classList.toggle('muted', !!s.muted)
    if (!s.muted) total += n
  }
  wolink.setBadge(total)
}

function renderBar() {
  $('list').replaceChildren(...visible().map(s => nodes.get(s.id).btn))
  $('ws').textContent = wsel === 'all' ? '∗' : wsel[0].toUpperCase()
  $('ws').title = 'Workspace: ' + (wsel === 'all' ? 'tutti' : wsel)
  $('wslist').replaceChildren(...workspaces().map(w => Object.assign(document.createElement('option'), { value: w })))
}

function mount(s) {
  const btn = document.createElement('button')
  btn.className = 'svc'; btn.id = 'btn-' + s.id; btn.title = s.name; btn.draggable = true
  btn.innerHTML = `<span>${s.name[0].toUpperCase()}</span><i class="badge" id="b-${s.id}" hidden></i>`
  const setIcon = url => { const img = new Image(); img.src = url; img.onload = () => btn.firstElementChild.replaceWith(img) }
  if (s.icon) setIcon(s.icon)
  btn.classList.toggle('muted', !!s.muted)
  btn.onclick = () => select(s.id)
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
  const wv = document.createElement('webview')
  wv.id = 'wv-' + s.id; wv.src = s.url
  wv.setAttribute('partition', 'persist:svc-' + s.id) // sessione e cookie isolati per account
  wv.addEventListener('page-title-updated', e => { counts[s.id] = unread(e.title); updateBadges() })
  wv.addEventListener('page-favicon-updated', e => { s.icon = e.favicons[0]; save(); setIcon(s.icon) })
  wv.addEventListener('dom-ready', () => { wv.ready = true; wv.setAudioMuted(!!s.muted) })
  $('views').append(wv)
  nodes.set(s.id, { btn, wv })
  wolink.setMuted(s.id, !!s.muted)
}

function select(id) {
  active = id; localStorage.setItem('wolink.active', id)
  document.querySelectorAll('.svc,webview').forEach(el => el.classList.toggle('on', el.id.endsWith('-' + id)))
  $('empty').hidden = true
  current()?.focus()
}

function remove(id) {
  services = services.filter(s => s.id !== id); save()
  const { btn, wv } = nodes.get(id); btn.remove(); wv.remove(); nodes.delete(id)
  if (wsel !== 'all' && !visible().length) wsel = 'all'
  renderBar()
  if (active === id) visible()[0] ? select(visible()[0].id) : ($('empty').hidden = false)
}

function add(name, url, ws) {
  if (!/^https:\/\//.test(url)) return alert('URL non valido: serve https://')
  const s = { id: crypto.randomUUID().slice(0, 8), name, url, ws: ws || '' }
  services.push(s); save(); mount(s); renderBar(); select(s.id)
}

// piccola finestra di input (prompt() non esiste in Electron)
function ask(title, value = '') {
  $('qt').textContent = title; $('qin').value = value; $('qdlg').showModal()
  return new Promise(res => $('qdlg').addEventListener('close', () => res($('qdlg').returnValue === 'ok' ? $('qin').value.trim() : null), { once: true }))
}

function menu(e, s) {
  const items = [
    [s.muted ? 'Riattiva notifiche' : 'Silenzia', () => {
      s.muted = !s.muted; save(); wolink.setMuted(s.id, s.muted)
      const n = nodes.get(s.id); n.btn.classList.toggle('muted', s.muted); n.wv.ready && n.wv.setAudioMuted(s.muted); updateBadges()
    }],
    ['Ricarica', () => nodes.get(s.id).wv.reload()],
    ['Sposta in workspace…', async () => { const w = await ask('Workspace (vuoto = nessuno)', s.ws); if (w !== null) { s.ws = w; save(); if (wsel !== 'all' && !visible().length) wsel = 'all'; renderBar() } }],
    ['Rimuovi', () => { if (confirm(`Rimuovere ${s.name} e i suoi dati di accesso?`)) remove(s.id) }]
  ]
  $('ctx').replaceChildren(...items.map(([t, fn]) => Object.assign(document.createElement('button'), { textContent: t, onclick: fn })))
  Object.assign($('ctx').style, { left: e.clientX + 'px', top: e.clientY + 'px' }); $('ctx').hidden = false
}
addEventListener('click', () => ($('ctx').hidden = true), true)

// workspace: clic sul tasto in alto cicla fra "tutti" e i workspace
$('ws').onclick = () => {
  const all = ['all', ...workspaces()]; wsel = all[(all.indexOf(wsel) + 1) % all.length]
  localStorage.setItem('wolink.ws', wsel); renderBar()
  if (!visible().some(s => s.id === active) && visible()[0]) select(visible()[0].id)
}

// aggiungi
let preset = null
for (const n of Object.keys(PRESETS)) {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = n
  b.onclick = () => { preset = n; document.querySelectorAll('#presets button').forEach(x => x.classList.toggle('sel', x === b)); $('cname').value = $('curl').value = '' }
  $('presets').append(b)
}
$('add').onclick = () => {
  preset = null; $('cname').value = $('curl').value = ''; $('cws').value = wsel === 'all' ? '' : wsel
  document.querySelectorAll('#presets .sel').forEach(x => x.classList.remove('sel')); $('dlg').showModal()
}
$('dlg').addEventListener('close', () => {
  if ($('dlg').returnValue !== 'ok') return
  const ws = $('cws').value.trim()
  if (preset) add(preset, PRESETS[preset], ws)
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
  if (wsel !== 'all' && s.ws !== wsel) { wsel = 'all'; localStorage.setItem('wolink.ws', wsel); renderBar() }
  select(s.id)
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
$('cfg').onclick = async () => {
  $('adb').checked = prefs.adblock; $('key').value = ''
  $('keystate').textContent = (await wolink.aiHasKey()) ? '(salvata)' : '(non impostata)'
  $('cfgdlg').showModal()
}
$('cfgdlg').addEventListener('close', async () => {
  if ($('cfgdlg').returnValue !== 'ok') return
  prefs.adblock = $('adb').checked; localStorage.setItem('wolink.prefs', JSON.stringify(prefs)); wolink.setAdblock(prefs.adblock)
  if ($('key').value.trim() && !(await wolink.aiSetKey($('key').value.trim()))) alert('Impossibile cifrare la chiave su questo Mac: non salvata.')
})

// comandi dal menu dell'app
wolink.onCmd((cmd, n) => {
  if (cmd === 'find') { $('find').hidden = false; $('fin').focus(); $('fin').select() }
  else if (cmd === 'switch') openSwitch()
  else if (cmd === 'ai') { $('ai').hidden = !$('ai').hidden; if (!$('ai').hidden) $('aiq').focus() }
  else if (cmd === 'reload') current()?.reload()
  else if (cmd === 'goto' && visible()[n - 1]) select(visible()[n - 1].id)
})

wolink.setAdblock(prefs.adblock)
services.forEach(mount); renderBar()
if (services.length) select(visible().find(s => s.id === active)?.id || visible()[0]?.id || services[0].id)
