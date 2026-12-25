"""Offline display contract. Uses the existing fake brewing client and temporary Lab."""
import json
import threading
import time
import unittest
from http.client import HTTPConnection
from unittest.mock import patch

import live_status
import server
import test_live_brew as flows


def proposal():
    return {"summary": "private", "execution_steps": [
        {"action": "grind_beans", "params": {"grams": 10.5, "grind_level": 4}},
        {"action": "brew_espresso", "params": {"temperature": 99, "stages": [
            {"pressure": p, "temperature": 92, "volume_ml": 20, "name": "private"}
            for p in (3, 9, 9)]}},
        {"action": "make_milk_foam", "params": {"temperature": 60}},
    ]}


class MirrorTests(unittest.TestCase):
    def setUp(self):
        self.live = live_status.LiveStatus()
        self.read = self.live.snapshot

    def brew(self, stamp, step=2, action="brew_espresso", **fields):
        self.live.report("one", {"state": "brewing", "action": action, "at": 100},
                         command={"progress": {"step": step, "reported_at": stamp}, **fields})
        return self.read()

    def test_targets_are_only_from_structured_steps(self):
        self.assertIsNone(live_status.targets({"summary": "14g", "recipe": proposal()}))
        data = proposal()
        recipe = live_status.targets(data)
        self.assertEqual(recipe, {"method": "espresso", "temperature": None, "grams": 10.5,
                                  "stages": [{"temperature": 92, "pressure": p} for p in (3, 9, 9)]})
        steps = data["execution_steps"]
        steps[1]["params"]["stages"] = [None, {"temperature": True, "pressure": float("nan")},
                                         {"temperature": 94, "pressure": "private"}]
        steps.append(steps[0])
        result = live_status.targets(data)
        self.assertEqual(result["stages"], [{"temperature": t, "pressure": None} for t in (None, None, 94)])
        self.assertIsNone(result["grams"])
        steps.append(steps[1])
        self.assertIsNone(live_status.targets(data)["stages"])
        self.assertEqual(recipe["stages"][0]["pressure"], 3)

    def test_duplicate_skip_and_pressure_ambiguity(self):
        self.live.begin("one", "espresso", live_status.targets(proposal()))
        first = self.brew(90)
        self.assertTrue(first["fresh"])
        self.assertEqual(first, self.brew(90))
        self.assertEqual(first, self.brew(89, action="grind_beans"))
        self.assertTrue(first["evidence"]["extraction_step_seen"])
        self.assertIsNone(first["evidence"]["extraction_step_changed"])
        same = self.brew(91)
        self.assertIs(same["evidence"]["extraction_step_changed"], False)
        jumped = self.brew(92, 5)
        self.assertTrue(jumped["evidence"]["extraction_step_changed"])
        self.assertLess(first["revision"], jumped["revision"])
        for snapshot in [first, same, jumped]:
            self.assertIsNone(snapshot["verified_stage"])

    def test_stale_extraction_can_diagnose_step_without_displaying_action(self):
        self.live.begin("one", "espresso", None)
        first = self.brew(10)
        self.assertTrue(first["evidence"]["extraction_step_seen"])
        for stamp in (10, 9, None):
            duplicate = self.brew(stamp, step=3)
            self.assertIsNone(duplicate["evidence"]["extraction_step_changed"])
        same = self.brew(11)
        self.assertIs(same["evidence"]["extraction_step_changed"], False)
        changed = self.brew(12, step=3)
        self.assertTrue(changed["evidence"]["extraction_step_changed"])
        for data in (first, same, changed):
            self.assertIs(data["fresh"], False)
            self.assertIsNone(data["action"])
            self.assertIsNone(data["verified_stage"])
        self.live.begin("two", "espresso", None)
        self.live.report("two", {"state": "brewing", "action": "brew_espresso", "at": 100},
                         command={"progress": {"step": 4, "reported_at": 13}})
        self.assertIsNone(self.read()["evidence"]["extraction_step_changed"])

    def test_undated_steps_cannot_prove_change(self):
        self.live.begin("one", "espresso", None)
        self.assertFalse(self.brew(5, step=True)["evidence"]["extraction_step_seen"])
        first = self.brew(None)
        self.assertTrue(first["evidence"]["extraction_step_seen"])
        self.assertIsNone(self.brew(None, step=3)["evidence"]["extraction_step_changed"])

    def test_successful_poll_does_not_renew_or_replay_action(self):
        self.live.begin("one", "espresso", None)
        with patch("live_status.time.monotonic", return_value=10) as clock, \
                patch("live_status.time.time", return_value=100) as wall:
            original = self.brew(100)
            self.assertIsNone(original["stale_reason"])
            for offset in (5, 15, 19.999, 20, 21):
                clock.return_value = 10 + offset
                wall.return_value = 100 + offset
                self.live.command_evidence("one", {"progress": {"reported_at": 100}})
                self.live.report("one", {"state": "brewing", "action": "brew_espresso", "at": 100 + offset},
                                 command={"progress": {"reported_at": 100}})
                data = self.read()
                self.assertEqual(data["last_successful_poll_at"], 100 + offset)
                self.assertEqual(data["evidence"]["command_progress_at"], 100)
                self.assertEqual((data["reported_at"], data["received_at"]), (100, 100))
                self.assertIs(data["fresh"], offset < 20)
                self.assertEqual(data["action"], "brew_espresso" if offset < 20 else None)
                self.assertEqual(data["stale_reason"], None if offset < 20 else "age_expired")
            wall.return_value = 122
            self.live.command_evidence("one", {})
            no_progress = self.read()
            self.assertEqual(no_progress["last_successful_poll_at"], 122)
            self.assertIsNone(no_progress["evidence"]["command_progress_at"])
            self.assertEqual(no_progress["stale_reason"], "age_expired")
            self.assertEqual(no_progress, self.read())

    def test_natural_expiry_then_failure_then_cleaning_and_double_ack(self):
        self.live.begin("one", None, None)
        with patch("live_status.time.monotonic", return_value=10) as clock:
            self.brew(99)
            clock.return_value = 29
            stale = self.read()
            self.assertEqual(stale["stale_reason"], "age_expired")
            self.assertIsNone(stale["action"])
            self.live.lost("one")
            failed = self.read()
            self.assertEqual(failed["stale_reason"], "upstream_error")
            self.assertGreater(failed["revision"], stale["revision"])
            self.live.report("one", {"state": "brewing", "at": 125, "action": "brew_espresso"},
                             command={"progress": {"reported_at": 99}})
            self.assertEqual(failed, self.read())
            self.live.report("one", {"state": "cleaning", "at": 128},
                             context={"observed_at": 127, "freshness": "fresh"})
            clean = self.read()
            self.assertTrue(clean["fresh"])
            self.assertIsNone(clean["stale_reason"])
            self.assertIsNone(clean["action"])
            self.live.report("one", {"state": "done", "at": 140, "status": "completed",
                                     "device_ack_status": "completed"}, command={})
            done = self.read()
            self.assertEqual(done["state"], "done")
            self.assertIsNone(done["fresh"])
            self.assertIsNone(done["stale_reason"])
            self.live.lost("one")
            self.assertEqual(done, self.read())

    def test_only_explicit_current_offline_evidence(self):
        self.live.begin("one", None, None)
        with patch("live_status.time.time", return_value=101):
            first = self.brew(100)
            self.live.context({"state": {"online": False}, "observed_at": 101}, "mock", "other")
            self.assertEqual(first, self.read())
            self.live.context({"state": {"online": False}, "observed_at": 80}, "mock", "one")
            self.assertEqual(self.read()["stale_reason"], "missing_evidence")
            self.live.context({"state_available": False, "state": {"online": False}}, "mock", "one")
            self.assertEqual(self.read()["stale_reason"], "missing_evidence")
            self.live.context({"state": {"online": False}, "observed_at": 101}, "mock", "one")
            offline = self.read()
            self.assertIs(offline["fresh"], False)
            self.assertIsNone(offline["action"])
            self.assertEqual(offline["stale_reason"], "device_offline")
            self.assertEqual(self.brew(100), offline)

    def test_unknown_fault_and_missing_evidence_are_not_age(self):
        self.live.begin("one", None, None)
        for stamp in (None, "bad", 110, 70):
            data = self.brew(stamp)
            self.assertEqual(data["stale_reason"], "missing_evidence")
            self.assertIsNot(data["fresh"], True)
        self.live.context({"state": {"error_code": "private"}}, "mock", "one")
        self.assertEqual(self.read()["stale_reason"], "unknown")
        self.assertNotIn("private", json.dumps(self.read()))

    def test_uncertain_and_new_cup_isolation(self):
        self.live.begin("one", "espresso", None)
        self.live.command_evidence("one", {"progress": {"reported_at": 90}})
        self.live.lost("one")
        self.live.report("one", {"state": "uncertain", "at": 100})
        self.live.lost("one")
        self.assertEqual(self.read()["stale_reason"], "uncertain")
        self.live.begin("two", None, None)
        before = self.read()
        self.live.lost("one")
        self.live.command_evidence("one", {"progress": {"reported_at": 110}})
        self.assertEqual(self.read(), before)
        self.assertIsNone(before["stale_reason"])
        self.assertIsNone(before["last_successful_poll_at"])
        self.assertIsNone(before["evidence"]["command_progress_at"])

    def test_loss_expiry_and_new_observations(self):
        self.live.begin("one", None, None)
        with patch.object(live_status.time, "monotonic", return_value=10) as clock:
            current = self.brew(95)
            clock.return_value = 25
            stale = self.read()
            self.assertIs(stale["fresh"], False)
            self.assertIsNone(stale["action"])
            self.assertGreater(stale["revision"], current["revision"])
            self.assertEqual(stale, self.brew(95))
            recovered = self.brew(96)
            self.assertGreater(recovered["revision"], stale["revision"])
            self.assertTrue(recovered["fresh"])
            self.live.lost("one")
            lost = self.read()
            self.assertIs(lost["fresh"], False)
            self.assertIsNone(lost["action"])
            self.assertEqual(lost, self.brew(96))
            self.assertTrue(self.brew(97)["fresh"])

    def test_missing_timestamps_unknown_action_and_stale(self):
        self.live.begin("one", "private", None)
        undated = self.brew(None, action="private")
        self.assertIsNone(undated["fresh"])
        self.assertIsNone(undated["action"])
        self.assertNotIn("private", json.dumps(undated))
        self.assertEqual(self.brew("1970-01-01T00:01:30Z")["reported_at"], 90)
        self.assertIsNone(live_status.timestamp("1970-01-01T00:01:30"))
        self.assertIsNone(live_status.timestamp(1700000000000))
        self.assertIs(self.brew(95, freshness="stale")["fresh"], False)
        self.assertIsNone(self.brew(110)["action"])

    def test_device_observation_and_unknown_errors(self):
        self.live.begin("one", None, None)
        ctx = {"state": {"online": True}, "freshness": "fresh", "observed_at": time.time() - 1}
        self.live.context(ctx, "mock", "one")
        self.live.report("one", {"state": "brewing", "action": "grind_beans", "at": time.time()}, context=ctx)
        self.assertEqual(self.read()["source"], "device")
        self.assertTrue(self.read()["fresh"])
        ctx.update(observed_at=time.time(), blockers=["A01"], state={"online": True, "error_code": "A02"})
        self.live.context(ctx, "mock", "one")
        self.live.command_evidence("one", {"error_code": "A03"})
        data = self.read()
        self.assertEqual(data["alarms"], dict.fromkeys(["A01", "A02", "A03"]))
        self.assertIs(data["fresh"], False)
        for field in ["blockers_present", "device_error_present", "command_error_present"]:
            self.assertTrue(data["evidence"][field])

    def test_synthetic_alarm_latching_and_clear_only_with_evidence(self):
        # This replaces the unmapped decoder in the test only. No guessed X8 values.
        base = time.time() - 10
        def observe(offset, fresh="fresh"):
            ctx = {"state": {"online": True}, "freshness": fresh, "observed_at": base + offset}
            self.live.context(ctx, "mock")
            return self.read()

        with patch.object(live_status, "alarm_changes", return_value={"A01": True, "A03": True}) as decode:
            first = observe(1)
            self.assertTrue(first["fresh"])
            self.assertEqual((first["cup"], first["state"]), (0, None))
            self.live.begin("one", "espresso", None)
            decode.return_value = {"A02": True}
            self.assertTrue(all(observe(2)["alarms"].values()))
            decode.return_value = {"A01": False}
            self.assertTrue(observe(3, "stale")["alarms"]["A01"])
            self.assertTrue(observe(1)["alarms"]["A01"])
            cleared = observe(4)
            self.assertEqual(cleared["alarms"], {"A01": False, "A02": True, "A03": True})
            self.live.begin("two", None, None)
            decode.return_value = {}
            self.assertEqual(observe(5)["alarms"], cleared["alarms"])

    def test_confirmation_identity_terminal_and_next_cup(self):
        self.live.begin("one", "espresso", live_status.targets(proposal()))
        self.brew(90)
        self.live.begin("one", None, None)
        self.assertEqual(self.read()["cup"], 1)
        done = {"state": "done", "at": 100, "status": "completed"}
        self.live.report("one", done)
        self.assertEqual(self.read()["state"], "brewing")
        done["device_ack_status"] = "completed"
        self.live.report("one", done)
        self.assertIsNone(self.read()["recipe"])
        self.assertEqual(self.brew(95)["state"], "done")
        self.live.begin("two", None, None)
        second = self.read()
        self.live.report("one", done)
        self.assertEqual(second, self.read())
        self.assertEqual(second["cup"], 2)
        for key in ("status", "device_ack_status", "action", "recipe", "drink_type", "reported_at"):
            self.assertIsNone(second[key])
        self.assertFalse(second["evidence"]["extraction_step_seen"])
        self.assertNotEqual(second["session"], live_status.LiveStatus().snapshot()["session"])

    def test_non_success_states(self):
        for state in ("uncertain", "error", "aborted"):
            self.live.begin(state, None, None)
            self.live.report(state, {"state": state, "at": 100, "detail": "private"})
            data = self.read()
            self.assertEqual(data["state"], state)
            self.assertIsNone(data["status"])
            self.assertIsNone(data["device_ack_status"])
            self.assertNotIn("private", json.dumps(data))
            if state == "uncertain":
                self.assertIs(data["fresh"], False)


class EndpointTests(unittest.TestCase):
    post = flows.ConfirmTests.post
    prepare = flows.ConfirmTests.prepare
    finish = flows.ConfirmTests.finish

    def setUp(self):
        flows.ConfirmTests.setUp(self)
        mirror = patch.object(live_status, "mirror", live_status.LiveStatus())
        mirror.start()
        self.addCleanup(mirror.stop)

    def get(self, expected=200, path="/api/live/status", method="GET", **headers):
        conn = HTTPConnection(*self.http.server_address, timeout=3)
        try:
            conn.request(method, path, headers=headers)
            response = conn.getresponse()
            self.assertEqual(response.status, expected)
            self.assertEqual(response.getheader("Cache-Control"), "no-store")
            self.assertIsNone(response.getheader("Access-Control-Allow-Origin"))
            return json.loads(response.read())
        finally:
            conn.close()

    def test_loopback_and_origin(self):
        origin = "http://127.0.0.1:" + str(self.http.server_port)
        self.assertEqual(self.get(Origin=origin), self.get())
        self.get(403, Host="example.invalid")
        self.get(403, Origin="null")
        self.get(403, Origin=origin+"0")
        self.get(403, **{"Sec-Fetch-Site": "cross-site"})
        self.get(400, path="/api/live/status?id=ignored")
        self.get(404, method="POST")
        handler = object.__new__(server.Handler)
        handler.client_address = ("192.0.2.1", 1234)
        handler.server = self.http
        handler.headers = {"Host": origin[7:]}
        self.assertFalse(handler._loopback())

    def test_initial_snapshot_and_reads_do_not_touch_storage_or_client(self):
        with patch.object(server, "read_queue") as queue, patch.object(server, "read_status") as status, \
                patch.object(server, "queue_lock") as lock, patch.object(self.flow, "client") as client:
            first = self.get()
            self.assertEqual((first["cup"], first["revision"]), (0, 0))
            for key in ("state", "recipe", "action", "fresh", "reported_at"):
                self.assertIsNone(first[key])
            for _ in range(5):
                self.assertEqual(self.get(), first)
            for mock in (queue, status, lock, client):
                mock.assert_not_called()

    def test_follow_distinguishes_duplicate_empty_failed_and_done(self):
        server.write_queue([{"id": "one", "phase": "claimed"}])
        server.write_status({"one": {"state": "submitted", "timeline": {}}})
        live_status.mirror.begin("one", None, None)
        stamp = time.time() - 1
        progress = {"progress": {"reported_at": stamp, "state": "running", "action": "brew_espresso"}}
        replies = iter([progress, progress, {}, flows.CoffeeError(), progress,
                        {"status": "completed", "device_ack_status": "completed"}])
        seen = []

        def read(name, **kwargs):
            self.assertEqual(name, "get_command_result")
            seen.append(self.get())
            reply = next(replies)
            if isinstance(reply, Exception):
                raise reply
            return reply

        with patch.object(self.fake, "call", side_effect=read) as calls, patch("live_brew.time.sleep"):
            flows.live_brew.follow("one", self.fake, "mock", "key", "cmd")
            self.assertEqual(calls.call_count, 6)
        _, first, repeated, empty, failed, replayed = seen
        self.assertTrue(repeated["fresh"])
        self.assertEqual(repeated["received_at"], first["received_at"])
        self.assertEqual(repeated["evidence"]["command_progress_at"], stamp)
        self.assertIsNone(empty["evidence"]["command_progress_at"])
        self.assertIsNone(empty["stale_reason"])
        self.assertIsNotNone(empty["last_successful_poll_at"])
        self.assertEqual(empty["last_successful_poll_at"], failed["last_successful_poll_at"])
        for data in (failed, replayed):
            self.assertEqual(data["stale_reason"], "upstream_error")
            self.assertIsNone(data["action"])
        self.assertEqual(self.get()["state"], "done")
        self.assertIsNone(self.get()["stale_reason"])

    def test_get_expiry_and_failure_are_passive(self):
        mirror = live_status.mirror
        mirror.begin("one", "espresso", None)
        with patch.object(self.fake, "call") as invoke, patch.object(server, "queue_lock") as lock, \
                patch("live_status.time.monotonic", return_value=10) as clock:
            mirror.report("one", {"state": "brewing", "at": 100, "action": "brew_espresso"},
                          command={"progress": {"reported_at": 100}})
            self.assertIsNone(self.get()["stale_reason"])
            clock.return_value = 30
            stale = self.get()
            self.assertEqual(stale["stale_reason"], "age_expired")
            for _ in range(10):
                self.assertEqual(self.get(), stale)
            mirror.lost("one")
            self.assertEqual(self.get()["stale_reason"], "upstream_error")
            invoke.assert_not_called()
            lock.assert_not_called()

    def test_confirm_to_completion_and_read_only_polling(self):
        call = self.fake.call
        calls = []
        entered, release = threading.Event(), threading.Event()

        def replay(name, **kwargs):
            calls.append(name)
            if name == "prepare_brew":
                return dict(call(name, **kwargs), execution_steps=proposal()["execution_steps"])
            if name == "get_command_result":
                if not entered.is_set():
                    entered.set()
                    return {"progress": {"action": "brew_espresso", "state": "running", "step": 2,
                                         "reported_at": time.time() - 0.1, "event_id": "private"}}
                release.wait(4)
            return call(name, **kwargs)

        with patch.object(self.fake, "call", side_effect=replay), patch("live_brew.time.sleep"):
            body = self.prepare()
            self.assertIsNone(self.get()["recipe"])
            self.assertEqual(self.get()["cup"], 0)
            try:
                self.assertTrue(self.post("confirm", body)["ok"])
                self.assertTrue(entered.wait(2))
                self.assertTrue(self.post("confirm", body)["ok"])
                for _ in range(100):
                    data = self.get()
                    if data["state"] == "brewing" and calls.count("get_command_result") == 2:
                        break
                    threading.Event().wait(0.01)
                self.assertEqual((data["cup"], data["state"], data["action"]), (1, "brewing", "brew_espresso"))
                self.assertTrue(data["fresh"])
                self.assertEqual(data["recipe"], live_status.targets(proposal()))
                self.assertIsNone(data["verified_stage"])
                for token in ("private", body["id"], body["token"], "device_id", "msg_id", "proposal_id",
                              "summary", "timeline", "volume_ml", "grind_level", "event_id", "test"):
                    self.assertNotIn(token, json.dumps(data))
                files = (server.read_queue(), server.read_status())
                count = len(calls)
                for _ in range(10):
                    self.assertEqual(self.get(), data)
                self.assertEqual(len(calls), count)
                self.assertEqual(files, (server.read_queue(), server.read_status()))
                self.assertNotIn("recipe_targets", json.dumps(files))
            finally:
                release.set()
                self.finish()
        done = self.get()
        self.assertEqual((done["state"], done["status"], done["device_ack_status"]),
                         ("done", "completed", "completed"))
        self.assertIsNone(done["recipe"])
        self.assertEqual(calls, ["list_devices", "get_device_context", "prepare_brew", "get_device_context",
                                 "start_brew", "get_command_result", "get_command_result"])

    def test_blocked_before_confirmation_exposes_no_cup(self):
        self.fake.ready = False
        call = self.fake.call

        def blocked(name, **kwargs):
            if name == "get_device_context":
                return {"blockers": ["private"], "state": {"online": True, "error_code": "private"}}
            return call(name, **kwargs)

        with patch.object(self.fake, "call", side_effect=blocked):
            response = self.post("prepare", {"deviceId": "test", "recipeKey": "espresso"})
        self.assertEqual(response["error"], "not_ready")
        data = self.get()
        self.assertEqual(data["cup"], 0)
        self.assertTrue(data["evidence"]["blockers_present"])
        self.assertNotIn("private", json.dumps(data))
        self.assertTrue(all(v is None for v in data["alarms"].values()))
        self.assertFalse(self.fake.starts)

    def test_held_milk_label_does_not_refresh_live_action(self):
        mirror = live_status.mirror
        mirror.begin("one", "latte", None)
        server.write_status({"one": {"state": "brewing", "timeline": {}}})
        ctx = {"freshness": "fresh", "state": {"online": True, "state": "steaming"}}
        with patch.object(self.fake, "call", return_value=ctx):
            label = flows.live_brew.observe_device("one", self.fake, "test", "make_milk_foam")
        self.assertEqual(label, "make_milk_foam")
        self.assertEqual(server.read_status()["one"]["action"], "make_milk_foam")
        self.assertIsNone(self.get()["action"])

    def test_bad_optional_data_does_not_interrupt_confirmation(self):
        call = self.fake.call

        def replay(name, **kwargs):
            result = call(name, **kwargs)
            if name == "prepare_brew":
                result["execution_steps"] = [{"action": ["invalid"]}]
            return result

        with patch.object(self.fake, "call", side_effect=replay), patch("live_brew.time.sleep"):
            body = self.prepare()
            self.assertIsNone(self.flow.preview["recipe_targets"])
            self.assertTrue(self.post("confirm", body)["ok"])
            self.finish()
        self.assertEqual(self.get()["state"], "done")
        self.assertEqual(len(self.fake.starts), 1)
