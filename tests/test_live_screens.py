"""Loopback only. All health reads in this suite use a simulated socket."""
from http.client import HTTPConnection
from itertools import product
import json
from pathlib import Path
import threading
import unittest
from unittest.mock import patch

import live_screens as screens
import server


class HealthTests(unittest.TestCase):
    def setUp(self):
        sock = patch.object(screens.socket, "socket")
        self.client = sock.start().return_value.__enter__.return_value
        self.addCleanup(sock.stop)
        for mock in (patch.object(screens.socket, "AF_UNIX", 1, create=True),
                     patch.object(screens.time, "monotonic", return_value=100)):
            mock.start()
            self.addCleanup(mock.stop)

    def read(self, payload):
        raw = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
        self.client.recv.side_effect = [raw[:4], raw[4:], b""]
        return screens.screen_status()

    def test_combinations(self):
        for bits in product((False, True), repeat=3):
            expected = dict(zip(screens.ROLES, bits))
            boards = {r: ["standby" if on else "lost", 0, 99] for r, on in expected.items()}
            self.assertEqual(self.read({"boards": boards}), {"available": True, "online": expected})
        self.client.send.assert_not_called()
        self.client.sendall.assert_not_called()

    def test_recent_receipt_and_role_isolation(self):
        for mode in ("solo", "standby", "active", "alarm", "stale"):
            for bad in ([mode, 1, 98], [mode, 1, 101], [mode, True, 99], [mode, -1, 99],
                        [mode, 1, True], ["other", 0, 100], None, ["invalid"]):
                data = self.read({"boards": {"kelvin": [mode, 0, 98.01], "baro": bad}, "private": 1})
                self.assertEqual(data, {"available": True, "online": {
                    "grammy": False, "kelvin": True, "baro": False}})

    def test_unavailable_empty_and_recovery(self):
        self.client.connect.side_effect = [FileNotFoundError(), TimeoutError(), None]
        for _ in range(2):
            self.assertFalse(screens.screen_status()["available"])
        self.client.connect.side_effect = None
        for invalid in (b"bad json", b"\xff", b"{}{}", b"x"*4097, {}, {"boards": []}):
            result = self.read(invalid)
            self.assertFalse(result["available"])
            self.assertFalse(any(result["online"].values()))
        self.assertEqual(self.read({"boards": {}}), {"available": True, "online": dict.fromkeys(screens.ROLES, False)})
        self.assertTrue(self.read({"boards": {"grammy": ["alarm", 1, 100]}})["online"]["grammy"])

    def test_inline_art_matches_asset(self):
        root = Path(__file__).resolve().parents[1]
        html = (root / "index.html").read_text(encoding="utf-8")
        asset = (root / "assets/live-core-icon.svg").read_text(encoding="utf-8").strip()
        start = html.index('<span class="mark">+</span><span class="live-core-trigger"')
        inline = html[html.index("<svg ", start):html.index("</svg>", start)+6]
        self.assertEqual(inline.count('class="offline"'), 3)
        self.assertEqual(inline.replace('<g class="offline" id=', '<g id='), asset)
        for role in screens.ROLES:
            self.assertEqual(html.count('id="' + role + '"'), 1)


class RouteTests(unittest.TestCase):
    def test_origin_protection_and_independent_reads(self):
        http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.addCleanup(http.server_close)
        threading.Thread(target=http.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(http.shutdown)

        def get(code, suffix="", **headers):
            conn = HTTPConnection(*http.server_address, timeout=2)
            try:
                conn.request("GET", "/api/live/screens" + suffix, headers=headers)
                response = conn.getresponse()
                self.assertEqual(response.status, code)
                self.assertEqual(response.getheader("Cache-Control"), "no-store")
                self.assertIsNone(response.getheader("Access-Control-Allow-Origin"))
                return json.loads(response.read())
            finally:
                conn.close()

        data = {"available": False, "online": dict.fromkeys(screens.ROLES, False)}
        with patch.object(screens, "screen_status", return_value=data) as read, \
                patch.object(server, "queue_lock") as lock, patch("live_brew.live.client") as client:
            get(403, Host="example.invalid")
            get(403, Origin="null")
            get(403, **{"Sec-Fetch-Site": "cross-site"})
            get(400, "?id=x")
            get(403, Origin="http://localhost:9999")
            read.assert_not_called()
            self.assertEqual(get(200), data)
            self.assertEqual(get(200, Origin=f"http://127.0.0.1:{http.server_port}"), data)
            lock.assert_not_called()
            client.assert_not_called()
