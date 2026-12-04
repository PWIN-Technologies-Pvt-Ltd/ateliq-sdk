import contextlib
import doctest
import io
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src"))

import ateliq  # noqa: E402
from ateliq import tryon  # noqa: E402
from ateliq.cli import main  # noqa: E402
from ateliq.tryon import (  # noqa: E402
    TryOnError,
    ateliq_origin,
    embed_snippet,
    embed_url,
    order_session,
    order_sessions,
    shopify_variant_gid,
    tryon_url,
)

# A Shopify orders/create webhook (REST shape), trimmed: the cart attribute and a line property.
SHOPIFY_WEBHOOK = {
    "id": 5551234,
    "note_attributes": [{"name": "gift_note", "value": "Happy birthday"}, {"name": "ateliq_session", "value": "s-aaa"}],
    "line_items": [
        {"id": 1, "sku": "TS-CH-18", "properties": [{"name": "_ateliq_session", "value": "s-aaa"}]},
        {"id": 2, "sku": "TS-CH-20", "properties": []},
    ],
}

# The Admin GraphQL shape (the one Ateliq's own report reads).
SHOPIFY_GRAPHQL = {
    "name": "#1002",
    "customAttributes": [],
    "lineItems": {"nodes": [{"sku": "TS-CH-20", "customAttributes": [{"key": "_ateliq_session", "value": "s-bbb"}]}]},
}

# A WooCommerce order.created webhook (REST v3 shape): the PHP snippet keeps the visit as line item meta.
WOO_WEBHOOK = {
    "id": 727,
    "meta_data": [{"id": 1, "key": "_wc_order_attribution_source_type", "value": "typein"}],
    "line_items": [
        {
            "id": 315,
            "sku": "TS-CH-18",
            "meta_data": [
                {"id": 2, "key": "_ateliq_session", "value": "s-ccc", "display_key": "_ateliq_session", "display_value": "s-ccc"}
            ],
        }
    ],
}


class AddressTests(unittest.TestCase):
    def test_origin(self):
        self.assertEqual(ateliq_origin("try.example.com"), "https://try.example.com")
        self.assertEqual(ateliq_origin(" https://Try.Example.com/w?x=1 "), "https://try.example.com")
        self.assertEqual(ateliq_origin("https://try.example.com:443"), "https://try.example.com")
        self.assertEqual(ateliq_origin("https://try.example.com:8443"), "https://try.example.com:8443")
        self.assertEqual(ateliq_origin("http://localhost:8080"), "http://localhost:8080")
        for bad in ("", None, "http://try.example.com", "https://u:p@try.example.com", "https://bad host", "ftp://x.com"):
            with self.assertRaises(TryOnError) as cm:
                ateliq_origin(bad)
            self.assertEqual(cm.exception.code, "bad_host")
        self.assertTrue(issubclass(TryOnError, ValueError))

    def test_embed(self):
        self.assertEqual(embed_url("try.example.com/"), "https://try.example.com/embed.js")
        self.assertEqual(embed_snippet("try.example.com"), '<script src="https://try.example.com/embed.js" defer></script>')
        self.assertEqual(
            embed_snippet("https://try.example.com", "custom", home_button=False, auto_button=False, nonce='a"b'),
            '<script src="https://try.example.com/embed.js" data-platform="custom" data-home-button="off" '
            'data-auto-button="off" nonce="a&quot;b" defer></script>',
        )
        with self.assertRaises(TryOnError) as cm:
            embed_snippet("try.example.com", "magento")
        self.assertEqual(cm.exception.code, "bad_platform")

    def test_tryon_url(self):
        self.assertEqual(tryon_url("try.example.com", "TS-CH-18"), "https://try.example.com/w?handle=TS-CH-18")
        self.assertEqual(tryon_url("try.example.com", "a b/c"), "https://try.example.com/w?handle=a%20b%2Fc")
        self.assertEqual(tryon_url("try.example.com"), "https://try.example.com/w")
        self.assertEqual(tryon_url("try.example.com", "  "), "https://try.example.com/w")

    def test_variant_gid(self):
        self.assertEqual(shopify_variant_gid(44012345678901), "gid://shopify/ProductVariant/44012345678901")
        self.assertEqual(shopify_variant_gid("gid://shopify/ProductVariant/7"), "gid://shopify/ProductVariant/7")
        with self.assertRaises(TryOnError):
            shopify_variant_gid("abc")


class OrderTests(unittest.TestCase):
    def test_shopify_webhook(self):
        self.assertEqual(order_session(SHOPIFY_WEBHOOK), "s-aaa")
        self.assertEqual(order_sessions(SHOPIFY_WEBHOOK), ["s-aaa"])

    def test_shopify_graphql_nodes_and_edges(self):
        self.assertEqual(order_session(SHOPIFY_GRAPHQL), "s-bbb")
        edges = {"lineItems": {"edges": [{"node": {"customAttributes": [{"key": "_ateliq_session", "value": "s-e"}]}}]}}
        self.assertEqual(order_session(edges), "s-e")

    def test_woocommerce_webhook(self):
        self.assertEqual(order_session(WOO_WEBHOOK), "s-ccc")
        self.assertEqual(order_session({"order": WOO_WEBHOOK}), "s-ccc")

    def test_order_level_first_and_no_repeats(self):
        order = {
            "note_attributes": [{"name": "ateliq_session", "value": "s-2"}],
            "line_items": [
                {"properties": [{"name": "_ateliq_session", "value": "s-1"}]},
                {"properties": [{"name": "_ateliq_session", "value": "s-2"}]},
            ],
        }
        self.assertEqual(order_sessions(order), ["s-2", "s-1"])

    def test_not_attributed_or_junk(self):
        self.assertIsNone(order_session({"line_items": [{"properties": [{"name": "engraving", "value": "A"}]}]}))
        self.assertIsNone(order_session({}))
        self.assertIsNone(order_session(None))  # type: ignore[arg-type]
        self.assertIsNone(order_session({"note_attributes": [{"name": "ateliq_session", "value": "<script>"}]}))
        self.assertIsNone(order_session({"note_attributes": [{"name": "ateliq_session", "value": 12}]}))
        self.assertIsNone(order_session({"note_attributes": "nope", "line_items": "nope"}))
        self.assertEqual(order_session({"attributes": {"ateliq_session": " s-map "}}), "s-map")

    def test_top_level_exports(self):
        self.assertIs(ateliq.order_session, order_session)
        self.assertIs(ateliq.tryon_url, tryon_url)
        self.assertIn("woocommerce_add_cart_item_data", tryon.WOOCOMMERCE_PHP)
        self.assertEqual(tryon.EVENT_NAMES, ("tryon_open", "piece_tried", "photo_made", "add_to_bag"))


class CliTests(unittest.TestCase):
    def run_cli(self, *argv):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                code = main(list(argv))
            except SystemExit as e:  # argparse
                code = e.code
        return code, out.getvalue(), err.getvalue()

    def test_tryon_json(self):
        code, out, _ = self.run_cli("tryon", "try.example.com", "TS-CH-18", "--platform", "shopify", "--json")
        self.assertEqual(code, 0)
        self.assertEqual(
            json.loads(out),
            {
                "embed": '<script src="https://try.example.com/embed.js" data-platform="shopify" defer></script>',
                "app_url": "https://try.example.com/w?handle=TS-CH-18",
            },
        )

    def test_tryon_text_and_bad_host(self):
        code, out, _ = self.run_cli("tryon", "try.example.com")
        self.assertEqual(code, 0)
        self.assertIn("/w?handle=YOUR-SKU", out)
        code, _, err = self.run_cli("tryon", "http://plain.example.com")
        self.assertEqual(code, 2)
        self.assertIn("https://", err)


def load_tests(loader, tests, ignore):
    tests.addTests(doctest.DocTestSuite(tryon))
    return tests


if __name__ == "__main__":
    unittest.main()
