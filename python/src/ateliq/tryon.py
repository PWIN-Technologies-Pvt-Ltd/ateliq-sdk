"""Server-side helpers for Ateliq's web try-on. https://ateliq.co/docs/try-on/

No network calls and no dependencies. Use them in a Python backend to:

- write the try-on script tag into your pages (``embed_snippet``),
- give your iOS or Android app the try-on page for its web view (``tryon_url``),
- read the try-on visit (``ateliq_session``) from a Shopify or WooCommerce order, to count orders that came
  through try-on (``order_session``, ``order_sessions``).

>>> embed_snippet("try.example.com", platform="woocommerce")
'<script src="https://try.example.com/embed.js" data-platform="woocommerce" defer></script>'
>>> tryon_url("try.example.com", "TS-CH-18")
'https://try.example.com/w?handle=TS-CH-18'
"""

import html
import re
from typing import Any, Iterable, List, Mapping, Optional
from urllib.parse import quote, urlsplit

__all__ = [
    "EVENT_NAMES",
    "PLATFORMS",
    "SESSION_KEYS",
    "WOOCOMMERCE_PHP",
    "TryOnError",
    "ateliq_origin",
    "embed_snippet",
    "embed_url",
    "order_session",
    "order_sessions",
    "shopify_variant_gid",
    "tryon_url",
]

PLATFORMS = ("shopify", "woocommerce", "custom")
"""The values ``data-platform`` takes on the script tag."""

EVENT_NAMES = ("tryon_open", "piece_tried", "photo_made", "add_to_bag")
"""The try-on moments a page can count in its analytics."""

SESSION_KEYS = ("ateliq_session", "_ateliq_session")
"""Where the try-on visit sits on an order: the cart or order attribute ``ateliq_session``, or the line property
(Shopify) or line item meta (WooCommerce) ``_ateliq_session``."""

_SESSION_RE = re.compile(r"^[A-Za-z0-9_.:-]{1,128}$")
_LOCAL_HOSTS = ("localhost", "127.0.0.1")

WOOCOMMERCE_PHP = """add_filter('woocommerce_add_cart_item_data', function ($data) {
  if (!empty($_POST['ateliq_session'])) $data['ateliq_session'] = sanitize_text_field(wp_unslash($_POST['ateliq_session']));
  return $data;
});
add_action('woocommerce_checkout_create_order_line_item', function ($item, $key, $values) {
  if (!empty($values['ateliq_session'])) $item->add_meta_data('_ateliq_session', $values['ateliq_session'], true);
}, 10, 3);
"""
"""The PHP a WooCommerce store adds to its theme's functions.php (or a snippets plugin) so the try-on visit is kept
on the order as the line item meta ``_ateliq_session``."""


class TryOnError(ValueError):
    """A bad address, platform or id. ``code`` says which: bad_host, bad_platform or bad_variant."""

    def __init__(self, message: str, code: str) -> None:
        super().__init__(message)
        self.code = code


def ateliq_origin(host: str) -> str:
    """Your Ateliq address as an origin: ``"try.example.com"`` or ``"https://try.example.com/x"`` gives
    ``"https://try.example.com"``. https only; plain http just for localhost (local testing)."""
    raw = str(host if host is not None else "").strip()
    if not raw:
        raise TryOnError('Pass your Ateliq address, for example "https://try.example.com".', "bad_host")
    if not re.match(r"^[a-z][a-z0-9+.-]*://", raw, re.I):
        raw = "https://" + raw
    try:
        parts = urlsplit(raw)
        port = parts.port
    except ValueError:
        raise TryOnError('"{}" is not a web address.'.format(host), "bad_host") from None
    scheme = parts.scheme.lower()
    hostname = (parts.hostname or "").lower()
    if not hostname or not re.match(r"^[a-z0-9.-]{1,253}$|^\[[0-9a-f:.]+\]$", hostname):
        raise TryOnError('"{}" is not a web address.'.format(host), "bad_host")
    if parts.username or parts.password:
        raise TryOnError("Your Ateliq address must not carry a user name or password.", "bad_host")
    if scheme != "https" and not (scheme == "http" and hostname in _LOCAL_HOSTS):
        raise TryOnError('Your Ateliq address must start with https:// (got "{}").'.format(host), "bad_host")
    default_port = 443 if scheme == "https" else 80
    netloc = hostname if port in (None, default_port) else "{}:{}".format(hostname, port)
    return "{}://{}".format(scheme, netloc)


def embed_url(host: str) -> str:
    """``https://<host>/embed.js``: the script your pages load."""
    return ateliq_origin(host) + "/embed.js"


def _check_platform(platform: Optional[str]) -> Optional[str]:
    if platform is None or platform == "":
        return None
    if platform not in PLATFORMS:
        raise TryOnError(
            'platform must be one of {} (got "{}").'.format(", ".join(PLATFORMS), platform), "bad_platform"
        )
    return platform


def embed_snippet(
    host: str,
    platform: Optional[str] = None,
    *,
    home_button: bool = True,
    auto_button: bool = True,
    nonce: Optional[str] = None,
) -> str:
    """The script tag to put before ``</body>`` on every page, HTML-escaped.

    ``platform``: ``"shopify"`` (an Online Store theme), ``"woocommerce"`` or ``"custom"`` (your own cart, through
    ``Ateliq.on("add", ...)``); left out, the script finds it from the page. ``home_button=False`` leaves the floating
    button off the home page, ``auto_button=False`` leaves the automatic WooCommerce product button off, ``nonce`` is
    your Content-Security-Policy nonce.
    """
    attrs = ['src="{}"'.format(html.escape(embed_url(host), quote=True))]
    p = _check_platform(platform)
    if p:
        attrs.append('data-platform="{}"'.format(p))
    if not home_button:
        attrs.append('data-home-button="off"')
    if not auto_button:
        attrs.append('data-auto-button="off"')
    if nonce:
        attrs.append('nonce="{}"'.format(html.escape(str(nonce), quote=True)))
    attrs.append("defer")
    return "<script {}></script>".format(" ".join(attrs))


def tryon_url(host: str, piece: Optional[str] = None) -> str:
    """The try-on page for an app's full-screen web view, or a plain link:
    ``https://<host>/w?handle=<sku or Shopify handle>``. With no piece it opens on the store's pieces (``/w``)."""
    base = ateliq_origin(host) + "/w"
    key = str(piece).strip() if piece is not None else ""
    return "{}?handle={}".format(base, quote(key, safe="")) if key else base


def shopify_variant_gid(variant_id: Any) -> str:
    """``"123"`` -> ``"gid://shopify/ProductVariant/123"``, for Storefront or Admin GraphQL cart lines."""
    raw = str(variant_id if variant_id is not None else "").strip()
    if re.match(r"^gid://shopify/ProductVariant/\d+$", raw):
        return raw
    if not re.match(r"^\d{1,20}$", raw):
        raise TryOnError('"{}" is not a Shopify variant id.'.format(raw), "bad_variant")
    return "gid://shopify/ProductVariant/" + raw


# ---- order attribution --------------------------------------------------------------------------------------


def _pairs(items: Any) -> Iterable[Any]:
    """Name/value pairs from a list of {name, value} (Shopify REST), {key, value} (Shopify GraphQL, WooCommerce)
    or a plain mapping."""
    if isinstance(items, Mapping):
        for k, v in items.items():
            yield k, v
        return
    if not isinstance(items, (list, tuple)):
        return
    for it in items:
        if isinstance(it, Mapping):
            name = it.get("name", it.get("key"))
            yield name, it.get("value")


def _sessions_in(items: Any, out: List[str]) -> None:
    for name, value in _pairs(items):
        if name in SESSION_KEYS and isinstance(value, str):
            v = value.strip()
            if _SESSION_RE.match(v) and v not in out:
                out.append(v)


def _nodes(conn: Any) -> List[Any]:
    """A list, or a GraphQL connection's nodes or edges."""
    if isinstance(conn, list):
        return conn
    if isinstance(conn, Mapping):
        nodes = conn.get("nodes")
        if isinstance(nodes, list):
            return nodes
        if isinstance(conn.get("edges"), list):
            return [e.get("node") for e in conn["edges"] if isinstance(e, Mapping)]
    return []


def order_sessions(order: Mapping[str, Any]) -> List[str]:
    """Every try-on visit on an order, order level first, without repeats. Empty when the order did not come through
    try-on.

    Reads, from the order as your webhook or API gives it:

    - Shopify REST or webhook: ``note_attributes`` and each ``line_items[].properties``
    - Shopify GraphQL: ``customAttributes`` and each ``lineItems`` node's ``customAttributes``
    - WooCommerce REST or webhook: ``meta_data`` and each ``line_items[].meta_data``

    An order wrapped as ``{"order": {...}}`` is read too.
    """
    if not isinstance(order, Mapping):
        return []
    if isinstance(order.get("order"), Mapping) and not any(
        k in order for k in ("line_items", "lineItems", "note_attributes", "customAttributes", "meta_data")
    ):
        order = order["order"]
    out: List[str] = []
    for key in ("note_attributes", "customAttributes", "custom_attributes", "attributes", "meta_data"):
        _sessions_in(order.get(key), out)
    for key in ("line_items", "lineItems"):
        for line in _nodes(order.get(key)):
            if isinstance(line, Mapping):
                for lk in ("properties", "customAttributes", "custom_attributes", "meta_data"):
                    _sessions_in(line.get(lk), out)
    return out


def order_session(order: Mapping[str, Any]) -> Optional[str]:
    """The try-on visit on an order (``ateliq_session``), or None when it did not come through try-on.

    >>> order_session({"note_attributes": [{"name": "ateliq_session", "value": "s-abc"}], "line_items": []})
    's-abc'
    """
    found = order_sessions(order)
    return found[0] if found else None
