"""Offline command/device replays. No external client or persistent library."""
import json
import time
import unittest
from unittest.mock import patch

import brew_job
import live_brew
import live_status
import server
import test_live_brew as flows


GRIND = "grind_beans"
MILK = "make_milk_foam"
BREW = "brew_espresso"
DONE = {"status": "completed", "device_ack_status": "completed"}


def plan(*actions):
    return {"execution_steps": [{"step": i, "action": a} for i, a in enumerate(actions, 1)]}


def progress(action, stamp, state="running"):
    return {"progress": {"action": action, "reported_at": stamp, "state": state}}


class MilkOrderTests(unittest.TestCase):
    post = flows.ConfirmTests.post
    prepare = flows.ConfirmTests.prepare
    finish = flows.ConfirmTests.finish

    def setUp(self):
        flows.ConfirmTests.setUp(self)
        self.live = live_status.LiveStatus()
        mirror = patch.object(live_status, "mirror", self.live)
        mirror.start()
        self.addCleanup(mirror.stop)
        self.live.begin("one", None, None)
        server.write_queue([{"id": "one", "phase": "claimed"}])
        server.write_status({"one": {"state": "submitted", "timeline": {}}})

    def replay(self, steps, events, device=None):
        order = live_brew.confirmed_order(steps)
        clock = 100
        snapshots = []
        responses = iter(events + [DONE])

        def advance(seconds):
            nonlocal clock
            clock += seconds

        def read(name, **kwargs):
            if name == "get_device_context":
                self.assertIsNotNone(device)
                return device(clock)
            self.assertEqual(name, "get_command_result")
            snapshots.append(self.live.snapshot())
            event = next(responses)
            if isinstance(event, Exception):
                raise event
            if isinstance(event, tuple):
                elapsed, event = event
                advance(elapsed)
            return event

        with patch.object(live_brew, "time") as timer, patch.object(brew_job, "time", timer), \
                patch.object(live_status, "time", timer), patch.object(self.fake, "call", read):
            timer.time.side_effect = timer.monotonic.side_effect = lambda: clock
            timer.sleep.side_effect = advance
            live_brew.follow("one", self.fake, "test", "key", "cmd", with_milk=True, action_order=order)
        self.assertEqual(len(snapshots), len(events) + 1)
        done = self.live.snapshot()
        self.assertEqual((done["state"], done["status"], done["device_ack_status"]),
                         ("done", "completed", "completed"))
        return snapshots[1:]

    def test_espresso_and_no_milk(self):
        rows = self.replay(plan(GRIND, BREW, "dispense_hot_water"), [
            progress(GRIND, 101), progress(BREW, 104), progress("dispense_hot_water", 106)])
        self.assertEqual([r["action"] for r in rows], [GRIND, BREW, "dispense_hot_water"])
        self.assertTrue(all(r["fresh"] and r["evidence"]["command_action_accepted"] for r in rows))

    def test_coffee_first_blocks_even_newly_stamped_late_extraction(self):
        rows = self.replay(plan(GRIND, BREW, MILK), [
            progress(GRIND, 101), progress(BREW, 104), progress(MILK, 106),
            progress(BREW, 104), progress(BREW, 110), progress(GRIND, 112)])
        self.assertEqual([r["action"] for r in rows], [GRIND, BREW, MILK, MILK, MILK, MILK])
        self.assertEqual(rows[4]["reported_at"], 106)
        self.assertEqual(rows[4]["evidence"]["command_action"], BREW)
        self.assertEqual(rows[4]["evidence"]["command_progress_at"], 110)
        self.assertIs(rows[4]["evidence"]["command_action_accepted"], False)
        self.assertEqual(rows[4]["evidence"]["command_filter_reason"], "recipe_regression")

    def test_milk_first_blocks_delayed_foam_and_steam(self):
        rows = self.replay(plan(GRIND, MILK, BREW), [
            progress(GRIND, 101), progress(MILK, 104), progress(BREW, 106),
            progress(MILK, 104), progress(None, 110, "steaming"), progress("pre_infusion", 112)])
        self.assertEqual([r["action"] for r in rows], [GRIND, MILK, BREW, BREW, BREW, BREW])
        self.assertEqual(rows[2]["evidence"]["action_order"], "milk_first")
        self.assertTrue(rows[2]["evidence"]["command_action_accepted"])
        self.assertEqual(rows[4]["evidence"]["command_filter_reason"], "recipe_regression")
        self.assertEqual(rows[-1]["reported_at"], 106)

    def test_duplicate_missing_out_of_order_and_inactive_are_not_transitions(self):
        rows = self.replay(plan(MILK, BREW), [
            progress(MILK, 101), progress(BREW, 101), progress(BREW, 100), progress(BREW, None),
            progress(BREW, 110, "queued"), progress(BREW, 500), progress(BREW, 115)])
        self.assertEqual([r["evidence"]["command_filter_reason"] for r in rows],
                         [None, "duplicate_timestamp", "older_timestamp", "missing_timestamp",
                          "inactive", "untrusted_time", None])
        self.assertEqual([r["reported_at"] for r in rows], [101] * 6 + [115])
        self.assertEqual(rows[-1]["action"], BREW)

    def test_no_order_or_conflicting_order_defaults_to_original_guard(self):
        for proposal in ({}, plan(MILK, MILK, BREW), plan(MILK, BREW, BREW),
                         plan("pre_infusion", MILK, BREW), plan("private", MILK, BREW),
                         {"execution_steps": [{"action": MILK, "step": 2}, {"action": BREW, "step": 1}]},
                         {"execution_steps": [{"action": MILK}, {"action": BREW, "step": 2}]}):
            self.assertIsNone(live_brew.confirmed_order(proposal))
        rows = self.replay({}, [progress(MILK, 101), progress(BREW, 104)])
        self.assertEqual(rows[-1]["action"], MILK)
        self.assertEqual(rows[-1]["evidence"]["command_filter_reason"], "order_unknown")

    def test_natural_expiry_then_fresh_extraction(self):
        rows = self.replay(plan(MILK, BREW), [
            progress(MILK, 101), (18, progress(MILK, 101)), progress(BREW, 124)])
        self.assertEqual(rows[1]["stale_reason"], "age_expired")
        self.assertIsNone(rows[1]["action"])
        self.assertTrue(rows[2]["fresh"])
        self.assertEqual(rows[2]["action"], BREW)
        self.assertIsNone(rows[2]["stale_reason"])

    def test_milk_without_time_does_not_authorize_crossing(self):
        rows = self.replay(plan(MILK, BREW), [progress(MILK, None), progress(BREW, 104)])
        self.assertIsNone(rows[0]["fresh"])
        self.assertEqual(rows[1]["evidence"]["command_filter_reason"], "missing_timestamp")
        self.assertIsNot(rows[1]["fresh"], True)

    def test_device_observed_milk_then_command_extraction(self):
        def device(clock):
            return {"observed_at": clock - 0.1, "freshness": "fresh", "state": {
                "online": True, "state": "steaming", "current_task": {"msg_id": "cmd"}}}

        rows = self.replay(plan(GRIND, MILK, BREW), [
            (28, progress(GRIND, 129)), progress(BREW, 140)], device)
        self.assertEqual(rows[0]["action"], "steaming")
        self.assertEqual(rows[1]["action"], BREW)
        self.assertTrue(rows[1]["evidence"]["command_action_accepted"])

    def test_no_action_inferred_from_time_or_order(self):
        rows = self.replay(plan(MILK, BREW), [progress(MILK, 101), progress(None, 104),
                                              progress(BREW, 106, "waiting")])
        self.assertEqual([row["action"] for row in rows], [MILK] * 3)
        self.assertEqual(rows[-1]["reported_at"], 101)
        self.assertEqual(rows[-1]["evidence"]["command_filter_reason"], "inactive")

    def test_query_failure_is_not_cleared_by_replay_or_missing_stamp(self):
        rows = self.replay(plan(MILK, BREW), [
            progress(MILK, 101), flows.CoffeeError(), progress(BREW, 101), progress(BREW, None),
            progress(BREW, 110)])
        for r in rows[1:4]:
            self.assertEqual(r["stale_reason"], "upstream_error")
            self.assertIsNone(r["action"])
        self.assertEqual(rows[-1]["action"], BREW)
        self.assertTrue(rows[-1]["fresh"])

    def test_device_steam_after_coffee_and_cleaning_do_not_regress(self):
        def device(clock):
            steam = clock < 145
            return {"observed_at": clock - 0.1, "freshness": "fresh", "state": {
                "online": True, "state": "steaming" if steam else "cleaning",
                "current_task": {"msg_id": "cmd"} if steam else None}}

        rows = self.replay(plan(MILK, BREW), [
            progress(MILK, 101), (26, progress(BREW, 130)), progress(BREW, 140),
            progress(BREW, 150), progress(GRIND, 160)], device)
        self.assertEqual(rows[1]["action"], BREW)
        self.assertNotIn("steaming", server.read_status()["one"]["timeline"]["actions"])
        self.assertEqual(rows[-1]["state"], "cleaning")
        self.assertEqual(rows[-1]["evidence"]["command_filter_reason"], "finishing")
        final = self.live.snapshot()
        self.live.filtered("one", "regression")
        self.live.command_evidence("one", progress(MILK, 170))
        self.assertEqual(final, self.live.snapshot())

    def test_new_cup_resets_decision_and_late_private_actions_are_not_exposed(self):
        rows = self.replay(plan(MILK, BREW), [progress(MILK, 101), progress("private", 104)])
        self.assertNotIn("private", json.dumps(rows))
        self.assertEqual(rows[-1]["evidence"]["command_filter_reason"], "unsupported_action")
        self.live.begin("two", None, None)
        before = self.live.snapshot()
        self.live.command_evidence("one", progress(BREW, 106), order="milk_first")
        self.live.filtered("one", "finishing")
        self.assertEqual(before, self.live.snapshot())
        for key in ("command_action", "command_action_accepted", "command_filter_reason", "action_order"):
            self.assertIsNone(before["evidence"][key])

    def test_confirmed_proposal_wins_over_menu_name(self):
        server.write_queue([])
        call = self.fake.call
        replies = iter([progress(MILK, time.time() - 2), progress(BREW, time.time() - 1), DONE])
        observed = []

        def read(name, **kwargs):
            if name == "get_command_result":
                observed.append(self.live.snapshot())
                return next(replies)
            result = call(name, **kwargs)
            if name == "prepare_brew":
                result.update(plan(MILK, BREW))
            return result

        with patch.object(self.fake, "call", side_effect=read), patch("live_brew.time.sleep"):
            body = self.prepare()  # fixture requests the espresso menu key
            self.assertIsNone(self.live.snapshot()["evidence"]["action_order"])
            self.assertTrue(self.post("confirm", body)["ok"])
            self.finish()
        self.assertEqual([r["action"] for r in observed], [None, MILK, BREW])
        self.assertEqual(len(self.fake.starts), 1)
        self.assertEqual(self.live.snapshot()["state"], "done")
