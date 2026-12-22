// Pannello Signal: stati (non installato / da collegare / QR / pronto) e chat. Solo DOM, niente innerHTML sui dati.
function createSignalPane(svc, hooks) {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }
  const pane = el('div', 'sigpane'); pane.id = 'sig-' + svc.id
  const gate = el('div', 'sig-gate'), main = el('div', 'sig-main')
  const side = el('div', 'sig-side'), find = el('input'), list = el('div', 'sig-list')
  find.type = 'search'; find.placeholder = 'Cerca chat o contatti…'; find.setAttribute('aria-label', 'Cerca chat o contatti')
  side.append(find, list)
  const chat = el('div', 'sig-chat'), head = el('div', 'sig-head'), headTitle = el('span'), msgs = el('div', 'sig-msgs'), form = el('form', 'sig-form')
  const inp = el('input'); inp.placeholder = 'Scrivi un messaggio'; inp.setAttribute('aria-label', 'Messaggio'); inp.autocomplete = 'off'
  const send = el('button', null, 'Invia'); send.type = 'submit'
  const clip = el('button', 'sig-clip', '📎'); clip.type = 'button'; clip.title = 'Allega file'; clip.setAttribute('aria-label', 'Allega file')
  const chips = el('div', 'sig-chips'); let files = []
  const drawChips = () => chips.replaceChildren(...files.map((f, i) => { const c = el('button', 'sig-chip', f.split('/').pop() + ' ✕'); c.type = 'button'; c.title = 'Rimuovi'; c.onclick = () => { files.splice(i, 1); drawChips() }; return c }))
  const addFiles = fs => { for (const f of fs) if (f && !files.includes(f)) files.push(f); drawChips() }
  clip.onclick = async () => addFiles(await wolink.sig.pick())
  const MIC = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>'
  const mic = el('button', 'sig-mic'); mic.innerHTML = MIC; mic.type = 'button'; mic.title = 'Registra un messaggio vocale'; mic.setAttribute('aria-label', 'Registra un messaggio vocale')
  const bar = el('div', 'sig-bar'); bar.hidden = true; let ctx = null // ctx: { mode: 'reply' | 'edit', m }
  const setCtx = (mode, m) => {
    ctx = mode ? { mode, m } : null; bar.hidden = !ctx
    if (!ctx) return bar.replaceChildren()
    const x = el('button', null, '✕'); x.type = 'button'; x.title = 'Annulla'; x.onclick = () => { if (ctx.mode === 'edit') inp.value = ''; setCtx(null) }
    bar.replaceChildren(el('span', null, (mode === 'edit' ? 'Modifica: ' : 'Risposta a ' + (m.out ? 'te' : (m.from || m.by || '')) + ': ') + (m.text || '🎤 / 📎').slice(0, 90)), x)
    if (mode === 'edit') inp.value = m.text; inp.focus()
  }
  head.append(headTitle)
  // eliminare una chat è un'opzione del menu (clic destro sulla chat o sul titolo), con conferma nel menu stesso: toglie la chat solo da Wolink, non dal telefono né dagli altri
  let menu = null
  const closeMenu = () => { menu?.remove(); menu = null }
  document.addEventListener('click', closeMenu); window.addEventListener('blur', closeMenu)
  function chatMenu(e, key) {
    e.preventDefault(); closeMenu()
    const it = el('button', 'sig-menuit', 'Elimina chat…'); it.type = 'button'
    it.onclick = async ev => {
      if (!it.dataset.sure) { ev.stopPropagation(); it.dataset.sure = '1'; it.textContent = 'Sicuro? Elimina da Wolink'; return }
      const r = await wolink.sig.delChat(key); if (r.error) return hooks.error('Chat non eliminata: ' + r.error)
      if (openKey === key) { openKey = null; headTitle.textContent = '' }
      refresh()
    }
    menu = el('div', 'sig-menu'); menu.append(it); menu.style.left = Math.min(e.clientX, innerWidth - 230) + 'px'; menu.style.top = Math.min(e.clientY, innerHeight - 50) + 'px'
    document.body.append(menu)
  }
  headTitle.oncontextmenu = e => openKey && chatMenu(e, openKey)
  form.append(clip, inp, mic, send); chat.append(head, msgs, chips, bar, form); main.append(side, chat); pane.append(gate, main)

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
    b.append(top, bot); b.onclick = () => openChat(c.key, c.title); if (!isContact) b.oncontextmenu = e => chatMenu(e, c.key); return b
  }

  function renderList() {
    const q = find.value.trim().toLowerCase(), ok = c => !q || c.title.toLowerCase().includes(q) || c.key.toLowerCase().includes(q)
    const rows = S.chats.filter(ok).map(c => row(c, false))
    if (q) rows.push(...S.contacts.filter(ok).slice(0, 30).map(c => row(c, true)))
    list.replaceChildren(...(rows.length ? rows : [el('p', 'sig-sub', S.chats.length ? 'Nessun risultato' : 'Ancora nessuna chat: i nuovi messaggi appariranno qui. Cerca un contatto per scrivere.')]))
  }

  const imgCache = new Map() // id allegato -> data URL
  function attachment(m, a) {
    if (!a.id) return el('em', null, (/^audio\//.test(a.type) ? '🎤 ' : '📎 ') + a.name) // inviato da qui: nome soltanto
    if (/^audio\//.test(a.type)) {
      const au = el('audio', 'sig-audio'); au.controls = true; au.preload = 'none'
      const load = async () => { if (au.src) return; const r = imgCache.get(a.id) ? { url: imgCache.get(a.id) } : await wolink.sig.att(openKey, m.id, a.id); if (r.url) { imgCache.set(a.id, r.url); au.src = r.url; au.play().catch(() => {}) } else { au.replaceWith(fileBtn(m, a, r.error)) } }
      au.addEventListener('play', load, { once: true }); au.addEventListener('click', load, { once: true }); return au
    }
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
      if (m.quote) { const q = el('div', 'sig-quote'); q.append(el('b', null, m.quote.who || ''), el('span', null, (m.quote.text || '').slice(0, 140))); b.append(q) }
      if (m.del) b.append(el('span', 'sig-del', 'Messaggio eliminato'))
      if (m.text) b.append(el('span', null, m.text))
      for (const x of m.att || []) b.append(attachment(m, typeof x === 'string' ? { name: x } : x))
      const foot = el('div', 'sig-foot')
      const rc = {}; for (const e of Object.values(m.react || {})) rc[e] = (rc[e] || 0) + 1
      if (Object.keys(rc).length) { const r = el('span', 'sig-react'); for (const [e, n] of Object.entries(rc)) r.append(el('i', m.react?.me === e ? 'mine' : '', n > 1 ? e + n : e)); b.append(r) }
      const rb = el('button', 'sig-rb', '☺'); rb.type = 'button'; rb.title = 'Reagisci'; rb.setAttribute('aria-label', 'Reagisci'); rb.onclick = ev => { ev.stopPropagation(); picker(b, m) }
      const act = (label, title, fn) => { const x = el('button', 'sig-rb', label); x.type = 'button'; x.title = title; x.setAttribute('aria-label', title); x.onclick = ev => { ev.stopPropagation(); fn(x) }; return x }
      if (!m.del) foot.append(act('↩', 'Rispondi', () => setCtx('reply', m)))
      if (m.text) foot.append(act('⧉', 'Copia il testo', () => navigator.clipboard.writeText(m.text)))
      if (m.out && m.text && !m.del) foot.append(act('✎', 'Modifica', () => setCtx('edit', m)))
      if (m.out && !m.del) foot.append(act('🗑', 'Elimina per tutti', x => {
        if (x.dataset.sure) return wolink.sig.del(openKey, m.id).then(r => r.error && hooks.error('Messaggio non eliminato: ' + r.error))
        x.dataset.sure = '1'; x.textContent = 'Sicuro?'; x.style.opacity = 1; setTimeout(() => { x.dataset.sure = ''; x.textContent = '🗑'; x.style.opacity = '' }, 3000)
      }))
      foot.append(rb, el('time', null, (m.edited ? 'modificato · ' : '') + fmt(m.ts))); b.append(foot); return b
    }))
    if (near || msgs.dataset.fresh) { msgs.scrollTop = msgs.scrollHeight; delete msgs.dataset.fresh }
  }

  function openChat(key, title) {
    if (openKey !== key) setCtx(null)
    openKey = key; headTitle.textContent = title || S.chats.find(c => c.key === key)?.title || ''; msgs.dataset.fresh = '1'
    if (shown) wolink.sig.view(key)
    renderList(); renderMsgs(); inp.focus()
  }

  function render() {
    const ready = S.status === 'ready'
    gate.hidden = ready; main.hidden = !ready
    if (!ready) return renderGate()
    if (openKey) headTitle.textContent = S.chats.find(c => c.key === openKey)?.title || S.contacts.find(c => c.key === openKey)?.title || headTitle.textContent
    renderList(); renderMsgs()
    if (!S.canStore && !pane.dataset.warned) { pane.dataset.warned = '1'; head.title = 'Lo storico non viene salvato: la cifratura del portachiavi non è disponibile' }
  }

  async function refresh() { S = await wolink.sig.state(); hooks.setUnread(S.total || 0); render() }

  // --- nota vocale: MediaRecorder in AAC (audio/mp4), il formato che Signal su iPhone e Android riproduce ---
  let rec = null
  const MIME = 'audio/mp4;codecs=mp4a.40.2'
  async function recStop(sendIt) {
    const r = rec; rec = null; if (!r) return
    r.cancelled = !sendIt; r.mr.stop(); r.stream.getTracks().forEach(t => t.stop()); clearInterval(r.timer)
    mic.classList.remove('rec'); mic.innerHTML = MIC; mic.title = 'Registra un messaggio vocale'; inp.disabled = false
  }
  mic.onclick = async () => {
    if (rec) return recStop(true)
    if (!openKey) return
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported(MIME)) return hooks.error('Questa versione non registra in AAC')
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch { return hooks.error('Microfono non disponibile: controlla Impostazioni di Sistema › Privacy › Microfono') }
    const mr = new MediaRecorder(stream, { mimeType: MIME }), chunks = [], t0 = Date.now(), key = openKey, q = ctx?.mode === 'reply' ? ctx.m.id : undefined
    rec = { mr, stream, cancelled: false, timer: setInterval(() => { const s = Math.round((Date.now() - t0) / 1000); mic.textContent = '■ ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') }, 250) }
    const me = rec
    mr.ondataavailable = e => e.data.size && chunks.push(e.data)
    mr.onstop = async () => {
      if (me.cancelled || !chunks.length || Date.now() - t0 < 500) return
      const buf = new Uint8Array(await new Blob(chunks, { type: MIME }).arrayBuffer())
      const r = await wolink.sig.voice(key, buf, q)
      if (r.error) hooks.error('Messaggio vocale non inviato: ' + r.error); else { setCtx(null); msgs.dataset.fresh = '1' }
    }
    mr.start(); mic.classList.add('rec'); mic.title = 'Ferma e invia'; inp.disabled = true
  }
  mic.oncontextmenu = e => { e.preventDefault(); recStop(false) } // clic destro: annulla la registrazione

  find.addEventListener('input', renderList)
  chat.addEventListener('dragover', e => e.preventDefault())
  chat.addEventListener('drop', e => { e.preventDefault(); if (openKey) addFiles([...e.dataTransfer.files].map(f => wolink.sig.pathOf(f))) })
  form.addEventListener('submit', async e => {
    e.preventDefault()
    const t = inp.value.trim(); if ((!t && !files.length) || !openKey) return
    send.disabled = true
    const c = ctx, r = c?.mode === 'edit' ? await wolink.sig.edit(openKey, c.m.id, t) : await wolink.sig.send(openKey, t, files, c ? { quote: { id: c.m.id } } : undefined)
    send.disabled = false
    if (r.error) return hooks.error((c?.mode === 'edit' ? 'Modifica non riuscita: ' : 'Messaggio non inviato: ') + r.error)
    inp.value = ''; files = []; drawChips(); setCtx(null); msgs.dataset.fresh = '1'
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
