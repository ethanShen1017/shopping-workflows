// Independent fictional inputs. The checkout quote is deliberately separate
// from the incomplete cart preview in storefronts.mjs.
export const request = '帮我在试验店买2件B6笔记本，送到Desk，含运费不超过HK$70'
export const quote = Object.freeze({
  owner: 'demo', sku: 'NOTE-B6', qty: 2, address: 'desk', currency: 'HKD',
  unit: 3000, shipping: 1200, discount: 600, total: 6600,
  slot: '2032-02-29 09:00-11:00', addressOK: true, stockOK: true, cartLines: 1
})
