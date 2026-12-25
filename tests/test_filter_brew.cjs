const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const context = vm.createContext({});
for (const source of ["data", "filter-brew"]) {
  vm.runInContext(fs.readFileSync(path.join(root, "js", source + ".js"), "utf8"), context);
}
const { filterBrewRecipe, filterBrewError, filterParamsForDisplay } = context;
const plain = value => JSON.parse(JSON.stringify(value));
const drinks = vm.runInContext("DRINKS", context);
const cold = plain(drinks.find(d => d.key === "coldbrew").params);
const drip = plain(drinks.find(d => d.key === "drip").params);

test("built-in filters produce independent three-step recipes", () => {
  assert.equal(drinks.length, 7);
  for (const [input, method, expected] of [
    [cold, "brew_cold_brew", { volume_ml: 200 }],
    [drip, "brew_drip_coffee", { volume_ml: 200, temperature: 88 }],
  ]) {
    const { steps } = plain(filterBrewRecipe(input));
    assert.deepEqual(steps, [
      { step: 1, action: "grind_beans", params: { grams: input.grams, grind_level: input.grind } },
      { step: 2, action: method, params: expected },
      { step: 3, action: "eject_grounds", params: {} },
    ]);
  }
});

test("legacy display copy omits obsolete values and preserves the source", () => {
  const old = { ...cold, temp: 20, coldBrew: { vol: 200, minutes: 24 }, yield: 180, time: 1440, milk: { vol: 150 } };
  const baseline = structuredClone(old);
  assert.deepEqual(plain(filterParamsForDisplay(old)), cold);
  assert.deepEqual(plain(filterBrewRecipe(old)), plain(filterBrewRecipe(cold)));
  assert.deepEqual(old, baseline);
  assert.equal(filterBrewRecipe({ ...old, grams: 5 }), null);
});

test("pre-infusion is optional and bounded by total input", () => {
  for (const [p, key] of [[cold, "coldBrew"], [drip, "drip"]]) {
    const enabled = (vol, rest) => ({ ...p, [key]: { vol: 100, preInfusion: { vol, rest } } });
    assert.deepEqual(plain(filterBrewRecipe(enabled(99, 120))).steps[1].params.pre_infusion,
      { volume_ml: 99, rest_seconds: 120 });
    for (const [vol, rest] of [[100, 20], [1, 0], [0, 120], [1, 121], [2.5, 10], [2, 5.5]]) {
      assert.ok(filterBrewError(enabled(vol, rest)));
      assert.equal(filterBrewRecipe(enabled(vol, rest)), null);
    }
  }
});

test("boundaries and malformed numbers are validated without rounding", () => {
  for (const [, params] of [
    ["dose", { ...drip, grams: 5.9 }],
    ["grind", { ...drip, grind: 8 }],
    ["drip low temperature", { ...drip, temp: 69 }],
    ["drip high temperature", { ...drip, temp: 89 }],
    ["drip fractional temperature", { ...drip, temp: 70.5 }],
    ["low volume", { ...drip, drip: { vol: 99 } }],
    ["high volume", { ...drip, drip: { vol: 301 } }],
    ["fractional volume", { ...drip, drip: { vol: 200.1 } }],
    ["string volume", { ...drip, drip: { vol: "200" } }],
    ["ambiguous", { ...drip, ...cold }],
  ]) assert.equal(filterBrewRecipe(params), null);
  assert.ok(filterBrewRecipe({ ...drip, grams: 6, grind: 1, temp: 70, drip: { vol: 100 } }));
  assert.ok(filterBrewRecipe({ ...drip, grams: 14, grind: 7, temp: 88, drip: { vol: 300 } }));
  assert.ok(filterBrewRecipe({ ...cold, grams: 12.5 }));
});
