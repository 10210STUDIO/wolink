// "(3) Chat", "Inbox (3) - Gmail", "[3] ...", "* Slack" (puntino = c'è qualcosa)
function unread(title) {
  const m = /\((\d+)\)|\[(\d+)\]/.exec(title)
  return m ? +(m[1] || m[2]) : /^[•*●]/.test(title) ? 1 : 0
}
if (typeof module !== 'undefined') module.exports = unread
