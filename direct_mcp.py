"""CoffeeBuddy's OAuth public client and Streamable HTTP transport."""
import base64
import hashlib
import http.client
import json
import secrets
import ssl
import threading
import time
from urllib.parse import urlencode

from coffee_mcp import CoffeeError, ToolClient

HOST = "cmap.citaly.com"
ISSUER = "https://" + HOST
RESOURCE = ISSUER + "/mcp"
SCOPES = "devices:read devices:bind devices:control"
MAX_BODY = 2 * 1024 * 1024
PROTOCOL = "2025-06-18"


def tls_context():
    ctx = ssl.create_default_context()
    if not ctx.get_ca_certs():
        try:
            import certifi
            ctx.load_verify_locations(certifi.where())
        except ImportError:
            pass
    return ctx


def read_json(response):
    body = response.read(MAX_BODY + 1)
    if len(body) > MAX_BODY:
        raise CoffeeError()
    result = json.loads(body)
    if not isinstance(result, dict):
        raise CoffeeError()
    return result


def check_status(response):
    if response.status == 429:
        retry = response.getheader("Retry-After") or "10"
        raise CoffeeError("rate_limited", max(1, int(retry)) if retry.isdigit() else 10)
    if response.status in (401, 403):
        raise CoffeeError("login")
    if not 200 <= response.status < 300:
        raise CoffeeError()


def oauth_post(path, fields, *, form=True):
    """Fixed issuer only. Never follow redirects with credentials or replay POSTs."""
    conn = http.client.HTTPSConnection(HOST, timeout=15, context=tls_context())
    try:
        data = urlencode(fields) if form else json.dumps(fields)
        mime = "application/x-www-form-urlencoded" if form else "application/json"
        conn.request("POST", path, data, {"Content-Type": mime, "Accept": "application/json"})
        response = conn.getresponse()
        if response.status == 400:
            raise CoffeeError("login")
        check_status(response)
        return {} if path == "/oauth/revoke" else read_json(response)
    except (OSError, ValueError, http.client.HTTPException) as exc:
        raise CoffeeError() from exc
    finally:
        conn.close()


class Authorization:
    def __init__(self, vault):
        self.vault = vault
        self.lock = threading.Lock()
        self.pending = None
        self.credentials = vault.load()

    def begin(self, redirect):
        with self.lock:
            if self.credentials:
                raise CoffeeError("logout_first")
            registration = oauth_post("/oauth/register", {
                "client_name": "CoffeeBuddy Lab", "redirect_uris": [redirect],
                "grant_types": ["authorization_code", "refresh_token"],
                "response_types": ["code"], "token_endpoint_auth_method": "none",
                "scope": SCOPES,
            }, form=False)
            client = registration.get("client_id")
            if not isinstance(client, str) or not client:
                raise CoffeeError()
            state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
            challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=")
            self.pending = (state, time.monotonic() + 300, client, redirect, verifier)
            return ISSUER + "/oauth/authorize?" + urlencode({
                "response_type": "code", "client_id": client, "redirect_uri": redirect,
                "state": state, "resource": RESOURCE, "scope": SCOPES,
                "code_challenge": challenge, "code_challenge_method": "S256",
            })

    def complete(self, params, redirect):
        with self.lock:
            if not self.pending:
                raise CoffeeError("login")
            state, deadline, client, uri, verifier = self.pending
            if (not secrets.compare_digest(state, params.get("state", "")) or redirect != uri
                    or params.get("iss", ISSUER) != ISSUER or time.monotonic() >= deadline):
                raise CoffeeError("login")
            self.pending = None
            if params.get("error") or not params.get("code"):
                raise CoffeeError("login")
            result = oauth_post("/oauth/token", {
                "grant_type": "authorization_code", "code": params["code"], "redirect_uri": uri,
                "client_id": client, "code_verifier": verifier, "resource": RESOURCE,
            })
            self._accept(result, client)

    def _accept(self, result, client, previous=None):
        if (not result.get("access_token") or result.get("token_type", "").lower() != "bearer"):
            raise CoffeeError("login")
        expires = time.time() + float(result.get("expires_in", 300))
        refresh = result.get("refresh_token") or previous
        self.credentials = dict(client=client, refresh=refresh, access=result["access_token"], expires=expires)
        # Only the renewable credential may outlive this process.
        if refresh:
            self.vault.save({"client": client, "refresh": refresh})

    def bearer(self):
        with self.lock:
            token = self.credentials
            if not token:
                raise CoffeeError("login")
            if token.get("expires", 0) <= time.time() + 30:
                if not token.get("refresh"):
                    raise CoffeeError("login")
                result = oauth_post("/oauth/token", {
                    "grant_type": "refresh_token", "client_id": token["client"],
                    "refresh_token": token["refresh"], "resource": RESOURCE,
                })
                self._accept(result, token["client"], token["refresh"])
            return self.credentials["access"]

    def logout(self):
        with self.lock:
            token = self.credentials or {}
            self.vault.clear()
            self.pending = self.credentials = None
            revoked = True
            for value in (token.get("refresh"), token.get("access")):
                if value:
                    try:
                        oauth_post("/oauth/revoke", {"client_id": token["client"], "token": value})
                    except CoffeeError:
                        revoked = False
            return revoked


def read_event(response, request_id):
    """Consume only the matching response, including multi-line SSE data."""
    remaining, lines = MAX_BODY, []
    while remaining > 0:
        raw = response.readline(remaining + 1)
        if not raw:
            break
        remaining -= len(raw)
        line = raw.rstrip(b"\r\n")
        if line.startswith(b"data:"):
            lines.append(line[5:].lstrip())
        if not line and lines:
            result = json.loads(b"\n".join(lines))
            if isinstance(result, dict) and result.get("id") == request_id:
                return result
            lines = []
    raise CoffeeError()


def finish_event(response, conn):
    """Read the finite HTTP trailer without waiting on a long-lived SSE stream."""
    sock = conn.sock
    if response.isclosed() or sock is None or response.will_close:
        return
    # readline() stops at the SSE delimiter, often just before the last HTTP
    # chunk. Only fully consumed responses can share the next TLS connection.
    try:
        previous = sock.gettimeout()
        sock.settimeout(0.05)
        try:
            response.read(16)
        finally:
            sock.settimeout(previous)
    except (OSError, ValueError, http.client.HTTPException):
        # The RPC result is already valid. Discard only the unfinished socket.
        conn.close()


class DirectMCP(ToolClient):
    transport = "direct"

    def __init__(self, auth):
        self.auth = auth
        self.conn = http.client.HTTPSConnection(HOST, timeout=18, context=tls_context())
        self.next_id = 0
        self.protocol = self.session = None
        self.http_reused = False
        try:
            hello = self.rpc("initialize", {
                "protocolVersion": PROTOCOL, "capabilities": {},
                "clientInfo": {"name": "CoffeeBuddy Lab", "version": "0.3.0-beta.1"},
            })
            self.protocol = hello.get("protocolVersion")
            if self.protocol not in ("2025-03-26", PROTOCOL, "2025-11-25"):
                raise CoffeeError()
            self.rpc("notifications/initialized", {}, notify=True)
            tools = {t["name"]: t for t in self.rpc("tools/list", {}).get("tools", [])}
            self.check_tools(tools)
        except Exception:
            self.close()
            raise

    def rpc(self, method, params, notify=False):
        self.next_id += 1
        msg = {"jsonrpc": "2.0", "method": method, "params": params}
        if not notify:
            msg["id"] = self.next_id
        headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream",
                   "Authorization": "Bearer " + self.auth.bearer()}
        if self.session:
            headers["Mcp-Session-Id"] = self.session
        if self.protocol:
            headers["MCP-Protocol-Version"] = self.protocol
        response = None
        try:
            previous = self.conn.sock
            self.conn.request("POST", "/mcp", json.dumps(msg), headers)
            self.http_reused = previous is not None and self.conn.sock is previous
            response = self.conn.getresponse()
            check_status(response)
            if method == "initialize":
                self.session = response.getheader("Mcp-Session-Id")
            if notify:
                response.read(MAX_BODY + 1)
                return
            if response.headers.get_content_type() == "text/event-stream":
                result = read_event(response, self.next_id)
                finish_event(response, self.conn)
            else:
                result = read_json(response)
            if result.get("id") != self.next_id or not isinstance(result.get("result"), dict):
                raise CoffeeError()
            return result["result"]
        except (OSError, ValueError, http.client.HTTPException) as exc:
            self.conn.close()
            raise CoffeeError() from exc
        finally:
            if response:
                if not response.isclosed():
                    self.conn.close()
                response.close()

    def invoke(self, name, arguments):
        params = {"name": name, "arguments": arguments}
        was_open = self.conn.sock is not None
        try:
            return self.rpc("tools/call", params)
        except CoffeeError as error:
            # A user may have spent longer reading the proposal than the
            # upstream keep-alive timeout. Only the read-only check may retry.
            if not (name == "get_device_context" and was_open and isinstance(
                    error.__cause__, (http.client.RemoteDisconnected, ConnectionResetError, BrokenPipeError))):
                raise
            return self.rpc("tools/call", params)

    def close(self):
        self.conn.close()
