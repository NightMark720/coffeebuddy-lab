"""Offline tests for the built-in Lungo preview, confirmation and error handling."""
from copy import deepcopy
import json
import time
import unittest
import uuid
from unittest.mock import Mock, patch

import live_brew
import live_status
import server
import test_live_brew as flows
from coffee_mcp import CoffeeError, ToolClient


RECIPE = {
    "recipe_name": "CoffeeLab Lungo",
    "description": "CoffeeBuddy Lab 仪表盘配方",
    "steps": [
        {"step": 1, "action": "grind_beans", "params": {"grams": 12, "grind_level": 5}},
        {"step": 2, "action": "brew_espresso", "target_coffee_yield_ml": 56, "params": {"stages": [
            {"temperature": 92, "pressure": 4, "volume_ml": 10, "rest_seconds": 6, "timeout_seconds": 26},
            {"temperature": 92, "pressure": 7, "volume_ml": 45},
            {"temperature": 92, "pressure": 4, "volume_ml": 25},
        ]}},
        {"step": 3, "action": "eject_grounds", "params": {}},
    ],
}
BODY = {"deviceId": "test", "drinkKey": "lungo", "recipeKey": None,
        "builtInRecipe": "lungo", "name": "Lungo", "recipe": RECIPE}
SUMMARY = "1. Grind: 12 g, level 5; 2. Espresso: target coffee yield 56 ml, water input 80 ml, 3 stages; 3. Eject grounds"


class LungoTests(unittest.TestCase):
    post = flows.ConfirmTests.post
    finish = flows.ConfirmTests.finish

    def setUp(self):
        flows.ConfirmTests.setUp(self)
        self.mirror = live_status.LiveStatus()
        mirror = patch.object(live_status, "mirror", self.mirror)
        mirror.start()
        self.addCleanup(mirror.stop)

    def replay(self, steps, observed=None):
        call = self.fake.call

        def scripted(tool, **args):
            if tool == "prepare_brew" and "recipe" in args:
                self.assertEqual(set(args), {"device_id", "idempotency_key", "recipe"})
                self.assertEqual(args["recipe"], RECIPE)
                uuid.UUID(args["idempotency_key"])
            if observed is not None and tool == "get_command_result":
                observed.append(self.mirror.snapshot())
                if len(observed) == 1:
                    return {"progress": {"action": "brew_espresso", "state": "running",
                                         "reported_at": time.time() - 0.1}}
            reply = call(tool, **args)
            if tool == "prepare_brew":
                reply.update(summary=SUMMARY, execution_steps=steps, expires_at=time.time() + 180)
            return reply

        return patch.object(self.fake, "call", side_effect=scripted)

    def test_structured_preview_and_confirm_once_with_partial_targets(self):
        steps = deepcopy(RECIPE["steps"])
        del steps[1]["target_coffee_yield_ml"]
        del steps[0]["params"]["grams"]
        for stage in steps[1]["params"]["stages"]:
            del stage["volume_ml"]
        del steps[1]["params"]["stages"][1]["temperature"]
        observed = []
        prepared_at = 1_800_000_000.0007
        with self.replay(steps, observed) as call, patch("live_brew.time.sleep"), \
                patch("live_brew.time.time", return_value=prepared_at):
            preview = self.post("prepare", BODY)
            self.assertTrue(preview["ok"])
            self.assertEqual(preview["summary"], SUMMARY)
            self.assertEqual(preview["expiresAt"], prepared_at + 90)
            self.assertEqual(self.mirror.snapshot()["cup"], 0)
            self.assertFalse(self.fake.starts)
            body = {"token": preview["token"], "start": True, "cupPlaced": False, "id": str(uuid.uuid4())}
            self.assertFalse(self.post("confirm", body)["ok"])
            self.assertEqual(self.mirror.snapshot()["cup"], 0)
            body["cupPlaced"] = True
            self.assertTrue(self.post("confirm", body)["ok"])
            self.assertTrue(self.post("confirm", body)["ok"])
            self.finish()
        self.assertEqual([item.args[0] for item in call.call_args_list], [
            "list_devices", "get_device_context", "prepare_brew", "get_device_context", "start_brew",
            "get_command_result", "get_command_result",
        ])
        self.assertNotEqual(call.call_args_list[2].kwargs["idempotency_key"], self.fake.starts[0]["idempotency_key"])
        active = observed[-1]
        self.assertEqual((active["drink_type"], active["state"], active["action"]), ("lungo", "brewing", "brew_espresso"))
        self.assertEqual(active["recipe"], {
            "method": "espresso", "grams": None, "temperature": None,
            "stages": [{"temperature": t, "pressure": p} for t, p in [(92, 4), (None, 7), (92, 4)]],
        })
        self.assertIsNone(active["verified_stage"])
        result = self.mirror.snapshot()
        self.assertEqual((result["state"], result["status"], result["device_ack_status"]),
                         ("done", "completed", "completed"))
        self.assertIsNone(result["drink_type"])
        self.assertIsNone(result["recipe"])

    def test_source_and_returned_actions_both_matter(self):
        actions = [{"action": s["action"]} for s in RECIPE["steps"]]
        custom = {key: value for key, value in BODY.items() if key != "builtInRecipe"}
        menu = dict(custom, recipe=None, recipeKey="lungo")
        for body, steps, drink, method in (
            (BODY, actions, "lungo", "espresso"),
            (custom, actions, None, "espresso"),
            (dict(custom, drinkKey="custom-1"), actions, None, "espresso"),
            (menu, actions, None, "espresso"),
            (BODY, None, None, None),
            (BODY, [], None, None),
        ):
            with self.subTest(body=body["drinkKey"], source=body.get("builtInRecipe"), steps=steps):
                with self.replay(steps):
                    preview = self.post("prepare", body)
                    self.assertTrue(preview["ok"])
                    self.assertEqual(self.flow.preview["drink_type"], drink)
                    self.assertEqual((self.flow.preview["recipe_targets"] or {}).get("method"), method)
                    self.assertEqual(self.mirror.snapshot()["cup"], 0)
                    self.assertTrue(self.post("cancel", preview)["ok"])
        self.assertFalse(self.fake.starts)

    def test_invalid_selection_and_contradictory_proposals_never_enable_start(self):
        bad_request = deepcopy(BODY)
        bad_request["recipe"]["steps"][1]["params"]["stages"][0]["pressure"] = 3
        with patch.object(self.fake, "call") as call:
            for body in (bad_request, dict(BODY, drinkKey="custom-1"), dict(BODY, recipeKey="lungo")):
                self.assertEqual(self.post("prepare", body), {"ok": False, "error": "recipe"})
            call.assert_not_called()
        for conflict in ("action", "step", "grams", "yield", "volume", "pressure", "null_stage"):
            steps = deepcopy(RECIPE["steps"])
            espresso = steps[1]
            stages = espresso["params"]["stages"]
            if conflict == "action":
                steps[2]["action"] = "dispense_hot_water"
            elif conflict == "step":
                del steps[2]["step"]
            elif conflict == "grams":
                steps[0]["params"]["grams"] = 14
            elif conflict == "yield":
                espresso["target_coffee_yield_ml"] = 57
            elif conflict == "volume":
                stages[0]["volume_ml"] = 11
            elif conflict == "pressure":
                stages[0]["pressure"] = 3
            else:
                stages[0] = None
            with self.subTest(conflict=conflict), self.replay(steps) as call:
                self.assertEqual(self.post("prepare", BODY), {"ok": False, "error": "prepare_failed"})
                self.assertEqual([item.args[0] for item in call.call_args_list],
                                 ["list_devices", "get_device_context", "prepare_brew"])
                self.assertIsNone(self.flow.preview)
                self.assertEqual(self.mirror.snapshot()["cup"], 0)
        self.assertEqual(server.read_queue(), [])
        self.assertFalse(self.fake.starts)

    def test_prepare_endpoint_returns_only_a_safe_code(self):
        call = self.fake.call
        client = ToolClient()

        def scripted(tool, **args):
            return client.call(tool, **args) if tool == "prepare_brew" else call(tool, **args)

        client.invoke = Mock(return_value={"structuredContent": {"ok": False, "error": {
            "code": "capability_unsupported", "message": "private", "details": {"retry_after_sec": 40},
        }}})
        with patch.object(self.fake, "call", side_effect=scripted):
            self.assertEqual(self.post("prepare", BODY), {"ok": False, "error": "capability_unsupported"})
        client.invoke.assert_called_once()
        self.assertIsNone(self.flow.preview)
        self.assertFalse(self.fake.starts)


class PrepareErrorsTests(unittest.TestCase):
    def test_structured_and_text_errors_use_prepare_whitelist(self):
        client = ToolClient()
        for code, retry, wanted, delay in (
            ("capability_unsupported", 7, "capability_unsupported", 0),
            ("invalid_params", 7, "invalid_params", 0),
            ("device_not_ready", 7, "device_not_ready", 0),
            ("proposal_expired", 7, "proposal_expired", 0),
            ("connection", None, "connection", 0),
            ("rate_limited", "3", "rate_limited", 3),
            ("rate_limited", "inf", "rate_limited", 10),
            ("other-private", 5, "rate_limited", 5),
            ("other-private", "invalid", "prepare_failed", 0),
            (["private"], None, "prepare_failed", 0),
        ):
            payload = {"ok": False, "error": {"code": code, "message": "private",
                                                "details": {"retry_after_sec": retry}}}
            for envelope in ({"structuredContent": payload}, {"content": [{"text": json.dumps(payload)}]}):
                with self.subTest(code=code, retry=retry):
                    client.invoke = Mock(return_value=envelope)
                    with self.assertRaises(CoffeeError) as caught:
                        client.call("prepare_brew")
                    self.assertEqual((str(caught.exception), caught.exception.retry_after), (wanted, delay))
                    client.invoke.assert_called_once()

    def test_transport_failure_and_start_and_query_error_semantics(self):
        client = ToolClient()
        client.invoke = Mock(side_effect=CoffeeError())
        with self.assertRaisesRegex(CoffeeError, "^connection$"):
            client.call("prepare_brew")
        for upstream, expected in (("invalid_params", "rejected"), ("capability_unsupported", "connection")):
            client.invoke = Mock(return_value={"structuredContent": {"ok": False, "error": {"code": upstream}}})
            for name, args in (("start_brew", {"proposal_id": "fixture", "idempotency_key": "fixture"}),
                               ("get_command_result", {})):
                with self.subTest(upstream=upstream, name=name):
                    with self.assertRaisesRegex(CoffeeError, f"^{expected}$"):
                        client.call(name, **args)
