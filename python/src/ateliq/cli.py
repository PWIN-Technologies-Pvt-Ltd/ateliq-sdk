"""The Ateliq command line: search ateliq.co, read pages, get prices,
products and agents. https://ateliq.co/docs/api/
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from typing import Any, Callable, Dict, List, Optional, Sequence

from ._version import __version__
from .client import Ateliq, AteliqError, Transport
from .tryon import PLATFORMS, TryOnError, embed_snippet, tryon_url

MCP = """Add the Ateliq MCP server to your agent:

  Remote (Streamable HTTP):  https://ateliq.co/api/mcp
  Claude Code:               claude mcp add --transport http ateliq https://ateliq.co/api/mcp
  Any stdio client:          npx -y ateliq-mcp

Docs: https://ateliq.co/docs/mcp/
"""

DESCRIPTION = "ateliq {}: the Ateliq API from the command line".format(__version__)
EPILOG = "No key is needed. Docs: https://ateliq.co/docs/api/"


def _common(default: Any) -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(add_help=False)
    p.add_argument("--json", action="store_true", default=default, help="print the raw JSON answer")
    p.add_argument("--sandbox", action="store_true", default=default, help="use the sandbox API")
    return p


def _list_opts(p: argparse.ArgumentParser, section: bool = False) -> None:
    if section:
        p.add_argument("--section", help="only this section")
    p.add_argument("--limit", type=int, help="items per page")
    p.add_argument("--cursor", help="next_cursor from an earlier answer")


def build_parser() -> argparse.ArgumentParser:
    # The flags work before or after the command. SUPPRESS on the subcommand
    # copies keeps a subcommand from resetting a flag given before it.
    common = _common(argparse.SUPPRESS)
    parser = argparse.ArgumentParser(
        prog="ateliq",
        description=DESCRIPTION,
        epilog=EPILOG,
        parents=[_common(False)],
    )
    parser.add_argument("--version", "-v", action="version", version=__version__)
    sub = parser.add_subparsers(dest="cmd", metavar="<command>")

    p = sub.add_parser("search", parents=[common], help="search every page of ateliq.co")
    p.add_argument("words", nargs="+", help="search words")
    _list_opts(p, section=True)

    p = sub.add_parser("page", parents=[common], help="one page in full, for example: ateliq page pricing")
    p.add_argument("path", help="page path, like pricing or product/mirror")

    p = sub.add_parser("pages", parents=[common], help="list pages")
    _list_opts(p, section=True)

    sub.add_parser("sections", parents=[common], help="the site's sections")

    p = sub.add_parser("products", parents=[common], help="Ateliq's products")
    _list_opts(p)
    p = sub.add_parser("product", parents=[common], help="one product by id")
    p.add_argument("id", help="product id, like mirror")

    p = sub.add_parser("agents", parents=[common], help="the AI agents")
    _list_opts(p)
    p = sub.add_parser("agent", parents=[common], help="one agent by id")
    p.add_argument("id", help="agent id")

    sub.add_parser("pricing", parents=[common], help="plans, hardware and credit prices")
    sub.add_parser("gold-price", parents=[common], help="the international gold spot price")

    p = sub.add_parser("demo-status", parents=[common], help="a demo request's status")
    p.add_argument("id", help="demo request id")

    sub.add_parser("mcp", parents=[common], help="how to add the Ateliq MCP server to your agent")

    p = sub.add_parser("tryon", parents=[common], help="the try-on line for your site and the link for your app")
    p.add_argument("host", help="your Ateliq address, like try.example.com")
    p.add_argument("piece", nargs="?", default=None, help="a SKU or Shopify handle for the app link")
    p.add_argument("--platform", choices=PLATFORMS, help="shopify, woocommerce or custom")
    sub.add_parser("help", help="show this help")
    return parser


def _print_list(res: Any, line: Callable[[Any], str], out: Any) -> None:
    items = res.get("data") if isinstance(res, dict) else None
    for item in items or []:
        out.write(line(item) + "\n")
    pagination = res.get("pagination") if isinstance(res, dict) else None
    if isinstance(pagination, dict) and pagination.get("has_more"):
        out.write("(more: --cursor {})\n".format(pagination.get("next_cursor")))


def _g(d: Any, *keys: str) -> str:
    if not isinstance(d, dict):
        return ""
    for k in keys:
        v = d.get(k)
        if v:
            return str(v)
    return ""


def _search_line(h: Any) -> str:
    s = "{}\n  {}".format(_g(h, "title"), _g(h, "url"))
    snippet = _g(h, "snippet")
    if snippet:
        s += "\n  " + re.sub(r"\s+", " ", snippet)[:200]
    return s


def main(argv: Optional[Sequence[str]] = None, *, transport: Optional[Transport] = None) -> int:
    """Run the CLI. Returns the exit code."""
    out = sys.stdout
    parser = build_parser()
    args = parser.parse_args(list(sys.argv[1:] if argv is None else argv))
    cmd = args.cmd
    if not cmd or cmd == "help":
        parser.print_help(out)
        return 0
    if cmd == "mcp":
        out.write(MCP)
        return 0
    if cmd == "tryon":
        # no network call: what a store pastes in its site and its app
        try:
            line = embed_snippet(args.host, args.platform)
            link = tryon_url(args.host, args.piece or "YOUR-SKU")
        except TryOnError as e:
            sys.stderr.write("ateliq tryon: {}\n".format(e))
            return 2
        if args.json:
            out.write(json.dumps({"embed": line, "app_url": link}, indent=2) + "\n")
        else:
            out.write(
                "Website (before </body>, or in the footer):\n  {}\n\nApp web view:\n  {}\n\n"
                "Docs: https://ateliq.co/docs/try-on/\n".format(line, link)
            )
        return 0

    client = Ateliq(
        sandbox=bool(args.sandbox),
        user_agent="ateliq-python-cli/{}".format(__version__),
        transport=transport,
    )

    def lst(*names: str) -> Dict[str, Any]:
        return {n: getattr(args, n, None) for n in names}

    show: Optional[Callable[[], object]] = None
    try:
        if cmd == "search":
            res = client.search(" ".join(args.words), **lst("section", "limit", "cursor"))
            show = lambda: _print_list(res, _search_line, out)  # noqa: E731
        elif cmd == "page":
            res = client.get_page(args.path)
            show = lambda: out.write(  # noqa: E731
                (_g(res, "markdown", "content") or json.dumps(res, indent=2, ensure_ascii=False)) + "\n"
            )
        elif cmd == "pages":
            res = client.list_pages(**lst("section", "limit", "cursor"))
            show = lambda: _print_list(res, lambda p: "{}  {}".format(_g(p, "path"), _g(p, "title")), out)  # noqa: E731
        elif cmd == "sections":
            res = client.list_sections()
            show = lambda: _print_list(  # noqa: E731
                res, lambda s: "{}  {}".format(_g(s, "id", "section", "name"), _g(s, "title")).strip(), out
            )
        elif cmd == "products":
            res = client.list_products(**lst("limit", "cursor"))
            show = lambda: _print_list(  # noqa: E731
                res, lambda p: "{}  {}".format(_g(p, "id"), _g(p, "name", "title")), out
            )
        elif cmd == "product":
            res = client.get_product(args.id)
        elif cmd == "agents":
            res = client.list_agents(**lst("limit", "cursor"))

            def agent_line(a: Any) -> str:
                role = _g(a, "role")
                return "{}  {}{}".format(_g(a, "id"), _g(a, "name"), " ({})".format(role) if role else "")

            show = lambda: _print_list(res, agent_line, out)  # noqa: E731
        elif cmd == "agent":
            res = client.get_agent(args.id)
        elif cmd == "pricing":
            res = client.get_pricing()
        elif cmd == "gold-price":
            res = client.get_gold_price()
        elif cmd == "demo-status":
            res = client.get_demo_request(args.id)
        else:  # pragma: no cover - argparse rejects unknown commands
            sys.stderr.write("ateliq: unknown command {}\n".format(cmd))
            return 2
    except AteliqError as e:
        sys.stderr.write("ateliq: {}{}\n".format(e.message, " ({})".format(e.code) if e.code else ""))
        return 1
    except Exception as e:  # network errors, timeouts
        reason = getattr(e, "reason", None) or e
        sys.stderr.write("ateliq: {}\n".format(reason))
        return 1

    if args.json or show is None:
        out.write(json.dumps(res, indent=2, ensure_ascii=False) + "\n")
    else:
        show()
    return 0


def run() -> None:
    """Console-script entry point."""
    sys.exit(main())


if __name__ == "__main__":  # pragma: no cover
    run()


__all__: List[str] = ["main", "build_parser", "run"]
