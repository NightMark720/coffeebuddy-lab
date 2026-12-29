/* CoffeeBuddy Lab · 中英文界面与动态文案监听 */

(() => {
  const STORAGE_KEY = "coffeelab_language_v1";
  const ATTRIBUTE_NAMES = ["aria-label", "title", "placeholder", "alt"];
  const exact = {
    "CoffeeBuddy Lab v0.4.2 — 饮品 / 调节 / 豆仓": "CoffeeBuddy Lab v0.4.2 — Drinks / Tune / Beans",
    "饮品": "Drinks", "调节": "Tune", "豆仓": "Beans",
    "授权已失效，请退出后重新登录": "Authorization expired. Sign out and sign back in.",
    "刷新设备以查看已绑定的咖啡机": "Refresh to see your paired machines",
    "咖啡机连接": "Machine connection", "直接连接": "Direct", "我的咖啡机": "My machines",
    "刷新设备": "Refresh", "登录 CoffeeBuddy ↗": "Sign in to CoffeeBuddy ↗",
    "六位配对码": "6-digit code", "配对": "Pair", "＋ 配对咖啡机": "+ Pair machine",
    "取消配对": "Cancel pairing", "退出登录": "Sign out", "连接咖啡机": "Connect machine",
    "请从右上角选择咖啡机": "Choose a machine at the top right",
    "连接已变更，请刷新页面后重试": "Connection changed. Refresh and try again.",
    "请从右上角登录 CoffeeBuddy": "Sign in to CoffeeBuddy at the top right",
    "未找到 Codex CLI，请使用直接连接": "Codex CLI unavailable. Choose Direct.",
    "无法访问本机凭据存储": "Credential store unavailable", "请输入六位配对码": "Enter the six-digit code",
    "配对尚未确认，请刷新设备或用原配对码查账": "Pairing unconfirmed. Refresh or check with the original code.",
    "请先退出当前账号": "Sign out first", "连接失败，请检查网络与授权": "Check your network and authorization",
    "还没有绑定咖啡机": "No paired machines", "仅本次运行有效": "Signed in until Lab stops",
    "已退出本机，远端撤销未确认": "Signed out locally. Remote revocation unconfirmed.",
    "正在连接…": "Connecting…", "登录未完成，请重试": "Sign-in incomplete. Try again.", "选择": "Select",
    "冲煮前核对设备": "Checked before brewing",
    "已绑定多台机器，请在本机设置 COFFEEBUDDY_DEVICE_ID 后重启 Lab": "Multiple machines paired. Set COFFEEBUDDY_DEVICE_ID locally and restart Lab.",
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
    "冷萃模式": "Cold brew mode", "滴滤模式": "Drip coffee mode", "冲泡方法 +": "Brew method +",
    "TEMP 目标水温": "TARGET TEMP", "滴滤": "Drip coffee", "滴滤中": "Brewing drip coffee", "总进水量": "Total water input", "进水": "water input",
    "启用预浸": "Enable pre-infusion", "预浸水量": "Pre-infusion water", "预浸静置": "Pre-infusion rest",
    "配方参数超出范围，请先在调节页修正": "Recipe parameters are outside the supported range. Adjust them in Tune.",
    "预浸需使用整数，水量须小于总水量，静置须为 1–120 秒": "Use whole numbers for pre-infusion. Water must be below the total. Rest for 1–120 s.",
    "添加节点": "Add stage", "重置": "Reset", "拖动节点调压 · 双击节点删除": "Drag to adjust · Double-click to remove",
    "参数 *": "Parameters *", "调节研磨度": "Adjust grind", "研磨度": "Grind", "奶泡密度": "Foam density",
    "研磨度 GRIND": "Grind", "奶泡密度 FOAM": "Foam density", "后加热水 HOT WATER": "Added hot water",
    "热水温度 TEMP": "Hot-water temperature", "冷萃时间 TIME": "Cold-brew time",
    "调节奶泡密度": "Adjust foam density", "保存饮品配方": "Save recipe",
    "支豆": "beans", "卡片随冲煮记录自动生成 · 占位卡待真实数据替换": "Cards follow brew history · Placeholders await live data",
    "当前豆子": "Current beans", "模拟数据": "Simulation", "当前步骤": "Current step", "准备中": "Preparing",
    "当前豆子 · {bean}": "Current beans · {bean}",
    "选择当前饮品使用的咖啡豆，当前为{bean}": "Choose beans for this drink. Current: {bean}",
    "查看{bean}咖啡豆详细信息": "View {bean} bean details",
    "关闭{bean}介绍": "Close {bean} details",
    "删除{bean}": "Delete {bean}",
    "再次点击确认删除{bean}": "Click again to delete {bean}",
    "删除卡片": "Delete card",
    "删除「{drink}」？已保存的冲煮记录会保留。": "Delete “{drink}”? Your saved brew history will be kept.",
    "冲煮中或等待确认时无法删除卡片。": "You can’t delete a card while its brew is running or awaiting confirmation.",
    "删除卡片失败，请检查本地服务后重试。": "Could not delete the card. Check the local server and try again.",
    "{drink} 参数冲泡确认卡": "{drink} brew parameter check",
    "杯子已放好，确认冲泡": "Cup in place · Start brew",
    "正在核对机器和配方…": "Checking machine and recipe…",
    "{machine} · {drink}\n\n{summary}\n\n请将杯子放在出液口下方。确认后立即启动本杯。":
      "{machine} · {drink}\n\n{summary}\n\nPlace your cup under the outlet. Confirm to start this brew immediately.",
    "正在确认本杯": "Confirming brew", "等待接单": "Queued", "正在核对机器状态": "Checking machine",
    "方案已过期，请重新确认": "Recipe expired. Review it again.",
    "启动结果未明，请勿重复冲泡": "Start unconfirmed. Do not brew again.",
    "配方不可用，请检查参数": "Recipe unavailable. Check the settings.",
    "这台咖啡机不支持当前配方参数": "This machine does not support these recipe settings.",
    "未能生成冲煮方案，请稍后再试": "Could not prepare the brew plan. Try again later.",
    "无法获取方案，请检查 CoffeeBuddy 连接": "Recipe unavailable. Check the CoffeeBuddy connection.",
    "确认失败，请重新核对方案": "Confirmation failed. Review the recipe again.",
    "机器拒绝本次启动": "Machine rejected the start request", "机器报告冲煮失败": "Machine reported a failed brew",
    "启动前检查失败，未发送指令": "Preflight failed. No start command was sent.",
    "未确认出杯": "Brew not confirmed", "请求过于频繁，请稍后再试": "Too many requests. Try again later.",
    "温度": "Temperature", "时间": "Time", "取消": "Cancel", "关闭": "Close",
    "处理法": "PROCESS", "烘焙度": "ROAST", "海拔": "ALTITUDE", "豆种": "VARIETY",
    "萃取完成 · 风味峰值": "Extraction complete · Peak flavor", "分享参数": "Share recipe",
    "复制配方 JSON": "Copy recipe JSON", "确认真机冲煮": "Confirm live brew",
    "自定义名称": "Custom name", "例如：晨光拿铁": "e.g. Morning Latte", "选择饮品卡类型": "Choose card style",
    "风味分类": "Flavor category", "全部": "All", "水果": "Fruit", "花香": "Floral",
    "甜感": "Sweet", "香料": "Spices", "茶酒": "Tea & wine",
    "包装款式": "Packaging", "大袋 500 g": "Large bag 500 g", "中袋 250 g": "Medium bag 250 g",
    "小袋 125 g": "Small bag 125 g", "铁罐 250 g": "Tin 250 g", "瓶装": "Bottle",
    "上一页贴纸": "Previous stickers", "下一页贴纸": "Next stickers", "取消替换": "Cancel swap",
    "编辑咖啡豆": "Edit beans", "编辑包装": "Edit pack", "恢复自动排版": "Reset sticker layout",
    "更换贴纸": "Swap sticker", "例如：花魁": "e.g. Hambela", "蜜桃、红茶、佛手柑": "Peach, black tea, bergamot",
    "选择贴纸后可拖动或用方向键移动": "Select a sticker and drag or use the arrow keys to move it.",
    "最多填写 8 种风味": "Enter up to 8 flavor notes",
    "添加咖啡豆": "Add beans", "咖啡豆名称": "Bean name", "产地": "Origin", "风味（用逗号分隔）": "Flavor notes (comma separated)",
    "个人库写入失败，请重试。": "Could not save to your library. Try again.",
    "冲煮记录待保存，个人库恢复后将补录。": "Brew record pending. It will be saved when the library is available.",
    "页面与本地服务版本不匹配，请重启本地服务并刷新页面。": "The page and local server versions do not match. Restart the local server and refresh the page.",
    "个人库暂时无法读取，请检查本地服务后刷新。": "Could not load your library. Check the local server and refresh.",
    "请输入饮品名称": "Enter a drink name", "生成饮品卡": "Create drink card",
    "关闭卡面自定义": "Close card customizer", "上一个素材": "Previous asset", "下一个素材": "Next asset",
    "上一个": "Previous", "下一个": "Next", "保存": "Save",
    "贴纸册": "Sticker book", "咖啡豆": "Coffee beans", "风味": "Flavors",
    "卡面操作": "Card tools", "撤销": "Undo", "重做": "Redo", "恢复初始卡面": "Reset card",
    "导出卡面": "Export", "导出卡面 PNG": "Export card as PNG", "卡面导出失败，请重试。": "Could not export the card. Try again.",
    "上一页风味": "Previous flavors", "下一页风味": "Next flavors",
    "卡面预览，选中贴纸后用方向键移动，回车贴好，Esc 取消": "Card preview. Use the arrow keys to move a selected sticker, Enter to place it, and Escape to cancel.",
    "已贴好{item}": "Placed {item}", "已移除{item}": "Removed {item}",
    "杯型": "Cup", "装饰": "Decor", "色纸": "Paper",
    "经典杯碟 A": "Classic cup A", "宽低杯 B": "Wide cup B", "无柄杯 C": "Handleless cup C",
    "五粒咖啡豆 A": "Five beans A", "三粒咖啡豆 B": "Three beans B", "五粒咖啡豆 C": "Five beans C",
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
    "查看冲煮进度": "View brew progress", "正在入队": "Queuing", "等待时间": "Wait time",
    "蒸汽准备中": "Preparing steam", "蒸汽阶段": "Steam stage", "奶泡 · 蒸汽阶段": "Milk · Steam stage",
    "蒸汽用时": "Steam time", "奶泡用时": "Frothing time", "锅炉温度": "Boiler temperature",
    "清洁中": "Cleaning", "清洁用时": "Cleaning time", "等待完成确认": "Awaiting completion confirmation",
    "预热用时": "Preheat time", "工作用时": "Brew time", "机器进度": "Machine", "估算进度": "Estimate",
    "本机计时 · {clock}": "Local timer · {clock}",
    "本机计时 · 首次工作至完成": "Local timer · First activity to completion",
    "本机计时 · 确认至完成": "Local timer · Confirmation to completion",
    "正在提交启动请求": "Sending start request",
    "已中止": "Stopped", "等待机器确认": "Awaiting machine confirmation", "正在重新连接": "Reconnecting",
    "回执更新延迟": "Awaiting update", "入队结果未知，请核对队列": "Queue status unknown. Check the queue.",
    "后台运行": "Run in background", "未知原因": "Unknown reason",
    "真机 · 待开始": "Live · Queued", "真机 · 已接单": "Live · Claimed", "真机": "Live", "真机执行中": "Live brewing",
    "已接单 · 连接机器": "Claimed · Connecting", "预备冲煮方案": "Preparing recipe", "冲煮中": "Brewing",
    "方案已下发": "Recipe submitted", "启动请求已提交，等待机器接收": "Start submitted · Waiting for machine",
    "浓缩萃取中": "Extracting espresso", "退渣清理中": "Ejecting grounds", "冲煮完成": "Brew complete",
    "锅炉预热中": "Preheating the boiler", "锅炉加热中": "Heating the boiler", "等待机器就绪": "Waiting for the machine",
    "研磨中": "Grinding", "预浸中": "Pre-infusing", "萃取中": "Extracting", "排渣中": "Ejecting grounds", "退渣中": "Ejecting grounds",
    "奶泡中": "Frothing milk", "打奶泡中": "Frothing milk", "注奶中": "Dispensing milk", "注热水中": "Dispensing hot water",
    "冷萃中": "Cold brewing", "清理中": "Cleaning", "预热中": "Preheating", "加热中": "Heating",
    "CoffeeBuddy 账号未绑定咖啡机": "No coffee machine is paired with this CoffeeBuddy account",
    "绑定了多台机器且任务未指定目标": "Multiple coffee machines are paired. Select one for this brew.",
    "设备离线、忙碌或不可用": "The machine is offline, busy, or unavailable",
    "设备未就绪": "The machine is not ready", "未找到 Lab 队列任务，未冲煮": "No Lab brew is queued",
    "缺水": "Low water", "缺豆": "Low beans", "渣盒已满": "Grounds bin full", "渣盒未安装": "Grounds bin missing",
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
    "TARGET 方案目标": "PLAN TARGETS", "SOURCE 配方来源": "RECIPE SOURCE", "METHOD 冲煮方式": "METHOD",
    "机器基线方案": "Machine baseline recipe", "机器个人方案": "Machine personal recipe",
    "机器菜单方案": "Machine menu recipe", "结构化配方方案": "Structured recipe",
    "本地展示预设": "Local preset", "历史保存参数": "Archived parameters", "模拟演示参数": "Simulation parameters",
    "PARAMS 参数": "PARAMETERS", "未收到结构化目标参数": "No structured targets received",
    "WATER 萃取进水量": "EXTRACTION WATER INPUT", "YIELD 目标液重": "TARGET YIELD",
    "PROFILE 分段目标": "STAGE TARGETS", "ORDER 奶咖顺序": "MILK AND COFFEE ORDER",
    "先奶泡，后咖啡": "Milk foam first", "先咖啡，后奶泡": "Coffee first", "TIME 模拟时长": "SIMULATION TIME",
    "YIELD 推导液重": "CALCULATED YIELD", "编辑起点 · 本杯方案与本地参数": "Editing from plan targets and local settings",
    "编辑起点 · 本地展示预设": "Editing from local preset",
    "阶段进水、粉量和液重需要核对，请在调节页确认参数并保存。": "Check the stage volumes, dose and yield in the editor, then save the recipe.",
    "自定义奶泡（从 0 开始）": "Custom milk foam (start at 0)",
    "切换杯型": "Switch cup", "切换装饰": "Switch decor", "切换色纸": "Switch paper",
  };

  const patterns = [
    [/^(杯型|装饰) ([ABC])$/, (_, kind, variant) => `${translate(kind, "en")} ${variant}`],
    [/^(在线|离线) · 锅炉 (.+)$/, (_, status, temp) => `${status === "在线" ? "Online" : "Offline"} · Boiler ${temp}`],
    [/^(.+)手绘咖啡包装$/, (_, name) => `${translate(name, "en")} illustrated coffee pack`],
    [/^当前 (P\d+) · 压力拖动曲线$/, "Current $1 · Drag the curve to adjust pressure"],
    [/^粉水比 (.+) · 理论匹配 ([\d.]+ ml)(?: ✓|（差 ([+-]?\d+)）) · 段数 (.+)$/, (_, ratio, target, difference, stages) =>
      `Ratio ${ratio} · Target ${target}${difference ? ` (difference ${difference} mL)` : " ✓"} · Stages ${stages}`],
    [/^(杯型|装饰|色纸)：(.+)$/, (_, label, name) => `${translate(label, "en")}: ${translate(name, "en")}`],
    [/^(.+) · 密度 (.+)$/, (_, left, value) => `${translate(left, "en")} · Density ${value}`],
    [/^(.+) · 刻度 (.+)$/, (_, left, value) => `${translate(left, "en")} · Grind ${value}`],
    [/^(.+) · 静置(\d+)s$/, (_, left, value) => `${translate(left, "en")} · Rest ${value}s`],
    [/^冰酿 (\d+)h · 刻度 (\d+)$/, (_, hours, grind) => `Cold brew ${hours}h · Grind ${grind}`],
    [/^(.+) · 萃取完成 · (.+)$/, (_, left, right) => `${translate(left, "en")} · Extraction complete · ${translate(right, "en")}`],
    [/^(.+)ml 冷萃$/, (_, amount) => `${amount}ml cold brew`],
    [/^(.+) 配方 —— (.+)$/, (_, left, right) => `${left} recipe — ${translate(right, "en")}`],
    [/^(.+) 冲煮配方$/, (_, name) => `${name} brew recipe`],
    [/^(?:已)?冲煮 (\d+) 次$/, (_, count) => `Brewed ${count} ${count === "1" ? "time" : "times"}`],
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

  // 单字素材名只作整词匹配，避免翻译用户输入中的部分文字。
  const stickerNames = new Map(Object.values(BEAN_ASSETS).flat().map(item => [item.name, item.en]));
  const replacements = Object.entries({ ...exact, ...terms }).sort((a, b) => b[0].length - a[0].length);
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  let current = "zh";
  let applying = false;
  let observer = null;

  function translate(value, language = current) {
    const source = String(value ?? "");
    if (language === "zh" || !source.trim()) return source;
    const leading = source.match(/^\s*/)[0];
    const trailing = source.match(/\s*$/)[0];
    const core = source.trim().replace(/[^\S\n]+/g, " ");
    if (hasOwn(exact, core)) return leading + exact[core] + trailing;
    if (stickerNames.has(core)) return leading + stickerNames.get(core) + trailing;
    for (const [pattern, replacement] of patterns) {
      if (pattern.test(core)) return leading + core.replace(pattern, replacement) + trailing;
    }
    let output = core;
    for (const [zh, en] of replacements) {
      output = output.split(zh).join(en);
    }
    return output === core ? source : leading + output + trailing;
  }

  function format(source, fields = {}) {
    return translate(source).replace(/\{(\w+)\}/g, (placeholder, key) => {
      if (!hasOwn(fields, key)) return placeholder;
      const value = fields[key];
      return Array.isArray(value) ? value[current === "en" ? 1 : 0] : value;
    });
  }

  function ignored(element) {
    return element?.closest?.("[data-i18n-ignore]");
  }

  function translateTextNode(node) {
    if (ignored(node.parentElement)) return;
    if (node.__i18nOriginal === undefined && !node.nodeValue.trim()) return;
    if (node.__i18nRendered !== node.nodeValue) node.__i18nOriginal = node.nodeValue;
    const next = format(node.__i18nOriginal, node.__i18nFields);
    node.__i18nRendered = next;
    if (node.nodeValue !== next) node.nodeValue = next;
  }

  function translateAttribute(element, name) {
    if (ignored(element) || !element.hasAttribute(name)) return;
    element.__i18nAttributes ||= {};
    const value = element.getAttribute(name);
    let record = element.__i18nAttributes[name];
    if (!record || record.rendered !== value) {
      record = element.__i18nAttributes[name] = { source: value };
    }
    record.rendered = format(record.source, record.fields);
    if (value !== record.rendered) element.setAttribute(name, record.rendered);
  }

  function text(element, source, fields) {
    const rendered = format(source, fields);
    const node = document.createTextNode(rendered);
    node.__i18nOriginal = source;
    node.__i18nRendered = rendered;
    node.__i18nFields = fields;
    element.replaceChildren(node);
  }

  function attribute(element, name, source, fields) {
    element.__i18nAttributes ||= {};
    const rendered = format(source, fields);
    element.__i18nAttributes[name] = { source, fields, rendered };
    if (element.getAttribute(name) !== rendered) element.setAttribute(name, rendered);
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
    const target = current === "zh" ? "English" : "Chinese";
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
    t: translate,
    text,
    attribute,
    setLanguage,
    refresh,
    get current() { return current; },
  };

  document.addEventListener("DOMContentLoaded", init);
})();
