function reject(code) {
  throw Object.assign(new Error(code), { code })
}

// Only fold familiar width and script variants. Do not turn superscripts,
// circled digits, hidden characters or a second line into an order.
const variants = {
  購:'购', 請:'请', 幫:'帮', 買:'买', 兩:'两', 試:'试', 驗:'验', 筆:'笔', 記:'记',
  運:'运', 費:'费', 過:'过', 幣:'币',
}
const quantities = { 一:1, 二:2, 两:2, 三:3, 四:4, 五:5 }
const item = /^(?:购物 *:? *)?(?:请 *)?(?:(?:帮我|我想) *)?(?:在 *)?(?:试验店|Demo) *(?:买 *)?([1-5一二两三四五]) *件 *B6 *笔记本$/i
const destination = /^送(?:到|至)? *(Desk|Home|家)$/i
const limit = /^含运费 *(?:不超过|上限|最多|<=|≤) *(?:(HK\$|HKD|港币|港元) *)?([1-9][0-9]{0,5}|0)(?:\.([0-9]{1,2}))? *(港元|港币)?$/i

export function parseIntent(text) {
  const bad = () => reject('INVALID_REQUEST')
  if (typeof text !== 'string' || text.length > 128 || /[\p{C}\p{Zl}\p{Zp}]/u.test(text)) bad()
  const clean = text
    .replace(/[！-～]/gu, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ')
    .replace(/[購請幫買兩試驗筆記運費過幣]/gu, c => variants[c])
    .trim().replace(/[。!]$/, '').replace(/ +/g, ' ')
  // Never remove whitespace between digits, and never fall back to a
  // substring match when an unrecognized qualifier or second item appears.
  const parts = clean.split(/ *, *| +(?=送|含运费)/)
  if (parts.length !== 3) bad()
  const product = item.exec(parts[0])
  const address = destination.exec(parts[1])
  const money = limit.exec(parts[2])
  if (!product || !address || !money || Boolean(money[1]) === Boolean(money[4])) bad()
  const maxTotal = Number(money[2]) * 100 + Number((money[3] ?? '').padEnd(2, '0'))
  if (maxTotal <= 0) bad()
  return {
    sku: 'NOTE-B6',
    qty: quantities[product[1]] ?? Number(product[1]),
    address: address[1] === '家' ? 'home' : address[1].toLowerCase(),
    maxTotal,
  }
}
