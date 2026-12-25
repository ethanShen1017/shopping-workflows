import { request, quote } from '../fixtures/checkout.mjs'
import { parseIntent } from '../src/intent.mjs'
import { checkDestination } from '../src/delivery.mjs'
import { CheckoutLab, DEMO_OWNER } from '../src/checkout.mjs'
import { Ledger } from '../src/policy.mjs'

const intent = { id: 'demo-first', owner: 'demo', ...parseIntent(request) }
const addressOK = checkDestination(intent.address, ['home', 'desk'], quote.address) === 'SELECTED'
const ledger = new Ledger()
try {
  const lab = new CheckoutLab(ledger)
  const first = lab.quote(intent, { ...quote, addressOK }, 'lost-response')
  console.log('Simulation only. Draft', first.version, first.facts.total, 'HKD cents')
  lab.approve(first.id, first.version, first.facts.total, DEMO_OWNER)
  const next = lab.reprice(first.id, { ...first.facts, shipping: 1350, total: 6750 })
  console.log('Revised draft', next.version, next.facts.total, next.state)
  lab.approve(next.id, next.version, next.facts.total, DEMO_OWNER)
  const response = await lab.submit(next.id)
  console.log('Lost response', response.state)
  const result = lab.reconcile(next.id)
  console.log('Receipt lookup', result.state, result.submissions, 'attempt')
  console.log(result.receipt)
} finally {
  ledger.close()
}
