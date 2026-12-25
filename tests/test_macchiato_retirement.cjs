const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const read = name => fs.readFileSync(path.join(__dirname, "..", "js", name + ".js"), "utf8");
const plain = value => JSON.parse(JSON.stringify(value));

async function start(search = "", { drinks = {}, history = {} } = {}) {
  const elements = new Map();
  function element(selector) {
    if (!elements.has(selector)) {
      const events = new Map();
      const classList = new Set();
      elements.set(selector, {
        dataset: {}, style: { setProperty() {} },
        classList: {
          add: name => classList.add(name), remove: name => classList.delete(name), contains: name => classList.has(name),
        },
        addEventListener: (name, callback) => events.set(name, callback),
        setAttribute() {}, removeAttribute() {}, focus() {},
        click: () => events.get("click")?.(),
      });
    }
    return elements.get(selector);
  }
  const views = ["drinks", "lab", "beans"];
  const nav = views.map(view => {
    const button = element(`.nav-btn[data-view="${view}"]`);
    button.dataset.view = view;
    return button;
  });
  const select = selector => selector === ".nav-btn.active" ? nav[0] : element(selector);
  const selectAll = selector => {
    if (selector === ".nav-btn") return nav;
    if (selector === ".view") return views.map(view => element("#view-" + view));
    if (selector === ".recent-chip") {
      return [...element("#recent-row").innerHTML.matchAll(/data-index="(\d+)"/g)].map(([, index]) => {
        const chip = element("#recent-" + index);
        chip.dataset.index = index;
        return chip;
      });
    }
    return [];
  };
  const previews = [], done = [], writes = [], timers = [];
  const data = { drinks, history };
  const context = vm.createContext({
    document: { querySelector: select, querySelectorAll: selectAll, addEventListener() {} },
    location: { search }, URLSearchParams, previews, done,
    BeanPack: { bind() {} }, I18N: { text() {} },
    initMachinePanel: () => () => {},
    PersonalLibrary: {
      async open() {},
      all: collection => data[collection] || {},
      async save(...args) { writes.push(plain(args)); },
    },
    setTimeout: callback => timers.push(callback), clearTimeout() {},
  });
  const run = code => vm.runInContext(code, context);
  for (const name of ["data", "filter-brew", "bean-assets", "card-custom"]) run(read(name));
  run(read("app").replace("void initializeLab();", ""));
  run(`
    renderCaption = applyFrontLayers = renderStickerThumb = renderLab = () => {};
    openSpread = () => previews.push(currentDrink.key);
    showDone = (...args) => done.push(args);
  `);
  await context.initializeLab();
  for (const callback of timers.splice(0)) callback();
  return { element, run, previews, done, writes };
}

const macchiato = {
  name: "Macchiato", cardType: "macchiato", bean: "qinglan",
  appearance: { cup: "macchiato-b", decoration: "macchiato-decor-c", paper: "paper-macchiato" },
  params: { grams: 12, grind: 4, temp: 93, stages: [{ p: 4, vol: 10, rest: 8 }, { p: 9, vol: 44 }],
    milk: { vol: 30, density: 3 }, yield: 30, time: 27 },
};
const other = { ...macchiato, cardType: "latte", appearance: undefined };

test("the home carousel and new recipe template picker only offer active built-ins", async () => {
  const { element, run } = await start();
  const keys = ["espresso", "americano", "lungo", "latte", "cappuccino", "coldbrew", "drip"];
  assert.deepEqual(plain(run("DRINKS.map(({ key }) => key)")), keys);
  assert.equal((element("#thumbs").innerHTML.match(/class="thumb /g) || []).length, keys.length);
  assert.doesNotMatch(element("#thumbs").innerHTML, /macchiato/i);
  await element("#btn-save-drink").click();
  assert.deepEqual([...element("#save-drink-type-list").innerHTML.matchAll(/data-k="([^"]+)"/g)]
    .map(([, key]) => key), keys);
});

test("legacy numeric links preserve active targets and discard retired previews and view overrides", async () => {
  const link = "&open=1&done=1";
  const retired = await start("?i=5&view=lab" + link);
  assert.equal(retired.run("currentDrink.key"), "espresso");
  assert.equal(retired.run("lab.source"), "espresso");
  assert.deepEqual(retired.previews, []);
  assert.deepEqual(retired.done, []);
  assert.equal(retired.element("#view-drinks").classList.contains("active"), true);
  assert.equal(retired.element("#view-lab").classList.contains("active"), false);
  assert.equal(retired.element("#lab-main").inert, false);
  for (const [index, key] of [[6, "coldbrew"], [7, "drip"], [8, "custom-first"], [9, "custom-second"]]) {
    const active = await start(`?i=${index}${link}`, { drinks: { "custom-first": macchiato, "custom-second": other } });
    assert.equal(active.run("currentDrink.key"), key);
    assert.deepEqual(active.previews, [key]);
    assert.equal(active.done[0][0].key, key);
    assert.deepEqual(active.writes, []);
  }
});

test("existing Macchiato personal cards render, customize and save under their original keys", async () => {
  const { element, run, writes } = await start("?i=8", { drinks: { "custom-first": macchiato, "custom-second": other } });
  assert.match(element("#thumbs").innerHTML, /cover_macchiato\.jpg/);
  assert.deepEqual(plain(run('DRINKS.filter(drink => drink.name === "Macchiato").map(drink => drink.key)')),
    ["custom-first", "custom-second"]);
  assert.equal(run("supportsCardCustomization(currentDrink)"), true);
  assert.equal(run("resolveCardAppearance(currentDrink).cup.src"), "assets/layer/cup_macchiato_b.png");
  const book = read("sticker-book");
  run("let drink = currentDrink;\n" + book.slice(book.indexOf("function setCardLayout"), book.indexOf("function renderPaper")));
  run("setCardLayout()");
  assert.equal(element("#book-series").textContent, "MACCHIATO");
  assert.equal(run("lab.milkVol"), 30);
  run("lab.milkVol = 45;");
  await element("#btn-save-drink").click();
  const [[collection, key, saved]] = writes;
  assert.equal(writes.length, 1);
  assert.deepEqual([collection, key, saved.cardType], ["drinks", "custom-first", "macchiato"]);
  assert.deepEqual(saved.appearance, macchiato.appearance);
  assert.deepEqual(saved.params.milk, { vol: 45, density: 3 });
});

test("archived completed Macchiato records keep their cover, recipe and read-only reopening", async () => {
  const history = { entry: { drink: "macchiato", name: "Macchiato", at: 100, elapsed: 12, recipe: macchiato.params } };
  const { element, done, writes } = await start("", { history });
  assert.match(element("#recent-row").innerHTML, /cover_macchiato\.jpg/);
  element("#recent-0").click();
  const [[drink, elapsed, options]] = done;
  assert.equal(drink.key, "macchiato");
  assert.deepEqual(plain(drink.params), macchiato.params);
  assert.equal(elapsed, 12);
  assert.equal(options.at, 100);
  assert.deepEqual(writes, []);
});
