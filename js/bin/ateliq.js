#!/usr/bin/env node
// The Ateliq command line: search ateliq.co, read pages, get prices,
// products and agents. https://ateliq.co/docs/api/
'use strict';

const { Ateliq, AteliqError, VERSION } = require('../index.js');
const { embedSnippet, tryOnUrl, TryOnError } = require('../tryon.cjs');

const HELP = `ateliq ${VERSION}: the Ateliq API from the command line

Usage:
  ateliq search <words...> [--section <s>] [--limit <n>]
  ateliq page <path>            for example: ateliq page pricing
  ateliq pages [--section <s>]
  ateliq sections
  ateliq products | product <id>
  ateliq agents | agent <id>
  ateliq pricing
  ateliq gold-price
  ateliq demo-status <id>
  ateliq mcp                    how to add the Ateliq MCP server to your agent
  ateliq tryon <your Ateliq address> [sku] [--platform=shopify|woocommerce|custom]
                                the try-on line for your site and the link for your app

Options:
  --json        Print the raw JSON answer
  --sandbox     Use the sandbox API
  --version, --help

No key is needed. Docs: https://ateliq.co/docs/api/
`;

const MCP = `Add the Ateliq MCP server to your agent:

  Remote (Streamable HTTP):  https://ateliq.co/api/mcp
  Claude Code:               claude mcp add --transport http ateliq https://ateliq.co/api/mcp
  Any stdio client:          npx -y ateliq-mcp

Docs: https://ateliq.co/docs/mcp/
`;

function parse(argv) {
  const args = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json' || a === '--sandbox' || a === '--help' || a === '-h' || a === '--version' || a === '-v') flags[a.replace(/^-+/, '')] = true;
    else if (a === '--section' || a === '--limit' || a === '--cursor') flags[a.slice(2)] = argv[++i];
    else if (a.startsWith('--') && a.includes('=')) { const [k, v] = a.slice(2).split(/=(.*)/s); flags[k] = v; }
    else args.push(a);
  }
  return { args, flags };
}

function printList(res, line) {
  for (const item of (res && res.data) || []) process.stdout.write(`${line(item)}\n`);
  if (res && res.pagination && res.pagination.has_more) process.stdout.write(`(more: --cursor ${res.pagination.next_cursor})\n`);
}

// Prints, with no network call, what a store pastes: the script line for its site and the /w link for its app.
function tryon(args, flags) {
  const [host, piece] = args;
  if (!host) { process.stderr.write('ateliq tryon: give your Ateliq address, for example ateliq tryon try.example.com\n'); process.exitCode = 2; return; }
  try {
    const line = embedSnippet(host, { platform: flags.platform });
    const link = tryOnUrl(host, piece || 'YOUR-SKU');
    if (flags.json) { process.stdout.write(`${JSON.stringify({ embed: line, app_url: link }, null, 2)}\n`); return; }
    process.stdout.write(`Website (before </body>, or in the footer):\n  ${line}\n\nApp web view:\n  ${link}\n\nDocs: https://ateliq.co/docs/try-on/\n`);
  } catch (e) {
    if (!(e instanceof TryOnError)) throw e;
    process.stderr.write(`ateliq tryon: ${e.message}\n`);
    process.exitCode = 2;
  }
}

async function main(argv) {
  const { args, flags } = parse(argv);
  if (flags.version || flags.v) { process.stdout.write(`${VERSION}\n`); return; }
  const cmd = args.shift();
  if (!cmd || flags.help || flags.h || cmd === 'help') { process.stdout.write(HELP); return; }
  if (cmd === 'mcp') { process.stdout.write(MCP); return; }
  if (cmd === 'tryon') { tryon(args, flags); return; }

  const client = new Ateliq({ sandbox: !!flags.sandbox, userAgent: `ateliq-cli/${VERSION}` });
  const list = { section: flags.section, limit: flags.limit, cursor: flags.cursor };
  const need = (what) => { if (!args.length) { process.stderr.write(`ateliq ${cmd}: give ${what}\n`); process.exit(2); } return args.join(' '); };

  let res;
  let show;
  switch (cmd) {
    case 'search': res = await client.search(need('search words'), list); show = () => printList(res, (h) => `${h.title}\n  ${h.url}${h.snippet ? `\n  ${String(h.snippet).replace(/\s+/g, ' ').slice(0, 200)}` : ''}`); break;
    case 'page': res = await client.getPage(need('a page path')); show = () => process.stdout.write(`${res.markdown || res.content || JSON.stringify(res, null, 2)}\n`); break;
    case 'pages': res = await client.listPages(list); show = () => printList(res, (p) => `${p.path}  ${p.title}`); break;
    case 'sections': res = await client.listSections(); show = () => printList(res, (s) => `${s.id || s.section || s.name}  ${s.title || ''}`.trim()); break;
    case 'products': res = await client.listProducts(list); show = () => printList(res, (p) => `${p.id}  ${p.name || p.title || ''}`); break;
    case 'product': res = await client.getProduct(need('a product id')); break;
    case 'agents': res = await client.listAgents(list); show = () => printList(res, (a) => `${a.id}  ${a.name || ''}${a.role ? ` (${a.role})` : ''}`); break;
    case 'agent': res = await client.getAgent(need('an agent id')); break;
    case 'pricing': res = await client.getPricing(); break;
    case 'gold-price': res = await client.getGoldPrice(); break;
    case 'demo-status': res = await client.getDemoRequest(need('a demo request id')); break;
    default: process.stderr.write(`ateliq: unknown command ${cmd}\n\n${HELP}`); process.exitCode = 2; return;
  }
  if (flags.json || !show) process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
  else show();
}

main(process.argv.slice(2)).catch((e) => {
  if (e instanceof AteliqError) process.stderr.write(`ateliq: ${e.message}${e.code ? ` (${e.code})` : ''}\n`);
  else process.stderr.write(`ateliq: ${e && e.message ? e.message : e}\n`);
  process.exitCode = 1;
});
