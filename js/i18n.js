/* CoffeeBuddy Lab · 中英文界面与动态文案监听 */

(() => {
  const STORAGE_KEY = "coffeelab_language_v1";
  const ATTRIBUTE_NAMES = ["aria-label", "title", "placeholder", "alt"];
  const exact = {
    "CoffeeBuddy Lab — 饮品 / 调节 / 豆仓": "CoffeeBuddy Lab — Drinks / Tune / Beans",
    "饮品": "Drinks", "调节": "Tune", "豆仓": "Beans",
    "在线": "Online", "离线": "Offline", "当前": "Current", "切换机器": "Switch machine",
    "选择当前饮品使用的咖啡豆": "Choose beans for this drink",
    "选择本杯咖啡豆": "Choose beans for this cup", "本杯用豆 · 选择咖啡豆": "Beans for this cup · Choose",
    "关闭选豆": "Close bean picker", "饮品封面": "Drink cover",
    "浓缩": "Espresso", "美式": "Americano", "长萃": "Lungo", "拿铁": "Latte",
    "卡布奇诺": "Cappuccino", "玛奇朵": "Macchiato", "冷萃": "Cold Brew", "自定义": "Custom",
    "自定义卡面": "Customize card", "真机冲煮": "Brew on machine", "调节参数": "Tune recipe",
    "模拟演示": "Simulate", "合上": "Close", "最近冲煮": "Recent brews",
    "压力曲线编辑器 +": "Pressure curve editor +",
    "首段最低 4 bar · 整数调节 · 静置 ≥ 5 s": "First stage ≥ 4 bar · Whole bars · Rest ≥ 5 s",
    "首段最低 4 bar · 整数调节": "First stage ≥ 4 bar · Whole bars",
    "首段 ≥ 4 bar 预浸 · 静置 ≥ 5 s": "First stage ≥ 4 bar · Rest ≥ 5 s",
    "冷萃模式": "Cold brew mode",
    "这款饮品没有浓缩压力曲线。在右侧调整粉量、研磨度、水量和冷萃时间。": "No espresso curve for this drink. Adjust dose, grind, water and cold-brew time on the right.",
    "添加节点": "Add stage", "重置": "Reset", "拖动节点调压 · 双击节点删除": "Drag to adjust · Double-click to remove",
    "参数 *": "Parameters *", "调节研磨度": "Adjust grind", "研磨度": "Grind", "奶泡密度": "Foam density",
    "调节奶泡密度": "Adjust foam density", "保存饮品配方": "Save recipe",
    "支豆": "beans", "卡片随冲煮记录自动生成 · 占位卡待真实数据替换": "Cards follow brew history · Placeholders await live data",
    "当前豆子": "Current beans", "模拟数据": "Simulation", "当前步骤": "Current step", "准备中": "Preparing",
    "温度": "Temperature", "时间": "Time", "取消": "Cancel", "关闭": "Close",
    "处理法": "PROCESS", "烘焙度": "ROAST", "海拔": "ALTITUDE", "豆种": "VARIETY",
    "萃取完成 · 风味峰值": "Extraction complete · Peak flavor", "分享参数": "Share recipe",
    "复制配方 JSON": "Copy recipe JSON", "确认真机冲煮": "Confirm live brew", "确认并入队": "Confirm & queue",
    "自定义名称": "Custom name", "例如：晨光拿铁": "e.g. Morning Latte", "选择饮品卡类型": "Choose card style",
    "请输入饮品名称": "Enter a drink name", "生成饮品卡": "Create drink card",
    "关闭卡面自定义": "Close card customizer", "上一个素材": "Previous asset", "下一个素材": "Next asset",
    "上一个": "Previous", "下一个": "Next", "保存": "Save",
    "杯型": "Cup", "装饰": "Decor", "色纸": "Paper",
    "经典杯碟 A": "Classic cup A", "宽低杯 B": "Wide cup B", "无柄杯 C": "Handleless cup C",
    "四粒咖啡豆 A": "Four beans A", "三粒咖啡豆 B": "Three beans B", "五粒咖啡豆 C": "Five beans C",
    "色纸 01": "Paper 01", "色纸 02": "Paper 02", "色纸 03": "Paper 03", "色纸 04": "Paper 04",
    "色纸 05": "Paper 05", "色纸 06": "Paper 06", "色纸 07": "Paper 07",
    "青岚": "QINGLAN", "曼宁特": "MANINTE", "白海岸": "WHITE SEA", "哥伦比亚奥博拉赫": "OBORAHE", "奥博拉赫": "OBORAHE",
    "法兰绒": "FLANNEL", "西瓜玫珑": "MELON", "野夏雨": "SUMMER RAIN", "富士山": "FUJI",
    "埃塞俄比亚": "Ethiopia", "印度尼西亚": "Indonesia", "哥伦比亚": "Colombia", "巴拿马": "Panama",
    "马萨瓜拉": "Masaguara", "卡尔达斯": "Caldas", "瑰夏村": "Gesha Village", "翡翠庄园": "Hacienda La Esmeralda",
    "水洗 + 日晒": "Washed + natural", "水洗处理": "Washed", "日晒处理": "Natural", "湿刨处理": "Wet hulled",
    "雪莉酒桶发酵": "Sherry-barrel fermented", "双相水洗冷泉发酵": "Double Wash Cold Spring Ferment",
    "中烘焙": "Medium roast", "深烘焙": "Dark roast", "浅烘焙": "Light roast",
    "原生种 Heirloom": "Heirloom", "铁比卡": "Typica", "铁皮卡": "Typica", "红标瑰夏": "Red-label Gesha",
    "绿标瑰夏": "Green-label Gesha", "卡杜拉": "Caturra", "黄波旁": "Yellow Bourbon", "雪莉": "Sherry", "西达摩": "Sidamo",
    "蜜桃": "Peach", "红茶": "Black tea", "洋甘菊": "Chamomile", "奶油": "Cream", "坚果": "Nuts",
    "松木": "Pine", "焦糖": "Caramel", "橙花": "Orange blossom", "白茶": "White tea", "白葡萄": "White grape",
    "月季": "Rose", "樱桃红苹果": "Cherry-red apple", "血橙": "Blood orange", "黑布林": "Black plum",
    "葡萄柚": "Grapefruit", "甜橙": "Sweet orange", "伯爵茶": "Earl Grey", "香草": "Vanilla",
    "蜂蜜": "Honey", "佛手柑": "Bergamot", "西瓜": "Watermelon", "水蜜桃": "White peach",
    "金银花": "Honeysuckle", "石榴": "Pomegranate", "果冻橙": "Jelly orange", "水果冰茶": "Fruit iced tea",
    "蜂蜜李": "Honey plum", "蜜桃与红茶尾韵": "Peach & black tea finish",
    "粉量": "Dose", "水温": "Water temperature", "液重": "Yield", "牛奶": "Milk", "奶泡": "Milk foam",
    "冷萃水量": "Cold-brew water", "冷萃时间": "Cold-brew time", "冷萃水温": "Cold-brew temperature",
    "后加热水": "Added hot water", "热水温度": "Hot-water temperature",
    "DOSE 粉量": "DOSE", "GRIND 研磨度": "GRIND", "TEMP 水温": "TEMP", "WATER 总水量": "WATER",
    "WATER 总进水量": "WATER", "WATER 冷萃水量": "COLD BREW WATER", "TIME 冷萃时间": "COLD BREW TIME",
    "PRE-INFUSION 预浸": "PRE-INFUSION", "REST 静置": "REST", "MILK 奶泡": "MILK", "MILK 牛奶": "MILK",
    "MILK 牛奶 · 锁定": "MILK · Locked", "HOT WATER 热水": "HOT WATER", "YIELD 出品": "YIELD", "YIELD 液重": "YIELD",
    "TIME 总时长": "TOTAL TIME", "TIME 用时": "TIME", "DATE 日期": "DATE", "BEAN 咖啡豆": "BEAN", "PROFILE 压力": "PRESSURE",
    "研磨": "Grind", "预浸": "Pre-infusion", "萃取": "Extraction", "退渣": "Eject grounds",
    "冰酿浸泡": "Cold-brew immersion", "过滤出品": "Filter & serve", "注入奶泡": "Add milk foam", "注入热水": "Add hot water",
    "COLD BREW · 冰酿曲线待接入": "COLD BREW · Curve coming soon", "完成": "Complete", "错误": "Error",
    "后台运行": "Run in background", "未知原因": "Unknown reason",
    "真机 · 待开始": "Live · Queued", "真机 · 已接单": "Live · Claimed", "真机": "Live", "真机执行中": "Live brewing",
    "已接单 · 连接机器": "Claimed · Connecting", "预备冲煮方案": "Preparing recipe", "冲煮中": "Brewing",
    "请在当前聊天发送「开始」执行": "Send “Start” in this chat to begin",
    "方案已下发": "Recipe submitted", "启动请求已提交，等待机器接收": "Start submitted · Waiting for machine",
    "浓缩萃取中": "Extracting espresso", "退渣清理中": "Ejecting grounds", "冲煮完成": "Brew complete",
    "萃取完成": "Extraction complete", "风味峰值": "Peak flavor", "当前冲煮完成后可切换机器": "Switch machines after this brew",
    "机器忙 —— 已有进行中的冲煮任务": "Machine busy — a brew is already in progress",
    "桥接服务未启动 —— 请在项目目录运行 npm run dev": "Bridge offline — run npm run dev in the project directory",
    "目标液重超出当前曲线可调范围，请先调整其他阶段水量": "Target yield is outside this curve’s range. Adjust other stage volumes first.",
    "已保存到原饮品卡": "Saved to this drink card", "卡面已保存到当前饮品": "Card look saved to this drink",
    "已复制 ✓": "Copied ✓", "暂无可选咖啡豆": "No beans available",
    "还没有记录 —— 点一张卡片，冲第一杯。": "No brews yet — pick a card for your first cup.",
    "占位": "Placeholder", "确认删除": "Confirm delete", "删除豆子": "Delete beans", "确认": "Confirm",
    "冷萃不使用浓缩压力曲线。": "Cold brew does not use an espresso pressure curve.",
    "未选豆": "No beans selected", "参数冲泡确认卡": "Brew parameter check",
    "自定义奶泡（从 0 开始）": "Custom milk foam (start at 0)",
    "切换杯型": "Switch cup", "切换装饰": "Switch decor", "切换色纸": "Switch paper",
  };

  const patterns = [
    [/^即将在「(.+)」上冲煮 (.+)。\n请确认杯子已放在出液口下方。\n\n确认后任务进入队列，请在当前聊天发送「开始」执行。$/, (_, machine, drink) => `Brew ${translate(drink.replace(/（.*?）/g, ""), "en")} on “${machine}”.\nPlace a cup under the outlet.\n\nOnce queued, send “Start” in this chat to begin.`],
    [/^选择当前饮品使用的咖啡豆，当前为(.+)$/, (_, bean) => `Choose beans for this drink. Current: ${translate(bean, "en")}`],
    [/^(在线|离线) · 锅炉 (.+)$/, (_, status, temp) => `${status === "在线" ? "Online" : "Offline"} · Boiler ${temp}`],
    [/^查看(.+)咖啡豆详细信息$/, (_, name) => `View ${translate(name, "en")} bean details`],
    [/^关闭(.+)介绍$/, (_, name) => `Close ${translate(name, "en")} details`],
    [/^再次点击确认删除(.+)$/, (_, name) => `Click again to delete ${translate(name, "en")}`],
    [/^删除(.+)$/, (_, name) => `Delete ${translate(name, "en")}`],
    [/^(.+)手绘咖啡包装$/, (_, name) => `${translate(name, "en")} illustrated coffee pack`],
    [/^(.+) 参数冲泡确认卡$/, (_, name) => `${name} brew parameter check`],
    [/^(.+) · 密度 (.+)$/, (_, left, value) => `${translate(left, "en")} · Density ${value}`],
    [/^(.+) · 刻度 (.+)$/, (_, left, value) => `${translate(left, "en")} · Grind ${value}`],
    [/^(.+) · 静置(\d+)s$/, (_, left, value) => `${translate(left, "en")} · Rest ${value}s`],
    [/^冰酿 (\d+)h · 刻度 (\d+)$/, (_, hours, grind) => `Cold brew ${hours}h · Grind ${grind}`],
    [/^(.+) · 理论匹配 (.+)$/, (_, left, value) => `${translate(left, "en")} · Target ${value}`],
    [/^(.+) · 段数 (.+)$/, (_, left, value) => `${translate(left, "en")} · Stages ${value}`],
    [/^(.+) · 萃取完成 · (.+)$/, (_, left, right) => `${translate(left, "en")} · Extraction complete · ${translate(right, "en")}`],
    [/^(.+)ml 冷萃$/, (_, amount) => `${amount}ml cold brew`],
    [/^(.+) 配方 —— (.+)$/, (_, left, right) => `${left} recipe — ${translate(right, "en")}`],
    [/^(.+) 冲煮配方$/, (_, name) => `${name} brew recipe`],
    [/^冲煮 (\d+) 次$/, "Brewed $1 times"],
    [/^已冲煮 (\d+) 次$/, "Brewed $1 times"],
    [/^最近 (.+)$/, "Last $1"],
    [/^失败：(.+)$/, (_, detail) => `Failed: ${translate(detail, "en")}`],
    [/^提交失败：(.+)$/, (_, detail) => `Submit failed: ${translate(detail, "en")}`],
    [/^机器未就绪：(.+)$/, (_, detail) => `Machine not ready: ${translate(detail, "en")}`],
    [/^用户取消：(.+)$/, (_, detail) => `Cancelled by user: ${translate(detail, "en")}`],
    [/^上一个：(.+)$/, (_, name) => `Previous: ${translate(name, "en")}`],
    [/^下一个：(.+)$/, (_, name) => `Next: ${translate(name, "en")}`],
  ];

  const terms = {
    "粉水比": "Ratio", "理论匹配": "Target", "段数": "Stages", "静置": "Rest", "刻度": "Grind", "密度": "Density",
    "锁定": "Locked", "预浸": "Pre-infusion", "萃取": "Extraction", "退渣": "Eject grounds", "研磨": "Grind",
    "冰酿": "Cold brew", "冷萃": "Cold brew", "锅炉": "Boiler", "咖啡豆": "Beans", "牛奶": "Milk", "奶泡": "Milk foam",
    "热水": "Hot water", "水量": "Water", "水温": "Temperature", "液重": "Yield", "粉量": "Dose",
    "预检阶段终止，未下发任何冲煮指令": "stopped before submission · No brew command sent",
    "low_water": "Low water", "device_busy:busy": "Machine busy",
  };

  const replacements = { ...exact, ...terms };
  let current = "zh";
  let applying = false;
  let observer = null;

  function translate(value, language = current) {
    const source = String(value ?? "");
    if (language === "zh" || !source.trim()) return source;
    const leading = source.match(/^\s*/)[0];
    const trailing = source.match(/\s*$/)[0];
    const core = source.trim();
    if (exact[core]) return leading + exact[core] + trailing;
    let output = source;
    for (const [pattern, replacement] of patterns) {
      if (pattern.test(output)) {
        output = output.replace(pattern, replacement);
        break;
      }
    }
    for (const [zh, en] of Object.entries(replacements).sort((a, b) => b[0].length - a[0].length)) {
      output = output.split(zh).join(en);
    }
    return output;
  }

  function ignored(element) {
    return element.closest?.("[data-i18n-ignore]");
  }

  function translateTextNode(node) {
    if (!node.nodeValue.trim() || ignored(node.parentElement)) return;
    if (node.__i18nOriginal === undefined) node.__i18nOriginal = node.nodeValue;
    const next = translate(node.__i18nOriginal, current);
    if (node.nodeValue !== next) node.nodeValue = next;
  }

  function translateAttribute(element, name) {
    if (ignored(element) || !element.hasAttribute(name)) return;
    element.__i18nAttributes ||= {};
    element.__i18nPreviousAttributes ||= {};
    const value = element.getAttribute(name);
    const original = element.__i18nAttributes[name];
    const previous = element.__i18nPreviousAttributes[name];
    if (original === undefined || (previous !== undefined && value !== previous)) {
      element.__i18nAttributes[name] = value;
    }
    const next = translate(element.__i18nAttributes[name], current);
    if (value !== next) element.setAttribute(name, next);
    element.__i18nPreviousAttributes[name] = next;
  }

  function walk(root, callback) {
    if (root.nodeType === Node.TEXT_NODE) {
      callback(root);
      return;
    }
    if (![Node.ELEMENT_NODE, Node.DOCUMENT_NODE, Node.DOCUMENT_FRAGMENT_NODE].includes(root.nodeType) || ignored(root)) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      callback(node);
      node = walker.nextNode();
    }
  }

  function applyTo(root = document) {
    if (root.nodeType === Node.TEXT_NODE) {
      translateTextNode(root);
      return;
    }
    walk(root, translateTextNode);
    const elements = root.nodeType === Node.ELEMENT_NODE
      ? [root, ...root.querySelectorAll("*")]
      : [...root.querySelectorAll("*")];
    for (const element of elements) {
      for (const name of ATTRIBUTE_NAMES) translateAttribute(element, name);
    }
  }

  function updateToggle() {
    const button = document.querySelector("#language-toggle");
    if (!button) return;
    const code = document.querySelector("#language-code");
    const target = current === "zh" ? "English" : "中文";
    code.textContent = current === "zh" ? "EN" : "中";
    button.setAttribute("aria-label", `Switch to ${target}`);
    button.setAttribute("title", `Switch to ${target}`);
    button.setAttribute("aria-pressed", String(current === "en"));
    button.classList.add("switching");
    setTimeout(() => button.classList.remove("switching"), 240);
  }

  function refresh(root = document) {
    applying = true;
    try { applyTo(root); }
    finally { applying = false; }
  }

  function setLanguage(language, persist = true) {
    current = language === "en" ? "en" : "zh";
    if (persist) {
      try { localStorage.setItem(STORAGE_KEY, current); } catch {}
    }
    document.documentElement.lang = current === "en" ? "en" : "zh-CN";
    document.body.classList.toggle("lang-en", current === "en");
    refresh(document);
    updateToggle();
  }

  function observe() {
    observer = new MutationObserver((records) => {
      if (applying) return;
      applying = true;
      try {
        for (const record of records) {
          if (record.type === "characterData") translateTextNode(record.target);
          if (record.type === "attributes") translateAttribute(record.target, record.attributeName);
          for (const node of record.addedNodes) applyTo(node);
        }
      } finally {
        applying = false;
      }
    });
    observer.observe(document.body, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ATTRIBUTE_NAMES,
    });
  }

  function init() {
    let saved = "zh";
    try { saved = localStorage.getItem(STORAGE_KEY) || "zh"; } catch {}
    setLanguage(saved, false);
    observe();
    document.querySelector("#language-toggle")?.addEventListener("click", () => {
      setLanguage(current === "zh" ? "en" : "zh");
    });
  }

  window.I18N = {
    t: (value) => translate(value, current),
    setLanguage,
    refresh,
    get current() { return current; },
  };

  document.addEventListener("DOMContentLoaded", init);
})();
