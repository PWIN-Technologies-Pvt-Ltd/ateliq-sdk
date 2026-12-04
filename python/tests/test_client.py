import contextlib
import io
import json
import os
import re
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src"))

import ateliq  # noqa: E402
from ateliq import Ateliq, AteliqError, __version__  # noqa: E402
from ateliq.cli import main  # noqa: E402


class Fake:
    """A transport that records calls and answers from a handler. No network."""

    def __init__(self, handler=None):
        self.calls = []
        self.handler = handler or (lambda call: {})

    def __call__(self, method, url, headers, body, timeout):
        call = {"method": method, "url": url, "headers": dict(headers), "body": body, "timeout": timeout}
        self.calls.append(call)
        r = self.handler(call) or {}
        status = r.get("status", 200)
        hdrs = r.get("headers", {})
        if "raw" in r:
            raw = r["raw"].encode("utf-8")
        else:
            raw = json.dumps(r.get("body", {})).encode("utf-8")
        return status, hdrs, raw


class ClientTests(unittest.TestCase):
    def test_version_exports(self):
        self.assertEqual(__version__, "1.1.0")
        self.assertEqual(ateliq.VERSION, "1.1.0")
        self.assertTrue(issubclass(AteliqError, Exception))

    def test_builds_urls_and_query_strings(self):
        f = Fake(lambda c: {"body": {"data": []}})
        c = Ateliq(transport=f)
        c.search("try on", limit=2, section=None)
        c.get_page("/product/mirror/")
        c.get_product("a b")
        c.list_pages(section="blog", cursor="")
        c.get_agent("x/y?z")
        c.index()
        urls = [x["url"] for x in f.calls]
        self.assertEqual(urls[0], "https://ateliq.co/api/v1/search?q=try+on&limit=2")
        self.assertEqual(urls[1], "https://ateliq.co/api/v1/pages/product/mirror")
        self.assertEqual(urls[2], "https://ateliq.co/api/v1/products/a%20b")
        self.assertEqual(urls[3], "https://ateliq.co/api/v1/pages?section=blog")
        self.assertEqual(urls[4], "https://ateliq.co/api/v1/agents/x%2Fy%3Fz")
        self.assertEqual(urls[5], "https://ateliq.co/api/v1/")
        self.assertTrue(all(x["method"] == "GET" and x["body"] is None for x in f.calls))

    def test_every_method_hits_its_path(self):
        f = Fake(lambda c: {"body": {}})
        c = Ateliq(transport=f)
        c.list_sections()
        c.list_products(limit=5, cursor="c1")
        c.get_pricing()
        c.list_agents()
        c.get_gold_price()
        c.get_demo_request("d 1")
        paths = [x["url"][len("https://ateliq.co/api/v1"):] for x in f.calls]
        self.assertEqual(
            paths,
            ["/sections", "/products?limit=5&cursor=c1", "/pricing", "/agents", "/gold-price", "/demo-requests/d%201"],
        )

    def test_page_path_segments_are_encoded(self):
        f = Fake()
        Ateliq(transport=f).get_page("//blog/ünï code/a&b//")
        self.assertEqual(f.calls[0]["url"], "https://ateliq.co/api/v1/pages/blog/%C3%BCn%C3%AF%20code/a%26b")

    def test_headers_timeout_and_user_agent(self):
        f = Fake()
        Ateliq(transport=f).get_pricing()
        h = f.calls[0]["headers"]
        self.assertEqual(h["Accept"], "application/json")
        self.assertEqual(h["User-Agent"], "ateliq-python/" + __version__)
        self.assertNotIn("Content-Type", h)
        self.assertEqual(f.calls[0]["timeout"], 30.0)
        Ateliq(transport=f, timeout=0, user_agent="me/1").get_pricing()
        self.assertIsNone(f.calls[1]["timeout"])
        self.assertEqual(f.calls[1]["headers"]["User-Agent"], "me/1")

    def test_sandbox_post_body_and_idempotency_key(self):
        f = Fake(lambda c: {"status": 201, "body": {"id": "d1"}})
        c = Ateliq(transport=f, sandbox=True)
        r = c.create_demo_request({"name": "A", "email": "a@b.co", "brand": "B"}, idempotency_key="k1")
        self.assertEqual(r["id"], "d1")
        call = f.calls[0]
        self.assertEqual(call["url"], ateliq.SANDBOX_URL + "/demo-requests")
        self.assertEqual(call["url"], "https://ateliq.co/api/sandbox/v1/demo-requests")
        self.assertEqual(call["method"], "POST")
        self.assertEqual(call["headers"]["Idempotency-Key"], "k1")
        self.assertEqual(call["headers"]["Content-Type"], "application/json")
        self.assertEqual(json.loads(call["body"].decode("utf-8")), {"name": "A", "email": "a@b.co", "brand": "B"})

    def test_no_idempotency_header_without_key(self):
        f = Fake(lambda c: {"status": 201, "body": {"id": "d2"}})
        Ateliq(transport=f, sandbox=True).create_demo_request({"name": "A", "email": "a@b.co", "brand": "B"})
        self.assertNotIn("Idempotency-Key", f.calls[0]["headers"])

    def test_base_url_wins_and_trailing_slash_dropped(self):
        f = Fake()
        Ateliq(transport=f, base_url="http://localhost:3000/api/v1///", sandbox=True).get_pricing()
        self.assertEqual(f.calls[0]["url"], "http://localhost:3000/api/v1/pricing")

    def test_problem_json_becomes_ateliq_error_with_retry_after_header(self):
        f = Fake(
            lambda c: {
                "status": 429,
                "body": {"title": "Too many", "code": "rate_limited", "detail": "Wait 10 seconds."},
                "headers": {"Retry-After": "10"},
            }
        )
        with self.assertRaises(AteliqError) as cm:
            Ateliq(transport=f).get_pricing()
        e = cm.exception
        self.assertEqual(e.status, 429)
        self.assertEqual(e.code, "rate_limited")
        self.assertEqual(e.title, "Too many")
        self.assertEqual(e.detail, "Wait 10 seconds.")
        self.assertEqual(e.retry_after, 10)
        self.assertEqual(str(e), "Wait 10 seconds.")
        self.assertEqual(e.problem["code"], "rate_limited")

    def test_retry_after_header_is_case_insensitive_and_body_value_used(self):
        f = Fake(lambda c: {"status": 503, "body": {"title": "Busy", "retryAfter": 5}, "headers": {}})
        with self.assertRaises(AteliqError) as cm:
            Ateliq(transport=f).get_gold_price()
        self.assertEqual(cm.exception.retry_after, 5)
        self.assertEqual(str(cm.exception), "Busy")
        f2 = Fake(lambda c: {"status": 429, "body": {}, "headers": {"retry-after": "3"}})
        with self.assertRaises(AteliqError) as cm2:
            Ateliq(transport=f2).get_gold_price()
        self.assertEqual(cm2.exception.retry_after, 3)

    def test_validation_errors_kept(self):
        errs = [{"field": "email", "detail": "Give an email."}]
        f = Fake(lambda c: {"status": 422, "body": {"title": "Invalid", "code": "invalid_request", "errors": errs}})
        with self.assertRaises(AteliqError) as cm:
            Ateliq(transport=f, sandbox=True).create_demo_request({"name": "A", "email": "", "brand": "B"})
        self.assertEqual(cm.exception.errors, errs)
        self.assertIsNone(cm.exception.retry_after)

    def test_non_json_error_body_kept_as_text(self):
        f = Fake(lambda c: {"status": 502, "raw": "<html>Bad gateway</html>"})
        with self.assertRaises(AteliqError) as cm:
            Ateliq(transport=f).get_pricing()
        e = cm.exception
        self.assertEqual(e.status, 502)
        self.assertEqual(e.problem, "<html>Bad gateway</html>")
        self.assertIsNone(e.code)
        self.assertEqual(str(e), "Ateliq API answered HTTP 502")

    def test_non_json_and_empty_success_bodies(self):
        f = Fake(lambda c: {"raw": "plain text"})
        self.assertEqual(Ateliq(transport=f).index(), "plain text")
        f2 = Fake(lambda c: {"status": 204, "raw": ""})
        self.assertIsNone(Ateliq(transport=f2).index())

    def test_paginate_follows_next_cursor(self):
        def handler(c):
            if "cursor=c2" in c["url"]:
                return {"body": {"data": [3], "pagination": {"has_more": False, "next_cursor": None}}}
            return {"body": {"data": [1, 2], "pagination": {"has_more": True, "next_cursor": "c2"}}}

        f = Fake(handler)
        c = Ateliq(transport=f)
        self.assertEqual(list(c.paginate(c.list_agents, limit=2)), [1, 2, 3])
        self.assertEqual(
            [x["url"] for x in f.calls],
            ["https://ateliq.co/api/v1/agents?limit=2", "https://ateliq.co/api/v1/agents?limit=2&cursor=c2"],
        )

    def test_paginate_search_with_keyword_q_and_stops_without_has_more(self):
        f = Fake(lambda c: {"body": {"data": ["a"], "pagination": {"has_more": False, "next_cursor": "ignored"}}})
        c = Ateliq(transport=f)
        self.assertEqual(list(c.paginate(c.search, q="mirror")), ["a"])
        self.assertEqual(len(f.calls), 1)
        self.assertEqual(f.calls[0]["url"], "https://ateliq.co/api/v1/search?q=mirror")


class CliTests(unittest.TestCase):
    def run_cli(self, argv, handler):
        f = Fake(handler)
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = main(argv, transport=f)
        return code, out.getvalue(), err.getvalue(), f

    def test_gold_price_json(self):
        body = {"object": "gold_price", "currency": "INR", "per_gram": {"22k": 12345.6, "24k": 13468.0}}
        code, out, err, f = self.run_cli(["gold-price", "--json"], lambda c: {"body": body})
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(out), body)
        self.assertEqual(f.calls[0]["url"], "https://ateliq.co/api/v1/gold-price")
        self.assertTrue(f.calls[0]["headers"]["User-Agent"].startswith("ateliq-python-cli/"))

    def test_sandbox_flag_before_command(self):
        code, out, err, f = self.run_cli(["--sandbox", "--json", "pricing"], lambda c: {"body": {"plans": []}})
        self.assertEqual(code, 0)
        self.assertEqual(f.calls[0]["url"], "https://ateliq.co/api/sandbox/v1/pricing")
        self.assertEqual(json.loads(out), {"plans": []})

    def test_search_text_output_and_more_hint(self):
        body = {
            "data": [{"title": "Mirror", "url": "https://ateliq.co/product/mirror/", "snippet": "Try   on\nlive"}],
            "pagination": {"has_more": True, "next_cursor": "n1"},
        }
        code, out, err, f = self.run_cli(["search", "try", "on", "--limit", "1"], lambda c: {"body": body})
        self.assertEqual(code, 0)
        self.assertEqual(f.calls[0]["url"], "https://ateliq.co/api/v1/search?q=try+on&limit=1")
        self.assertEqual(out, "Mirror\n  https://ateliq.co/product/mirror/\n  Try on live\n(more: --cursor n1)\n")

    def test_error_exit_code(self):
        code, out, err, f = self.run_cli(
            ["product", "nope"], lambda c: {"status": 404, "body": {"detail": "No such product.", "code": "not_found"}}
        )
        self.assertEqual(code, 1)
        self.assertEqual(err, "ateliq: No such product. (not_found)\n")

    def test_mcp_and_help_need_no_network(self):
        code, out, err, f = self.run_cli(["mcp"], None)
        self.assertEqual(code, 0)
        self.assertIn("https://ateliq.co/api/mcp", out)
        code, out, err, f = self.run_cli([], None)
        self.assertEqual(code, 0)
        self.assertTrue(re.search(r"gold-price", out))
        self.assertEqual(f.calls, [])


if __name__ == "__main__":
    unittest.main()
