// These cards are invented line-oriented renderings, never browser captures.
export const productCard = [
  'Cart units', '0', 'Item code', 'NOTE-B6', 'Field notebook', 'HK$30.00',
  'Edition', 'B6 blue', 'Stock', 'Available'
].join('\n')

export const basketCard = [
  'Cart lines', '1', 'Item code', 'NOTE-B6', 'Field notebook', 'B6 blue',
  'Copies', '2', 'Unit price', 'HK$30.00', 'Subtotal', 'HK$60.00',
  'Freight', 'Collect on arrival', 'Status', 'Ready'
].join('\n')

export const previewCard = [
  'Field notebook', 'B6 blue', 'Copies', '2', 'Merchandise in HKD', 'HK$60.00'
].join('\n')

export const offerCard = [
  'Market', 'HKD', 'Field notebook', '$30.00', 'Edition', 'B6 blue',
  'Offer', 'Buy three for $78'
].join('\n')

export const codeCard = [
  'Market', 'HKD', 'Field notebook', 'Item code', 'NOTE-B6',
  '$28.90', 'Add item', 'Member offer', '$25.90'
].join('\n')

export const delayedCard = Object.freeze({ ready: false, market: 'HK', currency: 'HKD' })
export const regionalCard = Object.freeze({ ready: true, market: 'AU', currency: '$' })
