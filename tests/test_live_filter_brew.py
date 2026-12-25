"""Offline checks for the new filter actions and read-only state compatibility."""
import unittest

import live_brew
import live_status


class LiveFilterBrewTests(unittest.TestCase):
    def test_confirmed_methods_keep_temperature_and_pressure_unknown(self):
        for action, method in (
            ("brew_cold_brew", "cold_brew"), ("cold_brew", "cold_brew"),
            ("brew_drip_coffee", "drip_coffee"), ("drip_coffee", "drip_coffee"),
        ):
            with self.subTest(action=action):
                proposal = {"execution_steps": [
                    {"action": "grind_beans", "params": {"grams": 12.5}},
                    {"action": action, "params": {
                        "volume_ml": 200, "temperature": 88, "stages": [{"pressure": 4}],
                    }},
                    {"action": "eject_grounds", "params": {}},
                ]}
                self.assertEqual(live_status.targets(proposal), {
                    "method": method, "grams": 12.5, "temperature": None, "stages": None,
                })

    def test_observed_filter_actions_use_freshness_and_stage_guards(self):
        now = live_brew.now()
        for action in live_status.FILTER_EXTRACTIONS:
            with self.subTest(action=action):
                guard = live_brew.ActionGuard(None)
                mirror = live_status.LiveStatus()
                mirror.begin("one", None, None)
                raw = {"progress": {"action": action, "reported_at": now, "step": 2}}
                self.assertIsNone(guard.check("grind_beans", action, now, raw))
                guard.remember(action, now)
                mirror.command_evidence("one", raw)
                mirror.report("one", {"state": "brewing", "action": action, "at": now}, command=raw)
                data = mirror.snapshot()
                self.assertEqual(data["action"], action)
                self.assertIs(data["fresh"], True)
                self.assertIs(data["evidence"]["command_action_accepted"], True)
                self.assertIs(data["evidence"]["extraction_step_seen"], False)
                self.assertIsNone(data["verified_stage"])
                self.assertEqual(guard.check(action, action, now, raw), "duplicate_timestamp")
                for regression in ("grind_beans", "pre_infusion", "brew_espresso", "steaming"):
                    self.assertEqual(guard.check(action, regression, now + 1, raw), "regression")
                for other in live_status.FILTER_EXTRACTIONS:
                    if live_status.METHODS[other] != live_status.METHODS[action]:
                        self.assertEqual(guard.check(action, other, now + 1, raw), "recipe_regression")
                self.assertEqual(guard.check("brew_espresso", action, now + 1, raw), "recipe_regression")
                after_milk = live_brew.ActionGuard("milk_first")
                after_milk.remember("make_milk_foam", now)
                self.assertEqual(after_milk.check("make_milk_foam", action, now + 1, raw), "recipe_regression")
                self.assertEqual(guard.check("cleaning", action, now + 1, raw), "finishing")
                self.assertEqual(guard.check("eject_grounds", action, now + 1, raw), "finishing")
