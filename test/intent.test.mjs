import test from 'node:test'
import assert from 'node:assert/strict'
import { parseIntent } from '../src/intent.mjs'

const sample = '帮我在试验店买2件B6笔记本，送到Desk，含运费不超过HK$120'
const expected = {sku:'NOTE-B6', qty:2, address:'desk', maxTotal:12000}
const bad = input => assert.throws(() => parseIntent(input), {
  code:'INVALID_REQUEST', message:'INVALID_REQUEST',
})

test('explicit item, quantity, alias, HKD cap including delivery', () => {
  assert.deepEqual(parseIntent(sample), expected)
  for (const label of ['Home','home','家'])
    assert.deepEqual(parseIntent(sample.replace('Desk',label)), {...expected, address:'home'})
  assert.deepEqual(parseIntent('購物：請幫我在試驗店買兩件Ｂ６筆記本，送至Desk，含運費上限港幣１２０。'), expected)
  assert.deepEqual(parseIntent('购物 Demo 5 件 b6 笔记本 送家 含运费最多 99.05 港元'), {
    ...expected, qty:5, address:'home', maxTotal:9905,
  })
  assert.equal(parseIntent(sample.replace('HK$120', 'HKD 99.9')).maxTotal, 9990)
  assert.equal(parseIntent(sample.replace('HK$120', '0.01港币')).maxTotal, 1)
  for (let n = 1; n <= 5; n++) assert.equal(parseIntent(sample.replace('2件', n+'件')).qty, n)
})

test('unrecognized products, missing details and ambiguous commands fail closed', () => {
  for (const s of [undefined, null, 123, true, {}, [], '', '帮我买笔记本', sample.repeat(2),
    sample+'，另加一件', '取消'+sample, sample+'？', '他说 '+sample, sample+' extra', sample+' '.repeat(140)]) bad(s)
  for (const [src, alternatives] of [
    ['试验店', ['', '其他超市']],
    ['2件', ['', '2', '十件', '0件', '6件', '02件', '1 2件', '2.5件', '②件', '2\n件', '2\u200b件']],
    ['B6', ['', '其他', 'NOTE-B6', 'B6或其他']],
    ['笔记本', ['', '铅笔', '笔记本或铅笔', '笔记本²']],
    ['送到Desk', ['', '送到别处', '送到Desk或家', '送到家1号', '送到Home或Desk', '送到Home2']],
    ['含运费', ['', '不含运费', '不含稅']],
    ['不超过', ['', '超过', '最低', '不限']],
    ['HK$120', ['120', '$120', 'USD120', 'HK$120港币', 'HK$1 20', 'HK$2e2', 'HK$0',
      'HK$0.00', 'HK$-20', 'HK$120.001', 'HK$01', 'HK$0000', 'HK$1234567']],
  ]) for (const dest of alternatives) bad(sample.replace(src,dest))
})
