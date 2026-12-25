const hkd = amount => ({ amount, currencyCode: 'HKD' })

export const catalog = [
  {
    code: 'PAPER', title: 'Field notebook', availableForSale: true,
    variants: [
      { sku: 'NOTE-B6', title: 'B6 blue', orderable: true, availableForSale: true, price: hkd('30.00') },
      { sku: 'NOTE-A5', title: 'A5 sand', orderable: true, availableForSale: false, price: hkd('40') }
    ]
  },
  {
    code: 'BAG', title: 'Canvas backpack', availableForSale: true,
    variants: [
      { sku: 'BAG-S', title: 'Small', orderable: true, availableForSale: true, price: hkd('80.5') }
    ]
  }
]

export const cart = {
  ok: true, checkoutReady: true, totalQuantity: 2, gifts: [],
  lines: [{
    sku: 'NOTE-B6', productCode: 'PAPER', isGift: false,
    quantity: 2, unitPrice: hkd('30'), totalAmount: hkd('60')
  }],
  cost: { subtotalAmount: hkd('60.00'), totalAmount: hkd('60.00') }
}
