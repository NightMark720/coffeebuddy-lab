const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const app = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
const fmtTime = app.slice(app.indexOf("function fmtTime"), app.indexOf("\n}", app.indexOf("function fmtTime")) + 2);
const telemetry = app.slice(app.indexOf("const brewPhases"), app.indexOf("async function pollReal"));

function replay() {
  let seconds = 108;
  let wallShift = 0;
  const elements = new Map();
  function element(selector) {
    if (!elements.has(selector)) elements.set(selector, { style: {}, click() {} });
    return elements.get(selector);
  }
  const stopped = [];
  const done = [];
  const context = vm.createContext({
    $: element, Date: { now: () => (seconds + wallShift) * 1000 }, performance: { now: () => seconds * 1000 },
    I18N: { t: s => s, text: (el, str, fields) => { el.textContent = str.replace("{clock}", fields?.clock[0]); } },
    releaseJob: () => true, resumeBrew() {}, refreshBrewHistory() {},
    showDone: (_drink, duration, options) => done.push({ duration, ...JSON.parse(JSON.stringify(options)) }),
    clearInterval: id => stopped.push(id), setTimeout: fn => fn(),
  });
  vm.runInContext(fmtTime + "\n" + telemetry, context);
  const job = { confirmed: 95, drink: { params: {} }, displayTimer: 123 };
  return {
    read() {
      return ["#bm-time", "#bm-clock", "#bm-temp", "#bm-temp-label"].map(s => element(s).textContent);
    },
    at(t, shift = 0) { seconds = t; wallShift = shift; },
    tick: () => job.drawTelemetry(),
    update: (status, disconnected) => context.updateRealOverlay(job, status, disconnected),
    stopped, done,
  };
}

const brewing = {
  state: "brewing", action: "brew_cold_brew", at: 108, timeline: { firstWork: 100 },
  temperatureSample: { value: 24, source: "progress", reported_at: 101 },
};

test("cold brew and drip keep counting during long action gaps and NTP corrections", () => {
  for (const action of ["brew_cold_brew", "brew_drip_coffee"]) {
    const r = replay();
    const status = { ...brewing, action };
    r.update(status);
    assert.deepEqual(r.read().slice(0, 3), ["00:08", "工作用时", "24.0°C"]);
    r.at(128);
    r.tick();
    assert.deepEqual(r.read().slice(0, 3), ["00:28", "本机计时 · 工作用时", "—"]);
    for (const [at, expected] of [[130, "00:30"], [161, "01:01"], [463, "06:03"]]) {
      r.at(at, -30);
      r.update(status);
      assert.equal(r.read()[0], expected);
      assert.equal(r.read()[2], "—");
    }
  }
});

test("a newer boiler sample updates independently and old samples cannot refill it", () => {
  const r = replay();
  r.update(brewing);
  r.at(138);
  const boiler = { value: 26, source: "boiler", reported_at: 137 };
  r.update({ ...brewing, temperatureSample: boiler });
  assert.deepEqual(r.read(), ["00:38", "本机计时 · 工作用时", "26.0°C", "锅炉温度"]);
  r.at(140);
  r.update({ ...brewing, temperatureSample: { ...boiler, value: 66 } }, true);
  assert.equal(r.read()[2], "—");
  r.update({ ...brewing, temperatureSample: boiler });
  assert.equal(r.read()[2], "26.0°C");
  r.at(157);
  r.tick();
  assert.equal(r.read()[2], "—");
  r.update({ ...brewing, at: 157, temp: 88, temperatureSample: undefined });
  assert.equal(r.read()[2], "—");
});

test("phase clocks and completion use the corresponding timeline and verified receipt", () => {
  const r = replay();
  r.update(brewing);
  r.at(130);
  r.update({ state: "brewing", action: "steaming", at: 130,
    timeline: { firstWork: 100, actions: { steaming: 129 } } });
  assert.deepEqual(r.read().slice(0, 2), ["00:01", "蒸汽用时"]);
  r.at(140);
  r.update({ state: "cleaning", at: 140, timeline: { firstWork: 100, cleaning: 140 } });
  assert.deepEqual(r.read().slice(0, 2), ["00:00", "清洁用时"]);
  r.at(145);
  r.update({ state: "done", at: 145, status: "completed", timeline: { firstWork: 100 } });
  assert.deepEqual(r.stopped, []);
  assert.deepEqual(r.done, []);
  r.update({ state: "done", at: 145, status: "completed", device_ack_status: "completed", elapsed: 43 });
  r.at(210);
  r.tick();
  assert.deepEqual(r.read().slice(0, 3), ["00:43", "工作用时", "—"]);
  assert.deepEqual(r.stopped, [123]);
  assert.deepEqual(r.done, [{ duration: 43, localTime: null, at: 145000 }]);
});

test("aborted stops the local counter and leaves no temperature", () => {
  const r = replay();
  r.update(brewing);
  r.at(132);
  r.update({ state: "aborted", at: 131, timeline: { firstWork: 100 } });
  r.at(200);
  r.tick();
  assert.deepEqual(r.read().slice(0, 3), ["00:31", "工作用时", "—"]);
  assert.deepEqual(r.stopped, [123]);
  assert.deepEqual(r.done, []);
});

test("dual completion uses dated local fallback with separate work and confirmation labels", () => {
  const completed = { state: "done", status: "completed", device_ack_status: "completed",
    at: 300, timeline: { confirmed: 100, firstWork: 104 } };
  for (const [changes, shown, label, localTime] of [
    [{}, "03:16", "本机计时 · 首次工作至完成", { seconds: 196, basis: "first_work" }],
    [{ elapsed: -1, timeline: { confirmed: 100 } }, "03:20", "本机计时 · 确认至完成",
      { seconds: 200, basis: "confirmation" }],
    [{ timeline: { confirmed: 304, firstWork: 301 } }, "—", "工作用时", null],
    [{ at: undefined }, "—", "工作用时", null],
    [{ elapsed: 0 }, "00:00", "工作用时", null],
  ]) {
    const r = replay();
    r.at(303);
    r.update({ ...completed, ...changes });
    assert.deepEqual(r.read().slice(0, 2), [shown, label]);
    assert.deepEqual(r.done, [{ duration: changes.elapsed === 0 ? 0 : null, localTime,
      ...(Object.hasOwn(changes, "at") ? {} : { at: 300000 }) }]);
  }
});

test("completed, historical, and simulated cards display elapsed time without writing", () => {
  const elements = new Map(), writes = [];
  const element = selector => {
    if (!elements.has(selector)) {
      elements.set(selector, {
        classList: { add() {}, contains: () => false }, setAttribute() {},
        dataset: { index: "0" }, addEventListener: (_event, fn) => { element.reopen = fn; },
      });
    }
    return elements.get(selector);
  };
  const i18n = fs.readFileSync(path.join(__dirname, "..", "js", "i18n.js"), "utf8");
  const forEnglish = text => text.replace(/<td>([^<]*)<\/td>/g, (cell, label) => {
    const translation = i18n.split(`"${label}": "`)[1]?.split('"')[0];
    return translation ? `<td>${translation}</td>` : cell;
  });
  const drink = { key: "drip", name: "Drip Coffee", params: {} };
  const saved = { drink: "drip", name: "Drip Coffee", at: 100, elapsed: null, recipe: {},
    localElapsed: { seconds: 199.816, basis: "first_work" } };
  const context = vm.createContext({
    $: element, $$: () => [element(".recent-chip")], filterBrewKind: () => "drip", filterSpecRows: () => [],
    beanOf: () => ({ id: "test" }), beanNameForLanguage: () => "Example", escapeHTML: s => s, DRINKS: [drink],
    I18N: { text() {} }, window: { I18N: { refresh() {
      element("#done-spec").innerHTML = forEnglish(element("#done-spec").innerHTML);
    } } },
    PersonalLibrary: { save: async value => writes.push(value), all: () => ({ saved }) },
  });
  for (const [begin, end] of [
    ["function brewBean", "function fmtTime"],
    ["function completedLocalTimeLabel", "function updateRealOverlay"],
    ["let completedDrink;", '$("#btn-done-close")'],
    ["function renderRecent", "/* ============ 豆仓"],
  ]) vm.runInContext(app.slice(app.indexOf(begin), app.indexOf(end, app.indexOf(begin) + 1)), context);

  const card = () => element("#done-spec").innerHTML;
  context.showDone(drink, null, { localTime: { seconds: 199.816, basis: "first_work", ignored: "private" } });
  assert.match(card(), /Local timer · First activity to completion<\/td><td>199\.8 s/);
  context.renderRecent();
  element.reopen();
  assert.match(card(), /Local timer · First activity to completion<\/td><td>199\.8 s/);

  context.showDone(drink, 7.2);
  assert.match(card(), /TIME<\/td><td>7\.2 s/);
  context.showDone(drink, null);
  assert.match(card(), /TIME<\/td><td>—/);
  context.showDone(drink, null, { localTime: { seconds: 42, basis: "other" } });
  assert.match(card(), /TIME<\/td><td>—/);
  context.showDone(drink, null, { localTime: { seconds: 42, basis: "confirmation" } });
  assert.match(card(), /Local timer · Confirmation to completion<\/td><td>42\.0 s/);
  assert.deepEqual(writes, []);
});
