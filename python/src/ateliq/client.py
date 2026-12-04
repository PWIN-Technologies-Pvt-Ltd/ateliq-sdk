"""Ateliq API client. https://ateliq.co/docs/api/

No key is needed. Standard library only.
"""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import (
    Any,
    Callable,
    Dict,
    Iterator,
    Literal,
    Mapping,
    NamedTuple,
    Optional,
    Tuple,
    TypedDict,
    Union,
    cast,
)

from ._version import __version__

LIVE_URL = "https://ateliq.co/api/v1"
SANDBOX_URL = "https://ateliq.co/api/sandbox/v1"
VERSION = __version__

__all__ = [
    "Ateliq",
    "AteliqError",
    "DemoRequestInput",
    "HttpResponse",
    "LIVE_URL",
    "SANDBOX_URL",
    "Transport",
    "VERSION",
    "urllib_transport",
]

ApiObject = Dict[str, Any]


class HttpResponse(NamedTuple):
    """What a transport returns: the HTTP status, the response headers and the raw body."""

    status: int
    headers: Any  # a dict or any mapping with .get(), such as http.client.HTTPMessage
    body: bytes


Transport = Callable[
    [str, str, Dict[str, str], Optional[bytes], Optional[float]],
    Tuple[int, Any, bytes],
]
"""``transport(method, url, headers, body, timeout) -> (status, headers, body)``.

The default is :func:`urllib_transport`. Pass your own to the client for tests,
proxies or a different HTTP library. It must return non-2xx answers too, not raise.
"""


class _DemoRequestRequired(TypedDict):
    name: str
    email: str
    brand: str


class DemoRequestInput(_DemoRequestRequired, total=False):
    role: Literal["Founder or CEO", "Head of retail", "Marketing", "Digital or CX", "Other"]
    sells: Literal["Jewellery", "Fashion", "Both"]
    stores: Literal["Online only", "1 to 4", "5 to 20", "21 to 100", "More than 100"]
    message: str


class AteliqError(Exception):
    """A non-2xx answer from the Ateliq API (an RFC 9457 problem when the body is JSON)."""

    status: int
    code: Optional[str]
    title: Optional[str]
    detail: Optional[str]
    errors: Any
    retry_after: Optional[float]
    problem: Any

    def __init__(self, status: int, problem: Any = None) -> None:
        p: Mapping[str, Any] = problem if isinstance(problem, dict) else {}
        message = p.get("detail") or p.get("title") or "Ateliq API answered HTTP {}".format(status)
        super().__init__(message)
        self.message = str(message)
        self.status = status
        self.code = p.get("code") or None
        self.title = p.get("title") or None
        self.detail = p.get("detail") or None
        self.errors = p.get("errors") or None
        ra = p.get("retryAfter", p.get("retry_after"))
        self.retry_after = _number(ra) if ra is not None else None
        self.problem = problem

    def __repr__(self) -> str:
        return "AteliqError(status={!r}, code={!r}, message={!r})".format(self.status, self.code, self.message)


def _number(value: Any) -> Optional[float]:
    try:
        n = float(value)
    except (TypeError, ValueError):
        return None
    return int(n) if n.is_integer() else n


def _retry_after_seconds(header: str) -> Optional[float]:
    n = _number(header)
    if n is not None:
        return n
    try:
        when = parsedate_to_datetime(header)
    except (TypeError, ValueError, IndexError):
        return None
    if when is None:  # pragma: no cover - older Pythons return None
        return None
    if when.tzinfo is None:
        when = when.replace(tzinfo=timezone.utc)
    return max(0, int((when - datetime.now(timezone.utc)).total_seconds()))


def _query(params: Mapping[str, Any]) -> str:
    pairs = []
    for k, v in params.items():
        if v is None or v == "":
            continue
        if isinstance(v, bool):
            v = "true" if v else "false"
        pairs.append((k, str(v)))
    s = urllib.parse.urlencode(pairs)
    return "?" + s if s else ""


def _seg(s: Any) -> str:
    # Same set of unescaped characters as JavaScript's encodeURIComponent.
    return urllib.parse.quote(str(s), safe="-_.!~*'()")


def _page_path(p: str) -> str:
    return "/".join(_seg(part) for part in re.sub(r"^/+|/+$", "", str(p)).split("/"))


def urllib_transport(
    method: str,
    url: str,
    headers: Dict[str, str],
    body: Optional[bytes],
    timeout: Optional[float],
) -> HttpResponse:
    """The default transport, built on :mod:`urllib.request`."""
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        if timeout:
            resp = urllib.request.urlopen(req, timeout=timeout)
        else:
            resp = urllib.request.urlopen(req)
        with resp:
            return HttpResponse(resp.status, resp.headers, resp.read())
    except urllib.error.HTTPError as e:
        try:
            data = e.read()
        finally:
            e.close()
        return HttpResponse(e.code, e.headers, data)


def _header(headers: Any, name: str) -> Optional[str]:
    if headers is None:
        return None
    getter = getattr(headers, "get", None)
    if getter is not None:
        v = getter(name)
        if v is None and name.lower() != name:
            v = getter(name.lower())
        if v is not None:
            return str(v)
    try:
        items = headers.items()
    except AttributeError:
        return None
    for k, v in items:
        if str(k).lower() == name.lower():
            return str(v)
    return None


class Ateliq:
    """The Ateliq API client.

    >>> ateliq = Ateliq()
    >>> ateliq.get_gold_price()["per_gram"]["22k"]  # doctest: +SKIP
    """

    def __init__(
        self,
        *,
        base_url: Optional[str] = None,
        sandbox: bool = False,
        timeout: Optional[float] = 30.0,
        user_agent: Optional[str] = None,
        transport: Optional[Transport] = None,
    ) -> None:
        """
        :param base_url: Defaults to https://ateliq.co/api/v1, or the sandbox when ``sandbox`` is true.
        :param sandbox: Use https://ateliq.co/api/sandbox/v1: demo requests are checked but nothing is kept or sent.
        :param timeout: Seconds. Default 30. ``0`` or ``None`` turns the timeout off.
        :param user_agent: Default ``ateliq-python/<version>``.
        :param transport: ``transport(method, url, headers, body, timeout) -> (status, headers, body)``.
        """
        self.base_url = (base_url or (SANDBOX_URL if sandbox else LIVE_URL)).rstrip("/")
        self.timeout = timeout
        self.user_agent = user_agent or "ateliq-python/{}".format(__version__)
        self._transport: Transport = transport or urllib_transport

    def request(
        self,
        method: str,
        path: str,
        *,
        body: Any = None,
        headers: Optional[Mapping[str, str]] = None,
    ) -> Any:
        """Send one request and return the parsed JSON answer (or text, or ``None`` for an empty body)."""
        h: Dict[str, str] = {"Accept": "application/json", "User-Agent": self.user_agent}
        if headers:
            h.update(headers)
        data: Optional[bytes] = None
        if body is not None:
            h["Content-Type"] = "application/json"
            data = json.dumps(body).encode("utf-8")
        status, res_headers, raw = self._transport(method, self.base_url + path, h, data, self.timeout or None)
        if isinstance(raw, str):
            text = raw
        else:
            text = (raw or b"").decode("utf-8", errors="replace")
        parsed: Any = None
        if text:
            try:
                parsed = json.loads(text)
            except ValueError:
                parsed = text
        if not 200 <= int(status) < 300:
            err = AteliqError(int(status), parsed)
            ra = _header(res_headers, "Retry-After")
            if ra:
                seconds = _retry_after_seconds(ra)
                if seconds is not None:
                    err.retry_after = seconds
            raise err
        return parsed

    def _get(self, path: str) -> ApiObject:
        return cast(ApiObject, self.request("GET", path))

    def index(self) -> ApiObject:
        """The API's index: its operations and links."""
        return self._get("/")

    def search(
        self,
        q: str,
        section: Optional[str] = None,
        limit: Optional[int] = None,
        cursor: Optional[str] = None,
    ) -> ApiObject:
        """Search every page of ateliq.co."""
        return self._get("/search" + _query({"q": q, "section": section, "limit": limit, "cursor": cursor}))

    def list_pages(
        self,
        section: Optional[str] = None,
        limit: Optional[int] = None,
        cursor: Optional[str] = None,
    ) -> ApiObject:
        """List pages, optionally one section's."""
        return self._get("/pages" + _query({"section": section, "limit": limit, "cursor": cursor}))

    def get_page(self, path: str) -> ApiObject:
        """One page in full. ``path`` like ``"pricing"`` or ``"product/mirror"``."""
        return self._get("/pages/" + _page_path(path))

    def list_sections(self) -> ApiObject:
        """The site's sections."""
        return self._get("/sections")

    def list_products(self, limit: Optional[int] = None, cursor: Optional[str] = None) -> ApiObject:
        """Ateliq's products: the Mirror, Counter, Studio and the rest."""
        return self._get("/products" + _query({"limit": limit, "cursor": cursor}))

    def get_product(self, id: str) -> ApiObject:
        """One product by id, for example ``"mirror"``."""
        return self._get("/products/" + _seg(id))

    def get_pricing(self) -> ApiObject:
        """Current plans, hardware and credit prices, in US dollars."""
        return self._get("/pricing")

    def list_agents(self, limit: Optional[int] = None, cursor: Optional[str] = None) -> ApiObject:
        """The twelve AI agents."""
        return self._get("/agents" + _query({"limit": limit, "cursor": cursor}))

    def get_agent(self, id: str) -> ApiObject:
        """One agent by id."""
        return self._get("/agents/" + _seg(id))

    def get_gold_price(self) -> ApiObject:
        """The international gold spot price (not a retail rate)."""
        return self._get("/gold-price")

    def create_demo_request(
        self,
        input: Union[DemoRequestInput, Mapping[str, Any]],
        idempotency_key: Optional[str] = None,
    ) -> ApiObject:
        """Request a demo for a person who asked for one. Try it with ``Ateliq(sandbox=True)`` first."""
        headers = {"Idempotency-Key": idempotency_key} if idempotency_key else None
        return cast(ApiObject, self.request("POST", "/demo-requests", body=dict(input), headers=headers))

    def get_demo_request(self, id: str) -> ApiObject:
        """A demo request's status."""
        return self._get("/demo-requests/" + _seg(id))

    def paginate(self, list_fn: Callable[..., Any], **opts: Any) -> Iterator[Any]:
        """Every item of a list, following ``pagination.next_cursor``.

        >>> for agent in ateliq.paginate(ateliq.list_agents):  # doctest: +SKIP
        ...     print(agent["name"])
        >>> for hit in ateliq.paginate(ateliq.search, q="try-on"):  # doctest: +SKIP
        ...     print(hit["url"])
        """
        cursor = opts.pop("cursor", None)
        while True:
            res = list_fn(**dict(opts, cursor=cursor))
            items = res.get("data") if isinstance(res, dict) else None
            for item in items or []:
                yield item
            pagination = res.get("pagination") if isinstance(res, dict) else None
            nxt = pagination.get("next_cursor") if isinstance(pagination, dict) and pagination.get("has_more") else None
            if not nxt:
                return
            cursor = nxt
