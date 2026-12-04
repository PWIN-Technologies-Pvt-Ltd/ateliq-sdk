# ateliq

The official SDK and command line for Ateliq: add [Ateliq's web try-on](https://ateliq.co/docs/try-on/) to your website or app, and use the [Ateliq API](https://ateliq.co/docs/api/). Ateliq is AI for fashion and jewellery brands: an in-store AI stylist with live try-on (the Ateliq Mirror and Counter) and twelve AI agents for trends, design, shoots and campaigns.

Search ateliq.co, read any page, get products, prices and agents, read the gold spot price, and request a demo. No key is needed.

```sh
npm install ateliq
```

## Try-on on your website

Shoppers try your pieces on with their camera, then add them to your bag. `ateliq/tryon` loads your store's Ateliq script once and gives you a typed handle. No dependencies, and safe to import during server rendering (it does nothing until you call it in a browser).

You need your Ateliq address (given when your store is set up) and your site's domains added on Ateliq's side.

```js
import { loadTryOn } from 'ateliq/tryon';

const tryOn = await loadTryOn({ host: 'https://try.example.com', platform: 'custom', homeButton: false });
tryOn.on('add', ({ variantId, sku, quantity, session }) => myCart.add({ variantId, sku, quantity, attributes: { ateliq_session: session } }));
document.querySelector('#try').addEventListener('click', () => tryOn.open({ sku: 'TS-CH-18' }));
```

- `platform`: `"shopify"` adds to the bag with `/cart/add.js` (an Online Store theme), `"woocommerce"` with its AJAX cart, `"custom"` with your `add` handler. Left out, it is found from the page.
- Setting an `add` handler replaces the Shopify or WooCommerce cart. Return a promise: resolved shows "added", rejected shows "didn't go in the bag". Keep `session` on the order as `ateliq_session`.
- `on('event', fn)` gets `{ name, sku }` for `tryon_open`, `piece_tried`, `photo_made`, `add_to_bag`; `on('close', fn)` when she closes it. `on()` returns a function that stops listening; `dispose()` stops all of a handle's listeners.
- `open({ sku })` or `open({ handle })` opens on a piece, `open()` on the store's pieces, `close()` closes, `scan()` wires `data-ateliq-sku` buttons added after a client-side route change.
- Other options: `homeButton: false` (no floating button on the home page; turn it off on single-page apps), `autoButton: false` (no automatic WooCommerce button), `nonce`, `timeoutMs`.
- Helpers that work anywhere, including on a server: `embedSnippet(host, { platform })` (the script tag), `tryOnUrl(host, sku)` (the `/w?handle=` page for an app's web view), `shopifyVariantGid(variantId)` (a Storefront API merchandise id).

React (React is your own; it is an optional peer dependency):

```jsx
import { useTryOn } from 'ateliq/react';

function TryOnButton({ sku }) {
  const { ready, open } = useTryOn({ host: 'https://try.example.com', platform: 'custom', homeButton: false, onAdd: addToMyCart });
  return <button disabled={!ready} onClick={() => open({ sku })}>Try it on</button>;
}
```

Every option, with Shopify (themes and Hydrogen), Next.js, WooCommerce, iOS and Android examples: https://ateliq.co/docs/try-on/

## API SDK

```js
const { Ateliq } = require('ateliq');
// or: import { Ateliq } from 'ateliq';

const ateliq = new Ateliq();

const hits = await ateliq.search('virtual try-on mirror');
const pricing = await ateliq.getPricing();
const mirror = await ateliq.getProduct('mirror');
const page = await ateliq.getPage('product/mirror');

for await (const agent of ateliq.paginate((o) => ateliq.listAgents(o))) {
  console.log(agent.name);
}
```

Request a demo for a person who asked for one. Test it first with `new Ateliq({ sandbox: true })`: the sandbox checks the request and answers the same way, but keeps and sends nothing.

```js
await ateliq.createDemoRequest(
  { name: 'Asha Rao', email: 'asha@example.com', brand: 'Example Jewellers', sells: 'Jewellery' },
  { idempotencyKey: 'a-unique-key' },
);
```

Errors throw `AteliqError` with `status`, `code`, `detail` (how to fix it) and, on a 429, `retryAfter`.

| Method | API |
| --- | --- |
| `search(q, { section, limit, cursor })` | `GET /search` |
| `listPages()`, `getPage(path)`, `listSections()` | `GET /pages`, `/pages/{path}`, `/sections` |
| `listProducts()`, `getProduct(id)` | `GET /products`, `/products/{id}` |
| `getPricing()` | `GET /pricing` |
| `listAgents()`, `getAgent(id)` | `GET /agents`, `/agents/{id}` |
| `getGoldPrice()` | `GET /gold-price` |
| `createDemoRequest(input, { idempotencyKey })`, `getDemoRequest(id)` | `POST /demo-requests`, `GET /demo-requests/{id}` |

Types are included. Needs Node 18 or later, or any runtime with `fetch`.

## CLI

```sh
npx ateliq search "jewellery try-on"
npx ateliq pricing
npx ateliq page product/mirror
npx ateliq products
npx ateliq agents
npx ateliq mcp        # how to add the Ateliq MCP server to your agent
npx ateliq tryon try.example.com TS-CH-18   # your try-on line and app link
```

Add `--json` for the raw answer and `--sandbox` for the sandbox.

## Links

- Try-on docs: https://ateliq.co/docs/try-on/
- API docs: https://ateliq.co/docs/api/
- OpenAPI: https://ateliq.co/openapi.json
- MCP server: https://ateliq.co/docs/mcp/ (and the [`ateliq-mcp`](https://www.npmjs.com/package/ateliq-mcp) package)
- Agent plugin for Claude Code, Codex, Cursor and Gemini CLI: https://github.com/PWIN-Technologies-Pvt-Ltd/ateliq-agent-plugin

MIT licence. Made by PWIN Technologies Pvt Ltd.
