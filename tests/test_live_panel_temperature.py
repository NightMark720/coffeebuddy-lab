"""Lab panel telemetry from the existing follow queries, with an offline clock."""
import json
import unittest
from http.client import HTTPConnection
from unittest.mock import patch

import brew_job
import live_brew
import live_status
import server
import test_live_brew as flows


class PanelTemperatureTests(unittest.TestCase):
    def setUp(self):
        flows.ConfirmTests.setUp(self)
        for mock in (patch.object(live_brew, "_temperature_sample", None),
                     patch.object(live_brew, "_temperature_diagnostics", None),
                     patch.object(live_status, "mirror", live_status.LiveStatus())):
            mock.start()
            self.addCleanup(mock.stop)
        server.write_queue([{"id": "cup-a", "phase": "claimed"}])
        server.write_status({"cup-a": {"state": "submitted", "at": 990, "timeline": {}}})
        live_status.mirror.begin("cup-a", None, None)

    def panel(self, jid):
        conn = HTTPConnection(*self.http.server_address, timeout=2)
        try:
            conn.request("GET", "/api/status?id=" + jid)
            return json.loads(conn.getresponse().read())["status"]
        finally:
            conn.close()

    def test_independent_device_sample_through_repeated_and_expired_actions(self):
        clock = 1000
        command_receipt = {"progress": {"action": "brew_cold_brew", "state": "running",
                                        "current_temp": 25, "reported_at": 999}}
        calls = []
        repeated = []

        def advance(seconds):
            nonlocal clock
            clock += seconds

        def read(tool, **kwargs):
            calls.append(tool)
            if tool == "get_device_context":
                self.assertGreater(clock, 1030)
                return {"freshness": "fresh", "observed_at": clock,
                        "state": {"state": "brewing", "online": True, "current_task": {"msg_id": "cmd"},
                                  "boiler": {"current_temp": 26}}}
            if calls.count("get_command_result") == 1:
                return command_receipt
            sample = self.panel("cup-a")
            repeated.append((sample, live_status.mirror.snapshot()))
            if "get_device_context" in calls:
                return {"status": "completed", "device_ack_status": "completed", "work_elapsed_seconds": float("nan")}
            # The same progress timestamp cannot renew or replace the sample.
            return {"progress": {**command_receipt["progress"], "current_temp": 99}}

        with patch.object(live_brew, "time") as timer, patch.object(brew_job, "time", timer), \
                patch.object(live_status, "time", timer), patch.object(self.fake, "call", read):
            timer.time.side_effect = timer.monotonic.side_effect = lambda: clock
            timer.sleep.side_effect = advance
            live_brew.follow("cup-a", self.fake, "test", "key", "cmd")

        self.assertEqual(calls.count("get_device_context"), 1)
        first, _ = repeated[0]
        last, mirror = repeated[-1]
        self.assertEqual(first["temperatureSample"], {"value": 25, "source": "progress", "reported_at": 999})
        self.assertTrue(all(row["at"] == 1002 for row, _ in repeated))
        self.assertGreater(last["temperatureSample"]["reported_at"], 1030)
        self.assertEqual(last["temperatureSample"]["value"], 26)
        self.assertEqual(last["temperatureSample"]["source"], "boiler")
        self.assertEqual(mirror["stale_reason"], "age_expired")
        self.assertIsNone(mirror["action"])
        self.assertNotIn("temperatureSample", mirror)
        self.assertNotIn("temperatureSample", self.panel("cup-a"))
        self.assertNotIn("temperatureSample", self.panel("cup-b"))
        completed = self.panel("cup-a")
        self.assertEqual(completed["device_ack_status"], "completed")
        self.assertNotIn("elapsed", completed)
        diagnostics = completed["temperatureDiagnostics"]
        self.assertEqual(diagnostics["boiler"], {
            "counts": {"accepted": 1}, "last": "accepted", "valuePresent": 1, "valueFinite": 1,
        })
        self.assertEqual(diagnostics["progress"]["counts"]["accepted"], 1)
        self.assertGreater(diagnostics["progress"]["counts"]["duplicate_timestamp"], 0)
        self.assertGreater(diagnostics["progress"]["counts"]["expired_timestamp"], 0)
        self.assertNotIn("temperatureDiagnostics", self.panel("cup-b"))
        self.assertNotIn("temperatureDiagnostics", mirror)
        self.assertNotIn("temperatureDiagnostics", server.read_status()["cup-a"])
        self.assertNotIn("temperatureDiagnostics", live_status.mirror.snapshot())

    def test_invalid_and_ambiguous_temperature_is_ignored(self):
        valid = {"freshness": "fresh", "observed_at": 999, "state": {
            "online": True, "state": "brewing", "boiler": {"current_temp": 25},
            "current_task": {"msg_id": "cmd"},
        }}
        with patch.object(live_brew, "now", return_value=1000):
            for changes in ({"observed_at": None}, {"observed_at": 980}, {"observed_at": 1001},
                            {"state_available": False}, {"freshness": "stale"}, {"device_id": "other"}):
                with patch.object(self.fake, "call", return_value={**valid, **changes}):
                    live_brew.observe_device("cup-a", self.fake, "test", "brew_cold_brew", "cmd")
            for task in (None, {}, {"msg_id": "other"}):
                raw = {**valid, "state": {**valid["state"], "current_task": task}}
                with patch.object(self.fake, "call", return_value=raw):
                    live_brew.observe_device("cup-a", self.fake, "test", "brew_cold_brew", "cmd")
            for invalid in (float("inf"), float("nan"), "25", True, None):
                live_brew.observe_temperature("cup-a", invalid, "progress", 999, {})
            live_brew.observe_temperature("cup-a", 25, "progress", 999, {"error_code": "read-error"})
            self.assertNotIn("temperatureSample", self.panel("cup-a"))

            with patch.object(self.fake, "call", return_value=valid):
                live_brew.observe_device("cup-a", self.fake, "test", "brew_cold_brew", "cmd")
            self.assertEqual(self.panel("cup-a")["temperatureSample"]["value"], 25)
            for stamp in (998, 999):
                live_brew.observe_temperature("cup-a", 99, "progress", stamp, {})
            self.assertEqual(self.panel("cup-a")["temperatureSample"]["value"], 25)
            server.write_status({"cup-a": {"state": "cleaning", "at": 1000}})
            self.assertNotIn("temperatureSample", self.panel("cup-a"))

    def test_rejection_counts_distinguish_presence_and_do_not_copy_receipts(self):
        with patch.object(live_brew, "now", return_value=1000):
            for value, stamp, raw in (
                (None, None, {}),
                ("raw-private", 999, {}),
                (25, None, {}),
                (26, "raw-private", {}),
                (27, 980, {}),
                (28, 1001, {}),
                (29, 999, {"error_code": "raw-private"}),
                (30, 999, {"freshness": "stale"}),
                (31, 999, {}),
                (32, 999, {}),
                (33, 998, {}),
            ):
                live_brew.observe_temperature("cup-a", value, "progress", stamp, raw)
            device = {"freshness": "fresh", "observed_at": 999, "state": {
                "online": True, "state": "brewing", "boiler": {"current_temp": 71.2},
                "current_task": {"msg_id": "raw-private"},
            }}
            with patch.object(self.fake, "call", return_value=device):
                live_brew.observe_device("cup-a", self.fake, "test", "brew_drip_coffee", "different")
            with patch.object(self.fake, "call", return_value={**device, "state": {**device["state"], "current_task": None}}):
                live_brew.observe_device("cup-a", self.fake, "test", "brew_drip_coffee", "different")
            result = self.panel("cup-a")["temperatureDiagnostics"]
            self.assertEqual(result["progress"]["counts"], dict.fromkeys((
                "missing_value", "invalid_value", "missing_timestamp", "invalid_timestamp",
                "expired_timestamp", "future_timestamp", "upstream_error", "stale_snapshot",
                "accepted", "duplicate_timestamp", "older_timestamp",
            ), 1))
            self.assertEqual(result["progress"]["valueFinite"], 9)
            self.assertEqual(result["boiler"], {
                "counts": {"task_mismatch": 1, "missing_task": 1},
                "last": "missing_task", "valuePresent": 2, "valueFinite": 2,
            })
            self.assertNotIn("raw-private", json.dumps(result))
            self.assertNotIn("71.2", json.dumps(result))
            live_brew.observe_temperature("cup-b", 38, "progress", 999, {})
            self.assertNotIn("temperatureDiagnostics", self.panel("cup-a"))
