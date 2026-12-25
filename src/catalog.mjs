// A structured catalog and cart, supplied entirely by the caller.
function must(ok, reason = 'unverified') {
  if (!ok) throw new Error(reason)
}

export function cents(x) {
  must(x?.currencyCode === 'HKD' && typeof x.amount === 'string' &&
    /^[0-9]{1,6}(\.\d{1,2})?$/.test(x.amount), 'money')
  const [whole, fraction = ''] = x.amount.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

const validCode = s => typeof s === 'string' && /^[A-Z][A-Z0-9-]{1,31}$/.test(s)
const topics = new Map([
  ['笔记本', /笔记本|筆記本|\bnotebooks?\b/i],
  ['notebook', /笔记本|筆記本|\bnotebooks?\b/i],
  ['背包', /背包|雙肩包|\bbackpacks?\b/i],
  ['towel', /毛巾|浴巾|\btowels?\b/i],
  ['水杯', /水杯|保溫杯|隨行杯|水樽|\b(?:water (?:bottle|cup)|travel mug|tumbler)s?\b/i]
])

function readOption(product, variant) {
  must(product?.availableForSale === true && validCode(product.code), 'product')
  must(variant?.orderable === true && variant.availableForSale === true &&
    validCode(variant.sku), 'stock')
  const unit = cents(variant.price)
  must(unit > 0 && typeof product.title === 'string' && product.title.trim() &&
    typeof variant.title === 'string' && variant.title.trim(), 'price or title')
  return Object.freeze({
    sku: variant.sku, code: product.code, title: product.title,
    variant: variant.title, unit
  })
}

// Results can include related products. Keep only buyable exact matches.
export function search(products, term) {
  must(topics.has(term) || term === 'NOTE-B6', 'search')
  const items = []
  for (const product of products) {
    if (!product.availableForSale) continue
    for (const v of product.variants) {
      if (!v.orderable || !v.availableForSale) continue
      const item = readOption(product, v)
      const match = term === 'NOTE-B6'
        ? item.sku === term && item.code === 'PAPER' && /\bnotebook\b/i.test(item.title)
        : topics.get(term).test(item.title)
      if (!match) continue
      must(!items.some(x => x.sku === item.sku), 'ambiguous SKU')
      items.push(item)
    }
  }
  return items.slice(0, 8)
}

export function inspect(item, products) {
  const matches = products.filter(p => p.code === item.code)
  must(matches.length === 1, 'product')
  const product = matches[0]
  const variants = product.variants.filter(v => v.sku === item.sku)
  must(variants.length === 1, 'variant')
  const current = readOption(product, variants[0])
  must(['sku', 'code', 'unit', 'title', 'variant'].every(k => item[k] === current[k]), 'changed')
  return current
}

export function checkCart(cart, item, qty) {
  must(Number.isInteger(qty) && qty >= 1 && qty <= 5, 'quantity')
  must(cart?.ok === true && cart.checkoutReady === true && cart.totalQuantity === qty, 'not ready')
  must(Array.isArray(cart.gifts) && cart.gifts.length === 0 &&
    Array.isArray(cart.lines) && cart.lines.length === 1, 'unexpected lines')
  const line = cart.lines[0]
  const expected = item.unit * qty
  must(line.quantity === qty && line.isGift === false && line.sku === item.sku &&
    line.productCode === item.code, 'variant')
  must(cents(line.unitPrice) === item.unit && cents(line.totalAmount) === expected &&
    cents(cart.cost?.subtotalAmount) === expected && cents(cart.cost?.totalAmount) === expected,
    'changed')
  // Even if the cart shows a total, delivery is still unresolved here.
  return { subtotal: expected, shipping: null, grandTotal: null }
}
