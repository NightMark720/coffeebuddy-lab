/* CoffeeBuddy Lab · 卡面素材及布局，坐标按 768 × 1024 原画布保存 */

const CARD_ASSETS = {
  // 复用豆仓的插画和译名，文件名作为稳定 ID，不依赖分页顺序。
  flavor: BEAN_ASSETS.flavor,
  paper: [
    { id: "paper-espresso", name: "色纸 01", src: "assets/layer/block_espresso.jpg", label: "#ffffff" },
    { id: "paper-americano", name: "色纸 02", src: "assets/layer/block_americano.jpg", label: "#ffffff" },
    { id: "paper-lungo", name: "色纸 03", src: "assets/layer/block_lungo.jpg", label: "#ffffff" },
    { id: "paper-latte", name: "色纸 04", src: "assets/layer/block_latte.jpg", label: "#4a3527" },
    { id: "paper-macchiato", name: "色纸 06", src: "assets/layer/block_macchiato.jpg", label: "#ffffff" },
    { id: "paper-cappuccino", name: "色纸 05", src: "assets/layer/block_cappuccino.jpg", label: "#ffffff" },
    { id: "paper-coldbrew", name: "色纸 07", src: "assets/layer/block_coldbrew.jpg", label: "#ffffff" },
  ],
};

// 每组依次为 A / B / C。前四项是非透明区域 x、y、宽、高，最后一项是卷边起点 max(x+y)。
const CARD_ART = {
  espresso: {
    cup: [[217, 82, 351, 402, 968], [198, 72, 372, 422, 1006], [200, 72, 369, 422, 994]],
    decoration: [[103, 330, 563, 209, 1149], [100, 338, 568, 202, 1133], [192, 328, 383, 212, 1016]],
  },
  americano: {
    cup: [[180, 142, 462, 369, 991], [289, 141, 244, 371, 977], [198, 141, 427, 371, 975]],
    decoration: [[58, 54, 652, 471, 1192], [58, 289, 652, 236, 1189], [58, 243, 652, 282, 1174]],
  },
  lungo: {
    cup: [[234, 13, 304, 659, 1111], [234, 85, 304, 587, 1081], [256, 13, 261, 659, 1124]],
    decoration: [[80, 378, 595, 331, 1252], [80, 410, 595, 300, 1307], [80, 391, 595, 319, 1251]],
  },
  latte: {
    cup: [[170, 45, 483, 390, 966], [170, 65, 483, 370, 980], [298, 45, 227, 390, 892]],
    decoration: [[48, 202, 685, 252, 1150], [50, 202, 681, 252, 1136], [204, 202, 372, 252, 966]],
  },
  cappuccino: {
    cup: [[158, 49, 540, 484, 1104], [157, 112, 541, 422, 1113], [157, 80, 541, 454, 1048]],
    decoration: [[29, 291, 720, 278, 1238], [29, 345, 720, 224, 1211], [29, 291, 720, 278, 1237]],
  },
  macchiato: {
    cup: [[224, 70, 314, 365, 890], [224, 158, 314, 277, 838], [224, 72, 314, 363, 892]],
    decoration: [[74, 224, 646, 272, 1110], [74, 284, 646, 212, 1187], [93, 224, 608, 272, 1143]],
  },
  drip: {
    cup: [[300, 141, 222, 371, 991], [186, 141, 451, 371, 1039], [208, 141, 405, 371, 972]],
    decoration: [[58, 245, 652, 280, 1071], [118, 54, 532, 471, 994], [58, 74, 652, 451, 944]],
  },
  coldbrew: {
    cup: [[206, 6, 372, 572, 1067], [298, 6, 189, 573, 1030], [240, 6, 305, 573, 1057]],
    decoration: [[125, 339, 595, 279, 1317], [125, 356, 595, 262, 1296], [125, 371, 595, 247, 1269]],
  },
};

const CARD_LAYOUT = {
  cup: { bounds: [-120, 112, -32, 48], origin: [0, 0] },
  decoration: { bounds: [-65, 65, -25, 65], origin: [0, 0] },
  flavor: { bounds: [-275, 275, -296, 266], origin: [181, 204] },
};

function cardFamily(drink) {
  return drink?.cardType || drink?.key;
}

function supportsCardCustomization(drink) {
  return !!drink?.layer && Object.prototype.hasOwnProperty.call(CARD_ART, cardFamily(drink));
}

function cardAssetsFor(drink) {
  const family = cardFamily(drink);
  const assets = { ...CARD_ASSETS };
  const espressoNames = {
    cup: ["经典杯碟 A", "宽低杯 B", "无柄杯 C"],
    decoration: ["五粒咖啡豆 A", "三粒咖啡豆 B", "五粒咖啡豆 C"],
  };
  for (const kind of ["cup", "decoration"]) {
    const cup = kind === "cup";
    const prefix = cup ? "cup" : "scatter";
    // 保留旧版 Espresso 卡面的 espresso-a / beans-a 等素材 ID。
    const id = cup ? family : family === "espresso" ? "beans" : family + "-decor";
    assets[kind] = CARD_ART[family][kind].map(([x, y, w, h, edge], index) => {
      const variant = "abc"[index];
      const suffix = index || family === "drip" ? "_" + variant : "";
      return {
        id: id + "-" + variant,
        name: family === "espresso" ? espressoNames[kind][index] : (cup ? "杯型 " : "装饰 ") + variant.toUpperCase(),
        src: `assets/layer/${prefix}_${family}${suffix}.png`,
        box: [x, y, w, h], edge,
        center: [x + w / 2, y + h / 2],
      };
    });
  }
  return assets;
}

function cardPosition(kind, offset, item) {
  const { bounds, origin } = CARD_LAYOUT[kind];
  // 在原有活动范围内保留纸边。原图已经靠边时保留零偏移。
  const [x, y, w, h] = item?.box || [316, 340, 136, 136];
  const limits = [Math.min(0, 16 - x), Math.max(0, 752 - x - w),
    Math.min(0, 16 - y), Math.max(0, 768 - y - h)];
  return origin.map((fallback, axis) => {
    const value = offset?.[axis];
    const min = Math.max(bounds[axis * 2], limits[axis * 2]);
    const max = Math.min(bounds[axis * 2 + 1], limits[axis * 2 + 1]);
    return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
  });
}

function resolveCardSelection(drink, saved, assets = cardAssetsFor(drink)) {
  const selection = { positions: {} };
  const appearance = { selection };
  for (const [kind, options] of Object.entries(assets)) {
    const item = options.find((option) => option.id === saved?.[kind]);
    const fallback = kind === "paper" ? options.find((option) => option.src === drink.blockImg) : options[0];
    appearance[kind] = item || (kind === "flavor" ? null : fallback || options[0]);
    selection[kind] = appearance[kind]?.id ?? null;
    if (CARD_LAYOUT[kind]) selection.positions[kind] = cardPosition(kind, saved?.positions?.[kind], appearance[kind]);
  }
  return appearance;
}

function resolveCardAppearance(drink) {
  if (!supportsCardCustomization(drink)) return null;
  return resolveCardSelection(drink, PersonalLibrary.all("cardAppearances")[drink.key] || drink.appearance);
}

function cardBlock(drink) {
  return drink.layer?.block || { left: 7, right: 7, top: 46, bottom: 5 };
}

function applyCardBlock(element, drink) {
  for (const [side, amount] of Object.entries(cardBlock(drink))) {
    element.style.setProperty(`--block-${side}`, amount + "%");
  }
}

function positionCardStickers(magnet, appearance) {
  const positions = appearance?.selection.positions;
  for (const [kind, selector] of [["cup", ".m-cup"], ["decoration", ".m-scatter"]]) {
    const [x, y] = positions?.[kind] || [0, 0];
    for (const layer of magnet.querySelectorAll(selector)) {
      layer.style.transform = x || y ? `translate(${x / 768 * 100}%, ${y / 1024 * 100}%)` : "";
    }
  }
  const flavor = magnet.querySelector(".m-flavor");
  flavor.hidden = !appearance?.flavor;
  if (!appearance?.flavor) return;
  const [x, y] = positions.flavor;
  flavor.src = appearance.flavor.src;
  flavor.style.left = (316 + x) / 768 * 100 + "%";
  flavor.style.top = (340 + y) / 1024 * 100 + "%";
  flavor.style.width = 136 / 768 * 100 + "%";
  flavor.style.height = 136 / 1024 * 100 + "%";
}

function renderStickerThumb(button, drink, appearance) {
  button.classList.add("customized");
  button.setAttribute("aria-label", drink.name);
  button.innerHTML = `<span class="magnet" aria-hidden="true">
    <span class="m-block"></span><img class="m-cup" alt=""><img class="m-scatter" alt=""><img class="m-flavor" alt="" hidden>
  </span>`;
  const magnet = button.firstElementChild;
  applyCardBlock(magnet, drink);
  magnet.querySelector(".m-block").style.backgroundImage = `url("${appearance.paper.src}")`;
  magnet.querySelector(".m-cup").src = appearance.cup.src;
  magnet.querySelector(".m-scatter").src = appearance.decoration.src;
  positionCardStickers(magnet, appearance);
}
