const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const read = name => fs.readFileSync(path.join(__dirname, "..", "js", name + ".js"), "utf8");
const privateBean = "bean-fixture-private";
const privateName = "Fixture private label";
const currentKey = "espresso";
const dualReceipt = { state: "done", status: "completed", device_ack_status: "completed", elapsed: 20 };

function fixture(search = "?beanDebug=1") {
  const events = new Map(), elements = new Map(), timers = [], writes = [], done = [];
  let tick = 0, refreshes = 0;
  function node(id) {
    const attributes = new Map(), styles = new Map(), classes = new Set(), handlers = new Map();
    return {
      id, dataset: {}, children: [],
      style: { setProperty: (key, value) => styles.set(key, value), getPropertyValue: key => styles.get(key) },
      classList: {
        add: (...names) => names.forEach(name => classes.add(name)),
        remove: (...names) => names.forEach(name => classes.delete(name)),
        contains: name => classes.has(name),
        toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
      },
      set src(value) { attributes.set("src", value); },
      getAttribute: key => attributes.get(key),
      setAttribute: (key, value) => attributes.set(key, value),
      removeAttribute: key => attributes.delete(key),
      addEventListener: (type, fn) => handlers.set(type, fn),
      focus() {}, remove() {}, querySelector() { return null; }, insertAdjacentHTML() {},
      append(...children) { this.children.push(...children); },
      closest() { return this.id === "drink-bean-trigger" || this.dataset.id ? this : null; },
      click(detail = 0) {
        events.get("capture:click")?.({ target: this, detail });
        return handlers.get("click")?.();
      },
      press() { events.get("capture:pointerdown")?.({ target: this, button: 0 }); },
    };
  }
  function element(selector) {
    if (!elements.has(selector)) elements.set(selector, node(selector.slice(1)));
    return elements.get(selector);
  }
  const pickerOptions = ["qinglan", privateBean].map(id => {
    const item = node("");
    item.dataset.id = id;
    return item;
  });
  const document = {
    body: node("body"), createElement: () => node(""),
    querySelector: element,
    querySelectorAll: selector => selector === ".mbv-item" ? pickerOptions : [],
    addEventListener(type, callback, capture) { events.set((capture ? "capture:" : "") + type, callback); },
  };
  const data = { beanSelections: {}, beanCounts: { qinglan: 31, [privateBean]: 14 }, history: {} };
  const library = {
    all: collection => data[collection] || {},
    async save(collection, key, value) {
      writes.push([collection, key, value]);
      data[collection] = { ...data[collection], [key]: value };
    },
    async refresh() { refreshes++; },
  };
  const context = vm.createContext({
    document, location: { search }, URLSearchParams, performance: { now: () => ++tick },
    I18N: {
      current: "zh", t: value => value, attribute() {},
      text(el, template, fields) { el.textContent = fields?.bean?.[0] && Array.isArray(fields.bean)
        ? fields.bean[0] : fields?.bean ?? template; },
    },
    BeanPack: { bind() {}, art: () => "", colors: () => ({ filter: "none" }) },
    PersonalLibrary: library, localStorage: { removeItem() {} }, done,
    setInterval() {}, clearInterval() {}, clearTimeout() {},
    requestAnimationFrame: fn => fn(),
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); },
  });
  const run = code => vm.runInContext(code, context);
  for (const file of ["data", "filter-brew", "bean-assets", "card-custom"]) run(read(file));
  run(read("app").replace("void initializeLab();", ""));
  const bean = { id: privateBean, name: privateName, packageImage: "fixture-private.webp", personal: true };
  run(`BEANS.push(${JSON.stringify(bean)});
    closeMachineMenu = renderRecent = () => {};
    showDone = (drink) => done.push(drink);
    beanDebug("libraryReady");
    renderCurrentBean();
    let job;
  `);
  element("#mini-bean-vault").hidden = true;
  const trigger = element("#drink-bean-trigger");
  function begin(name, restored = false) {
    run(`job = { id: ${JSON.stringify(name)}, drink: drinkFromCup(snapshotCup(currentDrink)),
      confirmed: Date.now() / 1000 };
      trackRealBrew(job, ${JSON.stringify(restored ? "unknown" : "sending")});`);
    element("#btn-brew-cancel").click();
  }
  const report = document.body.children.find(el => el.id === "bean-debug");
  return {
    run, data, library, writes, done, begin, element, trigger, pickerOptions, report, timers, events,
    trace: () => report?.children[1].textContent || "",
    refreshes: () => refreshes,
    update: receipt => run(`updateRealOverlay(job, ${JSON.stringify(receipt)})`),
    async finish() {
      this.update(dualReceipt);
      timers.findLast(timer => timer.ms === 650).fn();
      await new Promise(resolve => setImmediate(resolve));
    },
  };
}

test("only the explicit opt-in adds a diagnostic panel or input observers", async () => {
  for (const query of ["", "?beanDebug=0", "?beanDebug=true"]) {
    const f = fixture(query);
    assert.equal(f.report, undefined);
    assert.equal(f.events.has("capture:pointerdown"), false);
    f.trigger.click();
    await f.pickerOptions[1].click();
    assert.deepEqual(f.writes, [["beanSelections", currentKey, privateBean]]);
  }
});

test("opt-in traces pressed-but-unclicked, same bean, applied changes, and dual receipt accounting", async () => {
  const f = fixture();
  f.begin("fixture-private-cup-one");
  f.trigger.press();
  f.trigger.click(1);
  f.pickerOptions[1].press();
  assert.match(f.trace(), /豆袋按下 · 已收到点击[\s\S]*迷你豆仓打开[\s\S]*选项按下 · 未收到点击/);
  assert.deepEqual(f.writes, []);
  f.pickerOptions[0].press();
  await f.pickerOptions[0].click(1);
  await f.pickerOptions[1].click();
  assert.match(f.trace(), /选项点击 · 同豆 · 保存中[\s\S]*可读字段未变化/);
  assert.match(f.trace(), /选项点击 · 换豆 · 保存中[\s\S]*保存成功 · 回传匹配[\s\S]*本杯快照原豆匹配[\s\S]*饮品卡 · 已更新 · 显示匹配/);
  assert.equal(f.element("#db-name").textContent, privateName);
  assert.equal(f.run("job.drink.bean"), "qinglan");

  f.update({ state: "done", status: "completed" });
  assert.doesNotMatch(f.trace(), /双完成|豆仓原豆/);
  assert.equal(f.refreshes(), 0);
  f.data.history["100-fixture-private-cup-one"] = { drink: currentKey, bean: "qinglan" };
  f.data.beanCounts = { ...f.data.beanCounts, qinglan: 32 };
  await f.finish();

  assert.equal(f.done[0].bean, "qinglan");
  assert.equal(f.refreshes(), 1);
  assert.match(f.trace(), /第1杯（本页确认）[\s\S]*冲煮转到后台[\s\S]*收到双完成回执[\s\S]*历史 · 原豆匹配 · 豆仓原豆 \+1 · 新豆 0 · 选豆保留/);
  assert.doesNotMatch(f.trace(), /fixture|private|qinglan|espresso|\b(?:31|32|14)\b/);
});

test("a failed write, a divergent response, and an unavailable record stay distinct", async () => {
  const f = fixture();
  f.begin("fixture-private-cup");
  f.trigger.click();
  f.library.save = async () => { throw new Error("Fixture private error"); };
  await f.pickerOptions[1].click();
  assert.match(f.trace(), /保存失败 · 回传未知/);
  assert.equal(f.run("currentDrink.bean"), "qinglan");
  f.data.beanSelections[currentKey] = "qinglan";
  f.library.save = async () => {};
  await f.pickerOptions[1].click();
  assert.match(f.trace(), /请求成功 · 回传不匹配[\s\S]*饮品卡 · 已更新 · 显示匹配/);
  assert.equal(f.run("currentDrink.bean"), privateBean);
  await f.finish();
  assert.match(f.trace(), /历史 · 未见本杯 · 豆仓原豆 未知 · 新豆 未知 · 选豆不匹配/);
  assert.doesNotMatch(f.trace(), /保存成功|Fixture private/);
});

test("a resumed cup has no count baseline, and other drinks do not supply the next cup's candidate", async () => {
  const f = fixture();
  f.begin("restored-fixture", true);
  await f.run(`selectCurrentBean(${JSON.stringify(privateBean)})`);
  f.data.history["100-restored-fixture"] = { drink: currentKey, bean: "qinglan" };
  await f.finish();
  assert.match(f.trace(), /第1杯（刷新恢复）[\s\S]*原豆匹配 · 豆仓原豆 未知 · 新豆 未知 · 选豆保留/);

  f.begin("next-fixture");
  f.run('currentDrink = drinkTemplateOf("latte")');
  await f.run("selectCurrentBean('qinglan')");
  f.data.history["101-next-fixture"] = { drink: currentKey, bean: privateBean };
  f.data.beanCounts = { ...f.data.beanCounts, [privateBean]: 15 };
  await f.finish();
  const nextCup = f.trace().split("第2杯（本页确认）")[1];
  assert.match(nextCup, /其他饮品[\s\S]*原豆匹配 · 豆仓原豆 \+1 · 新豆 未见新豆/);
  assert.doesNotMatch(nextCup, /选豆保留|刷新恢复/);
});

test("a save returning after a drink switch cannot claim that the current card rendered", async () => {
  const f = fixture();
  f.begin("fixture-private-cup");
  let complete;
  const save = f.library.save;
  f.library.save = (...args) => new Promise(resolve => { complete = () => resolve(save(...args)); });
  const operation = f.run(`selectCurrentBean(${JSON.stringify(privateBean)})`);
  f.run('currentDrink = drinkTemplateOf("latte"); renderCurrentBean()');
  const label = f.element("#db-name").textContent;
  await complete();
  await operation;
  assert.equal(f.element("#db-name").textContent, label);
  assert.match(f.trace(), /回传匹配[\s\S]*饮品卡 · 当前已切到其他饮品/);
  assert.doesNotMatch(f.trace(), /饮品卡 · 已更新/);
});

test("rendering the diagnostic can fail without interrupting the existing selection", async () => {
  const f = fixture();
  Object.defineProperty(f.report.children[1], "textContent", {
    set() { throw new Error("Diagnostic rendering failure"); },
  });
  f.trigger.click();
  await f.pickerOptions[1].click();
  assert.deepEqual(f.writes, [["beanSelections", currentKey, privateBean]]);
  assert.equal(f.element("#db-name").textContent, privateName);
  assert.equal(f.element("#drink-bean-trigger").getAttribute("aria-expanded"), "false");
});
