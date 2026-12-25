"""Lab display snapshot of explicit targets in one upstream proposal."""


EXTRACTIONS = {
    "brew_espresso": "espresso",
    "brew_cold_brew": "cold_brew",
    "cold_brew": "cold_brew",
    "brew_drip_coffee": "drip_coffee",
    "drip_coffee": "drip_coffee",
}
STAGE_FIELDS = (
    ("p", "pressure", 0, 12),
    ("temp", "temperature", 0, 100),
    ("vol", "volume_ml", 0, 500),
    ("rest", "rest_seconds", 0, 120),
)
WATER_FIELDS = (("vol", "volume_ml", 0, 500), ("temp", "temperature", 0, 100))


def obj(value):
    return value if isinstance(value, dict) else {}


def targets(value, fields):
    data = obj(value)
    return {name: data[key] for name, key, low, high in fields
            if type(data.get(key)) in (int, float) and low <= data[key] <= high}


def explicit_yield(step):
    field = "target_coffee_yield_ml"
    params = obj(step.get("params"))
    reported = [data[field] for data in (step, params) if field in data and data[field] is not None]
    if reported and all(type(n) in (int, float) and 0 < n <= 500 and n == reported[0] for n in reported):
        return reported[0]


def confirmed_recipe(proposal, *, menu, milk_order):
    params = {}
    result = {"source": "menu" if menu else "structured", "params": params}
    plan_source = proposal.get("plan_source")
    if plan_source in ("baseline", "personal"):
        result["planSource"] = plan_source
    steps = proposal.get("execution_steps")
    if not isinstance(steps, list) or not 1 <= len(steps) <= 32:
        return result
    if any("step" in obj(s) for s in steps) and any(
            type(obj(s).get("step")) is not int or s["step"] != i for i, s in enumerate(steps, 1)):
        return result
    steps = [s for s in steps if isinstance(obj(s).get("action"), str)]

    def unique(*actions):
        matches = [s for s in steps if s["action"] in actions]
        return matches[0] if len(matches) == 1 else {}

    grind = unique("grind_beans")
    params.update(targets(grind.get("params"), (("grams", "grams", 5, 14), ("grind", "grind_level", 1, 7))))
    if "grind" in params and type(params["grind"]) is not int:
        del params["grind"]
    extraction = unique(*EXTRACTIONS)
    method = EXTRACTIONS.get(extraction.get("action"))
    if method:
        result["method"] = method
        extraction_params = obj(extraction.get("params"))
        if method == "espresso":
            stages = extraction_params.get("stages")
            if isinstance(stages, list) and 1 <= len(stages) <= 6:
                params["stages"] = [targets(stage, STAGE_FIELDS) for stage in stages]
            yield_ml = explicit_yield(extraction)
            if yield_ml is not None:
                params["yield"] = yield_ml
            pre = unique("pre_infusion")
            if pre:
                params["preInfusion"] = targets(pre.get("params"), STAGE_FIELDS)
        else:
            kind = "drip" if method == "drip_coffee" else "coldBrew"
            filtered = targets(extraction_params, WATER_FIELDS)
            pre = extraction_params.get("pre_infusion")
            if isinstance(pre, dict):
                filtered["preInfusion"] = targets(pre, (("vol", "volume_ml", 0, 500), ("rest", "rest_seconds", 0, 120)))
            params[kind] = filtered
    milk = unique("make_milk_foam")
    if milk:
        params["milk"] = targets(milk.get("params"), WATER_FIELDS + (("density", "foam_density", 1, 5),))
        if milk_order in ("milk_first", "coffee_first"):
            params["milkOrder"] = milk_order
    water = unique("dispense_hot_water")
    if water:
        params["water"] = targets(water.get("params"), WATER_FIELDS)
    return result
