"""The official Python SDK for Ateliq: the Ateliq API (https://ateliq.co/docs/api/) and server-side helpers for
Ateliq's web try-on (``ateliq.tryon``, https://ateliq.co/docs/try-on/).

>>> from ateliq import Ateliq
>>> Ateliq().get_pricing()  # doctest: +SKIP
"""

from ._version import __version__
from .client import (
    LIVE_URL,
    SANDBOX_URL,
    VERSION,
    Ateliq,
    AteliqError,
    DemoRequestInput,
    HttpResponse,
    Transport,
    urllib_transport,
)
from . import tryon
from .tryon import (
    TryOnError,
    embed_snippet,
    embed_url,
    order_session,
    order_sessions,
    shopify_variant_gid,
    tryon_url,
)

__all__ = [
    "Ateliq",
    "AteliqError",
    "DemoRequestInput",
    "HttpResponse",
    "LIVE_URL",
    "SANDBOX_URL",
    "Transport",
    "TryOnError",
    "VERSION",
    "__version__",
    "embed_snippet",
    "embed_url",
    "order_session",
    "order_sessions",
    "shopify_variant_gid",
    "tryon",
    "tryon_url",
    "urllib_transport",
]
