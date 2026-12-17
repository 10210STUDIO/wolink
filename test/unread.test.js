const test = require('node:test')
const assert = require('node:assert')
const unread = require('../unread.js')

test('conteggio dal titolo', () => {
  assert.strictEqual(unread('(3) WhatsApp'), 3)
  assert.strictEqual(unread('Inbox (12) - me@x.com - Gmail'), 12)
  assert.strictEqual(unread('[5] Chat'), 5)
  assert.strictEqual(unread('* Slack'), 1)
  assert.strictEqual(unread('WhatsApp'), 0)
  assert.strictEqual(unread(''), 0)
})
