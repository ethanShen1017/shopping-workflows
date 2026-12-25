import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { join, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { checkQuote, Ledger } from '../src/policy.mjs'

const intent = Object.freeze({
  id: 'fixture_message_001', owner: 'demo', sku: 'NOTE-B6',
  qty: 2, address: 'desk', maxTotal: 6600
})
const quote = Object.freeze({
  owner: 'demo', sku: 'NOTE-B6', qty: 2, address: 'desk', currency: 'HKD',
  unit: 3000, shipping: 1200, discount: 600, total: 6600,
  slot: '2028-02-29 09:00-11:00', addressOK: true,
  stockOK: true, cartLines: 1
})
const amounts = { subtotal: 6000, shipping: 1200, discount: 600, total: 6600 }

function temporary(t) {
  const parent = realpathSync(fileURLToPath(new URL('../', import.meta.url)))
  const dir = mkdtempSync(join(parent, '.ledger-test-'))
  t.after(() => {
    assert.equal(dirname(realpathSync(dir)), parent)
    assert.ok(basename(dir).startsWith('.ledger-test-'))
    rmSync(dir, { recursive: true, force: true })
  })
  return dir
}

test('computes the net order at the cap, only using integer cents', () => {
  assert.deepEqual(checkQuote(intent, quote), amounts)
  const single = { ...intent, qty: 1, address: 'home', maxTotal: 3000 }
  const free = { ...quote, qty: 1, address: 'home', shipping: 0, discount: 0, total: 3000 }
  assert.deepEqual(checkQuote(single, free), { subtotal: 3000, shipping: 0, discount: 0, total: 3000 })
  assert.equal(checkQuote({ ...intent, qty: 5, maxTotal: 15600 },
    { ...quote, qty: 5, total: 15600 }).total, 15600)
  assert.throws(() => checkQuote(intent, { ...quote, shipping: 1201, total: 6601 }), /OVER_BUDGET/)
  assert.throws(() => checkQuote(intent, { ...quote, shipping: 1201 }), /INCONSISTENT_TOTAL/)
  assert.throws(() => checkQuote(intent, { ...quote, discount: 6001, total: 1199 }), /INCONSISTENT_TOTAL/)
  assert.throws(() => checkQuote(intent, { ...quote, unit: Number.MAX_SAFE_INTEGER }))
  assert.throws(() => checkQuote(intent, { ...quote, total: 0, discount: 6000, shipping: 0 }))
})

test('rejects omitted, inherited, hidden, extra and dynamically evaluated fields', () => {
  for (const source of [intent, quote]) {
    const validate = v => source === intent ? checkQuote(v, quote) : checkQuote(intent, v)
    for (const k of Object.keys(source)) {
      const changed = { ...source }
      delete changed[k]
      assert.throws(() => validate(changed))
      Object.defineProperty(changed, k, { value: source[k], enumerable: false })
      assert.throws(() => validate(changed))
    }
    for (const v of [null, undefined, Object.create(source), { ...source, unexpected: 'reject' },
      { ...source, [Symbol()]: 'reject' }, new Proxy(source, {})]) {
      assert.throws(() => validate(v))
    }
    let called = false
    const getter = Object.defineProperty({ ...source }, 'owner',
      { enumerable: true, get() { called = true; return source.owner } })
    assert.throws(() => validate(getter))
    assert.equal(called, false)
  }
})

test('untrusted identifiers, owners, cart changes and unverified facts all stop checkout', () => {
  for (const id of ['', '../order', 'a\nb', 1, 'a'.repeat(129)]) {
    assert.throws(() => checkQuote({ ...intent, id }, quote))
  }
  for (const patch of [{ owner: 'other' }, { owner: 'desk' }, { sku: 'NOTE-A5' },
    { qty: '2' }, { qty: 2.5 }, { qty: 0 }, { qty: 6 }, { address: 'unregistered' }]) {
    assert.throws(() => checkQuote({ ...intent, ...patch }, { ...quote, ...patch }))
  }
  for (const patch of [{ owner: 'other' }, { sku: 'another' }, { qty: 1 },
    { address: 'home' }, { currency: 'USD' }, { cartLines: 2 }, { cartLines: '1' }]) {
    assert.throws(() => checkQuote(intent, { ...quote, ...patch }))
  }
  for (const key of ['addressOK', 'stockOK']) {
    for (const v of [false, null, 'true', 1, undefined]) {
      assert.throws(() => checkQuote(intent, { ...quote, [key]: v }))
    }
  }
})

test('unknown fees, fractional cents and unsafe numbers cannot become zero or overflow', () => {
  for (const x of [NaN, null, undefined, 1.2, Infinity, '0', false, -0, -1, 2 ** 53]) {
    for (const key of ['shipping', 'total', 'discount', 'unit']) {
      assert.throws(() => checkQuote(intent, { ...quote, [key]: x }), /INVALID_AMOUNT/)
    }
    assert.throws(() => checkQuote({ ...intent, maxTotal: x }, quote), /INVALID_INTENT/)
  }
})

test('slot must be a valid same-day local delivery window', () => {
  for (const slot of [false, '', 'invalid', '09:00-11:00', '2027-02-29 09:00-11:00',
    '2028-13-01 09:00-11:00', '2028-01-01 11:00-11:00', '2028-01-01 14:00-09:00',
    '2028-01-01 09:60-11:00', '2028-01-01 09:00-24:00']) {
    assert.throws(() => checkQuote(intent, { ...quote, slot }))
  }
})

for (const state of ['declined', 'simulated', 'uncertain']) {
  test(state + ' is permanent across retries and restarts', t => {
    const dir = temporary(t)
    const ledger = new Ledger(dir)
    try {
      assert.equal(ledger.status(intent), 'new')
      assert.throws(() => ledger.finish(intent, state))
      assert.throws(() => ledger.reserve(intent, { ...quote, shipping: null }))
      assert.equal(ledger.status(intent), 'new')
      assert.deepEqual(ledger.reserve(intent, quote), amounts)
      assert.equal(ledger.status(intent), 'uncertain')
      assert.throws(() => ledger.reserve(intent, quote), /DUPLICATE_ORDER/)
      assert.throws(() => ledger.finish(intent, 'success'))
      assert.throws(() => ledger.finish({ ...intent, address: 'home' }, state))
      assert.equal(ledger.finish(intent, state), state)
      assert.throws(() => ledger.finish(intent, 'declined'))
    } finally { ledger.close() }
    const reopened = new Ledger(dir)
    try {
      assert.equal(reopened.status(intent), state)
      assert.throws(() => reopened.reserve({ ...intent, maxTotal: 7000 }, quote), /DUPLICATE_ORDER/)
      assert.throws(() => reopened.status({ ...intent, maxTotal: 7000 }), /INTENT_CHANGED/)
      assert.throws(() => reopened.finish(intent, 'declined'))
      assert.equal(reopened.status({ ...intent, id: 'fresh' }), 'new')
    } finally { reopened.close() }
    const file = readFileSync(join(dir, 'orders.sqlite'))
    for (const input of [intent.id, intent.address, intent.owner, intent.sku, quote.slot]) {
      assert.equal(file.includes(input), false)
    }
  })
}

// Children deliberately exit without closing their ledger or recording a result.
function contender(dir) {
  const code = `
    import { Ledger } from ${JSON.stringify(new URL('../src/policy.mjs', import.meta.url).href)}
    const ledger = new Ledger(process.argv[1])
    try { ledger.reserve(${JSON.stringify(intent)}, ${JSON.stringify(quote)}) }
    catch (e) { if (e.message === 'DUPLICATE_ORDER') process.exit(40); throw e }
    process.exit(41)
  `
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, ['--input-type=module', '-e', code, dir],
      { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    proc.stderr.on('data', part => { stderr += part })
    proc.once('error', reject)
    proc.once('close', code => [40, 41].includes(code) ? resolve(code) : reject(new Error(stderr)))
  })
}

test('eight concurrent processes reserve exactly once and a crash cannot authorize a retry', async t => {
  const dir = temporary(t)
  const attempts = await Promise.allSettled(Array.from({ length: 8 }, () => contender(dir)))
  const results = attempts.map(attempt => {
    if (attempt.status === 'rejected') throw attempt.reason
    return attempt.value
  })
  assert.equal(results.filter(x => x === 41).length, 1)
  const ledger = new Ledger(dir)
  try {
    assert.equal(ledger.status(intent), 'uncertain')
    assert.throws(() => ledger.reserve(intent, quote), /DUPLICATE_ORDER/)
    assert.throws(() => ledger.finish(intent, 'declined'))
  } finally { ledger.close() }
})
