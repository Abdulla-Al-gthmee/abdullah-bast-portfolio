"""Run the original market API against the tab's private demo database."""

from io import BytesIO
import json
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import parse_qs, urlsplit

from web_app import Handler, HttpError, WebMarket

_market = WebMarket(Path(__file__).with_name("demo.db"))
_server = SimpleNamespace(market=_market, demo_accounts=True)
_session_cookie = ""


class BrowserRequest(Handler):
    """Provide the inputs and results that Handler normally gets over HTTP."""

    def __init__(self, payload):
        self.server = _server
        self.client_address = ("demo-tab", 0)
        self.headers = {"Cookie": _session_cookie}
        if payload:
            body = payload.encode("utf-8")
            self.headers["Content-Type"] = "application/json"
            self.headers["Content-Length"] = str(len(body))
            self.rfile = BytesIO(body)

    def send_json(self, status, payload, extra=None):
        global _session_cookie
        cookie = (extra or {}).get("Set-Cookie")
        if cookie is not None:
            _session_cookie = cookie.split(";", 1)[0]
        self.result = {"status": status, "data": payload}


def exchange(method, target, payload):
    request = BrowserRequest(payload)
    url = urlsplit(target)
    try:
        request.api(method, url.path, parse_qs(url.query))
    except HttpError as error:
        request.send_error_json(error)
    return json.dumps(request.result, ensure_ascii=False)
