const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const read = name => fs.readFileSync(path.join(__dirname, "..", "js", name + ".js"), "utf8");
const summary = "1. Grind: 12 g, level 5; 2. Espresso: target coffee yield 56 ml, water input 80 ml, 3 stages; 3. Eject grounds";
const waitForPreview = () => new Promise(resolve => setImmediate(resolve));

function start(reply, history = {}, current = null) {
  const requests = [], elements = new Map(), qr = [], clipboard = [];
  const element = selector => {
    if (!elements.has(selector)) {
      const events = new Map();
      elements.set(selector, {
        classList: { add() {}, remove() {}, toggle() {} }, style: {},
        setAttribute() {}, toggleAttribute() {}, focus() {}, querySelectorAll: () => [],
        addEventListener: (name, callback) => events.set(name, callback),
        click: () => events.get("click")?.(),
        replaceChildren(node) { this.textContent = node.nodeValue; },
      });
    }
    return elements.get(selector);
  };
  const document = {
    querySelector: element, querySelectorAll: () => [], addEventListener() {},
    createTextNode: nodeValue => ({ nodeValue }), documentElement: {}, body: element("body"),
  };
  const context = vm.createContext({
    AbortSignal, TypeError, document, BeanPack: { bind() {} },
    PersonalLibrary: { all: key => key === "history" ? history : {} },
    crypto: require("node:crypto").webcrypto,
    navigator: { clipboard: { writeText: async value => clipboard.push(value) } },
    QRCode: class { static CorrectLevel = { M: 0 }; constructor(_el, options) { qr.push(options.text); } },
    localStorage: { setItem() {}, getItem: () => "1" },
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1, DOCUMENT_NODE: 9, DOCUMENT_FRAGMENT_NODE: 11 },
    setTimeout() {}, clearTimeout() {},
    async fetch(url, request) {
      requests.push({ url, body: request.body ? JSON.parse(request.body) : null });
      if (url.endsWith("/current")) return { ok: true, json: () => current };
      return url.endsWith("/prepare") ? { json: reply } : { json: () => ({ ok: true }) };
    },
  });
  context.window = context;
  const run = code => vm.runInContext(code, context);
  for (const name of ["data", "filter-brew", "bean-assets", "card-custom", "i18n"]) run(read(name));
  run(read("app").replace("void initializeLab();", ""));
  run('currentDrink = drinkTemplateOf("lungo"); warmDrinksConnection = () => {};');
  return { element, requests, run, I18N: context.I18N, qr, clipboard };
}

test("Lungo card, editor and prepare requests use the same fixed recipe", async () => {
  const { element, requests, run, I18N } = start(() => ({
    ok: true, token: "fixture", machine: "Lab", summary, expiresAt: Date.now() / 1000 + 60, cupVersion: 2,
    confirmedRecipe: { source: "structured", method: "espresso", params: {} },
  }));
  element("#card-front").click();
  assert.match(element("#stage-chips").innerHTML, /4 bar<\/b> · 10ml · 静置6s/);
  assert.match(element("#stage-chips").innerHTML, /7 bar<\/b> · 45ml/);
  assert.match(element("#stage-chips").innerHTML, /4 bar<\/b> · 25ml/);
  for (const amount of ["12 g", "Level 5", "92 °C", "80 ml", "≈ 56 ml"]) {
    assert.ok(element("#sp-spec").innerHTML.includes(amount));
  }
  run("loadIntoLab(currentDrink); renderLabReadout();");
  assert.deepEqual(JSON.parse(run("JSON.stringify(lab.nodes)")), [
    { p: 4, vol: 10, rest: 6, temp: 92 },
    { p: 7, vol: 45, rest: 0, temp: 92 },
    { p: 4, vol: 25, rest: 0, temp: 92 },
  ]);
  for (const amount of ["12 g", "Level 5", "92 °C", "80 ml", "56 ml"]) {
    assert.ok(element("#lab-readout").innerHTML.includes(amount));
  }
  const brew = element("#btn-brew").click();
  await waitForPreview();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "/api/brew/prepare");
  const { recipeKey, drinkKey, recipe, builtInRecipe } = requests[0].body;
  assert.deepEqual([recipeKey, drinkKey, builtInRecipe], [null, "lungo", "lungo"]);
  assert.equal(recipe.recipe_name, "CoffeeLab Lungo");
  assert.deepEqual(recipe.steps, [
    { step: 1, action: "grind_beans", params: { grams: 12, grind_level: 5 } },
    { step: 2, action: "brew_espresso", target_coffee_yield_ml: 56, params: { stages: [
      { temperature: 92, pressure: 4, volume_ml: 10, rest_seconds: 6, timeout_seconds: 26 },
      { temperature: 92, pressure: 7, volume_ml: 45 },
      { temperature: 92, pressure: 4, volume_ml: 25 },
    ] } },
    { step: 3, action: "eject_grounds", params: {} },
  ]);
  assert.match(element("#confirm-text").textContent, /浓缩目标液重 56 ml · 进水 80 ml · 3 段萃取/);
  assert.equal(element("#confirm-accept").disabled, false);
  element("#confirm-cancel").click();
  await brew;
  I18N.setLanguage("en", false);
  const next = element("#btn-brew").click();
  await waitForPreview();
  assert.match(element("#confirm-text").textContent, /target coffee yield 56 ml, water input 80 ml, 3 stages/);
  element("#confirm-cancel").click();
  await next;
  assert.deepEqual(requests.map(request => request.url),
    ["/api/brew/prepare", "/api/brew/cancel", "/api/brew/prepare", "/api/brew/cancel"]);
});

test("personal cards that use the Lungo template and other built-ins keep their own routes", async () => {
  const { element, requests, run } = start(() => ({ ok: false, error: "not_ready" }));
  for (const expression of [
    'materializeDrink("custom-1", { name: "Lungo", cardType: "lungo", bean: "qinglan", params: currentDrink.params })',
    'drinkTemplateOf("latte")',
    'drinkTemplateOf("drip")',
  ]) {
    const preview = run(`askRealConfirm(${expression})`);
    await waitForPreview();
    element("#confirm-cancel").click();
    await preview;
  }
  const [custom, latte, drip] = requests.map(request => request.body);
  assert.deepEqual([custom.drinkKey, custom.recipeKey, custom.recipe.recipe_name], ["custom-1", null, "CoffeeLab Custom"]);
  assert.deepEqual([latte.drinkKey, latte.recipeKey, latte.recipe], ["latte", "latte", null]);
  assert.deepEqual([drip.drinkKey, drip.recipeKey, drip.recipe.steps[1].action], ["drip", null, "brew_drip_coffee"]);
  assert.ok(requests.every(request => !Object.hasOwn(request.body, "builtInRecipe")));
});

test("an old server preview is discarded without enabling confirmation", async () => {
  const { element, requests } = start(() => ({
    ok: true, token: "old", machine: "Lab", summary, expiresAt: Date.now() / 1000 + 60,
  }));
  const brew = element("#btn-brew").click();
  await waitForPreview();
  assert.equal(element("#confirm-accept").disabled, true);
  assert.match(element("#confirm-text").textContent, /服务版本不匹配/);
  element("#confirm-cancel").click();
  await brew;
  assert.deepEqual(requests.map(request => request.url), ["/api/brew/prepare", "/api/brew/cancel"]);
});

test("prepare failures show localized allowlisted messages and keep confirmation disabled", async () => {
  for (const [result, chinese, english] of [
    ["capability_unsupported", "这台咖啡机不支持当前配方参数", "This machine does not support these recipe settings."],
    ["invalid_params", "配方不可用，请检查参数", "Recipe unavailable. Check the settings."],
    ["device_not_ready", "设备未就绪", "The machine is not ready"],
    ["proposal_expired", "方案已过期，请重新确认", "Recipe expired. Review it again."],
    ["connection", "无法获取方案，请检查 CoffeeBuddy 连接", "Recipe unavailable. Check the CoffeeBuddy connection."],
    [new TypeError("private"), "无法获取方案，请检查 CoffeeBuddy 连接", "Recipe unavailable. Check the CoffeeBuddy connection."],
    ["constructor", "未能生成冲煮方案，请稍后再试", "Could not prepare the brew plan. Try again later."],
  ]) {
    const { element, I18N, requests } = start(() => {
      if (result instanceof TypeError) throw result;
      return { ok: false, error: result, detail: "private" };
    });
    for (const [language, expected] of [["zh", chinese], ["en", english]]) {
      I18N.setLanguage(language, false);
      const brew = element("#btn-brew").click();
      await waitForPreview();
      assert.equal(element("#confirm-text").textContent, expected);
      assert.equal(element("#confirm-accept").disabled, true);
      element("#confirm-cancel").click();
      await brew;
    }
    assert.deepEqual(requests.map(request => request.url), ["/api/brew/prepare", "/api/brew/prepare"]);
  }
});

const menuPlan = {
  source: "menu", planSource: "personal", method: "espresso",
  params: { grams: 13, grind: 4, stages: [{ p: 4, vol: 11, temp: 94 }, { p: 8, vol: 47, temp: 91 }],
    milk: { vol: 190, density: 5, temp: 62 }, milkOrder: "milk_first" },
};
const success = plan => ({ ok: true, token: "fixture", machine: "Lab", summary,
  expiresAt: Date.now() / 1000 + 60, cupVersion: 2, confirmedRecipe: plan });
const plain = value => JSON.parse(JSON.stringify(value));

test("the four menu presets retain recipe keys and keep inferred yields out of the preset", async () => {
  const { element, requests, run } = start(() => success(menuPlan));
  for (const [key, grind, volume, temp, yieldMl] of [
    ["espresso", 3, 50, 90, 32], ["americano", 2, 45, 90, 27],
    ["latte", 2, 48, 92, 30], ["cappuccino", 2, 48, 92, 30],
  ]) {
    const preset = `drinkTemplateOf("${key}")`;
    const params = plain(run(`${preset}.params`));
    assert.equal(params.grams, 14);
    assert.equal(params.grind, grind);
    assert.deepEqual(params.stages, [{ p: 4, vol: 10, temp: 92, rest: 5 }, { p: 9, vol: volume, temp }]);
    assert.equal(params.yield, undefined);
    assert.equal(params.time, undefined);
    run(`loadIntoLab(${preset}); renderLabReadout()`);
    assert.match(element("#lab-readout").innerHTML, /YIELD 推导液重/);
    assert.equal(run("lab.yield"), yieldMl);
    const confirmation = run(`askRealConfirm(${preset})`);
    await waitForPreview();
    assert.equal(requests.at(-1).body.recipeKey, key);
    assert.equal(requests.at(-1).body.recipe, null);
    assert.match(element("#confirm-text").textContent, /机器个人方案[\s\S]*YIELD 目标液重 · —/);
    assert.match(element("#confirm-text").textContent, /P2 · 8 bar · 47 ml · 91 °C · —/);
    element("#confirm-cancel").click();
    await confirmation;
    assert.equal(run(`editorRecipe(${preset}).fromPlan`), false);
  }
  assert.deepEqual(plain(run('drinkTemplateOf("americano").params.water')), { vol: 120, temp: 70 });
  assert.deepEqual(plain(run('drinkTemplateOf("latte").params.milk')), { vol: 160, temp: 60, density: 3 });
  assert.equal(run('drinkTemplateOf("latte").params.milkOrder'), "coffee_first");
  assert.deepEqual(plain(run('drinkTemplateOf("cappuccino").params.milk')), { vol: 180, temp: 60, density: 4 });
  assert.equal(run('drinkTemplateOf("cappuccino").params.milkOrder'), "milk_first");
});

test("the accepted cup, recovery, history, share and QR use the same plan targets", async () => {
  const cup = { drink: "cappuccino", bean: "qinglan", beanName: "Test beans", beanPersonal: true,
    name: "Cappuccino", cn: "卡布奇诺", cardType: "cappuccino", recipe: { grams: 14 }, confirmedRecipe: menuPlan };
  const { run, element, requests, qr, clipboard } = start(() => success(menuPlan), {}, {
    ok: true, id: "fixture-confirmed", state: "done", confirmed: Date.now() / 1000, cup,
  });
  run('currentDrink = drinkTemplateOf("cappuccino"); trackRealBrew = job => { realJob = job; }; pollReal = () => {};');
  const brewing = element("#btn-brew").click();
  await waitForPreview();
  element("#confirm-accept").click();
  await brewing;
  assert.equal(requests.length, 2);
  assert.deepEqual(Object.keys(requests[1].body).sort(), ["confirmedAt", "cupPlaced", "id", "start", "token"]);
  assert.deepEqual(plain(run("realJob.drink.confirmedRecipe")), menuPlan);
  run("showDone(realJob.drink, null)");
  assert.match(element("#done-spec").innerHTML, /YIELD 目标液重<\/td><td>—/);
  assert.match(element("#done-spec").innerHTML, /190 ml · 62 °C · 5\/5/);
  assert.match(element("#done-spec").innerHTML, /TIME 用时<\/td><td>—/);
  const first = JSON.parse(qr[0]);
  assert.equal(first.v, 2);
  assert.deepEqual(first.params, menuPlan.params);
  assert.equal(first.planSource, "personal");
  assert.equal(first.params.yield, undefined);
  assert.equal(first.params.time, undefined);
  await element("#btn-share").click();
  assert.deepEqual(JSON.parse(clipboard[0].split("\n\n").at(-1)), first);
  run("realJob = null");
  assert.equal(await run("restoreRealBrew()"), true);
  run("showDone(realJob.drink, null)");
  assert.deepEqual(JSON.parse(qr.at(-1)).params, first.params);
  const archived = plain(run(`JSON.parse(recipeJSON(drinkFromCup(${JSON.stringify({ ...cup, at: 42 })})))`));
  assert.deepEqual(archived.params, first.params);
  const legacy = plain(run(`JSON.parse(recipeJSON(drinkFromCup(${JSON.stringify({ ...cup, confirmedRecipe: undefined })})))`));
  assert.equal(legacy.v, 1);
  assert.deepEqual(legacy.params, cup.recipe);
});

test("editing imports only accepted targets for the matching recipe and keeps milk order and temperatures", () => {
  const history = { cup: { at: 42, drink: "cappuccino", confirmedRecipe: menuPlan } };
  const { run } = start(() => success(menuPlan), history);
  run('loadIntoLab(drinkTemplateOf("cappuccino")); let saved = recipeParamsFromLab();');
  assert.deepEqual(plain(run("saved.stages.map(s => [s.vol, s.temp])")), [[11, 94], [47, 91]]);
  assert.deepEqual(plain(run("saved.milk")), { vol: 190, density: 5, temp: 62 });
  assert.equal(run("saved.yield"), 32);
  assert.equal(run("lab.yieldDerived"), true);
  assert.equal(run("saved.milkOrder"), "milk_first");
  run('let personal = materializeDrink("custom-made", { name: "Local", cardType: "cappuccino", params: saved }); loadIntoLab(personal);');
  assert.deepEqual(plain(run("saved")), plain(run("recipeParamsFromLab()")));
  assert.deepEqual(plain(run("customRecipeFromParams(recipeParamsFromLab()).steps.map(s => s.action)")),
    ["grind_beans", "make_milk_foam", "brew_espresso", "eject_grounds"]);
  history.custom = { at: 100, drink: "custom-made", recipe: { ...plain(run("saved")), grams: 12 }, confirmedRecipe: menuPlan };
  run("loadIntoLab(personal)");
  assert.equal(run("lab.fromPlan"), false);
  run('rotaryKey = "temp"; updateRotaryDisplay = () => {}; setRotaryValue(89);');
  assert.deepEqual(plain(run("customRecipeFromParams(recipeParamsFromLab()).steps[2].params.stages.map(s => s.temperature)")), [89, 89]);
});

test("a legacy yield conflict is surfaced before prepare and editing preserves its original water", async () => {
  const { run, element, requests } = start(() => success(menuPlan));
  run(`let old = materializeDrink("custom-conflict", { name: "Local", cardType: "espresso",
    params: { grams: 12, grind: 4, temp: 92, yield: 20, stages: [{p: 4, vol: 10}, {p: 9, vol: 48}] } });`);
  const choice = run("askRealConfirm(old)");
  await waitForPreview();
  assert.equal(element("#confirm-accept").disabled, true);
  assert.match(element("#confirm-text").textContent, /阶段进水、粉量和液重需要核对/);
  assert.deepEqual(requests, []);
  element("#confirm-cancel").click();
  await choice;
  run("loadIntoLab(old)");
  assert.equal(run("lab.yieldDerived"), true);
  assert.deepEqual(plain(run("customRecipeFromParams(recipeParamsFromLab()).steps[1]")), {
    step: 2, action: "brew_espresso", target_coffee_yield_ml: 34,
    params: { stages: [{ pressure: 4, volume_ml: 10, temperature: 92 }, { pressure: 9, volume_ml: 48, temperature: 92 }] },
  });
});
