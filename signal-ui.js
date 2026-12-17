// Pannello Signal: stati (non installato / da collegare / QR / pronto) e chat. Solo DOM, niente innerHTML sui dati.
function createSignalPane(svc, hooks) {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }
  const pane = el('div', 'sigpane'); pane.id = 'sig-' + svc.id
  const gate = el('div', 'sig-gate'), main = el('div', 'sig-main')
  const side = el('div', 'sig-side'), find = el('input'), list = el('div', 'sig-list')
  find.type = 'search'; find.placeholder = 'Cerca chat o contatti…'; find.setAttribute('aria-label', 'Cerca chat o contatti')
  side.append(find, list)
  const chat = el('div', 'sig-chat'), head = el('div', 'sig-head'), msgs = el('div', 'sig-msgs'), form = el('form', 'sig-form')
  const inp = el('input'); inp.placeholder = 'Scrivi un messaggio'; inp.setAttribute('aria-label', 'Messaggio'); inp.autocomplete = 'off'
  const send = el('button', null, 'Invia'); send.type = 'submit'
  const clip = el('button', 'sig-clip', '📎'); clip.type = 'button'; clip.title = 'Allega file'; clip.setAttribute('aria-label', 'Allega file')
  const chips = el('div', 'sig-chips'); let files = []
  const drawChips = () => chips.replaceChildren(...files.map((f, i) => { const c = el('button', 'sig-chip', f.split('/').pop() + ' ✕'); c.type = 'button'; c.title = 'Rimuovi'; c.onclick = () => { files.splice(i, 1); drawChips() }; return c }))
  const addFiles = fs => { for (const f of fs) if (f && !files.includes(f)) files.push(f); drawChips() }
  clip.onclick = async () => addFiles(await wolink.sig.pick())
  form.append(clip, inp, send); chat.append(head, msgs, chips, form); main.append(side, chat); pane.append(gate, main)

  let S = { status: 'unlinked', chats: [], contacts: [] }, openKey = null, shown = false

  const fmt = ts => { const d = new Date(ts), t = new Date(); return d.toDateString() === t.toDateString() ? d.toLocaleTimeString('it', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('it', { day: '2-digit', month: '2-digit' }) }
  const gateBtn = (label, fn, pri) => { const b = el('button', pri ? 'pri' : '', label); b.type = 'button'; b.onclick = fn; return b }

  function renderGate() {
    const box = el('div', 'sig-box'); box.append(el('h3', null, 'Signal'))
    if (S.status === 'nobin') {
      box.append(el('p', null, 'Per usare Signal dentro Wolink serve il motore signal-cli. Installalo dal Terminale:'))
      const c = el('code', null, 'brew install signal-cli'); box.append(c, el('p', 'sig-sub', 'Poi riapri Wolink.'))
    } else if (S.status === 'linking') {
      box.append(el('p', null, 'Sul telefono apri Signal › Impostazioni › Dispositivi collegati › Collega nuovo dispositivo, e inquadra questo codice.'))
      if (S.qr) { const i = new Image(); i.src = S.qr; i.alt = 'Codice QR per collegare Signal'; i.className = 'sig-qr'; box.append(i) } else box.append(el('p', 'sig-sub', 'Preparo il codice…'))
      box.append(gateBtn('Annulla', () => wolink.sig.cancel()))
    } else if (S.status === 'connecting') {
      box.append(el('p', null, 'Mi collego a Signal…'))
    } else if (S.status === 'error') {
      box.append(el('p', null, 'Signal non risponde.'), el('p', 'sig-sub', S.error || ''), gateBtn('Riprova', () => wolink.sig.retry(), true))
    } else {
      box.append(el('p', null, 'Collega Wolink al tuo Signal come dispositivo aggiuntivo: i messaggi restano cifrati e il telefono resta l\'account principale.'))
      if (S.error) box.append(el('p', 'sig-sub', S.error))
      box.append(gateBtn('Collega Signal', () => wolink.sig.link(), true))
    }
    gate.replaceChildren(box)
  }

  function row(c, isContact) {
    const b = el('button', 'sig-row' + (c.key === openKey ? ' sel' : '')); b.type = 'button'
    const top = el('span', 'sig-top'); top.append(el('b', null, (c.group ? '👥 ' : '') + c.title))
    if (c.ts) top.append(el('time', null, fmt(c.ts)))
    const bot = el('span', 'sig-bot'); bot.append(el('span', 'sig-last', isContact ? 'Nuova chat' : c.last))
    if (c.unread) bot.append(el('i', 'badge', c.unread > 99 ? '99+' : String(c.unread)))
    b.append(top, bot); b.onclick = () => openChat(c.key, c.title); return b
  }

  function renderList() {
    const q = find.value.trim().toLowerCase(), ok = c => !q || c.title.toLowerCase().includes(q) || c.key.toLowerCase().includes(q)
    const rows = S.chats.filter(ok).map(c => row(c, false))
    if (q) rows.push(...S.contacts.filter(ok).slice(0, 30).map(c => row(c, true)))
    list.replaceChildren(...(rows.length ? rows : [el('p', 'sig-sub', S.chats.length ? 'Nessun risultato' : 'Ancora nessuna chat: i nuovi messaggi appariranno qui. Cerca un contatto per scrivere.')]))
  }

  const imgCache = new Map() // id allegato -> data URL
  function attachment(m, a) {
    if (!a.id) return el('em', null, '📎 ' + a.name) // inviato da qui: nome soltanto
    if (/^image\//.test(a.type)) {
      const img = el('img', 'sig-img'); img.alt = a.name; img.title = 'Clic per salvare'
      const show = url => { img.src = url }
      if (imgCache.has(a.id)) show(imgCache.get(a.id))
      else { img.hidden = false; wolink.sig.att(openKey, m.id, a.id).then(r => { if (r.url) { imgCache.set(a.id, r.url); show(r.url) } else img.replaceWith(fileBtn(m, a, r.error)) }) }
      img.onclick = () => wolink.sig.attSave(openKey, m.id, a.id)
      return img
    }
    return fileBtn(m, a)
  }
  function fileBtn(m, a, note) {
    const kb = a.size ? ' · ' + (a.size > 1048576 ? (a.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(a.size / 1024)) + ' KB') : ''
    const b = el('button', 'sig-file', '📎 ' + (a.name || 'allegato') + kb); b.type = 'button'; b.title = note || 'Salva…'
    b.onclick = async () => { const r = await wolink.sig.attSave(openKey, m.id, a.id); if (r.error) hooks.error('Allegato non salvato: ' + r.error) }
    return b
  }
  function picker(bubble, m) {
    bubble.querySelector('.sig-pick')?.remove()
    const p = el('div', 'sig-pick')
    for (const e of ['👍', '❤️', '😂', '😮', '😢', '🙏']) { const b = el('button', null, e); b.type = 'button'; b.onclick = async () => { p.remove(); const r = await wolink.sig.react(openKey, m.id, e); if (r.error) hooks.error('Reazione non inviata: ' + r.error) }; p.append(b) }
    bubble.append(p); setTimeout(() => document.addEventListener('click', () => p.remove(), { once: true }), 0)
  }

  async function renderMsgs() {
    if (!openKey) { msgs.replaceChildren(el('p', 'sig-sub', 'Scegli una chat')); form.hidden = true; return }
    form.hidden = false
    const items = await wolink.sig.msgs(openKey), near = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 80
    msgs.replaceChildren(...items.map(m => {
      const b = el('div', 'sig-msg' + (m.out ? ' out' : ''))
      if (!m.out && openKey.startsWith('g:') && m.from) b.append(el('small', null, m.from))
      if (m.del) b.append(el('span', 'sig-del', 'Messaggio eliminato'))
      if (m.text) b.append(el('span', null, m.text))
      for (const x of m.att || []) b.append(attachment(m, typeof x === 'string' ? { name: x } : x))
      const foot = el('div', 'sig-foot')
      const rc = {}; for (const e of Object.values(m.react || {})) rc[e] = (rc[e] || 0) + 1
      if (Object.keys(rc).length) { const r = el('span', 'sig-react'); for (const [e, n] of Object.entries(rc)) r.append(el('i', m.react?.me === e ? 'mine' : '', n > 1 ? e + n : e)); b.append(r) }
      const rb = el('button', 'sig-rb', '☺'); rb.type = 'button'; rb.title = 'Reagisci'; rb.setAttribute('aria-label', 'Reagisci'); rb.onclick = ev => { ev.stopPropagation(); picker(b, m) }
      foot.append(rb, el('time', null, (m.edited ? 'modificato · ' : '') + fmt(m.ts))); b.append(foot); return b
    }))
    if (near || msgs.dataset.fresh) { msgs.scrollTop = msgs.scrollHeight; delete msgs.dataset.fresh }
  }

  function openChat(key, title) {
    openKey = key; head.textContent = title || S.chats.find(c => c.key === key)?.title || ''; msgs.dataset.fresh = '1'
    if (shown) wolink.sig.view(key)
    renderList(); renderMsgs(); inp.focus()
  }

  function render() {
    const ready = S.status === 'ready'
    gate.hidden = ready; main.hidden = !ready
    if (!ready) return renderGate()
    if (openKey) head.textContent = S.chats.find(c => c.key === openKey)?.title || S.contacts.find(c => c.key === openKey)?.title || head.textContent
    renderList(); renderMsgs()
    if (!S.canStore && !pane.dataset.warned) { pane.dataset.warned = '1'; head.title = 'Lo storico non viene salvato: la cifratura del portachiavi non è disponibile' }
  }

  async function refresh() { S = await wolink.sig.state(); hooks.setUnread(S.total || 0); render() }

  find.addEventListener('input', renderList)
  chat.addEventListener('dragover', e => e.preventDefault())
  chat.addEventListener('drop', e => { e.preventDefault(); if (openKey) addFiles([...e.dataTransfer.files].map(f => wolink.sig.pathOf(f))) })
  form.addEventListener('submit', async e => {
    e.preventDefault()
    const t = inp.value.trim(); if ((!t && !files.length) || !openKey) return
    send.disabled = true
    const r = await wolink.sig.send(openKey, t, files)
    send.disabled = false
    if (r.error) return hooks.error('Messaggio non inviato: ' + r.error)
    inp.value = ''; files = []; drawChips(); msgs.dataset.fresh = '1'
  })
  wolink.sig.onEvent(refresh)
  wolink.sig.onOpen(key => { hooks.focus(); openChat(key) })
  refresh()

  return {
    el: pane,
    show(on) { shown = on; wolink.sig.view(on ? openKey : null); if (on) { refresh(); inp.focus() } }, // il pannello è visibile solo se selezionato
    async unlink() { await wolink.sig.unlink(); openKey = null; refresh() }
  }
}
