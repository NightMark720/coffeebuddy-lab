/* CoffeeBuddy Lab · 数据层
   真实数据来自 coffeebuddy MCP（get_device_context），其余为 mock */

const MACHINES = [
  {
    id: "C49E7E0C22D8",
    name: "光明 17 楼办公室",
    online: true,
    boiler: { current: 36, target: 88 },
    caps: {
      pressure: [1, 12],
      temp: [85, 98],
      grams: [5, 14],
      grind: [1, 7],
      maxStages: 6,
      milkMax: 300,
    },
  },
  {
    id: "84C7BB4A8D90",
    name: "克丽玛橙",
    online: true,
    boiler: { current: 37.7, target: 88 },
    caps: {
      pressure: [1, 12],
      temp: [85, 98],
      grams: [5, 14],
      grind: [1, 7],
      maxStages: 6,
      milkMax: 300,
    },
  },
];

let MACHINE = MACHINES[0];

const BEANS = [
  {
    id: "qinglan",
    name: "青岚",
    nameEn: "QINGLAN",
    origin: "埃塞俄比亚",
    process: "水洗 + 日晒",
    roast: "中烘焙",
    altitude: "1,900–2,200 m",
    variety: "原生种 Heirloom",
    flavors: ["蜜桃", "红茶", "洋甘菊"],
    image: "assets/bean_qinglan_hi.jpg",
    packageImage: "assets/bean_qinglan_package.webp",
    stampBg: "#D9785B",
    brewed: 3,
    last: "2026-11-24",
    mock: false,
  },
  {
    id: "maninte",
    name: "曼宁特",
    nameEn: "MANINTE",
    origin: "印度尼西亚",
    process: "湿刨处理",
    roast: "深烘焙",
    altitude: "—",
    variety: "铁比卡",
    flavors: ["奶油", "坚果", "松木", "焦糖"],
    image: null,
    packageImage: "assets/bean_maninte_package.webp",
    stampBg: "#C47B2E",
    brewed: 0,
    last: "—",
    mock: false,
  },
  {
    id: "whitesea",
    name: "白海岸",
    nameEn: "WHITE SEA",
    origin: "埃塞俄比亚 · 瑰夏村",
    process: "水洗处理",
    roast: "浅烘焙",
    altitude: "—",
    variety: "红标瑰夏",
    flavors: ["橙花", "白茶", "白葡萄"],
    image: null,
    packageImage: "assets/bean_whitesea_package.webp",
    stampBg: "#C6D4BB",
    brewed: 0,
    last: "—",
    mock: false,
  },
  {
    id: "oborahe_caturra",
    name: "哥伦比亚奥博拉赫",
    nameEn: "CATURRA",
    origin: "哥伦比亚",
    process: "水洗处理",
    roast: "浅烘焙",
    altitude: "—",
    variety: "卡杜拉",
    flavors: ["月季", "樱桃红苹果", "血橙"],
    image: null,
    packageImage: "assets/bean_oborahe_caturra_package.webp",
    stampBg: "#D66651",
    figmaLayout: true,
    figmaNameLines: ["哥伦比亚", "奥博拉赫"],
    flavorIcons: {
      "月季": "assets/flavors/rose.webp",
      "樱桃红苹果": "assets/flavors/cherry-apple.webp",
      "血橙": "assets/flavors/blood-orange.webp"
    },
    brewed: 0,
    last: "—",
    mock: false,
  },
  {
    id: "oborahe_bourbon",
    name: "哥伦比亚奥博拉赫",
    nameEn: "CATURRA",
    origin: "哥伦比亚",
    process: "水洗处理",
    roast: "浅烘焙",
    altitude: "—",
    variety: "黄波旁",
    flavors: ["黑布林", "葡萄柚", "甜橙", "伯爵茶"],
    image: null,
    packageImage: "assets/bean_oborahe_bourbon_package.webp",
    stampBg: "#E6A08A",
    figmaNameLines: ["哥伦比亚", "奥博拉赫"],
    brewed: 0,
    last: "—",
    mock: false,
  },
  {
    id: "flannel",
    name: "法兰绒",
    nameEn: "KONO",
    origin: "马萨瓜拉",
    process: "雪莉酒桶发酵",
    roast: "浅烘焙",
    altitude: "1,500–1,700 m",
    variety: "雪莉",
    flavors: ["香草", "雪莉", "蜂蜜", "奶油"],
    image: null,
    packageImage: "assets/bean_flannel_package.webp",
    stampBg: "#C58B4A",
    brewed: 0,
    last: "—",
    mock: false,
  },
  {
    id: "melon",
    name: "西瓜玫珑",
    nameEn: "MELON",
    origin: "哥伦比亚 · 卡尔达斯",
    process: "双相水洗冷泉发酵",
    roast: "浅烘焙",
    altitude: "—",
    variety: "铁皮卡",
    flavors: ["佛手柑", "西瓜", "水蜜桃", "金银花"],
    image: null,
    packageImage: "assets/bean_melon_package.webp",
    stampBg: "#E7877A",
    brewed: 0,
    last: "—",
    mock: false,
  },
  {
    id: "summer_rain",
    name: "野夏雨",
    nameEn: "SUMMER RAIN",
    origin: "埃塞俄比亚",
    process: "日晒处理",
    roast: "浅烘焙",
    altitude: "—",
    variety: "西达摩",
    flavors: ["石榴", "果冻橙", "水果冰茶"],
    image: null,
    packageImage: "assets/bean_summer_rain_package.webp",
    stampBg: "#E9A34E",
    brewed: 0,
    last: "—",
    mock: false,
  },
  {
    id: "fuji",
    name: "富士山",
    nameEn: "FUJI",
    origin: "巴拿马 · 翡翠庄园",
    process: "日晒处理",
    roast: "浅烘焙",
    altitude: "1,700–2,000 m",
    variety: "绿标瑰夏",
    flavors: ["甜橙", "佛手柑", "蜂蜜李", "水蜜桃"],
    image: null,
    packageImage: "assets/bean_fuji_package.webp",
    stampBg: "#C6CF78",
    brewed: 0,
    last: "—",
    mock: false,
  },
];

const FLAVOR_ICONS = {
  qinglan: {
    "蜜桃": "assets/flavors/peach.webp",
    "红茶": "assets/flavors/black-tea.webp",
    "洋甘菊": "assets/flavors/chamomile.webp",
  },
  maninte: {
    "奶油": "assets/flavors/cream.webp",
    "坚果": "assets/flavors/nuts.webp",
    "松木": "assets/flavors/pine.webp",
  },
  whitesea: {
    "橙花": "assets/flavors/orange-blossom.webp",
    "白茶": "assets/flavors/white-tea.webp",
    "白葡萄": "assets/flavors/white-grape.webp",
  },
  oborahe_caturra: {
    "月季": "assets/flavors/rose.webp",
    "樱桃红苹果": "assets/flavors/cherry-apple.webp",
    "血橙": "assets/flavors/blood-orange.webp",
  },
  oborahe_bourbon: {
    "黑布林": "assets/flavors/black-plum.webp",
    "葡萄柚": "assets/flavors/grapefruit.webp",
    "甜橙": "assets/flavors/sweet-orange.webp",
  },
  flannel: {
    "香草": "assets/flavors/vanilla.webp",
    "雪莉": "assets/flavors/sherry.webp",
    "蜂蜜": "assets/flavors/honey.webp",
  },
  melon: {
    "佛手柑": "assets/flavors/bergamot.webp",
    "西瓜": "assets/flavors/watermelon.webp",
    "水蜜桃": "assets/flavors/white-peach.webp",
  },
  summer_rain: {
    "石榴": "assets/flavors/pomegranate.webp",
    "果冻橙": "assets/flavors/jelly-orange.webp",
    "水果冰茶": "assets/flavors/fruit-iced-tea.webp",
  },
  fuji: {
    "甜橙": "assets/flavors/sweet-orange.webp",
    "佛手柑": "assets/flavors/bergamot.webp",
    "蜂蜜李": "assets/flavors/honey-plum.webp",
  },
};

/* 配方基线来自机器 baseline recipe（espresso 12g/刻度4/三段 4-9-5 bar） */
const DRINKS = [
  {
    key: "espresso", name: "Espresso", cn: "浓缩",
    cover: "assets/cover_espresso.jpg", accent: "#b0763f", bean: "qinglan",
    blockImg: "assets/layer/block_espresso.jpg",
    layer: { cup: "assets/layer/cup_espresso.png", scatter: "assets/layer/scatter_espresso.png" },
    params: {
      grams: 12, grind: 4, temp: 93,
      stages: [
        { p: 4, vol: 8, rest: 8 },
        { p: 9, vol: 25 },
        { p: 5, vol: 24 },
      ],
      yield: 30, time: 25, note: "蜜桃与红茶尾韵",
    },
  },
  {
    key: "americano", name: "Americano", cn: "美式",
    cover: "assets/cover_americano.jpg", accent: "#a9814e", bean: "qinglan",
    blockImg: "assets/layer/block_americano.jpg",
    layer: { cup: "assets/layer/cup_americano.png", scatter: "assets/layer/scatter_americano.png", block: { left: 2, right: 2, top: 47, bottom: 3.5 } },
    params: {
      grams: 12, grind: 4, temp: 93,
      stages: [
        { p: 4, vol: 8, rest: 8 },
        { p: 9, vol: 25 },
        { p: 5, vol: 24 },
      ],
      water: { vol: 150, temp: 88 },
      yield: 30, time: 32,
    },
  },
  {
    key: "lungo", name: "Lungo", cn: "长萃",
    cover: "assets/cover_lungo.jpg", accent: "#c08a3e", bean: "qinglan",
    blockImg: "assets/layer/block_lungo.jpg",
    layer: { cup: "assets/layer/cup_lungo.png", scatter: "assets/layer/scatter_lungo.png", block: { left: 5.5, right: 5.5, top: 49, bottom: 3.5 } },
    params: {
      grams: 12, grind: 5, temp: 92,
      stages: [
        { p: 3, vol: 10, rest: 6 },
        { p: 7, vol: 45 },
        { p: 4, vol: 25 },
      ],
      yield: 56, time: 38,
    },
  },
  {
    key: "latte", name: "Latte", cn: "拿铁",
    cover: "assets/cover_latte.jpg", accent: "#c9a68a", bean: "qinglan",
    blockImg: "assets/layer/block_latte.jpg",
    layer: { cup: "assets/layer/cup_latte.png", scatter: "assets/layer/scatter_latte.png", block: { left: 2.5, right: 2.5, top: 40, bottom: 3.5 } },
    params: {
      grams: 12, grind: 4, temp: 93,
      stages: [
        { p: 4, vol: 8, rest: 8 },
        { p: 9, vol: 25 },
        { p: 5, vol: 24 },
      ],
      milk: { vol: 180, density: 2 },
      yield: 30, time: 30,
    },
  },
  {
    key: "cappuccino", name: "Cappuccino", cn: "卡布奇诺",
    cover: "assets/cover_cappuccino.jpg", accent: "#8a5a3b", bean: "qinglan",
    blockImg: "assets/layer/block_cappuccino.jpg",
    layer: { cup: "assets/layer/cup_cappuccino.png", scatter: "assets/layer/scatter_cappuccino.png", block: { left: 2, right: 2, top: 49.5, bottom: 4 } },
    params: {
      grams: 12, grind: 4, temp: 93,
      stages: [
        { p: 4, vol: 8, rest: 8 },
        { p: 9, vol: 25 },
        { p: 5, vol: 24 },
      ],
      milk: { vol: 120, density: 4 },
      yield: 30, time: 30,
    },
  },
  {
    key: "macchiato", name: "Macchiato", cn: "玛奇朵",
    cover: "assets/cover_macchiato.jpg", accent: "#9c6b45", bean: "qinglan",
    blockImg: "assets/layer/block_macchiato.jpg",
    layer: { cup: "assets/layer/cup_macchiato.png", scatter: "assets/layer/scatter_macchiato.png", block: { left: 4.5, right: 4.5, top: 37, bottom: 9.5 }, labelBottom: 13.5 },
    params: {
      grams: 12, grind: 4, temp: 93,
      stages: [
        { p: 4, vol: 8, rest: 8 },
        { p: 9, vol: 25 },
        { p: 5, vol: 24 },
      ],
      milk: { vol: 30, density: 3 },
      yield: 30, time: 27,
    },
  },
  {
    key: "coldbrew", name: "Cold Brew", cn: "冷萃",
    cover: "assets/cover_coldbrew.jpg", accent: "#5e7482", bean: "qinglan",
    blockImg: "assets/layer/block_coldbrew.jpg",
    layer: { cup: "assets/layer/cup_coldbrew.png", scatter: "assets/layer/scatter_coldbrew.png", block: { left: 4, right: 4, top: 52, bottom: 4.5 } },
    params: {
      grams: 12, grind: 6, temp: 20,
      coldBrew: { vol: 200, minutes: 8 },
      yield: 180, time: 480,
    },
  },
];

const beanOf = (id) => BEANS.find((b) => b.id === id);

/* 浅色色块上的标签用深字，保证对比度 */
const LABEL_DARK = { latte: "#4a3527" };

/* 每张卡的随手贴角度 —— 像被人手贴在冰箱上的磁铁 */
const TILT = {
  espresso: -1.7, americano: 1.3, lungo: -0.9, latte: 1.8,
  cappuccino: -1.2, macchiato: 0.8, coldbrew: -2.0,
};

/* 冲煮记录（localStorage 持久化） */
const BrewLog = {
  KEY: "coffeelab_brewlog_v1",
  all() {
    try { return JSON.parse(localStorage.getItem(this.KEY)) || []; }
    catch { return []; }
  },
  add(entry) {
    const list = this.all();
    list.unshift(entry);
    localStorage.setItem(this.KEY, JSON.stringify(list.slice(0, 20)));
  },
};
