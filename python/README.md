# ateliq

The official Python SDK and command line for Ateliq: server-side helpers for [Ateliq's web try-on](https://ateliq.co/docs/try-on/), and the [Ateliq API](https://ateliq.co/docs/api/). Ateliq is AI for fashion and jewellery brands: an in-store AI stylist with live try-on (the Ateliq Mirror and Counter) and twelve AI agents for trends, design, shoots and campaigns.

Search ateliq.co, read any page, get products, prices and agents, read the gold spot price, and request a demo. No key is needed.

```sh
pip install ateliq
```

Needs Python 3.9 or later. No dependencies: it uses only the standard library.

## Try-on helpers for your backend

Shoppers try your pieces on with their camera, then add them to your bag. The try-on runs in the browser from your store's Ateliq address (given when your store is set up). These helpers make no network calls.

```python
from ateliq.tryon import embed_snippet, tryon_url, order_session

embed_snippet("try.example.com", "custom", home_button=False)  # the script tag for your page template
tryon_url("try.example.com", "TS-CH-18")  # https://try.example.com/w?handle=TS-CH-18, for an app's web view
order_session(order_webhook_json)  # "s-..." when the order came through try-on, else None
```

| Helper | What it gives |
| --- | --- |
| `embed_snippet(host, platform=None, *, home_button=True, auto_button=True, nonce=None)` | The script tag, HTML-escaped. `platform` is `"shopify"`, `"woocommerce"` or `"custom"`. |
| `embed_url(host)` | `https://<host>/embed.js` |
| `tryon_url(host, piece=None)` | The `/w?handle=` page for an iOS or Android web view, by SKU or Shopify handle. |
| `order_session(order)`, `order_sessions(order)` | The try-on visit (`ateliq_session`) on a Shopify order (webhook, REST or GraphQL) or a WooCommerce order (webhook or REST). |
| `shopify_variant_gid(variant_id)` | `gid://shopify/ProductVariant/<id>`, for Storefront API cart lines. |
| `WOOCOMMERCE_PHP` | The PHP a WooCommerce store adds so the visit is kept on the order. |

A bad address or platform raises `TryOnError` (a `ValueError`) with a `code`. Every option, with Shopify, WooCommerce, Next.js, iOS and Android examples: https://ateliq.co/docs/try-on/

## API SDK

```python
from ateliq import Ateliq

ateliq = Ateliq()

hits = ateliq.search("virtual try-on mirror")
pricing = ateliq.get_pricing()
mirror = ateliq.get_product("mirror")
page = ateliq.get_page("product/mirror")

gold = ateliq.get_gold_price()
print(gold["per_gram"]["22k"]["INR"])  # per gram, in USD, INR, GBP and AED
# The international spot price, not a shop's retail rate.
```

Every list follows `pagination.next_cursor`. `paginate` walks all of it for you:

```python
for agent in ateliq.paginate(ateliq.list_agents):
    print(agent["name"])

for hit in ateliq.paginate(ateliq.search, q="jewellery try-on", limit=20):
    print(hit["url"])
```

Request a demo for a person who asked for one. Test it first with `Ateliq(sandbox=True)`: the sandbox checks the request and answers the same way, but keeps and sends nothing.

```python
ateliq.create_demo_request(
    {"name": "Asha Rao", "email": "asha@example.com", "brand": "Example Jewellers", "sells": "Jewellery"},
    idempotency_key="a-unique-key",
)
```

Errors raise `AteliqError` with `status`, `code`, `title`, `detail` (how to fix it), `errors` and, on a 429, `retry_after` in seconds.

```python
from ateliq import Ateliq, AteliqError

try:
    Ateliq().get_product("no-such-product")
except AteliqError as e:
    print(e.status, e.code, e.detail)
```

| Method | API |
| --- | --- |
| `search(q, section=None, limit=None, cursor=None)` | `GET /search` |
| `list_pages()`, `get_page(path)`, `list_sections()` | `GET /pages`, `/pages/{path}`, `/sections` |
| `list_products()`, `get_product(id)` | `GET /products`, `/products/{id}` |
| `get_pricing()` | `GET /pricing` |
| `list_agents()`, `get_agent(id)` | `GET /agents`, `/agents/{id}` |
| `get_gold_price()` | `GET /gold-price` |
| `create_demo_request(input, idempotency_key=None)`, `get_demo_request(id)` | `POST /demo-requests`, `GET /demo-requests/{id}` |
| `index()` | `GET /` |

Options: `Ateliq(base_url=..., sandbox=False, timeout=30, user_agent=..., transport=...)`. `transport` is a callable `(method, url, headers, body, timeout) -> (status, headers, body)`; pass your own for tests or a different HTTP library. Type hints are included (`py.typed`).

## CLI

```sh
ateliq search "jewellery try-on"
ateliq pricing
ateliq gold-price
ateliq page product/mirror
ateliq products
ateliq agents
ateliq demo-status <id>
ateliq mcp        # how to add the Ateliq MCP server to your agent
ateliq tryon try.example.com TS-CH-18   # your try-on line and app link
```

Add `--json` for the raw answer and `--sandbox` for the sandbox. `python -m ateliq` works too.

## Links

- Try-on docs: https://ateliq.co/docs/try-on/
- SDK docs: https://ateliq.co/docs/sdk/
- API docs: https://ateliq.co/docs/api/
- OpenAPI: https://ateliq.co/openapi.json
- MCP server: https://ateliq.co/docs/mcp/
- JavaScript SDK: [`ateliq` on npm](https://www.npmjs.com/package/ateliq)
- Agent plugin for Claude Code, Codex, Cursor and Gemini CLI: https://github.com/PWIN-Technologies-Pvt-Ltd/ateliq-agent-plugin

MIT licence. Made by PWIN Technologies Pvt Ltd.
