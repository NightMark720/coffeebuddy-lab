/* 个人豆袋 · 以包装原画的 1200 × 1600 坐标保存贴纸中心点。 */
const BeanPack = (() => {
  // 包装正面可贴区 [左, 上, 右, 下]、豆名 [中心 x, 中心 y, 宽]、底部字标 y。
  const packs = {
    pack_bag_l: { name: "大袋 500 g", weight: "500 G", area: [112, 580, 858, 1340], title: [546, 430, 635], foot: 1380 },
    pack_bag_m: { name: "中袋 250 g", weight: "250 G", area: [122, 644, 850, 1315], title: [564, 536, 660], foot: 1344 },
    pack_bag_s: { name: "小袋 125 g", weight: "125 G", area: [335, 712, 740, 1300], title: [582, 610, 344], foot: 1330 },
    pack_tin: { name: "铁罐 250 g", weight: "250 G", area: [286, 898, 909, 1300], title: [598, 846, 540], foot: 1324, label: true },
    pack_special: { name: "瓶装", area: [271, 855, 797, 1286], title: [534, 795, 434], foot: 1304, label: true },
  };
  const packKey = id => Object.hasOwn(packs, id) ? id : "pack_bag_m";
  function images(id) {
    const base = "assets/packages/" + packKey(id);
    return { packageImage: base + ".webp", openImage: base + "_open.webp" };
  }

  const assets = new Map(Object.values(BEAN_ASSETS).flat().map(item => [item.id, item]));
  const normalize = text => text.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f\s_-]+/g, "");
  const names = { origin: new Map(), process: new Map(), flavor: new Map() };
  for (const item of assets.values()) {
    for (const alias of [item.name, item.slug, I18N.t(item.name, "en"), ...item.aliases]) {
      names[item.kind].set(normalize(alias), item);
    }
  }
  const flavor = text => names.flavor.get(normalize(text));
  function colors([first = "", second = ""], id) {
    const bag = flavor(first)?.color;
    const stamp = flavor(second)?.color || "#C6CF78";
    const ink = hex => {
      const [r, g, b] = hex.slice(1).match(/../g).map(value => parseInt(value, 16));
      return .299 * r + .587 * g + .114 * b < 141 ? "#fff7e6" : "#392113";
    };
    const paper = bag || "#F89838";
    return {
      filter: bag && !packs[packKey(id)].label ? `url(#bag-${bag.slice(1)})` : "none",
      paper, bagInk: ink(paper), stamp, badgeInk: ink(stamp),
    };
  }

  // 中袋原画的橙色纸面约为 RGB(250,156,52)。用红蓝差隔离纸面，
  // 给新色叠加原画的明暗差，保留纸纹和折痕。开、合两张底图共用滤镜。
  function installBagFilters() {
    const filters = [...new Set(BEAN_ASSETS.flavor.map(item => item.color))].map(hex => {
      const rows = hex.slice(1).match(/../g).map(channel =>
        `0.35 0.82 0.18 0 ${(parseInt(channel, 16) - 225) / 255}`);
      return `<filter id="bag-${hex.slice(1)}" color-interpolation-filters="sRGB">
        <feColorMatrix type="matrix" values="${rows.join(" ")} 4.5 0 -4.5 0 -1.76"/>
        <feComposite in2="SourceGraphic" operator="atop"/>
      </filter>`;
    });
    document.body.insertAdjacentHTML("beforeend",
      `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${filters.join("")}</defs></svg>`);
  }

  function flavorNotes(values) {
    return [...new Set(values.map(flavor).filter(Boolean))];
  }

  function matches(bean) {
    const country = names.origin.get(normalize(bean.origin)) ||
      names.origin.get(normalize(bean.origin.split(/[·,，/|]/)[0]));
    const text = normalize(bean.process);
    const method = names.process.get(text) || names.process.get(text.replace(/(处理法?|process|processed)$/, ""));
    return { badges: [country, method].filter(Boolean), notes: flavorNotes(bean.flavors) };
  }

  function locate(sticker, x, y, pack) {
    const [left, top, right, bottom] = pack.area;
    const radius = sticker.size / 2;
    sticker.x = Math.round(Math.max(left + radius, Math.min(right - radius, x)));
    sticker.y = Math.round(Math.max(top + radius, Math.min(bottom - radius, y)));
  }

  // source 关联真实信息，asset 只影响外观。沿用中袋原始坐标，其他包装按正面大小排版。
  function layout(bean, overrides, id) {
    const pack = packs[id];
    const [left, top, right, bottom] = pack.area;
    const width = right - left, height = bottom - top;
    const { badges, notes } = matches(bean);
    function row(items, size, y, gap) {
      return items.map((item, index) => {
        const change = overrides.get(item.id);
        const sticker = { source: item.id, asset: assets.has(change?.asset) ? change.asset : item.id, size };
        locate(sticker, Number.isFinite(change?.x) ? change.x : (left + right) / 2 + (index - (items.length - 1) / 2) * gap,
          Number.isFinite(change?.y) ? change.y : y, pack);
        return sticker;
      });
    }
    if (id === "pack_bag_m") {
      return [...row(badges, 356, notes.length ? 833 : 969, 328),
        ...row(notes.slice(0, 3), 216, badges.length ? 1152 : 960, 226)];
    }
    return [
      ...row(badges, Math.round(Math.min(width * .49, height * .56)), top + height * (notes.length ? .28 : .5), width * .45),
      ...row(notes.slice(0, 3), Math.round(Math.min(width * .31, height * .4)), top + height * (badges.length ? .77 : .5), width * .32),
    ];
  }

  function savedStickers(bean) {
    const list = bean.appearance?.stickers;
    return new Map(Array.isArray(list) ? list.filter(Boolean).map(s => [s.source, { ...s }]) : []);
  }

  function placement({ x, y, size }) {
    return `left:${x / 12}%;top:${y / 16}%;width:${size / 12}%`;
  }

  function label(name, pack) {
    const [x, y, width] = pack.title;
    const units = [...name].reduce((n, c) => n + (c.charCodeAt(0) < 128 ? .61 : 1), 0);
    const font = Math.min(7.6, width / 66, width / (12.6 * Math.max(1, units)));
    return `<span class="pack-name" data-i18n-ignore style="left:${x/12}%;top:${y/16}%;max-width:${width/12}%;font-size:${font}cqw">${escapeHTML(name)}</span>`;
  }

  function art(bean, mode = "closed") {
    const id = packKey(bean.appearance?.package);
    const pack = packs[id];
    const [left, , right] = pack.area;
    const stickers = layout(bean, savedStickers(bean), id);
    const { filter, bagInk, paper } = colors(bean.flavors, id);
    const { packageImage, openImage } = images(id);
    return `<span class="pack-art" data-pack="${id}" aria-hidden="true" style="--bag-filter:${filter};--bag-ink:${bagInk};--paper-color:${paper}">
      ${mode === "overlay" ? "" : `<img class="pack-base" src="${packageImage}" alt="" draggable="false">`}
      ${mode === "picker" ? `<img class="pack-base pack-open" src="${openImage}" alt="" draggable="false">` : ""}
      <span class="pack-face">
        ${label(bean.name, pack)}
        ${stickers.map(s => `<img class="pack-sticker" style="${placement(s)}" src="${assets.get(s.asset).src}" alt="" draggable="false">`).join("")}
        <span class="pack-weight" style="left:${(left+right)/24}%;top:${pack.foot/16}%;width:${(right-left)*.07}%;font-size:${(right-left)/297}cqw">COFFEEBUDDY LAB${pack.weight ? "　/　" + pack.weight : ""}</span>
      </span>
    </span>`;
  }

  function bind() {
    installBagFilters();
    const dialog = $("#personal-bean-dialog");
    const form = $("#personal-bean-form");
    const preview = $("#pack-preview");
    const choices = $("#pack-choices");
    const inputs = form.elements;
    const save = $("#pack-save");
    const error = $("#personal-bean-error");
    const pageSize = 10;
    const filter = $("#pack-filter");
    const flavors = createFlavorFilter(filter, () => palette("flavor", 0));
    let editing, changes, stickers, selected, drag, page, category, packId;
    const styles = $("#pack-styles");
    styles.innerHTML = Object.entries(packs).map(([id, pack]) =>
      `<button type="button" data-pack="${id}" title="${pack.name}" aria-label="${pack.name}">
         <img src="${images(id).packageImage}" alt="" loading="lazy" draggable="false"></button>`).join("");
    const details = () => ({
      name: inputs.name.value.trim(), origin: inputs.origin.value.trim(),
      process: inputs.process.value.trim(), roast: inputs.roast.value.trim(),
      altitude: inputs.altitude.value.trim(), variety: inputs.variety.value.trim(),
      flavors: inputs.flavors.value.split(/[,，、]/).map(f => f.trim()).filter(Boolean),
    });
    const active = () => stickers.find(s => s.source === selected);

    function palette(kind = category, index = page) {
      category = kind;
      filter.hidden = kind !== "flavor";
      const list = kind === "flavor" ? flavors.items : BEAN_ASSETS[kind];
      const pages = Math.ceil(list.length / pageSize);
      page = (index + pages) % pages;
      const items = list.slice(page * pageSize, (page + 1) * pageSize);
      for (const tab of $("#pack-tabs").children) tab.setAttribute("aria-pressed", String(tab.dataset.kind === kind));
      $("#pack-prev").disabled = $("#pack-next").disabled = pages === 1;
      $("#pack-page").textContent = `${page + 1} / ${pages}`;
      choices.innerHTML = items.map(item => `<button type="button" data-asset="${item.id}" title="${item.name}" aria-label="${item.name}">
        <img src="${item.src}" alt="" draggable="false"></button>`).join("");
      select(selected);
    }

    function select(source) {
      selected = source;
      const target = active();
      $("#pack-done").hidden = !target;
      for (const node of preview.querySelectorAll("button")) {
        node.setAttribute("aria-pressed", String(node.dataset.source === selected));
      }
      const { badges, notes } = matches(details());
      for (const node of choices.children) {
        const item = assets.get(node.dataset.asset);
        node.setAttribute("aria-pressed", String(target ? target.asset === item.id : badges.includes(item) || notes.includes(item)));
      }
    }

    function refresh() {
      const bean = details();
      inputs.flavors.setCustomValidity(bean.flavors.length > 8 ? I18N.t("最多填写 8 种风味") : "");
      stickers = layout(bean, changes, packId);
      const { filter, stamp, bagInk, badgeInk, paper } = colors(bean.flavors, packId);
      preview.firstElementChild.style.setProperty("--paper-color", paper);
      preview.firstElementChild.style.setProperty("--bag-filter", filter);
      preview.firstElementChild.style.setProperty("--bag-ink", bagInk);
      dialog.style.setProperty("--passport-color", stamp);
      dialog.style.setProperty("--badge-ink", badgeInk);
      preview.querySelector(".pack-name").outerHTML = label(bean.name || "COFFEE", packs[packId]);
      for (const node of preview.querySelectorAll("button")) {
        if (!stickers.some(s => s.source === node.dataset.source)) node.remove();
      }
      for (const sticker of stickers) {
        let node = preview.querySelector(`[data-source="${sticker.source}"]`);
        if (!node) {
          node = document.createElement("button");
          node.type = "button";
          node.className = "pack-sticker";
          node.dataset.source = sticker.source;
          preview.querySelector(".pack-face").append(node);
        }
        node.style.cssText = placement(sticker);
        if (node.dataset.asset !== sticker.asset) {
          const item = assets.get(sticker.asset);
          node.dataset.asset = item.id;
          node.title = I18N.t(item.name);
          node.setAttribute("aria-label", node.title);
          node.innerHTML = `<img src="${item.src}" alt="" draggable="false">`;
        }
      }
      select(active()?.source);
    }

    function open(id) {
      editing = id;
      const bean = PersonalLibrary.all("beans")[id];
      form.reset();
      error.textContent = "";
      for (const key of ["name", "origin", "process", "roast", "altitude", "variety"]) inputs[key].value = bean?.[key] || "";
      inputs.flavors.value = bean?.flavors.join(", ") || "";
      $("#personal-bean-title").textContent = bean ? "编辑咖啡豆" : "添加咖啡豆";
      for (const kind of ["origin", "process"]) {
        inputs[kind].list.replaceChildren(...BEAN_ASSETS[kind].map(item => new Option(I18N.t(item.name))));
      }
      changes = savedStickers(bean || {});
      selected = drag = null;
      flavors.reset();
      setPack(packKey(bean?.appearance?.package));
      palette("flavor", 0);
      dialog.showModal();
      dialog.scrollTop = 0;
    }

    function setPack(id) {
      packId = id;
      const pack = packs[id];
      $("#pack-volume").textContent = pack.weight || pack.name;
      for (const button of styles.children) button.setAttribute("aria-pressed", String(button.dataset.pack === id));
      preview.innerHTML = art({ name: "", origin: "", process: "", flavors: [], appearance: { package: id } });
      preview.firstElementChild.removeAttribute("aria-hidden");
      refresh();
    }

    styles.onclick = event => {
      const id = event.target.closest("button")?.dataset.pack;
      if (!id || id === packId) return;
      // 用贴纸在旧区域中的相对位置换算新坐标，保留手动换图。
      const [x, y, r, b] = packs[packId].area;
      const [left, top, right, bottom] = packs[id].area;
      for (const s of changes.values()) {
        s.x = left + (s.x - x) / (r - x) * (right - left);
        s.y = top + (s.y - y) / (b - y) * (bottom - top);
      }
      selected = drag = null;
      setPack(id);
    };
    $("#pack-tabs").onclick = event => {
      const kind = event.target.dataset.kind;
      if (kind) palette(kind, 0);
    };
    $("#add-bean").addEventListener("click", () => open(null));
    $("#bean-row").addEventListener("click", event => {
      if (event.target.closest(".bs-edit")) open(event.target.closest("[data-bean]").dataset.bean);
    });
    $("#personal-bean-cancel").onclick = () => dialog.close();
    $("#pack-reset").onclick = () => { changes.clear(); selected = null; refresh(); };
    $("#pack-prev").onclick = () => palette(category, page - 1);
    $("#pack-next").onclick = () => palette(category, page + 1);
    $("#pack-done").onclick = () => select(null);
    form.addEventListener("input", () => { selected = null; refresh(); });
    form.addEventListener("focusin", e => {
      if (!e.target.matches("input")) return;
      select(null);
      const kind = { origin: "origin", process: "process", flavors: "flavor" }[e.target.name];
      if (kind && kind !== category) palette(kind, 0);
    });
    choices.onclick = event => {
      const item = assets.get(event.target.closest("button")?.dataset.asset);
      if (!item) return;
      const sticker = active();
      if (sticker) {
        changes.set(selected, { ...sticker, asset: item.id });
        selected = null;
      } else if (item.kind !== "flavor") {
        const field = inputs[item.kind];
        if (matches(details()).badges.includes(item)) {
          field.focus();
          field.select();
          return;
        }
        field.value = I18N.t(item.name);
      } else {
        const notes = details().flavors;
        const index = notes.findIndex(note => flavor(note) === item);
        if (index >= 0) notes.splice(index, 1);
        else if (notes.length >= 8) {
          inputs.flavors.setCustomValidity(I18N.t("最多填写 8 种风味"));
          inputs.flavors.reportValidity();
          inputs.flavors.setCustomValidity("");
          return;
        } else notes.push(I18N.t(item.name));
        inputs.flavors.value = notes.join(", ");
      }
      refresh();
    };

    function selectSticker(node) {
      if (selected === node.dataset.source) return;
      selected = node.dataset.source;
      const item = assets.get(node.dataset.asset);
      const index = item.kind === "flavor" ? flavors.reveal(item) : BEAN_ASSETS[item.kind].indexOf(item);
      palette(item.kind, Math.floor(index / pageSize));
    }

    function move(node, sticker, x, y) {
      locate(sticker, x, y, packs[packId]);
      node.style.cssText = placement(sticker);
      changes.set(sticker.source, { ...sticker });
    }

    preview.onpointerdown = event => {
      const node = event.target.closest("button");
      if (!node) { select(null); return; }
      if (!event.isPrimary || event.button !== 0) return;
      selectSticker(node);
      node.setPointerCapture(event.pointerId);
      drag = { node, id: event.pointerId, start: { ...active() }, x: event.clientX, y: event.clientY,
        scale: 1200 / preview.firstElementChild.getBoundingClientRect().width };
    };
    preview.onpointermove = event => {
      if (drag?.id !== event.pointerId || !active()) return;
      move(drag.node, active(), drag.start.x + (event.clientX - drag.x) * drag.scale,
        drag.start.y + (event.clientY - drag.y) * drag.scale);
    };
    preview.onpointercancel = event => {
      if (drag?.id === event.pointerId && active()) move(drag.node, active(), drag.start.x, drag.start.y);
    };
    preview.onlostpointercapture = () => { drag = null; };
    preview.onclick = event => {
      const node = event.target.closest("button");
      if (node) selectSticker(node);
    };
    preview.onkeydown = event => {
      const steps = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
      const step = steps[event.key];
      if (!step || !event.target.dataset.source) return;
      event.preventDefault();
      selectSticker(event.target);
      const sticker = active();
      const distance = event.shiftKey ? 32 : 8;
      move(event.target, sticker, sticker.x + step[0] * distance, sticker.y + step[1] * distance);
    };
    dialog.oncancel = event => {
      if (selected || save.disabled) event.preventDefault();
      select(null);
    };

    form.onsubmit = async event => {
      event.preventDefault();
      const bean = details();
      if (!bean.name) return inputs.name.focus();
      if (save.disabled) return;
      const id = editing || `bean-${crypto.randomUUID()}`;
      bean.appearance = { package: packId, stickers: stickers.filter(s => changes.has(s.source))
        .map(({ source, asset, x, y }) => ({ source, asset, x, y })) };
      save.disabled = true;
      dialog.setAttribute("aria-busy", "true");
      try {
        await PersonalLibrary.save("beans", id, bean);
      } catch {
        error.textContent = "个人库写入失败，请重试。";
        return;
      } finally {
        save.disabled = false;
        dialog.removeAttribute("aria-busy");
      }
      if (editing) Object.assign(beanOf(id), personalBean(id, bean));
      else BEANS.push(personalBean(id, bean));
      dialog.close();
      renderBeans();
      renderCurrentBean();
      $(`[data-bean="${id}"] .bean-package`)?.focus();
    };
  }

  return { images, art, bind, flavorNotes, colors };
})();
