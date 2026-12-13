"""Local-only flow tests. No MCP process or machine is used."""
import json
import time
import threading
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
from tempfile import TemporaryDirectory
from unittest.mock import patch

import brew_job
import live_brew
import server
from coffee_mcp import CoffeeError


class FakeCoffee:
    def __init__(self):
        self.devices = [{"device_id": "test", "nickname": "Lab"}]
        self.starts = []
        self.ready = True
        self.lost = False
        self.closed = False
        self.lookups = 0

    def call(self, name, **args):
        if name == "list_devices":
            return {"devices": self.devices}
        if name == "get_device_context":
            return {"ready": self.ready, "state": {"online": True, "state": "idle"}}
        if name == "prepare_brew":
            return {"proposal_id": "proposal", "device_id": "test", "recipe_key": args.get("recipe_key"),
                    "summary": "1. Grind: 14 g, level 3; 2. Espresso: water input 60 ml, 2 stages; 3. Eject grounds",
                    "expires_at": time.time() + 60}
        if name == "start_brew":
            self.starts.append(args)
            if self.lost:
                raise CoffeeError()
            return {"msg_id": "cmd"}
        if name == "get_command_result":
            self.lookups += 1
            if self.lost:
                raise CoffeeError()
            return {"status": "completed", "device_ack_status": "completed"}
        raise AssertionError(name)

    def close(self):
        self.closed = True


class ConfirmTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.fake = FakeCoffee()
        self.flow = live_brew.LiveBrew()
        for mock in (patch.multiple(server, BRIDGE=tmp.name, QUEUE=tmp.name+"/queue", STATUS=tmp.name+"/status"),
                     patch.object(live_brew, "live", self.flow),
                     patch.object(self.flow, "client", return_value=self.fake),
                     patch.dict("os.environ", {"COFFEEBUDDY_LAB_DATA_DIR": tmp.name, "COFFEEBUDDY_DEVICE_ID": ""})):
            mock.start()
            self.addCleanup(mock.stop)
        self.http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.addCleanup(self.http.server_close)
        threading.Thread(target=self.http.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(self.http.shutdown)
        self.addCleanup(lambda: self.flow.cancel(self.flow.preview["token"]) if self.flow.preview else None)

    def post(self, action, data, origin=None):
        conn = HTTPConnection(*self.http.server_address, timeout=4)
        try:
            conn.request("POST", "/api/brew/"+action, json.dumps(data), {
                "Content-Type": "application/json", "Origin": origin or "http://127.0.0.1:"+str(self.http.server_port)})
            return json.loads(conn.getresponse().read())
        finally:
            conn.close()

    def test_auto_preview_binds_the_only_device_without_starting(self):
        result = self.post("prepare", {"deviceId": "auto", "recipeKey": "espresso"})
        self.assertEqual(result["machine"], "Lab")
        self.assertEqual(self.flow.preview["body"]["deviceId"], "test")
        self.assertFalse(self.fake.starts)

    def test_auto_requires_unique_device_or_exact_local_selection(self):
        body = {"deviceId": "auto", "recipeKey": "espresso"}
        self.fake.devices.append({"device_id": "second", "online": False})
        self.assertEqual(self.post("prepare", body)["error"], "select_device")
        with patch.dict("os.environ", {"COFFEEBUDDY_DEVICE_ID": "missing"}):
            self.assertEqual(self.post("prepare", body)["error"], "not_ready")
        with patch.dict("os.environ", {"COFFEEBUDDY_DEVICE_ID": "test"}):
            self.assertEqual(self.post("prepare", body)["machine"], "Lab")
        self.assertFalse(self.fake.starts)

    def test_auto_without_paired_machine(self):
        self.fake.devices.clear()
        result = self.post("prepare", {"deviceId": "auto", "recipeKey": "espresso"})
        self.assertEqual(result["error"], "no_device")
        self.assertFalse(self.fake.starts)

    def prepare(self):
        preview = self.post("prepare", {"deviceId": "test", "recipeKey": "espresso"})
        self.assertEqual(preview["machine"], "Lab")
        self.assertIn("14 g", preview["summary"])
        self.assertNotIn("proposal_id", preview)
        self.assertEqual(server.read_queue(), [])
        self.assertFalse(self.fake.starts)
        return {"token": preview["token"], "start": True, "cupPlaced": True, "id": str(uuid.uuid4())}

    def finish(self):
        for _ in range(100):
            if self.fake.closed:
                return
            threading.Event().wait(0.01)
        self.fail("worker did not finish")

    def test_warmup_waits_for_one_connection_and_does_not_order(self):
        entered, release = threading.Event(), threading.Event()

        def connect():
            entered.set()
            release.wait(2)
            return self.fake

        with patch.object(self.flow, "client", side_effect=connect) as create, \
                patch.object(self.fake, "call", wraps=self.fake.call) as invoke, \
                ThreadPoolExecutor(3) as pool:
            first = pool.submit(self.post, "warmup", {})
            self.assertTrue(entered.wait(2))
            second = pool.submit(self.post, "warmup", {})
            self.assertFalse(invoke.called)
            release.set()
            self.assertTrue(first.result()["ok"] and second.result()["ok"])
            self.assertFalse(invoke.called)
            body = self.prepare()
            create.assert_called_once()
            self.assertEqual([c.args[0] for c in invoke.call_args_list],
                             ["list_devices", "get_device_context", "prepare_brew"])
            self.flow.expire_connection(self.fake)
            self.assertFalse(self.fake.closed)
            self.post("cancel", body)
            self.assertTrue(self.fake.closed)

    def test_standby_expiry_and_cold_fallback(self):
        self.post("warmup", {})
        self.flow.standby[1].cancel()
        self.flow.expire_connection(self.fake)
        self.assertTrue(self.fake.closed)
        self.assertIsNone(self.flow.standby)
        with patch.object(self.flow, "client", return_value=FakeCoffee()) as cold:
            self.prepare()
            cold.assert_called_once()

    def test_broken_standby_retries_only_device_read(self):
        broken = FakeCoffee()
        with patch.object(self.flow, "client", side_effect=[broken, self.fake]), \
                patch.object(broken, "call", side_effect=CoffeeError()) as attempted:
            self.post("warmup", {})
            self.prepare()
            attempted.assert_called_once_with("list_devices")
            self.assertTrue(broken.closed)

    def replay_start(self, first, snapshot=None, latency=0.36):
        jid = "start"
        server.write_queue([{"id": jid, "phase": "claimed"}])
        clock = 0.743
        server.write_status({jid: {"state": "submitted", "timeline": {
            "requested": 0, "confirmed": 0, "submitted": clock}}})
        calls = []
        replies = iter([first, {"progress": {"state": "running", "action": "grind_beans"}},
                        {"status": "completed", "device_ack_status": "completed"}])

        def advance(seconds):
            nonlocal clock
            clock += seconds

        def read(tool, **kwargs):
            calls.append((tool, round(clock - 0.743, 3)))
            self.assertEqual(kwargs["device_id"], "test")
            if tool == "get_device_context":
                self.assertIsNotNone(snapshot)
                self.assertNotIn("firstWork", server.read_status()[jid]["timeline"])
                reply = snapshot
            else:
                self.assertEqual(tool, "get_command_result")
                self.assertEqual(kwargs["msg_id"], "cmd")
                reply = next(replies)
            advance(latency if len(calls) == 1 else 0.36)
            if isinstance(reply, Exception):
                raise reply
            return reply

        with patch.object(live_brew, "time") as timer, patch.object(brew_job, "time", timer), \
                patch.object(self.fake, "call", read):
            timer.time.side_effect = timer.monotonic.side_effect = lambda: clock
            timer.sleep.side_effect = advance
            live_brew.follow(jid, self.fake, "test", "key", "cmd")
        self.assertEqual(server.read_status()[jid]["state"], "done")
        return calls, server.read_status()[jid]["timeline"], brew_job.timings(jid)

    def test_first_query_reports_grinding_without_extra_read(self):
        calls, timeline, ms = self.replay_start({"progress": {"state": "grinding"}})
        self.assertEqual(calls[0], ("get_command_result", 2))
        self.assertEqual(ms["firstPollWait"], 2000)
        self.assertEqual(ms["firstPollRequest"], 360)
        self.assertEqual(ms["confirmToGrind"], 3103)
        self.assertEqual(timeline["firstPollResult"], "grind_beans")
        self.assertEqual(timeline["actionSources"]["grind_beans"], "command")

    def test_first_query_waiting_then_matching_device_grind(self):
        task = {"msg_id": "cmd", "progress": {"state": "running", "action": "grind_beans"}}
        snapshot = {"freshness": "fresh", "device_id": "test", "state": {
            "online": True, "state": "brewing", "current_task": task}}
        calls, timeline, ms = self.replay_start(
            {"progress": {"state": "waiting", "action": "grind_beans"}}, snapshot)
        self.assertEqual(calls[:3], [("get_command_result", 2), ("get_device_context", 3),
                                     ("get_command_result", 4)])
        self.assertEqual(ms["confirmToGrind"], 4103)
        self.assertEqual(timeline["firstPollResult"], "waiting")
        self.assertEqual(timeline["actionSources"]["grind_beans"], "device")

    def test_early_snapshot_requires_current_active_grind(self):
        task = {"msg_id": "cmd", "progress": {"state": "running", "action": "grind_beans"}}
        state = {"online": True, "state": "brewing", "current_task": task}
        snapshot = {"freshness": "fresh", "device_id": "test", "state": state}
        for override in ({"freshness": "stale"}, {"device_id": "wrong"},
                         {"state": {**state, "error_code": 1}}, {"state": {**state, "online": False}},
                         {"state": {"online": True, "state": "idle"}},
                         {"state": {**state, "current_task": {**task, "msg_id": "other"}}},
                         {"state": {**state, "current_task": {"progress": task["progress"]}}},
                         {"state": {**state, "current_task": {"msg_id": "cmd", "progress": {
                             "state": "preheating", "action": "grind_beans"}}}}):
            with self.subTest(override=override):
                calls, timeline, ms = self.replay_start({}, {**snapshot, **override})
                self.assertEqual(calls[2], ("get_command_result", 4))
                self.assertEqual(ms["confirmToGrind"], 5103)
                self.assertEqual(timeline["actionSources"]["grind_beans"], "command")

    def test_early_read_respects_backoff_and_skips_slow_or_failed_first_poll(self):
        calls, _, _ = self.replay_start({}, CoffeeError("rate_limited", 5))
        self.assertEqual(calls[2], ("get_command_result", 8.36))
        calls, _, _ = self.replay_start({}, latency=1.2)
        self.assertEqual(calls[1], ("get_command_result", 4))
        calls, _, _ = self.replay_start(CoffeeError("rate_limited", 5))
        self.assertGreaterEqual(calls[1][1], 7.36)

    def test_replay_espresso_finish(self):
        self.replay_espresso_finish(first_waiting=False)

    def test_early_wait_does_not_delay_espresso_completion(self):
        self.replay_espresso_finish(first_waiting=True)

    def replay_espresso_finish(self, first_waiting):
        jid = "fixture"
        server.write_queue([{"id": jid, "phase": "claimed"}])
        server.write_status({jid: {"state": "submitted", "timeline": {"submitted": 0.95}}})
        clock = 0.95
        calls, observations = [], []

        def advance(seconds):
            nonlocal clock
            clock += seconds

        def sample(tool, **kwargs):
            if tool == "get_device_context":
                state = "idle" if clock >= 57.081 else "cleaning" if clock >= 46.345 else "brewing"
                advance(0.36)
                return {"freshness": "fresh", "state": {"state": state, "online": True}}
            self.assertEqual(tool, "get_command_result")
            calls.append(clock)
            observations.append(server.read_status()[jid]["state"])
            advance(0.36)
            if first_waiting and len(calls) == 1:
                return {"progress": {"action": "grind_beans", "state": "waiting"}}
            if clock >= 63.327:
                return {"status": "completed", "device_ack_status": "completed"}
            return {"progress": {"action": "grind_beans" if clock < 18 else "brew_espresso",
                                 "state": "running"}}

        with patch.object(live_brew, "time") as timer, patch.object(brew_job, "time", timer), \
                patch.object(self.fake, "call", sample):
            timer.time.side_effect = timer.monotonic.side_effect = lambda: clock
            timer.sleep.side_effect = advance
            live_brew.follow(jid, self.fake, "test", "key", "cmd")
        self.assertEqual(observations[-2:], ["cleaning", "awaiting_completion"])
        self.assertLess(clock, 64)
        for before, after in zip(calls, calls[1:]):
            if after - before < 10:
                self.assertTrue(1.999 <= after - before <= 3.001)
        self.assertNotIn("done", observations)
        self.assertAlmostEqual(calls[-1] - calls[-2], 10.36)
        self.assertEqual(server.read_status()[jid]["state"], "done")

    def replay_latte(self, explicit_foam=False):
        # Device-state changes observed in the first Latte run. Commands between
        # them intentionally keep returning the old espresso action.
        jid = "latte-test"
        server.write_queue([{"id": jid, "phase": "claimed"}])
        server.write_status({jid: {"state": "submitted", "timeline": {
            "requested": 0, "confirmed": 0, "submitted": 0.732}}})
        clock = 0.732
        events = []
        calls = []

        def advance(seconds):
            nonlocal clock
            clock += seconds

        def read(tool, **kwargs):
            previous = server.read_status()[jid]
            events.append(previous.get("action", previous["state"]))
            advance(0.36)
            if tool == "get_device_context":
                state = "idle" if clock >= 103.279 else "cleaning" if clock >= 87.264 else (
                    "steaming" if clock >= 44.134 else "brewing")
                return {"device_id": "test", "freshness": "fresh", "state": {
                    "state": state, "online": True, "boiler": {"current_temp": 144},
                    "current_task": {"msg_id": "cmd"} if state == "steaming" else None}}
            self.assertEqual(tool, "get_command_result")
            calls.append(clock)
            if clock >= 106.123:
                return {"status": "completed", "device_ack_status": "completed"}
            if explicit_foam and 60 <= clock < 70:
                return {"progress": {"action": "make_milk_foam", "state": "steaming"}}
            return {"progress": {"action": "grind_beans" if clock < 18 else "brew_espresso",
                                 "state": "running"}}

        with patch.object(live_brew, "time") as timer, patch.object(brew_job, "time", timer), \
                patch.object(self.fake, "call", read):
            timer.time.side_effect = timer.monotonic.side_effect = lambda: clock
            timer.sleep.side_effect = advance
            live_brew.follow(jid, self.fake, "test", "key", "cmd", with_milk=True)
        result = server.read_status()[jid]
        self.assertEqual(result["state"], "done")
        self.assertNotIn("done", events)
        self.assertAlmostEqual(calls[-1] - calls[-2], 10.36)
        return result["timeline"], events, brew_job.timings(jid)

    def test_latte_steam_only_never_invents_foam(self):
        timeline, events, timings = self.replay_latte()
        self.assertEqual(timeline["actionSources"]["steaming"], "device")
        self.assertTrue(44134 <= timings["confirmToSteam"] <= 49134)
        self.assertNotIn("confirmToFoam", timings)
        self.assertNotIn("make_milk_foam", events)
        self.assertNotIn("brew_espresso", events[events.index("steaming"):])
        self.assertIn("cleaning", events)
        self.assertIn("awaiting_completion", events)

    def test_explicit_foam_survives_steam_and_late_espresso(self):
        timeline, events, timings = self.replay_latte(explicit_foam=True)
        self.assertEqual(timeline["actionSources"]["make_milk_foam"], "command")
        self.assertGreater(timings["confirmToFoam"], timings["confirmToSteam"])
        foam = events[events.index("make_milk_foam"):events.index("cleaning")]
        self.assertEqual(set(foam), {"make_milk_foam"})

    def test_milk_requires_active_evidence(self):
        self.assertTrue(live_brew.has_milk({"recipeKey": "latte"}))
        self.assertTrue(live_brew.has_milk({"recipe": {"steps": [{"action": "make_milk_foam"}]}}))
        self.assertFalse(live_brew.has_milk({"recipeKey": "espresso"}))
        self.assertIsNone(live_brew.milk_action("make_milk_foam", "queued"))
        self.assertEqual(live_brew.milk_action("make_milk_foam", "heating"), "steam_preheat")
        self.assertEqual(live_brew.milk_action(None, "steaming"), "steaming")
        self.assertEqual(live_brew.milk_action("make_milk_foam", "running"), "make_milk_foam")
        other = {"freshness": "fresh", "state": {"online": True, "state": "steaming",
                                                    "current_task": {"msg_id": "other"}}}
        with patch.object(self.fake, "call", return_value=other):
            self.assertEqual(live_brew.observe_device("test", self.fake, "test", "brew_espresso", "cmd"),
                             "brew_espresso")

    def test_current_task_can_explicitly_report_foam(self):
        server.write_status({"milk": {"state": "brewing", "timeline": {"firstWork": 1}}})
        task = {"msg_id": "cmd", "progress": {"state": "running", "action": "make_milk_foam"}}
        c = {"freshness": "fresh", "state": {"online": True, "state": "brewing", "current_task": task}}
        with patch.object(self.fake, "call", return_value=c):
            result = live_brew.observe_device("milk", self.fake, "test", "steaming", "cmd")
        self.assertEqual(result, "make_milk_foam")
        self.assertEqual(server.read_status()["milk"]["timeline"]["actionSources"]["make_milk_foam"], "device")

    def test_snapshot_requires_fresh_matching_machine_without_another_task(self):
        for override in ({"freshness": "stale"}, {"device_id": "other"},
                         {"state": {"online": True, "state": "idle", "current_task": {"busy": True}}},
                         {"state": {"online": False, "state": "idle"}}):
            context = {"freshness": "fresh", "state": {"online": True, "state": "idle"}, **override}
            with patch.object(self.fake, "call", return_value=context):
                self.assertIsNone(live_brew.observe_device("fixture", self.fake, "test", None))

    def test_single_click_race(self):
        body = self.prepare()
        with patch("live_brew.time.sleep"), ThreadPoolExecutor(4) as pool:
            answers = list(pool.map(lambda _: self.post("confirm", body), range(4)))
            self.finish()
        self.assertTrue(all(reply["ok"] for reply in answers))
        self.assertEqual(len(self.fake.starts), 1)
        self.assertEqual(set(self.fake.starts[0]), {"proposal_id", "idempotency_key"})
        self.assertEqual(self.fake.starts[0]["proposal_id"], "proposal")
        self.assertEqual(server.read_status()[body["id"]]["state"], "done")
        self.assertIn("confirmToStart", brew_job.timings(body["id"]))
        self.assertIsNone(brew_job.claim())
        self.assertFalse(self.post("confirm", dict(body, id=str(uuid.uuid4())))["ok"])

    def test_progress_and_confirmation_timing(self):
        body = self.prepare()
        body["confirmedAt"] = time.time()
        original = self.fake.call
        responses = iter([
            {"progress": {"state": "waiting", "action": "grind_beans"}},
            {"progress": {"state": "preheating", "action": "grind_beans"}},
            {"progress": {"state": "running", "action": "grind_beans"}},
            {"progress": {"state": "running", "action": "brew_espresso"}},
            {"status": "completed", "device_ack_status": "completed"},
        ])

        def scripted(tool, **kw):
            if tool == "get_command_result":
                return next(responses)
            return original(tool, **kw)

        with patch("live_brew.time.sleep"), patch.object(self.fake, "call", scripted):
            self.post("confirm", body)
            self.finish()
        timeline = server.read_status()[body["id"]]["timeline"]
        self.assertEqual(timeline["firstWork"], timeline["actions"]["grind_beans"])
        self.assertIn("preheating", timeline)
        self.assertIn("brew_espresso", timeline["actions"])
        self.assertGreaterEqual(brew_job.timings(body["id"])["totalToWork"], 0)

    def test_missing_consent_cancel_and_origin(self):
        body = self.prepare()
        for field in ("cupPlaced", "start"):
            self.assertFalse(self.post("confirm", dict(body, **{field: False}))["ok"])
        self.assertFalse(self.post("confirm", body, "http://another.invalid")["ok"])
        self.assertTrue(self.post("cancel", body)["ok"])
        self.assertFalse(self.post("confirm", body)["ok"])
        self.assertFalse(self.fake.starts)

    def test_expiration(self):
        body = self.prepare()
        self.flow.preview["until"] = time.time() - 1
        self.assertEqual(self.post("confirm", body)["error"], "expired")
        self.assertFalse(self.fake.starts)

    def test_not_ready_after_preview(self):
        body = self.prepare()
        self.fake.ready = False
        self.post("confirm", body)
        self.finish()
        self.assertFalse(self.fake.starts)
        self.assertEqual(server.read_status()[body["id"]]["state"], "error")

    def test_lost_response_never_resubmits(self):
        body = self.prepare()
        self.fake.lost = True
        with patch("live_brew.time.sleep"):
            self.post("confirm", body)
            self.finish()
        self.assertEqual(len(self.fake.starts), 1)
        self.assertEqual(self.fake.lookups, 3)
        self.assertEqual(server.read_status()[body["id"]]["state"], "uncertain")
        self.assertEqual(self.post("prepare", {"deviceId": "test", "recipeKey": "espresso"})["error"], "busy")
