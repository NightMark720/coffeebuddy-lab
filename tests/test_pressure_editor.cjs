const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const read = name => fs.readFileSync(path.join(__dirname, "..", "js", name + ".js"), "utf8");
const plain = value => JSON.parse(JSON.stringify(value));

function eventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, listener) { listeners.set(type, [...(listeners.get(type) ?? []), listener]); },
    emit(type, event = {}) { for (const listener of listeners.get(type) || []) listener(event); },
  };
}

function editor(pressures = [4, 7, 4], scale = 0.8) {
  const elements = new Map();
  function element(selector) {
    if (!elements.has(selector)) {
      const classes = new Set();
      elements.set(selector, {
        ...eventTarget(), style: {}, dataset: {}, attributes: {}, writes: 0, renders: 0,
        classList: { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name) },
        set innerHTML(html) { this.renders++; this.html = html; },
        get innerHTML() { return this.html; },
        setAttribute(name, value) { this.writes++; this.attributes[name] = String(value); },
        toggleAttribute(name, on) { this.attributes[name] = on; },
        querySelector: child => element(`${selector} ${child}`),
        closest: () => null,
      });
    }
    return elements.get(selector);
  }
  const svg = element("#editor-svg");
  const drinksNav = element('.nav-btn[data-view="drinks"]');
  drinksNav.dataset.view = "drinks";
  const window = eventTarget();
  const document = {
    ...eventTarget(), querySelector: element,
    querySelectorAll: selector => selector === ".nav-btn" ? [drinksNav] : [],
  };
  let captured;
  Object.assign(svg, {
    getScreenCTM: () => ({ a: scale, b: 0, c: 0, d: scale, e: 43, f: 26, inverse: () => ({ b: 0, d: 1 / scale }) }),
    setPointerCapture: id => { captured = id; },
    hasPointerCapture: id => captured === id,
    releasePointerCapture: id => { if (captured === id) captured = undefined; },
  });
  const context = vm.createContext({
    ...window, document, BeanPack: { bind() {} }, I18N: { text() {}, t: value => value },
    PersonalLibrary: { all: () => ({}) },
  });
  const run = code => vm.runInContext(code, context);
  for (const name of ["data", "filter-brew", "bean-assets", "card-custom"]) run(read(name));
  run(read("app").replace("void initializeLab();", ""));
  run(`
    renderSliders = updateRotaryDisplay = () => {};
    const preset = drinkTemplateOf("lungo");
    const fixture = { ...preset, params: { ...preset.params, stages: ${JSON.stringify(pressures)}.map((p, i) => ({
      p, vol: 20 + i * 5, rest: i === 0 ? 5 : 0, temp: 92 - i
    })) } };
    loadIntoLab(fixture, false);
    renderLab();
  `);

  function point(index, xOffset = 0, yOffset = 0) {
    return {
      clientX: 43 + scale * run(`edX(${index})`) + xOffset,
      clientY: 26 + scale * run(`edY(lab.nodes[${index}].p)`) + yOffset,
    };
  }
  function pointer(type, position, fields = {}) {
    const event = { target: svg, pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, buttons: 1, ...position, ...fields };
    if (type === "lostpointercapture") svg.releasePointerCapture(event.pointerId);
    svg.emit(type, event);
    if (type === "pointerup") {
      svg.releasePointerCapture(event.pointerId);
      svg.emit("lostpointercapture", event);
    }
  }
  function tap(index, detail) {
    const position = point(index);
    pointer("pointerdown", position);
    pointer("pointerup", position);
    svg.emit("click", { detail });
    if (detail === 2) svg.emit("dblclick");
  }
  const pressure = () => plain(run("lab.nodes.map(node => node.p)"));
  return { svg, element, run, point, pointer, tap, pressure, capture: () => captured, window, document, drinksNav };
}

test("captured pressure drag uses the press offset, tracks changing integer bars, and commits the final sample", () => {
  const { svg, element, run, point, pointer, pressure, capture } = editor();
  const row = element("#node-vols");
  const readout = element("#lab-readout");
  const group = element('#editor-svg .ed-node[data-i="1"]');
  const original = plain(run("recipeParamsFromLab()"));
  const start = point(1, 12, 5);
  const at = (dy, x = start.clientX) => ({ clientX: x, clientY: start.clientY + dy });

  pointer("pointerdown", start);
  assert.equal(capture(), 1);
  assert.equal(run("selectedNode"), 1);
  assert.ok(group.classList.contains("selected"));
  assert.deepEqual(pressure(), [4, 7, 4]);
  const renderCounts = [svg.renders, row.renders, readout.renders];
  pointer("pointermove", at(-2));
  assert.deepEqual(pressure(), [4, 7, 4]);
  assert.deepEqual(group.querySelector("circle").attributes, { fill: "#111" });

  pointer("pointermove", at(-20));
  assert.deepEqual(pressure(), [4, 8, 4]);
  assert.equal(group.querySelector("[data-pressure]").textContent, 8);
  assert.equal(element('#node-vols [data-select="1"]').textContent, "P2 · 8 bar");
  const line = element("#editor-svg [data-editor-path]");
  const area = element("#editor-svg [data-editor-area]");
  const writes = [line.writes, area.writes];
  pointer("pointermove", at(-21));
  assert.deepEqual([line.writes, area.writes], writes);

  pointer("pointermove", at(-85, 1500));
  assert.equal(capture(), 1);
  assert.deepEqual(pressure(), [4, 12, 4]);
  pointer("pointermove", at(-40));
  assert.deepEqual(pressure(), [4, 9, 4]);
  pointer("pointerup", at(-54, 1500));
  assert.equal(capture(), undefined);
  assert.deepEqual(pressure(), [4, 10, 4]);
  pointer("pointermove", at(85));
  assert.deepEqual(pressure(), [4, 10, 4]);
  assert.deepEqual([svg.renders, row.renders, readout.renders], renderCounts);
  original.stages[1].p = 10;
  assert.deepEqual(plain(run("recipeParamsFromLab()")), original);
  assert.equal(run("customRecipeFromParams(recipeParamsFromLab()).steps[1].params.stages[1].pressure"), 10);
});

test("touch uses its larger hit area and tolerance, limits neighboring hits, and ignores a second pointer", () => {
  const wide = editor([4, 4, 4], 0.36);
  const touch = { pointerType: "touch", pointerId: 2 };
  const start = wide.point(1, 20);
  wide.pointer("pointerdown", start);
  assert.equal(wide.capture(), undefined);
  wide.pointer("pointerdown", start, { button: 2 });
  assert.equal(wide.capture(), undefined);
  wide.pointer("pointerdown", start, touch);
  assert.equal(wide.capture(), 2);
  wide.pointer("pointermove", { ...start, clientY: start.clientY - 4.5 }, touch);
  assert.deepEqual(wide.pressure(), [4, 4, 4]);

  const secondary = { pointerType: "touch", pointerId: 3, isPrimary: false };
  for (const event of ["pointerdown", "pointermove", "pointerup", "pointercancel"]) {
    wide.pointer(event, wide.point(2, 0, -6), secondary);
  }
  assert.equal(wide.capture(), 2);
  wide.pointer("pointerup", { ...start, clientY: start.clientY - 6 }, touch);
  assert.deepEqual(wide.pressure(), [4, 5, 4]);

  const narrow = editor([4, 4, 4, 4, 4, 4], 0.25);
  const mouseStart = narrow.point(1);
  const mouseJitter = { ...mouseStart, clientY: mouseStart.clientY - 2.9 };
  narrow.pointer("pointerdown", mouseStart);
  narrow.pointer("pointermove", mouseJitter);
  narrow.pointer("pointerup", mouseJitter);
  assert.deepEqual(narrow.pressure(), [4, 4, 4, 4, 4, 4]);
  const nearSecond = narrow.point(0, 18);
  narrow.pointer("pointerdown", nearSecond, touch);
  narrow.pointer("pointerup", { ...nearSecond, clientY: nearSecond.clientY - 8 }, touch);
  assert.deepEqual(narrow.pressure(), [4, 5, 4, 4, 4, 4]);
  const first = narrow.point(0);
  narrow.pointer("pointerdown", first, touch);
  narrow.pointer("pointerup", { ...first, clientY: first.clientY + 50 }, touch);
  assert.deepEqual(narrow.pressure(), [4, 5, 4, 4, 4, 4]);
  const second = narrow.point(1);
  narrow.pointer("pointerdown", second, touch);
  narrow.pointer("pointerup", { ...second, clientY: second.clientY + 50 }, touch);
  assert.deepEqual(narrow.pressure(), [4, 1, 4, 4, 4, 4]);
});

test("cancellation restores the starting pressure and cannot leave a captured drag behind", () => {
  for (const cause of ["pointercancel", "lostpointercapture", "blur", "pagehide", "hidden", "navigation", "recipe"]) {
    const { svg, element, run, point, pointer, pressure, capture, window, document, drinksNav } = editor();
    const start = point(0);
    pointer("pointerdown", start);
    const changed = { ...start, clientY: start.clientY - 60 };
    pointer("pointermove", changed);
    assert.equal(pressure()[0], 7, cause);
    const stage = run("lab.nodes[0]");
    const group = element('#editor-svg .ed-node[data-i="0"]');
    const initialY = run("edY(4)");
    const renderCount = svg.renders;
    if (cause === "blur" || cause === "pagehide") window.emit(cause);
    else if (cause === "hidden") {
      document.hidden = true;
      document.emit("visibilitychange");
    } else if (cause === "navigation") drinksNav.emit("click");
    else if (cause === "recipe") run('loadIntoLab(drinkTemplateOf("drip"), false); renderLab();');
    else pointer(cause, changed);
    assert.equal(stage.p, 4, cause);
    assert.equal(group.querySelector("circle").attributes.cy, String(initialY), cause);
    assert.equal(group.querySelector("[data-rest]").attributes.y, String(initialY + 26), cause);
    assert.equal(capture(), undefined, cause);
    pointer("pointermove", changed);
    pointer("pointerup", changed);
    assert.equal(stage.p, 4, cause);
    assert.equal(svg.renders, renderCount, cause);
    if (cause === "recipe") {
      assert.deepEqual(pressure(), []);
      assert.equal(svg.attributes.hidden, true);
    }
  }
});

test("a double-click deletes one stage, normalizes the new first stage, and updates the derived liquid weight", () => {
  const { svg, element, run, tap, pressure } = editor([4, 1, 5, 4]);
  tap(0, 1);
  tap(0, 2);
  assert.deepEqual(pressure(), [4, 5, 4]);
  assert.equal(run("selectedNode"), 0);
  assert.match(svg.innerHTML, /class="ed-node selected" data-i="0"/);
  assert.match(element("#node-vols").innerHTML, /P1 · 4 bar/);
  assert.match(element("#lab-readout").innerHTML, /段数 3 \/ 6/);
  assert.equal(run("lab.yield"), 66);
  assert.deepEqual(plain(run("recipeParamsFromLab().stages.map(n => [n.p, n.vol, n.temp])")), [[4, 25, 91], [5, 30, 90], [4, 35, 89]]);

  tap(0, 3);
  tap(0, 4);
  svg.emit("dblclick");
  assert.deepEqual(pressure(), [4, 5, 4]);
  tap(2, 1);
  tap(2, 2);
  assert.equal(run("selectedNode"), 1);
  assert.deepEqual(pressure(), [4, 5]);
  tap(1, 1);
  tap(1, 2);
  assert.deepEqual(pressure(), [4, 5]);
});

test("mixed nodes, drags, cancellations and isolated double-click events cannot delete stages", () => {
  const { svg, point, tap, pointer, pressure } = editor();
  svg.emit("dblclick");
  tap(0, 1);
  tap(1, 2);
  assert.deepEqual(pressure(), [4, 7, 4]);

  for (const invalid of ["drag", "cancel"]) {
    const start = point(1);
    tap(1, 1);
    pointer("pointerdown", start);
    // A horizontal excursion also invalidates the tap even if pressure remains unchanged.
    pointer("pointermove", { ...start, clientX: start.clientX + 6 });
    pointer(invalid === "cancel" ? "pointercancel" : "pointerup", start);
    svg.emit("click", { detail: 2 });
    svg.emit("dblclick");
    assert.deepEqual(pressure(), [4, 7, 4]);
  }
});

test("adding stages keeps the six-stage limit and reset still loads Espresso", () => {
  const { element, run, pressure } = editor([4, 6, 8, 10, 12]);
  element("#btn-add-node").emit("click");
  element("#btn-add-node").emit("click");
  assert.deepEqual(pressure(), [4, 6, 8, 10, 12, 11]);
  element("#btn-reset-curve").emit("click");
  assert.equal(run("lab.source"), "espresso");
  assert.deepEqual(pressure(), [4, 9]);
});
