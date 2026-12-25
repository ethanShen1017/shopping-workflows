import test from 'node:test'
import assert from 'node:assert/strict'
import { catalog, cart } from '../fixtures/catalog.mjs'
import * as pages from '../fixtures/storefronts.mjs'
import { search, inspect, cents, checkCart } from '../src/catalog.mjs'
import { basket, product, preview, localPrice, marketStatus } from '../src/pages.mjs'
import { checkDestination } from '../src/delivery.mjs'

const [item] = search(catalog, 'NOTE-B6')

test('allowlisted search filters adjacent results and unavailable variants', () => {
  for (const term of ['notebook', '笔记本']) assert.deepEqual(search(catalog, term), [item])
  assert.equal(search(catalog, '背包')[0].unit, 8050)
  assert.deepEqual(search(catalog, 'towel'), [])
  assert.throws(() => search(catalog, 'anything else'))
  assert.throws(() => search([...catalog, ...catalog], 'notebook'))
  for (const price of [null, 10, '0.001', '10.00 HKD', '-1'])
    assert.throws(() => cents({ currencyCode: 'HKD', amount: price }))
})

test('re-read rejects price, stock, edition and title changes', () => {
  assert.deepEqual(inspect(item, catalog), item)
  for (const patch of [{ availableForSale: false }, { orderable: false }, { title: 'B6 red' },
    { price: { amount: '31', currencyCode: 'HKD' } }, { sku: 'NOTE-A4' }]) {
    const copy = structuredClone(catalog)
    Object.assign(copy[0].variants[0], patch)
    assert.throws(() => inspect(item, copy))
  }
  assert.throws(() => inspect(item, [{ ...catalog[0], title: 'Other notebook' }]))
})

test('structured and visible carts agree on subtotal and unresolved delivery', () => {
  assert.equal(product(pages.productCard, item), 3000)
  assert.throws(() => product(pages.productCard.replace('units\n0', 'units\n1'), item))
  assert.throws(() => product(pages.productCard.replace('Available', 'Sold out'), item))
  const summary = { subtotal: 6000, shipping: null, grandTotal: null }
  assert.deepEqual(checkCart(cart, item, 2), summary)
  assert.deepEqual(basket(pages.basketCard, item, 2), { ...summary, freightCollect: true })
  preview(pages.previewCard, item, 2)
  assert.throws(() => preview(pages.previewCard, item, 1))
  assert.throws(() => preview(pages.previewCard.replace('blue', 'red'), item, 2))
})

test('structured cart rejects gifts, unexpected lines and changed prices', () => {
  const line = cart.lines[0]
  for (const patch of [{ gifts: ['extra'] }, { lines: [line, line] }, { totalQuantity: 1 },
    { lines: [{ ...line, sku: 'NOTE-A5' }] }, { checkoutReady: false },
    { cost: { ...cart.cost, totalAmount: line.unitPrice } }])
    assert.throws(() => checkCart({ ...cart, ...patch }, item, 2))
})

for (const [why, from, to] of [
  ['currency', 'HK$30.00', 'US$30.00'], ['quantity', 'Copies\n2', 'Copies\n3'],
  ['variant', 'blue', 'red'], ['price', 'HK$60.00', 'HK$59.00'],
  ['duplicate subtotal', 'Subtotal', 'Subtotal\nSubtotal'], ['pending recalculation', 'Ready', 'Ready\nUpdating']
]) test('visible cart rejects changed ' + why, () => {
  assert.throws(() => basket(pages.basketCard.replace(from, to), item, 2))
})

test('list prices exclude promotions and ambiguous currency', () => {
  assert.equal(localPrice('offer', pages.offerCard, item), 3000)
  assert.equal(localPrice('code', pages.codeCard, item), 2890)
  assert.throws(() => localPrice('offer', pages.offerCard.replace('HKD', '$'), item))
  assert.throws(() => localPrice('code', pages.codeCard.replace('NOTE-B6', 'NOTE-A5'), item))
  assert.throws(() => localPrice('code', pages.codeCard.replace('$28.90', '$29.90\n$28.90'), item))
})

test('regional prices require a ready card, target market and explicit currency', () => {
  assert.equal(marketStatus(pages.delayedCard), 'INCOMPLETE')
  assert.equal(marketStatus(pages.regionalCard), 'UNVERIFIED')
  assert.equal(marketStatus({ ready: true, market: 'US', currency: '$' }), 'UNVERIFIED')
  assert.equal(marketStatus({ ready: true, market: 'US', currency: 'USD' }), 'US_CONFIRMED')
})

test('destination read-back requires a unique matching alias', () => {
  assert.equal(checkDestination('desk', ['home', 'desk'], 'desk'), 'SELECTED')
  assert.equal(checkDestination('desk', ['home'], 'home'), 'NO_MATCH')
  assert.equal(checkDestination('desk', ['desk', 'desk'], 'desk'), 'AMBIGUOUS')
  assert.equal(checkDestination('desk', ['desk'], 'home'), 'UNVERIFIED')
  assert.equal(checkDestination('other', ['other'], 'other'), 'UNVERIFIED')
})
