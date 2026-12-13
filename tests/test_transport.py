"""Exercise actual HTTP/1.1 framing on loopback. No credentials or machine."""
from contextlib import closing
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import threading
import unittest
from unittest.mock import Mock, patch

from coffee_mcp import CoffeeError
from direct_mcp import DirectMCP


class StreamHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def do_POST(self):
        message = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        method = message["method"]
        self.server.peers.append(self.client_address)
        if method == "notifications/initialized":
            self.send_response(202)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if method == "initialize":
            result = {"protocolVersion": "2025-06-18"}
        elif method == "tools/list":
            result = {"tools": [{"name": "start_brew", "inputSchema": {
                "required": ["proposal_id", "idempotency_key"]}}]}
        else:
            tool = message["params"]["name"]
            self.server.calls.append(tool)
            if self.server.disconnect == tool:
                self.server.disconnect = None
                self.close_connection = True
                return
            result = {"structuredContent": {"ok": True, "data": {"received": tool}}}
        data = json.dumps({"jsonrpc": "2.0", "id": message["id"], "result": result}).encode()
        event = b"data: " + data + b"\n\n"
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        if self.server.mode == "length":
            self.send_header("Content-Length", str(len(event)))
            self.end_headers()
            self.wfile.write(event)
        else:
            self.send_header("Transfer-Encoding", "chunked")
            self.end_headers()
            self.wfile.write(b"%x\r\n" % len(event) + event + b"\r\n")
            if self.server.mode == "open":
                self.server.release.wait(3)
                self.close_connection = True
            else:
                self.wfile.write(b"0\r\n\r\n")


class TransportTests(unittest.TestCase):
    def setUp(self):
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), StreamHandler)
        self.http.calls, self.http.peers = [], []
        self.http.mode = "chunked"
        self.http.disconnect = None
        self.http.release = threading.Event()
        self.addCleanup(self.http.server_close)
        threading.Thread(target=self.http.serve_forever, args=(0.01,), daemon=True).start()
        self.addCleanup(self.http.shutdown)
        self.addCleanup(self.http.release.set)
        self.auth = Mock()
        self.auth.bearer.return_value = "fixture"

    def client(self):
        local = http.client.HTTPConnection(*self.http.server_address, timeout=1)
        with patch("direct_mcp.http.client.HTTPSConnection", return_value=local):
            return DirectMCP(self.auth)

    def test_keepalive_across_eight_posts(self):
        for mode in ("length", "chunked"):
            self.http.mode = mode
            with self.subTest(mode=mode), closing(self.client()) as client:
                for tool in ("list_devices", "get_device_context", "prepare_brew", "get_device_context"):
                    self.assertEqual(client.call(tool)["received"], tool)
                client.call("start_brew", proposal_id="test", idempotency_key="fixture")
                self.assertTrue(client.http_reused)
                self.assertEqual(len(self.http.peers), 8)
                self.assertEqual(len(set(self.http.peers)), 1)
                self.http.peers.clear()

    def test_unfinished_stream_returns_result_but_discards_socket(self):
        with closing(self.client()) as client:
            self.http.mode = "open"
            self.assertEqual(client.call("list_devices")["received"], "list_devices")
            self.assertIsNone(client.conn.sock)
            self.http.mode = "chunked"
            self.assertEqual(client.call("get_device_context")["received"], "get_device_context")
            self.assertFalse(client.http_reused)

    def test_disconnect_retries_context_but_never_start(self):
        with closing(self.client()) as client:
            self.http.disconnect = "get_device_context"
            self.assertEqual(client.call("get_device_context")["received"], "get_device_context")
            self.http.disconnect = "start_brew"
            with self.assertRaises(CoffeeError):
                client.call("start_brew", proposal_id="test", idempotency_key="fixture")
            self.assertEqual(self.http.calls, ["get_device_context", "get_device_context", "start_brew"])
