// Synthetic visible fields only. Parse each format separately.
function requireFact(ok) {
  if (!ok) throw new Error('page not verified')
}

function lines(text) {
  requireFact(typeof text === 'string')
  return text.split(/\r?\n/).map(v => v.trim()).filter(Boolean)
}

function amount(s, localDollar = false) {
  const m = (localDollar ? /^\$(\d{1,5})\.(\d{2})$/ : /^HK\$(\d{1,5})\.(\d{2})$/).exec(s)
  requireFact(m)
  const n = Number(m[1]) * 100 + Number(m[2])
  requireFact(n > 0)
  return n
}

function next(ls, label) {
  const i = ls.indexOf(label)
  requireFact(i >= 0 && ls.lastIndexOf(label) === i && i + 1 < ls.length)
  return ls[i + 1]
}

function variant(ls, item) {
  requireFact(next(ls, 'Item code') === item.sku && next(ls, item.title) === item.variant)
}

export function product(text, item) {
  const ls = lines(text)
  requireFact(next(ls, 'Cart units') === '0' && next(ls, 'Item code') === item.sku)
  requireFact(next(ls, 'Edition') === item.variant && next(ls, 'Stock') === 'Available')
  const unit = amount(next(ls, item.title))
  requireFact(unit === item.unit)
  return unit
}

export function basket(text, item, qty) {
  const ls = lines(text)
  requireFact(!ls.includes('Updating') && next(ls, 'Status') === 'Ready')
  requireFact(next(ls, 'Cart lines') === '1' && Number.isInteger(qty) && qty > 0 && qty <= 5)
  variant(ls, item)
  requireFact(next(ls, 'Copies') === String(qty) && amount(next(ls, 'Unit price')) === item.unit)
  const subtotal = amount(next(ls, 'Subtotal'))
  requireFact(subtotal === item.unit * qty)
  return {
    subtotal, freightCollect: next(ls, 'Freight') === 'Collect on arrival',
    shipping: null, grandTotal: null
  }
}

export function preview(text, item, qty) {
  const ls = lines(text)
  requireFact(next(ls, item.title) === item.variant && Number.isInteger(qty) && qty > 0 && qty <= 5)
  requireFact(next(ls, 'Copies') === String(qty))
  requireFact(amount(next(ls, 'Merchandise in HKD')) === item.unit * qty)
}

export function localPrice(layout, text, item) {
  const ls = lines(text)
  requireFact(next(ls, 'Market') === 'HKD')
  if (layout === 'offer') {
    requireFact(next(ls, 'Edition') === item.variant)
    return amount(next(ls, item.title), true)
  }
  requireFact(layout === 'code' && next(ls, 'Item code') === item.sku)
  requireFact(next(ls, item.title) === 'Item code')
  const end = ls.indexOf('Add item')
  requireFact(end > 0 && end === ls.lastIndexOf('Add item') && ls.indexOf('Item code') < end)
  const prices = ls.slice(0, end).filter(x => /^\$[0-9.]+$/.test(x))
  requireFact(prices.length === 1)
  return amount(prices[0], true)
}

export function marketStatus(card) {
  if (card?.ready !== true) return 'INCOMPLETE'
  return card.market === 'US' && card.currency === 'USD' ? 'US_CONFIRMED' : 'UNVERIFIED'
}
