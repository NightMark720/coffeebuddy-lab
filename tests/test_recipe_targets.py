"""Offline checks for the Lab's explicit recipe target allowlist."""
import unittest

from recipe_targets import confirmed_recipe


def step(action, **params):
    return {"action": action, "params": params}


class RecipeTargetTests(unittest.TestCase):
    def test_espresso_reports_only_explicit_targets(self):
        steps = [step("grind_beans", grams=14, grind_level=3, duration_seconds=8),
                 step("brew_espresso", stages=[{"pressure": 4, "temperature": 92,
                                               "volume_ml": 10, "rest_seconds": 5, "timeout_seconds": 25},
                                              {"pressure": 9, "temperature": 90, "volume_ml": 50}]),
                 step("eject_grounds")]
        plan = confirmed_recipe({"execution_steps": steps, "espresso_yields": [], "plan_source": "baseline",
                                 "summary": "private", "proposal_id": "private"}, menu=True, milk_order=None)
        self.assertEqual(plan, {"source": "menu", "planSource": "baseline", "method": "espresso", "params": {
            "grams": 14, "grind": 3, "stages": [{"p": 4, "vol": 10, "temp": 92, "rest": 5},
                                               {"p": 9, "vol": 50, "temp": 90}],
        }})

    def test_espresso_yield_and_add_in_order_never_inferred(self):
        espresso = dict(step("brew_espresso", target_coffee_yield_ml=32), target_coffee_yield_ml=32)
        steps = [step("make_milk_foam", volume_ml=180, temperature=60, foam_density=4), espresso,
                 step("dispense_hot_water", volume_ml=120, temperature=70)]
        plan = {"execution_steps": steps, "plan_source": "personal"}
        self.assertEqual(confirmed_recipe(plan, menu=True, milk_order="milk_first"), {
            "source": "menu", "planSource": "personal", "method": "espresso", "params": {
                "yield": 32, "milk": {"vol": 180, "temp": 60, "density": 4},
                "milkOrder": "milk_first", "water": {"vol": 120, "temp": 70},
            },
        })
        espresso["target_coffee_yield_ml"] = 33
        params = confirmed_recipe(plan, menu=True, milk_order=None)["params"]
        self.assertNotIn("yield", params)
        self.assertNotIn("milkOrder", params)

    def test_filter_target_aliases_and_incomplete_steps(self):
        for action, key, method in [("brew_drip_coffee", "drip", "drip_coffee"),
                                    ("brew_cold_brew", "coldBrew", "cold_brew")]:
            with self.subTest(action=action):
                steps = [step("grind_beans", grams=11.5), step(action, volume_ml=180,
                         pre_infusion={"volume_ml": 20, "rest_seconds": 15, "private": "omitted"})]
                self.assertEqual(confirmed_recipe({"execution_steps": steps}, menu=False, milk_order=None), {
                    "source": "structured", "method": method, "params": {"grams": 11.5,
                        key: {"vol": 180, "preInfusion": {"vol": 20, "rest": 15}},
                    },
                })

    def test_malformed_and_repeated_targets_stay_unknown(self):
        steps = [step("grind_beans", grams=True, grind_level=4.5), {"action": []}, None,
                 step("brew_espresso", stages=[None, {"temperature": float("nan"), "volume_ml": "48",
                                                      "pressure": -1, "rest_seconds": float("inf")}])]
        self.assertEqual(confirmed_recipe({"execution_steps": steps, "plan_source": ["private"]},
                                          menu=True, milk_order=None),
                         {"source": "menu", "method": "espresso", "params": {"stages": [{}, {}]}})
        steps.append(step("brew_espresso", stages=[{"pressure": 9}]))
        self.assertEqual(confirmed_recipe({"execution_steps": steps}, menu=True, milk_order=None),
                         {"source": "menu", "params": {}})
        steps[0]["step"] = 8
        self.assertEqual(confirmed_recipe({"execution_steps": steps}, menu=False, milk_order=None),
                         {"source": "structured", "params": {}})
