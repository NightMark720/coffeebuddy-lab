const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const read = name => fs.readFileSync(path.join(__dirname, "..", "js", name + ".js"), "utf8");
const plain = value => JSON.parse(JSON.stringify(value));
const first = "custom-first", second = "custom-second";
const fixture = {
  name: "Fixture $& <12>", cardType: "latte", bean: "qinglan",
  params: { grams: 12, grind: 5, temp: 93, stages: [{ p: 4, vol: 20 }, { p: 12, vol: 38 }], yield: 34 },
};

async function panel(search, hiddenDrinks = {}, online = true) {
  const data = {
    drinks: { [first]: fixture, [second]: { ...fixture, name: "Neighbor" } },
    hiddenDrinks,
    history: {
      modern: { at: 2, drink: first, name: "Recorded", bean: fixture.bean, beanName: "Snapshot",
        cn: "自定义", cardType: "latte", recipe: fixture.params, confirmedRecipe: { source: "menu", params: {} } },
      legacy: { at: 1, drink: first, name: "Legacy", bean: fixture.bean, recipe: fixture.params },
    },
  };
  const elements = new Map(), events = new Map(), timers = new Map();
  function element(selector) {
    if (!elements.has(selector)) {
      const classes = new Set(), listeners = new Map();
      const attributes = {};
      elements.set(selector, {
        dataset: {}, style: { setProperty() {} }, attributes, innerHTML: "", hidden: false,
        classList: { add: key => classes.add(key), remove: key => classes.delete(key), contains: key => classes.has(key) },
        addEventListener: (type, callback) => listeners.set(type, callback),
        click: () => listeners.get("click")?.(),
        setAttribute: (key, value) => { attributes[key] = value; },
        toggleAttribute: (key, on) => { attributes[key] = on; },
        focus() {},
      });
    }
    return elements.get(selector);
  }
  const nav = element(".nav-btn.active");
  nav.dataset.view = "drinks";
  const options = { approve: true, fail: false };
  const messages = [], deletes = [], writes = [], opened = [], done = [];
  let timerId = 0, resize;
  const context = vm.createContext({
    opened, done, location: { search }, URLSearchParams,
    document: {
      querySelector: element,
      querySelectorAll: selector => {
        if (selector === ".nav-btn") return [nav];
        if (selector === ".recent-chip") return [...element("#recent-row").innerHTML.matchAll(/data-index="(\d+)"/g)]
          .map(([, index]) => {
            const chip = element(`#recent-${index}`);
            chip.dataset.index = index;
            return chip;
          });
        return [];
      },
      addEventListener() {},
    },
    addEventListener: (type, callback) => events.set(type, callback),
    ResizeObserver: class { constructor(callback) { resize = callback; } observe() {} },
    setTimeout: callback => { timers.set(++timerId, callback); return timerId; },
    clearTimeout: id => timers.delete(id),
    BeanPack: { bind() {} }, I18N: { text() {}, t: value => value },
    initMachinePanel: () => () => {},
    localStorage: { setItem() {} },
    confirm(message) { messages.push(message); return options.approve; },
    PersonalLibrary: {
      async open() { if (!online) throw new Error("offline"); },
      all: collection => data[collection] || {},
      async deleteDrink(key) {
        deletes.push(key);
        if (options.fail) throw new Error("unavailable");
        data.hiddenDrinks[key] = true;
      },
      async refresh() {},
      async save(...args) { writes.push(args); },
    },
  });
  const run = source => vm.runInContext(source, context);
  for (const name of ["data", "filter-brew", "bean-assets", "card-custom"]) run(read(name));
  run(read("app").replace("void initializeLab();", ""));
  run(`
    renderCaption = renderThumbs = applyFrontLayers = renderLab = () => {};
    const expand = openSpread;
    openSpread = () => opened.push(currentDrink.key);
    showDone = (...args) => done.push(args);
  `);
  await context.initializeLab();
  for (const callback of [...timers.values()]) callback();
  timers.clear();
  return { element, run, data, options, messages, deletes, writes, opened, done, resize, events };
}

test("custom cards require consent and a persisted deletion before moving to a neighbor", async () => {
  const { element, run, options, messages, deletes, writes } = await panel("?i=8");
  run("expand()");
  const button = element("#btn-delete-card");
  assert.equal(button.hidden, false);
  options.approve = false;
  await button.click();
  assert.match(messages[0], /Fixture \$& <12>.*冲煮记录会保留/);
  assert.deepEqual(deletes, []);
  options.approve = true;
  options.fail = true;
  await button.click();
  assert.equal(run("currentDrink.key"), first);
  assert.equal(run("lab.source"), first);
  assert.equal(element("#spread").inert, false);
  assert.equal(button.disabled, false);
  options.fail = false;
  run(`realJob = { drink: currentDrink }; updateDeleteDrinkButton()`);
  assert.equal(button.disabled, true);
  await button.click();
  run("realJob = null; confirmResolve = { drinkKey: currentDrink.key }; updateDeleteDrinkButton()");
  assert.equal(button.disabled, true);
  await button.click();
  assert.deepEqual(deletes, [first]);
  run("confirmResolve = null; updateDeleteDrinkButton()");
  await Promise.all([button.click(), button.click()]);
  assert.deepEqual(deletes, [first, first]);
  assert.equal(run("currentDrink.key"), second);
  assert.equal(run("lab.source"), second);
  assert.equal(button.hidden, true);
  assert.deepEqual(writes, []);
});

test("deleted numeric targets stay vacant and both types of history reopen from snapshots", async () => {
  const deleted = await panel("?i=8&view=lab&open=1&done=1", { [first]: true });
  assert.equal(deleted.run("currentDrink.key"), "espresso");
  assert.deepEqual(deleted.opened, []);
  assert.deepEqual(deleted.done, []);
  deleted.element("#recent-0").click();
  deleted.element("#recent-1").click();
  assert.deepEqual(deleted.done.map(([drink]) => drink.name), ["Recorded", "Legacy"]);
  assert.deepEqual(deleted.done.map(([drink]) => plain(drink.params)), [fixture.params, fixture.params]);
  assert.equal(deleted.done[0][0].beanSnapshot.name, "Snapshot");
  assert.equal(deleted.done[1][0].legacyRecipe, true);
  assert.deepEqual(deleted.writes, []);
  const next = await panel("?i=9&open=1", { [first]: true });
  assert.deepEqual(next.opened, [second]);
  assert.equal(next.run("currentDrink.key"), second);
  const offline = await panel("?i=8&open=1", {}, false);
  assert.deepEqual(offline.opened, []);
  assert.equal(offline.run("DRINKS.length"), 7);
});

test("a deletion in another tab clears an open recipe editor without starting a save", async () => {
  const { data, element, events, run, writes } = await panel("?i=8");
  element("#save-drink-overlay").classList.add("open");
  data.hiddenDrinks[first] = true;
  events.get("storage")({ key: "coffeelab_drink_deleted_v1", newValue: "1" });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(run("lab.source"), second);
  assert.equal(element("#save-drink-overlay").classList.contains("open"), false);
  assert.deepEqual(writes, []);
});

test("the pressure preview follows its measured width and keeps extrema and labels in bounds", async () => {
  const { element, run, resize } = await panel("?i=8");
  const svg = element("#curve-svg");
  svg.clientWidth = 340;
  run("expand()");
  assert.equal(svg.attributes.viewBox, "0 0 340 170");
  assert.equal((svg.innerHTML.match(/<circle /g) || []).length, 2);
  run("spreadCurveStages = [12, 1, 11, 1, 12, 12].map(p => ({ p }));");
  for (const width of [278, 796, 325]) {
    svg.clientWidth = width;
    resize();
    assert.equal(svg.attributes.viewBox, `0 0 ${width} 170`);
    const circles = [...svg.innerHTML.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="4"/g)];
    const labels = [...svg.innerHTML.matchAll(/class="curve-pressure" x="([\d.]+)" y="([\d.]+)"[^>]*>(\d+) bar/g)];
    assert.equal(circles.length, 6);
    assert.equal(labels.length, circles.length);
    for (const [index, [, x, y, pressure]] of labels.entries()) {
      assert.ok(Number(x) >= 36 && Number(x) <= width - 20);
      assert.ok(Number(y) >= 15 && Number(y) < 156);
      if (pressure === "1") assert.ok(Number(y) > Number(circles[index][2]));
    }
    const line = svg.innerHTML.match(/<path d="([^"]+)" fill="none"/)[1];
    assert.match(line, / C [\d.]+ 25, [\d.]+ 25, [\d.]+ 25$/);
  }
});
