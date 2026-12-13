"""Offline OAuth, transport and connection isolation tests."""
import base64
from email.message import Message
import hashlib
from http.client import HTTPConnection
from io import BytesIO
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import threading
import time
import uuid
import unittest
from unittest.mock import Mock, patch
from urllib.parse import urlsplit, parse_qs, urlencode

from coffee_mcp import CoffeeError, CoffeeMCP
from connection import Connection
from direct_mcp import Authorization, DirectMCP, ISSUER, RESOURCE
import live_brew
import server


class MemoryVault:
    persisted = False

    def __init__(self, *args):
        self.data = None

    def load(self):
        return self.data

    def save(self, data):
        self.data = data

    def clear(self):
        self.data = None


class Reply(BytesIO):
    def __init__(self, content, status=200, mime="application/json", **headers):
        super().__init__(content if isinstance(content, bytes) else json.dumps(content).encode())
        self.status = status
        self.headers = Message()
        self.headers["Content-Type"] = mime
        for k, v in headers.items():
            self.headers[k] = v

    def getheader(self, name):
        return self.headers.get(name)

    def isclosed(self):
        return self.tell() == len(self.getvalue())


class DirectTests(unittest.TestCase):
    def test_codex_uses_detected_windows_launcher(self):
        launcher = r"C:\Program Files\Codex\codex.cmd"
        with patch("coffee_mcp.shutil.which", return_value=launcher), \
                patch("coffee_mcp.subprocess.Popen") as spawn, \
                patch.object(CoffeeMCP, "rpc", side_effect=[
                    {}, {"thread": {"id": "fixture"}}, {"data": [{"name": "coffeebuddy",
                        "tools": {"start_brew": {"inputSchema": {"required": ["proposal_id", "idempotency_key"]}}}}]}]):
            client = CoffeeMCP()
            self.addCleanup(client.close)
            self.assertEqual(spawn.call_args.args[0], [launcher, "app-server", "--stdio"])
            self.assertFalse(spawn.call_args.kwargs.get("shell", False))

    def test_codex_uses_original_rpc_envelope_without_direct_http(self):
        client = CoffeeMCP.__new__(CoffeeMCP)
        client.thread = "fixture"
        client.rpc = Mock(return_value={"content": [{"text": json.dumps({
            "ok": True, "data": {"devices": []}})}]})
        with patch("direct_mcp.http.client.HTTPSConnection") as https:
            self.assertEqual(client.call("list_devices"), {"devices": []})
            client.rpc.assert_called_once_with("mcpServer/tool/call", {
                "threadId": "fixture", "server": "coffeebuddy", "tool": "list_devices", "arguments": {}})
            https.assert_not_called()

    @patch("direct_mcp.oauth_post")
    def test_code_pkce_callback_once_and_rotating_refresh(self, post):
        vault = MemoryVault()
        auth = Authorization(vault)
        redirect = "http://127.0.0.1:7100/oauth/callback"
        post.side_effect = [{"client_id": "public"},
                            {"access_token": "one", "refresh_token": "first", "token_type": "Bearer"},
                            {"access_token": "two", "refresh_token": "second", "token_type": "Bearer"}]
        url = urlsplit(auth.begin(redirect))
        self.assertEqual(ISSUER + "/oauth/authorize", url.geturl().split("?")[0])
        params = parse_qs(url.query)
        self.assertEqual(params["resource"], [RESOURCE])
        callback = dict(state=params["state"][0], code="code")
        for invalid, target in [({**callback, "state": "wrong"}, redirect),
                                ({**callback, "iss": "https://invalid.test"}, redirect),
                                (callback, redirect + "x")]:
            with self.assertRaises(CoffeeError):
                auth.complete(invalid, target)
        auth.complete(callback, redirect)
        with self.assertRaises(CoffeeError):
            auth.complete(callback, redirect)
        verifier = post.call_args.args[1]["code_verifier"]
        self.assertEqual(params["code_challenge"][0],
                         base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("="))
        self.assertEqual(auth.bearer(), "one")
        self.assertEqual(vault.data, {"client": "public", "refresh": "first"})
        restored = Authorization(vault)
        self.assertEqual(restored.bearer(), "two")
        self.assertEqual(post.call_args.args[1]["refresh_token"], "first")
        self.assertEqual(vault.data["refresh"], "second")
        post.side_effect = CoffeeError()
        self.assertFalse(restored.logout())
        self.assertIsNone(vault.data)
        with self.assertRaises(CoffeeError):
            restored.bearer()

    @patch("direct_mcp.http.client.HTTPSConnection")
    def test_streamable_http_and_no_start_replay(self, https):
        auth = Mock()
        auth.bearer.return_value = "local"
        wire = https.return_value
        tools = {"tools": [{"name": "start_brew", "inputSchema": {
            "required": ["proposal_id", "idempotency_key"]}}]}
        wire.getresponse.side_effect = [
            Reply({"id": 1, "result": {"protocolVersion": "2025-06-18"}}, **{"Mcp-Session-Id": "session"}),
            Reply(b"", 202), Reply({"id": 3, "result": tools}),
            Reply(b': ping\n\ndata: {"method":"notifications/progress"}\n\n'
                  b'data: {"id":4,\ndata: "result":{"structuredContent":{"ok":true,"data":{"devices":[]}}}}\n\n',
                  mime="text/event-stream"),
            OSError("lost response"), Reply({}, 429, **{"Retry-After": "12"}),
        ]
        client = DirectMCP(auth)
        self.assertEqual(client.call("list_devices"), {"devices": []})
        headers = wire.request.call_args.args[3]
        self.assertEqual(headers["Mcp-Session-Id"], "session")
        self.assertEqual(headers["MCP-Protocol-Version"], "2025-06-18")
        self.assertEqual(headers["Authorization"], "Bearer local")
        with self.assertRaises(ValueError):
            client.call("start_brew", device_id="invalid")
        with self.assertRaises(CoffeeError):
            client.call("start_brew", proposal_id="test", idempotency_key="key")
        self.assertEqual(wire.request.call_count, 5)
        with self.assertRaises(CoffeeError) as error:
            client.call("get_command_result", msg_id="cmd")
        self.assertEqual(error.exception.retry_after, 12)
        client.close()


class ConnectionTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.flow = live_brew.LiveBrew()
        for item in (
            patch.dict(os.environ, {"COFFEEBUDDY_LAB_DATA_DIR": tmp.name, "PATH": ""}),
            patch("connection.Vault", MemoryVault),
            patch.object(live_brew, "live", self.flow),
            patch.multiple(server, BRIDGE=tmp.name, QUEUE=tmp.name+"/queue", STATUS=tmp.name+"/status"),
        ):
            item.start()
            self.addCleanup(item.stop)
        self.conn = self.flow.settings()
        self.addCleanup(self.clear_standby)
        self.http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.addCleanup(self.http.server_close)
        threading.Thread(target=self.http.serve_forever, args=(0.01,), daemon=True).start()
        self.addCleanup(self.http.shutdown)
        self.host = "http://127.0.0.1:" + str(self.http.server_port)

    def clear_standby(self):
        if self.flow.standby:
            client, timer = self.flow.standby
            timer.cancel()
            self.flow.expire_connection(client)

    def post(self, action, origin=None, **body):
        c = HTTPConnection(*self.http.server_address, timeout=3)
        try:
            c.request("POST", "/api/connection/"+action, json.dumps({"version": self.conn.version, **body}),
                      {"Content-Type": "application/json", "Origin": origin or self.host})
            return json.loads(c.getresponse().read())
        finally:
            c.close()

    def callback(self, state):
        c = HTTPConnection(*self.http.server_address, timeout=3)
        try:
            c.request("GET", "/oauth/callback?" + urlencode({"state": state, "code": "example"}))
            result = c.getresponse()
            self.assertEqual(result.status, 303)
            self.assertEqual(result.getheader("Referrer-Policy"), "no-referrer")
            return result.getheader("Location")
        finally:
            c.close()

    @patch("connection.CoffeeMCP")
    @patch("direct_mcp.oauth_post")
    def test_no_codex_login_and_list_no_secrets(self, post, codex):
        before = self.post("status")
        self.assertFalse(before["codex"])
        self.assertEqual(before["mode"], "direct")
        self.assertEqual(self.post("devices")["error"], "login")
        self.assertEqual(self.post("login", origin="https://invalid.test")["error"], "origin")
        post.assert_not_called()
        post.side_effect = [{"client_id": "public"},
                            {"token_type": "Bearer", "access_token": "test-access", "refresh_token": "test-refresh"}]
        url = self.post("login")["url"]
        state = parse_qs(urlsplit(url).query)["state"][0]
        self.assertEqual(self.callback("invalid"), "/?connection=failed")
        self.assertEqual(self.callback(state), "/?connection=connected")
        self.assertEqual(self.callback(state), "/?connection=failed")
        self.assertTrue(self.post("status")["authorized"])
        self.assertEqual(self.post("devices", version=before["version"])["error"], "changed")
        with patch("connection.DirectMCP") as direct:
            direct.return_value.call.return_value = {"devices": [
                {"nickname": "A", "device_id": "a", "private_field": "private"},
                {"nickname": "B", "device_id": "b"}]}
            data = self.post("devices")
            self.assertEqual(len(data["devices"]), 2)
            self.assertNotIn("private_field", data["devices"][0])
            self.assertNotIn("test-access", json.dumps(data))
            direct.return_value.call.assert_called_once_with("list_devices")
        codex.assert_not_called()
        self.assertEqual(server.read_queue(), [])
        for f in self.tmp.iterdir():
            if f.is_file():
                self.assertNotIn(b"test-refresh", f.read_bytes())

    def test_device_refresh_renews_same_connection_without_stale_expiration(self):
        with patch.object(self.conn, "client") as create:
            client = create.return_value
            client.call.return_value = {"devices": []}
            self.assertTrue(self.post("devices")["ok"])
            old_timer = self.flow.standby[1]
            self.assertTrue(self.post("devices")["ok"])
            self.flow.expire_connection(client, old_timer)
            create.assert_called_once()
            client.close.assert_not_called()
            self.assertEqual(client.call.call_count, 2)
            self.assertTrue(self.post("logout")["ok"])
            client.close.assert_called_once()

    def test_timeout_then_pair_lookup_same_key_and_leading_zero(self):
        with patch.object(self.conn, "client") as create:
            call = create.return_value.call
            call.side_effect = [CoffeeError(), {"device_id": "test"}]
            self.assertFalse(self.post("pair", code="123")["ok"])
            self.assertEqual(self.post("pair", code="012345")["error"], "pair_check")
            self.assertEqual(self.post("pair", code="012345")["paired"], "test")
            first, second = call.call_args_list
            self.assertEqual(first.args, ("bind_device",))
            self.assertFalse(first.kwargs["lookup_only"])
            self.assertEqual(second.kwargs, {**first.kwargs, "lookup_only": True})
            self.assertEqual(first.kwargs["pair_code"], "012345")

    @patch("connection.CoffeeMCP")
    @patch("direct_mcp.http.client.HTTPSConnection")
    def test_direct_latte_warmup_to_completion_without_cli(self, https, codex):
        self.conn.auth.credentials = {"access": "fake", "expires": time.time() + 3600}
        calls = []
        wire = https.return_value

        def respond():
            message = json.loads(wire.request.call_args.args[2])
            method = message["method"]
            if method == "initialize":
                result = {"protocolVersion": "2025-06-18"}
            elif method == "notifications/initialized":
                return Reply(b"", 202)
            elif method == "tools/list":
                result = {"tools": [{"name": "start_brew", "inputSchema": {
                    "required": ["proposal_id", "idempotency_key"]}}]}
            else:
                tool = message["params"]["name"]
                args = message["params"]["arguments"]
                calls.append(tool)
                if tool == "list_devices":
                    data = {"devices": [{"device_id": "test", "nickname": "Lab"}]}
                elif tool == "get_device_context":
                    data = {"ready": True, "state": {"online": True, "state": "idle"}}
                elif tool == "prepare_brew":
                    data = {"device_id": "test", "summary": "Latte", "recipe_key": "latte",
                            "proposal_id": "proposal", "expires_at": time.time() + 60}
                elif tool == "start_brew":
                    self.assertEqual(set(args), {"proposal_id", "idempotency_key"})
                    data = {"msg_id": "test-command"}
                else:
                    self.assertEqual(tool, "get_command_result")
                    self.assertEqual(args["msg_id"], "test-command")
                    data = [{"progress": {"state": "running", "action": "grind_beans"}},
                            {"progress": {"state": "steaming", "action": "make_milk_foam"}},
                            {"status": "completed", "device_ack_status": "completed"}][calls.count(tool) - 1]
                result = {"structuredContent": {"ok": True, "data": data}}
            return Reply({"id": message["id"], "result": result})

        wire.getresponse.side_effect = respond
        self.assertEqual(len(self.post("devices")["devices"]), 1)
        self.flow.warmup()
        self.assertEqual(calls, ["list_devices"])
        preview = self.flow.prepare({"version": self.conn.version, "deviceId": "test", "recipeKey": "latte"})
        self.assertEqual(calls, ["list_devices", "list_devices", "get_device_context", "prepare_brew"])
        self.assertEqual(https.call_count, 1)
        job = {"id": str(uuid.uuid4()), "token": preview["token"], "start": True, "cupPlaced": True}
        with patch.object(live_brew.time, "sleep", return_value=None):
            self.flow.confirm(job)
            self.flow.confirm(job)
            for _ in range(100):
                if server.read_status()[job["id"]]["state"] == "done":
                    break
                threading.Event().wait(0.01)
        record = server.read_status()[job["id"]]
        self.assertEqual(record["state"], "done")
        self.assertIn("make_milk_foam", record["timeline"]["actions"])
        self.assertEqual(record["timeline"]["transport"], "direct")
        self.assertTrue(record["timeline"]["standbyReused"])
        self.assertEqual(set(record["timeline"]["httpReuse"]), {"list", "check", "prepare", "recheck", "start"})
        self.assertLessEqual(record["timeline"]["checked"], record["timeline"]["starting"])
        self.assertEqual(calls.count("start_brew"), 1)
        codex.assert_not_called()

    def test_no_switch_during_preview_or_job_and_cold_source_after_switch(self):
        self.conn.codex = True
        self.flow.preview = {"token": "example"}
        self.assertEqual(self.post("switch", mode="codex")["error"], "busy")
        self.flow.preview = None
        server.write_queue([{"phase": "claimed"}])
        self.assertEqual(self.post("logout")["error"], "busy")
        server.write_queue([])
        client, timer = Mock(), Mock()
        self.flow.standby = client, timer
        old = self.conn.version
        self.assertEqual(self.post("switch", mode="codex")["mode"], "codex")
        client.close.assert_called_once()
        timer.cancel.assert_called_once()
        self.assertEqual(Connection().mode, "codex")
        with self.assertRaises(CoffeeError) as caught:
            self.flow.prepare({"version": old, "deviceId": "auto", "recipeKey": "espresso"})
        self.assertEqual(caught.exception.code, "changed")
