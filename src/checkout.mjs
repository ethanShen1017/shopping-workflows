import { checkQuote } from './policy.mjs'

// Object identity stands in for the user in this fixture. Anyone importing
// this constant can exercise the demo. It offers no authentication.
export const DEMO_OWNER = Object.freeze({ user: 'demo', chat: 'private' })
const locked = new Set(['submitting', 'unknown', 'completed', 'cancelled', 'declined'])

function requireOwner(actor) {
  if (actor !== DEMO_OWNER) throw new Error('demo owner required')
}

export class CheckoutLab {
  #orders = new Map()
  #receipts = new Map()
  #ledger

  constructor(ledger) {
    this.#ledger = ledger
  }

  #get(id) {
    const q = this.#orders.get(id)
    if (!q) throw new Error('unknown demo order')
    return q
  }

  status(id) {
    return Object.freeze({ ...this.#get(id) })
  }

  quote(intent, facts, outcome = 'ok') {
    if (!['ok', 'declined', 'lost-response', 'no-receipt'].includes(outcome))
      throw new Error('invalid scenario')
    checkQuote(intent, facts)
    const { id } = intent
    if (this.#orders.has(id) || this.#ledger.status(intent) !== 'new')
      throw new Error('DUPLICATE_ORDER')
    this.#orders.set(id, {
      simulation: true, id, version: 1, state: 'needs_approval', submissions: 0,
      intent: Object.freeze({ ...intent }), facts: Object.freeze({ ...facts }), outcome
    })
    return this.status(id)
  }

  reprice(id, facts) {
    const q = this.#get(id)
    if (locked.has(q.state)) throw new Error('order locked')
    // Revoke first. An incomplete or invalid replacement must also stop the
    // previously approved attempt, even when the caller catches the error.
    q.version++
    q.state = 'blocked'
    q.facts = null
    checkQuote(q.intent, facts)
    q.facts = Object.freeze({ ...facts })
    q.state = 'needs_approval'
    return this.status(id)
  }

  approve(id, version, total, actor) {
    requireOwner(actor)
    const q = this.#get(id)
    if (q.state !== 'needs_approval' || q.version !== version || q.facts.total !== total)
      throw new Error('stale or invalid approval')
    q.state = 'approved'
    return this.status(id)
  }

  cancel(id, actor) {
    requireOwner(actor)
    const q = this.#get(id)
    if (locked.has(q.state)) throw new Error('order locked')
    q.state = 'cancelled'
    return this.status(id)
  }

  async submit(id) {
    const q = this.#get(id)
    if (q.state !== 'approved') return this.status(id)
    // Reserve before yielding. SQLite also catches competing instances.
    this.#ledger.reserve(q.intent, q.facts)
    q.state = 'submitting'
    q.submissions++
    const key = id + ':' + q.version
    await Promise.resolve()
    if (q.outcome === 'declined') {
      this.#ledger.finish(q.intent, 'declined')
      q.state = 'declined'
      return this.status(id)
    }
    if (q.outcome !== 'no-receipt') this.#receipts.set(key, Object.freeze({
      simulation: true, reference: 'mock-receipt-' + key, id, version: q.version,
      currency: q.facts.currency, total: q.facts.total
    }))
    q.state = 'unknown'
    if (q.outcome === 'no-receipt') this.#ledger.finish(q.intent, 'uncertain')
    return q.outcome === 'ok' ? this.reconcile(id) : this.status(id)
  }

  reconcile(id) {
    const q = this.#get(id)
    const receipt = this.#receipts.get(id + ':' + q.version)
    if (q.state === 'unknown' && receipt?.simulation === true &&
        receipt.id === id && receipt.version === q.version &&
        receipt.total === q.facts.total && receipt.currency === q.facts.currency) {
      this.#ledger.finish(q.intent, 'simulated')
      q.receipt = receipt
      q.state = 'completed'
    }
    return this.status(id)
  }
}
