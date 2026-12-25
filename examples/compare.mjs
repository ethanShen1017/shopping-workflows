import { catalog, cart } from '../fixtures/catalog.mjs'
import * as pages from '../fixtures/storefronts.mjs'
import { search, inspect, checkCart } from '../src/catalog.mjs'
import { basket, product, preview, localPrice, marketStatus } from '../src/pages.mjs'

const [match] = search(catalog, 'notebook')
const item = inspect(match, catalog)
console.log('Synthetic prices in HKD cents')
console.log('Catalog cart', checkCart(cart, item, 2))
console.log('Product unit price', product(pages.productCard, item))
console.log('Visible cart', basket(pages.basketCard, item, 2))
preview(pages.previewCard, item, 2)
console.log('Preview matches')
console.log('Offer card', localPrice('offer', pages.offerCard, item))
console.log('Code card', localPrice('code', pages.codeCard, item))
console.log('Slow page', marketStatus(pages.delayedCard))
console.log('Regional page', marketStatus(pages.regionalCard))
