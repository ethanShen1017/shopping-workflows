// Input is fictional. Quote facts come from fixtures independent of the request.
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { types } from 'node:util'

const intentKeys = ['id', 'owner', 'sku', 'qty', 'address', 'maxTotal']
const quoteKeys = [
  'owner', 'sku', 'qty', 'address', 'currency', 'unit', 'shipping', 'discount',
  'total', 'slot', 'addressOK', 'stockOK', 'cartLines'
]
const finalStates = new Set(['simulated', 'uncertain', 'declined'])

function requireThat(ok, code) {
  if (!ok) throw Object.assign(new Error(code), { code })
}

function fields(o, keys) {
  requireThat(o !== null && typeof o === 'object' && !types.isProxy(o) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(o)) &&
    Reflect.ownKeys(o).length === keys.length && keys.every(k => {
      const d = Object.getOwnPropertyDescriptor(o, k)
      return d?.enumerable && Object.hasOwn(d, 'value')
    }), 'INVALID_FIELDS')
}

const cents = n => Number.isSafeInteger(n) && n >= 0 && !Object.is(n, -0)

function checkIntent(i) {
  fields(i, intentKeys)
  requireThat(i.owner === 'demo' && i.sku === 'NOTE-B6' &&
    (i.address === 'desk' || i.address === 'home') &&
    typeof i.id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(i.id) &&
    Number.isInteger(i.qty) && i.qty >= 1 && i.qty <= 5 &&
    cents(i.maxTotal) && i.maxTotal > 0, 'INVALID_INTENT')
}

function deliverySlot(s) {
  if (typeof s !== 'string') return false
  const match = /^(20\d\d-\d\d-\d\d) ([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/.exec(s)
  if (!match) return false
  const [, day, hh, mm, endHh, endMm] = match
  if (!Number.isFinite(Date.parse(day)) ||
    new Date(day).toISOString().slice(0, 10) !== day) return false
  return hh + mm < endHh + endMm
}

export function checkQuote(i, q) {
  checkIntent(i)
  fields(q, quoteKeys)
  requireThat(q.owner === i.owner && q.sku === i.sku && q.qty === i.qty &&
    q.address === i.address && q.currency === 'HKD' && q.cartLines === 1 &&
    q.addressOK === true &&
    q.stockOK === true && deliverySlot(q.slot), 'UNVERIFIED_CHECKOUT')
  const { unit, shipping, discount, total } = q
  requireThat([unit, shipping, discount, total].every(cents) &&
    unit > 0 && total > 0, 'INVALID_AMOUNT')
  const subtotal = unit * i.qty
  requireThat(cents(subtotal) && discount <= subtotal &&
    cents(subtotal + shipping) && subtotal + shipping - discount === total,
    'INCONSISTENT_TOTAL')
  requireThat(total <= i.maxTotal, 'OVER_BUDGET')
  return { subtotal, shipping, discount, total }
}

const digest = values => createHash('sha256').update(JSON.stringify(values)).digest('hex')
function identifiers(i) {
  checkIntent(i)
  return [digest([i.owner, i.id]), digest(intentKeys.map(k => i[k]))]
}

// A committed reservation consumes the request before the simulation yields.
// A new instance can only observe an interrupted attempt as uncertain.
export class Ledger {
  #db
  #held = new Set()

  constructor(dir) {
    let file = ':memory:'
    if (dir !== undefined) {
      requireThat(typeof dir === 'string' && dir.length > 0, 'INVALID_LEDGER')
      mkdirSync(dir, { recursive: true, mode: 0o700 })
      const root = lstatSync(dir)
      requireThat(root.isDirectory() && (process.platform === 'win32' ||
        (root.uid === process.getuid() && !(root.mode & 0o022))), 'UNSAFE_LEDGER')
      file = join(dir, 'orders.sqlite')
      const prior = lstatSync(file, { throwIfNoEntry: false })
      requireThat(!prior || (prior.isFile() && prior.nlink === 1), 'UNSAFE_LEDGER')
    }
    this.#db = new DatabaseSync(file, { allowExtension: false })
    try {
      this.#db.exec(`
        PRAGMA busy_timeout = 5000;
        PRAGMA trusted_schema = OFF;
        PRAGMA synchronous = EXTRA;
        CREATE TABLE IF NOT EXISTS attempts (
          id TEXT PRIMARY KEY, binding TEXT NOT NULL,
          state TEXT NOT NULL CHECK (state IN ('reserved', 'uncertain', 'declined', 'simulated'))
        ) STRICT, WITHOUT ROWID;
      `)
    } catch (error) {
      this.close()
      throw error
    }
  }

  reserve(i, q) {
    const amounts = checkQuote(i, q)
    const [id, binding] = identifiers(i)
    const result = this.#db.prepare(`
      INSERT INTO attempts (id, binding, state) VALUES (?, ?, 'reserved')
      ON CONFLICT(id) DO NOTHING
    `).run(id, binding)
    requireThat(result.changes === 1, 'DUPLICATE_ORDER')
    this.#held.add(id)
    return amounts
  }

  finish(i, state) {
    const [id, binding] = identifiers(i)
    requireThat(finalStates.has(state) && this.#held.has(id), 'INVALID_COMPLETION')
    const result = this.#db.prepare(`
      UPDATE attempts SET state = ? WHERE id = ? AND binding = ? AND state = 'reserved'
    `).run(state, id, binding)
    requireThat(result.changes === 1, 'INVALID_COMPLETION')
    this.#held.delete(id)
    return state
  }

  status(i) {
    const [id, binding] = identifiers(i)
    const row = this.#db.prepare('SELECT binding, state FROM attempts WHERE id = ?').get(id)
    if (!row) return 'new'
    requireThat(row.binding === binding, 'INTENT_CHANGED')
    if (row.state === 'reserved') return 'uncertain'
    requireThat(finalStates.has(row.state), 'INVALID_STATE')
    return row.state
  }

  close() {
    this.#held.clear()
    this.#db.close()
  }
}
