/* CoffeeBuddy Lab · 贴纸册。只有保存才会写入当前饮品的个人库。 */
(() => {
  const dialog = $("#card-custom-overlay");
  const card = $("#custom-preview-card");
  const art = $("#book-art");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const kinds = Object.keys(CARD_LAYOUT);
  const layers = {};
  const undo = [], redo = [];
  const pageSize = 5;
  const flavors = createFlavorFilter($("#card-filter"), () => {
    cancelGesture();
    showPage(0);
  });
  let drink, assets, draft, page, saving = false;
  let hover = null, pickup = null, grab = null;
  let activeKind = "cup";

  // 根据原图的透明边界，在同一条斜线上裁切正面并镜像出纸背。
  function createSticker(parent, id, width, height, x = 0, y = 0) {
    parent.insertAdjacentHTML("beforeend", `
      <defs>
        <image id="${id}" x="${x}" y="${y}" width="${width}" height="${height}"/>
        <mask id="${id}-mask" maskUnits="userSpaceOnUse" mask-type="alpha" x="0" y="0" width="768" height="1024">
          <use href="#${id}"/>
        </mask>
        <clipPath id="${id}-cut"><path/></clipPath>
        <linearGradient id="${id}-fold" gradientUnits="userSpaceOnUse">
          <stop stop-color="#ac9582"/><stop offset=".24" stop-color="#e2d3bf"/>
          <stop offset=".62" stop-color="#fff9ec"/><stop offset="1" stop-color="#eee4d4"/>
        </linearGradient>
      </defs>
      <g class="imprint">
        <rect width="768" height="1024" fill="#e6e2d8" mask="url(#${id}-mask)"/>
        <use href="#${id}" filter="url(#book-outline)" opacity=".44"/>
      </g>
      <g class="sticker"><g clip-path="url(#${id}-cut)">
        <use href="#${id}"/>
        <g class="flap"><rect width="768" height="1024" fill="url(#${id}-fold)" mask="url(#${id}-mask)"/></g>
      </g></g>`);
    return {
      parent, lift: 0, frame: 0,
      image: parent.querySelector("image"), clip: parent.querySelector("path"),
      gradient: parent.querySelector("linearGradient"), flap: parent.querySelector(".flap"),
      imprint: parent.querySelector(".imprint"), front: parent.querySelector(".sticker"),
    };
  }

  function paint(layer, amount) {
    layer.lift = amount;
    const d = reduced.matches ? 0 : amount;
    const edge = layer.edge + 7 - d * layer.curl;
    layer.clip.setAttribute("d", `M0 0 H${edge} L0 ${edge} Z`);
    layer.flap.style.display = d ? "" : "none";
    if (d) {
      layer.flap.setAttribute("transform", `matrix(0 -1 -1 0 ${edge} ${edge})`);
      for (const axis of ["x", "y"]) {
        layer.gradient.setAttribute(axis + "1", edge / 2);
        layer.gradient.setAttribute(axis + "2", edge / 2 + layer.curl / 2);
      }
    }
    if (!layer.kind) return;
    const [cx, cy] = layer.item.center || [384, 408];
    const turn = layer.kind === "cup" ? 1.3 : -1.5;
    layer.imprint.style.opacity = Math.min(1, amount * .72);
    layer.front.setAttribute("transform", `translate(${d * 2} ${-d * 7}) rotate(${turn * d} ${cx} ${cy})`);
    layer.front.style.filter = d ? `drop-shadow(0 ${d * 8}px ${d * 6}px #38231038)` : "";
  }

  function lift(layer, to) {
    cancelAnimationFrame(layer.frame);
    const start = performance.now(), from = layer.lift;
    const duration = to || !layer.kind ? 185 : 280;
    function tick(now) {
      const t = reduced.matches ? 1 : Math.min(1, Math.max(0, now - start) / duration);
      const progress = to ? 1 - (1 - t) ** 3 : t * t * (3 - 2 * t);
      paint(layer, from + (to - from) * progress);
      if (t < 1) layer.frame = requestAnimationFrame(tick);
    }
    tick(start);
  }

  function position(kind, offset) {
    const [x, y] = cardPosition(kind, offset, layers[kind].item);
    draft.positions[kind] = [x, y];
    layers[kind].parent.setAttribute("transform", `translate(${x} ${y})`);
  }

  function setStickerImage(image, item) {
    applyCardArtSource(image, item, (src) => {
      if (src) image.setAttribute("href", src);
      else image.removeAttribute("href");
    });
  }

  function renderLayer(kind) {
    const layer = layers[kind];
    const item = assets[kind].find((asset) => asset.id === draft[kind]);
    cancelAnimationFrame(layer.frame);
    layer.parent.style.display = item ? "" : "none";
    if (!item) return;
    layer.item = item;
    if (item.box && !item.mask) prepareHitMask(item).catch(() => {});
    layer.edge = item.edge || 898;
    layer.curl = { cup: 76, decoration: 38, flavor: 32 }[kind];
    setStickerImage(layer.image, item);
    position(kind, draft.positions[kind]);
    paint(layer, 0);
  }

  function setCardLayout() {
    const { left, right, top, bottom } = cardBlock(drink);
    const box = {
      x: 768 * left / 100, y: 1024 * top / 100,
      width: 768 * (100 - left - right) / 100, height: 1024 * (100 - top - bottom) / 100,
    };
    for (const element of [$("#book-paper rect"), $("#custom-preview-paper")]) {
      for (const [name, value] of Object.entries(box)) element.setAttribute(name, value);
    }
    const shift = ((drink.layer.labelBottom ?? 9.5) - 9.5) * 10.24;
    $("#book-caption").setAttribute("transform", `translate(0 ${-shift})`);
    const family = cardFamily(drink);
    $("#book-series").textContent = drinkTemplateOf(family).name.toUpperCase();
    I18N.text($("#book-decoration-name"), family === "espresso" ? "咖啡豆" : "装饰");
  }

  function renderPaper() {
    const paper = assets.paper.find((item) => item.id === draft.paper);
    $("#custom-preview-paper").setAttribute("href", paper.src);
    $("#book-caption").setAttribute("fill", paper.label);
  }

  function renderBookCaption() {
    const name = $("#custom-preview-name");
    const subtitle = document.createElementNS(card.namespaceURI, "tspan");
    subtitle.textContent = I18N.current === "zh" ? drink.cn : drink.key.startsWith("custom-") ? "Custom" : "";
    subtitle.setAttribute("font-size", "24");
    subtitle.setAttribute("letter-spacing", "8");
    subtitle.setAttribute("dx", "20");
    name.textContent = drink.name;
    if (subtitle.textContent) name.append(subtitle);
    name.setAttribute("font-size", "62");
    const width = name.getComputedTextLength();
    if (width > 610) name.setAttribute("font-size", Math.floor(62 * 550 / width));
    const p = drink.params;
    renderCardVolume($("#custom-preview-spec"), p);
  }

  function fillRow(kind, row, items = assets[kind]) {
    row.replaceChildren();
    items.forEach((item, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.kind = kind;
      button.dataset.asset = item.id;
      I18N.attribute(button, "aria-label", item.name);
      if (kind === "paper") {
        button.style.setProperty("--paper", `url("${new URL(item.src, document.baseURI).href}")`);
      } else {
        const [x, y, w, h] = item.box || [0, 0, 256, 256];
        // 为细高杯、宽杯碟和分散装饰留出倾斜与撕起的空间。
        const [minWidth, minHeight] = { cup: [478, 478], decoration: [750, 275], flavor: [305, 305] }[kind];
        const width = Math.max(minWidth, w * 1.15);
        const height = Math.max(minHeight, h * 1.22);
        const tile = document.createElementNS(card.namespaceURI, "svg");
        tile.setAttribute("viewBox", `${x + (w - width) / 2} ${y + (h - height) / 2} ${width} ${height}`);
        tile.setAttribute("aria-hidden", "true");
        button.style.setProperty("--tilt", [-6, 4, -3, 6, -4][i % 5] + "deg");
        button.append(tile);
        const size = kind === "flavor" ? [256, 256] : [768, 1024];
        const sticker = createSticker(tile, "book-" + item.id, ...size);
        setStickerImage(sticker.image, item);
        sticker.edge = item.edge || 512;
        sticker.curl = { cup: 83, decoration: 42, flavor: 124 }[kind];
        paint(sticker, 0);
        button.onpointerenter = (e) => {
          if (!grab && e.pointerType === "mouse") lift(sticker, 1);
        };
        button.onpointerleave = () => lift(sticker, 0);
        button.onpointerdown = (e) => startGrab(e, button, sticker, item);
      }
      button.onclick = (e) => {
        if (!e.detail || !button.wasDragged) choose(button);
      };
      row.append(button);
    });
  }

  function showPage(index) {
    const count = Math.ceil(flavors.items.length / pageSize);
    page = (index + count) % count;
    fillRow("flavor", $("#flavors"), flavors.items.slice(page * pageSize, (page + 1) * pageSize));
    $("#prev").disabled = $("#next").disabled = count === 1;
    $("#num").textContent = `${page + 1} / ${count}`;
    refresh();
  }

  function turnPage(step) {
    if (grab) return;
    showPage(page + step);
    if (!reduced.matches) {
      $("#flavors").animate([{ opacity: .2, transform: `translateX(${step * 10}px)` },
        { opacity: 1, transform: "none" }], { duration: 220, easing: "ease-out" });
    }
  }

  function refresh() {
    for (const button of dialog.querySelectorAll("[data-asset]")) {
      button.setAttribute("aria-pressed", String(draft[button.dataset.kind] === button.dataset.asset));
    }
    $("#undo").disabled = !undo.length;
    $("#redo").disabled = !redo.length;
  }

  function restore(selection) {
    draft = resolveCardSelection(drink, selection, assets).selection;
    for (const kind of kinds) renderLayer(kind);
    renderPaper();
    const index = flavors.reveal(assets.flavor.find(item => item.id === draft.flavor));
    showPage(Math.floor(Math.max(0, index) / pageSize));
  }

  function snapshot() {
    return { ...draft, positions: { ...draft.positions } };
  }

  function commit(before) {
    if (JSON.stringify(before) !== JSON.stringify(draft)) {
      undo.push(before);
      redo.length = 0;
    }
    refresh();
  }

  function historyStep(from, to) {
    cancelGesture();
    if (!from.length) return;
    to.push(snapshot());
    restore(from.pop());
  }

  function choose(button, point) {
    if (saving) return;
    place(true);
    setHover(null);
    const before = snapshot();
    const { kind, asset } = button.dataset;
    const remove = kind === "flavor" && draft.flavor === asset && !point;
    draft[kind] = remove ? null : asset;
    if (kind === "paper") {
      renderPaper();
      if (!reduced.matches) $("#custom-preview-paper").animate([{ opacity: .5 }, { opacity: 1 }], 270);
    } else {
      activeKind = remove ? "cup" : kind;
      renderLayer(kind);
      if (!remove) {
        if (point) position(kind, dropOffset(kind, point, layers[kind].item));
        paint(layers[kind], 1.25);
        lift(layers[kind], 0);
      }
    }
    I18N.text(dialog.querySelector("[role=status]"), remove ? "已移除{item}" : "已贴好{item}", {
      item: button.getAttribute("aria-label"),
    });
    commit(before);
  }

  // 卡内与册页都使用同一套原图坐标，限制只作用于落点。
  function point(event) {
    const rect = card.getBoundingClientRect();
    return [(event.clientX - rect.left) * 768 / rect.width, (event.clientY - rect.top) * 1024 / rect.height];
  }

  function dropOffset(kind, [x, y], item) {
    const [cx, cy] = item.center || [384, 408];
    return cardPosition(kind, [x - cx, y - cy], item);
  }

  function inside([x, y]) {
    return x >= 0 && x <= 768 && y >= 0 && y <= 1024;
  }

  // 只在首次选中时采样透明度。拖动时直接读内存，装饰之间的空隙仍可选中下方的杯子。
  async function prepareHitMask(item) {
    const image = new Image();
    image.src = await cardArtSource(item);
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 192;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0, 192, 256);
    item.mask = ctx.getImageData(0, 0, 192, 256).data;
  }

  function touches(item, x, y, radius) {
    const [left, top, width, height] = item.box;
    if (x < left - radius || x > left + width + radius ||
        y < top - radius || y > top + height + radius) return false;
    if (!item.mask) return false;
    const col = Math.floor(x / 4), row = Math.floor(y / 4), pad = Math.ceil(radius / 4);
    for (let j = Math.max(0, row - pad); j <= Math.min(255, row + pad); j++) {
      for (let i = Math.max(0, col - pad); i <= Math.min(191, col + pad); i++) {
        if (item.mask[(j * 192 + i) * 4 + 3] > 64) return true;
      }
    }
    return false;
  }

  function hit([x, y]) {
    const { flavor } = draft.positions;
    if (draft.flavor && Math.hypot(x - flavor[0] - 384, y - flavor[1] - 408) < 76) return "flavor";
    // 先命中可见像素，再给细吸管、小冰块等留一点点击余量。
    for (const radius of [0, 16]) {
      for (const kind of ["decoration", "cup"]) {
        const [dx, dy] = draft.positions[kind];
        if (touches(layers[kind].item, x - dx, y - dy, radius)) return kind;
      }
    }
    return null;
  }

  function setHover(kind) {
    if (kind === hover) return;
    if (hover) lift(layers[hover], 0);
    hover = kind;
    if (kind) lift(layers[kind], .8);
    card.style.cursor = kind ? "grab" : "default";
  }

  function pick(kind, start) {
    setHover(null);
    activeKind = kind;
    pickup = { kind, start, before: snapshot() };
    art.append(layers[kind].parent);
    lift(layers[kind], 1.35);
    card.style.cursor = "grabbing";
  }

  function follow(event) {
    const { kind, start, before } = pickup;
    const [x, y] = point(event);
    const [ox, oy] = before.positions[kind];
    position(kind, start ? [ox + x - start[0], oy + y - start[1]] : dropOffset(kind, [x, y], layers[kind].item));
  }

  function place(cancel = false) {
    if (!pickup) return;
    const { kind, before } = pickup;
    pickup = null;
    if (cancel) position(kind, before.positions[kind]);
    else commit(before);
    lift(layers[kind], 0);
    art.append(...kinds.map((key) => layers[key].parent));
    card.style.cursor = "default";
  }

  card.onpointerdown = (event) => {
    if (event.button || !event.isPrimary || grab || saving) return;
    if (pickup) {
      follow(event);
      place();
      return;
    }
    const start = point(event), kind = hit(start);
    if (!kind) return;
    pick(kind, start);
    pickup.press = [event.clientX, event.clientY];
    card.setPointerCapture(event.pointerId);
  };
  card.onpointermove = (event) => {
    if (!event.isPrimary || grab || saving) return;
    if (!pickup) {
      if (event.pointerType === "mouse") setHover(hit(point(event)));
      return;
    }
    if (pickup.press) {
      const [x, y] = pickup.press;
      if (!pickup.moved && Math.hypot(event.clientX - x, event.clientY - y) < 5) return;
      pickup.moved = true;
    }
    follow(event);
  };
  card.onpointerup = () => {
    if (pickup?.moved) place();
    else if (pickup) pickup.press = null;
  };
  card.onpointercancel = () => place(true);
  card.onpointerleave = () => setHover(null);

  function startGrab(event, button, sticker, item) {
    if (event.button || !event.isPrimary || grab || saving) return;
    place(true);
    setHover(null);
    button.wasDragged = false;
    grab = { button, sticker, item, x: event.clientX, y: event.clientY, id: event.pointerId };
    button.setPointerCapture(event.pointerId);
  }

  dialog.addEventListener("pointermove", (event) => {
    if (!grab || event.pointerId !== grab.id) return;
    const { button, sticker, item } = grab;
    const kind = button.dataset.kind;
    if (!grab.fly) {
      if (Math.hypot(event.clientX - grab.x, event.clientY - grab.y) < 6) return;
      button.wasDragged = true;
      button.classList.add("lifting");
      lift(sticker, 0);
      const fly = document.createElementNS(card.namespaceURI, "svg");
      fly.id = "book-fly";
      fly.setAttribute("viewBox", sticker.parent.getAttribute("viewBox"));
      fly.setAttribute("aria-hidden", "true");
      fly.innerHTML = `<use href="#${sticker.image.id}"/>`;
      dialog.append(fly);
      grab.fly = fly;
    }
    const at = point(event), target = inside(at);
    card.classList.toggle("target", target);
    layers[kind].parent.style.opacity = target ? ".12" : "";
    const { fly } = grab;
    let x = event.clientX, y = event.clientY, size = button.offsetWidth;
    if (target) {
      const rect = card.getBoundingClientRect();
      const [cx, cy] = item.center || [384, 408];
      const [dx, dy] = dropOffset(kind, at, item);
      size = fly.viewBox.baseVal.width * rect.width / 768 * (kind === "flavor" ? 136 / 256 : 1);
      x = rect.left + (cx + dx) * rect.width / 768;
      y = rect.top + (cy + dy) * rect.height / 1024;
    }
    Object.assign(fly.style, {
      width: size + "px", height: size + "px", left: x - size / 2 + "px", top: y - size / 2 + "px",
      transform: target ? "rotate(-1deg)" : "rotate(-5deg)",
    });
  });

  function endGrab(event) {
    if (!grab || (event && grab.id !== event.pointerId)) return;
    const { button, fly } = grab;
    grab = null;
    card.classList.remove("target");
    fly?.remove();
    button.classList.remove("lifting");
    layers[button.dataset.kind].parent.style.opacity = "";
    if (event?.type !== "pointerup") button.wasDragged = true;
    else if (fly && inside(point(event))) choose(button, point(event));
  }

  function cancelGesture() {
    endGrab();
    place(true);
    setHover(null);
  }

  dialog.addEventListener("pointerup", endGrab);
  dialog.addEventListener("pointercancel", endGrab);
  dialog.addEventListener("keydown", (event) => {
    if (saving) { event.preventDefault(); return; }
    if (event.key === "Escape" && (pickup || grab)) {
      event.preventDefault();
      cancelGesture();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      $(event.shiftKey ? "#redo" : "#undo").click();
      return;
    }
    if (event.target !== card) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (pickup) place();
      else pick(draft[activeKind] ? activeKind : "cup", null);
      return;
    }
    const steps = { ArrowUp: [0, -6], ArrowDown: [0, 6], ArrowLeft: [-6, 0], ArrowRight: [6, 0] };
    if (steps[event.key]) {
      event.preventDefault();
      if (!pickup) pick(draft[activeKind] ? activeKind : "cup", null);
      const { kind } = pickup;
      const [dx, dy] = steps[event.key], [x, y] = draft.positions[kind];
      position(kind, [x + dx, y + dy]);
    }
  });

  // 将当前草稿展平，导出时不带折角、阴影、定位线或外部资源引用。
  async function exportCard() {
    place();
    const name = drink.name;
    const appearance = resolveCardSelection(drink, draft, assets);
    const svg = document.createElementNS(card.namespaceURI, "svg");
    svg.setAttribute("width", "768");
    svg.setAttribute("height", "1024");
    svg.append($("#book-paper").cloneNode(true), $("#custom-preview-paper").cloneNode(true), $("#book-caption").cloneNode(true));
    svg.style.background = "white";
    svg.style.fontFamily = getComputedStyle(card).fontFamily;
    const stickers = kinds.filter((kind) => appearance[kind]).map(async (kind) => {
      const image = layers[kind].image.cloneNode();
      const [x, y] = draft.positions[kind];
      image.setAttribute("transform", `translate(${x} ${y})`);
      svg.append(image);
      image.setAttribute("href", await cardArtSource(appearance[kind]));
    });
    await Promise.all(stickers);
    await Promise.all([...svg.querySelectorAll("image")].map(async (image) => {
      const src = image.getAttribute("href");
      if (src.startsWith("data:")) return;
      const response = await fetch(src);
      if (!response.ok) throw new Error("Sticker unavailable");
      const reader = new FileReader();
      const data = new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
      });
      reader.readAsDataURL(await response.blob());
      image.setAttribute("href", await data);
    }));
    const rendered = new Image();
    rendered.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await rendered.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 1024;
    canvas.getContext("2d").drawImage(rendered, 0, 0);
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = "CoffeeBuddy-" + name + ".png";
    link.click();
  }

  function open() {
    if (!supportsCardCustomization(currentDrink) || dialog.open) return;
    drink = currentDrink;
    assets = cardAssetsFor(drink);
    activeKind = "cup";
    undo.length = redo.length = 0;
    dialog.querySelector(".book-error").textContent = "";
    dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector(".book-shelf").scrollTop = 0;
    if (!layers.cup) {
      for (const kind of kinds) {
        const parent = document.createElementNS(card.namespaceURI, "g");
        art.append(parent);
        const size = kind === "flavor" ? [136, 136, 316, 340] : [768, 1024];
        layers[kind] = createSticker(parent, "custom-preview-" + kind, ...size);
        layers[kind].kind = kind;
      }
      fillRow("paper", $("#papers"));
    }
    setCardLayout();
    fillRow("cup", $("#cups"));
    fillRow("decoration", $("#decorations"));
    flavors.reset();
    restore(resolveCardAppearance(drink).selection);
    renderBookCaption();
    window.addEventListener("blur", cancelGesture);
  }

  async function save() {
    if (saving || !dialog.open) return;
    place();
    endGrab();
    const selection = snapshot();
    saving = true;
    dialog.setAttribute("aria-busy", "true");
    $("#card-custom-save").disabled = true;
    try {
      await PersonalLibrary.save("cardAppearances", drink.key, selection);
    } catch {
      I18N.text(dialog.querySelector(".book-error"), "个人库写入失败，请重试。");
      return;
    } finally {
      saving = false;
      dialog.removeAttribute("aria-busy");
      $("#card-custom-save").disabled = false;
    }
    drink.appearance = selection;
    dialog.close();
    closeSpread(true);
    renderThumbs();
    // 调用饮品页的标签和磁贴渲染，保留当前饮品及选豆。
    renderCaption();
    applyFrontLayers();
    showToast("卡面已保存到当前饮品");
  }

  $("#btn-customize-card").addEventListener("click", open);
  $("#card-custom-close").onclick = () => dialog.close();
  dialog.oncancel = (event) => { if (saving) event.preventDefault(); };
  dialog.onclose = () => {
    cancelGesture();
    window.removeEventListener("blur", cancelGesture);
  };
  $("#card-custom-save").onclick = save;
  $("#book-export").onclick = () => exportCard().catch(() => {
    I18N.text(dialog.querySelector(".book-error"), "卡面导出失败，请重试。");
  });
  $("#prev").onclick = () => turnPage(-1);
  $("#next").onclick = () => turnPage(1);
  $("#undo").onclick = () => historyStep(undo, redo);
  $("#redo").onclick = () => historyStep(redo, undo);
  $("#reset").onclick = () => {
    cancelGesture();
    const before = snapshot();
    restore();
    commit(before);
  };
})();
