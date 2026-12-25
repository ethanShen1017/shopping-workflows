# Shopping workflows

What can a cart prove when delivery still costs an unknown amount? This offline Node.js lab compares two views of a fictional notebook order, then walks through a separate checkout simulation. The examples use local data and never contact a shop, place an order or transfer money.

## Run locally

Use Node.js 24 or later with built-in SQLite support. Run from the repository root. There are no packages to install.

```sh
node examples/compare.mjs
node examples/demo.mjs
node --test
```

The first example compares synthetic storefronts. The second prints a simulated HKD 66.00 draft, a revised HKD 67.50 draft, an unknown result and a receipt recovered after **one** attempt. The tests include an eight-process race and briefly create temporary SQLite files in the repository root. Some Node versions print a SQLite warning.

## 中文快速开始

安装 Node.js 24 或更高版本后，在项目根目录依次运行上面三条命令，无需联网或安装依赖。

- `compare.mjs` 核对虚构商品的目录、页面和购物车。两本笔记本小计 60 港元，运费及最终合计仍为未知。
- `demo.mjs` 使用另一份包含折扣、运费和配送时段的模拟报价。运费上涨时，旧确认立即失效。模拟响应丢失后只查询回执，尝试次数保持为一次。
- `node --test` 检查输入歧义、地址别名、报价变更、重复请求和进程中断等情况。所有示例均使用虚构数据，无真实订单或付款。

可修改 [模拟输入](fixtures/checkout.mjs) 中的预算重新运行。若改为 `HK$67`，初始报价可通过，第二份报价会因超预算而触发 `OVER_BUDGET`。示例仅接受 `Home`、`家` 或 `Desk`，请勿填写实际地址。

## What the pilot taught us

The original pilot compared structured catalog responses with information visible on a small selection of retail pages. A visible action button did not establish that the cart changed. Some pages showed a price before recalculation finished. Other pages supplied a currency symbol without identifying the intended market.

The public version adapts the original parsers, catalog checks, checkout state machine and SQLite reservation tests. All items, amounts, labels, events and page layouts here are invented. The comparison captures **which facts each kind of page can support**. It makes no claims about current merchants. The public package contains no site adapters, page captures, browser control, live messaging or transaction integrations.

| Storefront pattern | What the fixture checks | What remains unknown |
| --- | --- | --- |
| Variant selector and cart | Empty starting cart, exact edition and quantity, settled subtotal, matching preview | Delivery cost, final total |
| Retail listing with a promotion | Unit price next to the title and matching edition | Eligibility for the offer |
| Retail listing with a code | Matching item code and a single price before the action | Membership price, cart success |
| Slow marketplace page | Readiness before using any data | Availability and price when incomplete |
| Regional storefront | Explicit market and currency must agree | Meaning of an ambiguous dollar sign |

Compare [structured catalog checks](src/catalog.mjs) with [synthetic page checks](src/pages.mjs) using the same product. The catalog omits out-of-stock variants, rechecks the selected item and rejects extra lines or gifts. The page checks read the line-oriented cards in [storefronts.mjs](fixtures/storefronts.mjs). Both views leave shipping and grand total as `null`. Neither supplies a final quote.

## Follow one approval

1. [Parse the request](src/intent.mjs). The grammar requires one product, one to five copies, a destination alias and an explicit HKD cap including shipping. It supports a limited set of simplified, traditional and full-width spellings. Ambiguity, hidden characters and extra clauses produce `INVALID_REQUEST`.
2. [Check the destination](src/delivery.mjs). A saved alias must match exactly once and agree with the selected value. The fixture never resolves it to an address.
3. [Validate a complete quote](src/policy.mjs). The independent checkout fixture supplies stock and destination flags, a same-day delivery window and integer cents. For the sample, `3000 × 2 + 1200 − 600 = 6600`. Unknown fees, inconsistent amounts and over-budget totals stop the draft.
4. [Approve one version](src/checkout.mjs). The caller supplies the draft ID, version, exact total and demo actor. Every replacement invalidates approval, even if the amount stays unchanged. A failed replacement blocks the draft.
5. Reserve the ID before yielding to another task. After an ambiguous result, `reconcile(id)` checks the local receipt against the draft version, currency and amount. A replay never creates a second attempt in that ledger.

To try the other branches, change the third argument to `lab.quote` in [the demo](examples/demo.mjs).

| Scenario | After submit | After receipt lookup |
| --- | --- | --- |
| `ok` | completed | completed |
| `declined` | declined | declined |
| `lost-response` | unknown | completed |
| `no-receipt` | unknown | unknown |

## Limits and persistence

- `DEMO_OWNER` is an exported object used by tests. Anyone can import it. It provides no proof of identity. All facts come from local fixtures, and the parser handles one product.
- The delivery window check validates syntax, calendar date and time order. It does not check current availability. Cart and checkout are separate exercises.
- `new Ledger()` uses an in-memory database. Passing a directory to `new Ledger(dir)` enables a local SQLite file for restart experiments. Call `close()` when done. The tests use temporary directories and clean them up.
- The ledger records request digests and attempt state. Drafts, cancellations and mock receipts remain in memory. An interrupted reservation appears as `uncertain` after reopening. A process restart cannot recover a lost in-memory receipt. Deduplication only applies to a shared ledger and a stable request ID.
- Use fictional inputs only. This project evaluates workflow decisions under controlled input, with no assurance about live transactions, real-world delivery or merchant behavior.

## Related work

[Project directory and development notes](https://github.com/ethanShen1017/engineering-projects) · [MIT license](LICENSE)
