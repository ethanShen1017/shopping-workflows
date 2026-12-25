import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CheckoutLab, DEMO_OWNER as owner } from '../src/checkout.mjs'
import { Ledger } from '../src/policy.mjs'
import { parseIntent } from '../src/intent.mjs'
import { request, quote } from '../fixtures/checkout.mjs'

const intent = Object.freeze({ id: 'first', owner: 'demo', ...parseIntent(request) })
function setup(t) {
  const ledger = new Ledger()
  t.after(() => ledger.close())
  return { ledger, lab: new CheckoutLab(ledger) }
}

test('only validated immutable facts enter the simulation', t => {
  const { lab } = setup(t)
  assert.throws(() => lab.quote(intent, quote, 'live'), /scenario/)
  assert.throws(() => lab.quote(intent, { ...quote, shipping: null }), /INVALID_AMOUNT/)
  const original = { ...quote }
  const q = lab.quote(intent, original)
  original.total++
  assert.equal(q.facts.total, 6600)
  assert.throws(() => { q.state = 'approved' })
  assert.throws(() => { q.facts.total++ })
  assert.throws(() => { q.intent.qty++ })
  assert.throws(() => lab.quote(intent, quote), /DUPLICATE_ORDER/)
  assert.throws(() => lab.status('missing'), /unknown/)
})

test('approval is scoped to one draft, version, total and demo actor', async t => {
  const { lab, ledger } = setup(t)
  const a = lab.quote(intent, quote)
  const b = lab.quote({ ...intent, id: 'second' }, quote)
  for (const actor of [undefined, { ...owner }, { ...owner, chat: 'group' }]) {
    assert.throws(() => lab.approve(a.id, a.version, quote.total, actor), /owner/)
    assert.throws(() => lab.cancel(a.id, actor), /owner/)
  }
  assert.throws(() => lab.approve(a.id, a.version, quote.total + 1, owner), /invalid/)
  lab.approve(a.id, a.version, quote.total, owner)
  assert.equal((await lab.submit(b.id)).submissions, 0)
  const done = await lab.submit(a.id)
  assert.equal(done.state, 'completed')
  assert.equal(done.receipt.total, a.facts.total)
  assert.equal(done.receipt.simulation, true)
  assert.equal(ledger.status(intent), 'simulated')
  assert.throws(() => lab.approve(a.id, a.version, quote.total, owner), /stale/)
  assert.throws(() => new CheckoutLab(ledger).quote(intent, quote), /DUPLICATE_ORDER/)
})

test('a one-cent change or an equal-price slot change revokes approval', async t => {
  const { lab } = setup(t)
  let q = lab.quote(intent, quote)
  for (const change of [{ shipping: 1201, total: 6601 }, { slot: '2032-03-01 08:00-12:00' }]) {
    lab.approve(q.id, q.version, q.facts.total, owner)
    const next = lab.reprice(q.id, { ...q.facts, ...change })
    assert.throws(() => lab.approve(q.id, q.version, next.facts.total, owner), /stale/)
    assert.equal((await lab.submit(q.id)).state, 'needs_approval')
    q = next
  }
  lab.approve(q.id, q.version, q.facts.total, owner)
  assert.equal((await lab.submit(q.id)).receipt.version, 3)
})

test('failed repricing also invalidates approval', async t => {
  const { lab, ledger } = setup(t)
  const q = lab.quote(intent, quote)
  lab.approve(q.id, q.version, q.facts.total, owner)
  assert.throws(() => lab.reprice(q.id, { ...quote, shipping: null }), /INVALID_AMOUNT/)
  assert.equal((await lab.submit(q.id)).state, 'blocked')
  assert.equal(ledger.status(intent), 'new')
  assert.throws(() => lab.reprice(q.id, { ...quote, shipping: 1601, total: 7001 }), /OVER_BUDGET/)
  assert.equal(lab.reprice(q.id, quote).state, 'needs_approval')
})

test('parallel submissions and replays generate one simulated receipt', async t => {
  const { lab } = setup(t)
  const q = lab.quote(intent, quote)
  lab.approve(q.id, q.version, quote.total, owner)
  const concurrent = Array.from({ length: 20 }, () => lab.submit(q.id))
  assert.throws(() => lab.reprice(q.id, quote), /locked/)
  assert.throws(() => lab.cancel(q.id, owner), /locked/)
  await Promise.all(concurrent)
  const done = lab.status(q.id)
  assert.equal(done.state, 'completed')
  assert.equal(done.submissions, 1)
  assert.deepEqual(await lab.submit(q.id), done)
})

for (const outcome of ['lost-response', 'no-receipt']) {
  test(outcome + ' allows a receipt lookup without a second attempt', async t => {
    const { lab, ledger } = setup(t)
    const q = lab.quote(intent, quote, outcome)
    lab.approve(q.id, q.version, quote.total, owner)
    assert.equal((await lab.submit(q.id)).state, 'unknown')
    assert.equal(ledger.status(intent), 'uncertain')
    assert.equal((await lab.submit(q.id)).state, 'unknown')
    const next = lab.reconcile(q.id)
    assert.equal(next.state, outcome === 'lost-response' ? 'completed' : 'unknown')
    assert.equal(ledger.status(intent), outcome === 'lost-response' ? 'simulated' : 'uncertain')
    assert.equal((await lab.submit(q.id)).submissions, 1)
    if (outcome === 'no-receipt') assert.equal(next.receipt, undefined)
  })
}

test('cancelled and declined drafts stay closed without a receipt', async t => {
  const { lab } = setup(t)
  const q = lab.quote(intent, quote)
  const d = lab.quote({ ...intent, id: 'other' }, quote, 'declined')
  lab.cancel(q.id, owner)
  assert.equal((await lab.submit(q.id)).submissions, 0)
  assert.throws(() => lab.approve(q.id, q.version, quote.total, owner), /stale/)
  lab.approve(d.id, d.version, quote.total, owner)
  assert.equal((await lab.submit(d.id)).state, 'declined')
  assert.equal(lab.reconcile(d.id).receipt, undefined)
  assert.equal((await lab.submit(d.id)).submissions, 1)
})
