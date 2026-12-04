# Ateliq SDK

[![npm](https://img.shields.io/npm/v/ateliq)](https://www.npmjs.com/package/ateliq) [![PyPI](https://img.shields.io/pypi/v/ateliq)](https://pypi.org/project/ateliq/) [![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

The official SDKs for [Ateliq](https://ateliq.co), AI for fashion and jewellery brands: use the [Ateliq API](https://ateliq.co/docs/api/) and add [Ateliq's web try-on](https://ateliq.co/docs/try-on/) to a website or app. No key is needed for the public API.

<p><img src="media/sdk-cli.gif" alt="The ateliq CLI reading the gold price, plans and site search, then the Python SDK reading the gold price and products" width="760"></p>

*The `ateliq` CLI (gold price, plans, search) and the Python SDK, against the live API. Real output, recorded 4 December 2026.*

| | Install | Source | Guide |
| --- | --- | --- | --- |
| JavaScript and TypeScript SDK, with the `ateliq` CLI | `npm install ateliq` | [js/](js/) | [ateliq.co/docs/sdk](https://ateliq.co/docs/sdk/), [CLI](https://ateliq.co/docs/cli/) |
| Python SDK | `pip install ateliq` | [python/](python/) | [ateliq.co/docs/sdk](https://ateliq.co/docs/sdk/#python) |

## Quick start

```js
import { Ateliq } from "ateliq";

const ateliq = new Ateliq();                     // new Ateliq({ sandbox: true }) to test
const rate = await ateliq.getGoldPrice();
console.log(rate.per_gram["22k"].INR, rate.as_of);
```

```python
from ateliq import Ateliq

ateliq = Ateliq()                                # Ateliq(sandbox=True) to test
print(ateliq.get_gold_price()["per_gram"]["22k"]["INR"])
```

```sh
npx ateliq search "virtual try-on for jewellery"
npx ateliq pricing --json
```

## Links

- API documentation: https://ateliq.co/docs/api/ (OpenAPI 3.1: https://ateliq.co/openapi.json)
- API sandbox: https://ateliq.co/docs/sandbox/
- MCP server: https://github.com/PWIN-Technologies-Pvt-Ltd/ateliq-mcp and https://ateliq.co/docs/mcp/
- Plugins for Claude Code, Codex, Cursor and the Gemini CLI: https://github.com/PWIN-Technologies-Pvt-Ltd/ateliq-agent-plugin

This repository holds the source of the [`ateliq`](https://www.npmjs.com/package/ateliq) npm package and the [`ateliq`](https://pypi.org/project/ateliq/) PyPI package. Releases are also kept in [ateliq-agent-plugin/packages](https://github.com/PWIN-Technologies-Pvt-Ltd/ateliq-agent-plugin/tree/main/packages).
