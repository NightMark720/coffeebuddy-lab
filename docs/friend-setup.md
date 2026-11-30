# 朋友上手指南

把 CoffeeBuddy Lab 跑在自己的 Citaly 咖啡机上，只需要三步：改配置 → 起服务 → 连 agent。

> 懒人版：直接把 [`docs/install-prompt.md`](./install-prompt.md) 里的提示词粘给你的 agent，全自动部署，只需人工念一次配对码、点一次授权。

## 第 0 步：改配置（可跳过）

只有一台机器时不用修改。需要切换多台机器时，编辑 `js/data.js` 里的 `MACHINES` 数组，按现有对象的格式增加设备并修改 `id`、`name`（设备 ID 在 CoffeeBuddy App「设备信息」页可以看到）。

页面右上角点击机器名即可切换，选择会保存在当前浏览器，之后的真机冲煮任务会提交到所选设备。冲煮进行中会暂时锁定切换，避免混淆正在执行的机器。页面未提交设备 ID 时，`server.py` 会使用 `MACHINES` 首项，无需再单独修改服务端。

## 第 1 步：起桥接服务（必做）

```bash
npm run dev        # 打开 http://127.0.0.1:7100
# 也可以直接运行：python3 server.py
```

需要更换端口时：

```bash
npm run dev -- --host 127.0.0.1 --port 7101
```

- 只用卡片 / 参数调节 / 模拟冲煮：到此为止，不用配 agent。
- 要真机冲煮：继续下面第 2 步，四条路选一条。

### 页面快速上手

- **选豆**：饮品页左下包装支持 hover／键盘聚焦开口预览；点击进入迷你豆仓，可用鼠标滚轮或触控板横向浏览。选择结果按饮品保存在当前浏览器。
- **调节与保存**：从顶部「调节」或饮品展开页的「调节参数」进入。四环依次控制奶泡量／牛奶、粉量、水温和液重；保存前核对 BREW CHECK 确认卡。
- **图像动作**：展开页的冲煮、调节、模拟和合上默认显示静态图，hover／键盘聚焦时播放动画；系统开启“减少动态效果”时保持静态。
- **包装素材**：`assets/bean_*_package.webp` 是默认包装，`assets/bean_*_open.webp` 是对应开口状态。每款豆子使用自己的素材，不要互相替换。

## 第 2 步：真机冲煮，四条路选一条

所有路径都依赖同一个 coffeebuddy MCP 服务：`https://cmap.citaly.com/mcp`（Streamable HTTP + OAuth，首次连接会引导登录你自己的 CoffeeBuddy 账号）。

### 路径 A：当前聊天执行（推荐，任意 agent 零配置）

HTML 负责交互和参数，当前聊天窗口负责冲泡分发——页面调好参数点「真机冲煮」后，回聊天说一句「开始」即可，进度实时回传页面。也支持直接说「冲一杯浓缩」下单。机器自动发现，无需填设备 ID。

1. 在 agent 里添加 MCP 服务 `https://cmap.citaly.com/mcp`，完成 OAuth 登录
2. 用六位配对码绑定自己的机器（在机器的配对界面找）
3. 粘贴这段启动词（一次即可，之后长期有效）：

```
你是我的咖啡机助手。我的 Citaly 咖啡机已绑定在 coffeebuddy 里。项目目录在 <你的项目绝对路径>。

来源锁定：凡是我从 CoffeeBuddy Lab 页面、bridge/queue.jsonl 或本地 agent 钩子发起的任务，只能走 A 队列模式，禁止转成 B 直点，禁止绕过页面确认和队列直接调用 prepare_brew / start_brew。没有匹配的 pending job 时不得冲煮；存在 pending / claimed Lab job 时，不得另起一杯直点。
两种用法：
A. 队列模式：我已在页面（项目目录起的 http://127.0.0.1:7100）调好参数并点了「真机冲煮」，任务在 bridge/queue.jsonl 里。
   我说「开始」时：读取队列认领第一条 pending job，严格按 docs/executor-prompt.md 的【第 3 步】到【第 7 步】执行（机器发现与预检 → prepare_brew → start_brew → 每 3 秒查进度写入 bridge/status.json → 终态）。页面会实时显示进度。
B. 直点模式：仅在没有任何 pending / claimed Lab job、且我明确在聊天中单独点单时使用。我说「冲一杯 XX」时：list_devices 找到我的机器（只有一台就直接用），get_device_context 预检（在线、空闲、ready=true 且无 blockers），prepare_brew（recipe_key 用菜单名），等我确认杯子放好再 start_brew，然后每 3 秒 get_command_result 报进度。
安全要求：任何提交不确定时只重查不重复提交；任务认领后必须在 status.json 写进度；只冲队列里有的或我点名的饮品。
```

之后：页面点按钮 → 回来说「开始」；或随口说「冲一杯浓缩」。

### 路径 B：agent 自带定时任务（页面点按钮全自动）

适合 Kimi Work、WorkBuddy 等支持定时任务 + MCP 的平台。

1. 在 agent 平台添加 coffeebuddy 服务（同路径 A 的第 1、2 步）
2. 新建定时任务：每分钟执行，提示词直接粘贴 [`docs/executor-prompt.md`](./executor-prompt.md) 里的代码块（无需修改，机器自动发现）
3. 若定时任务有「工作目录」设置，设为项目根目录；没有的话，把提示词里所有 `bridge/` 相对路径改成项目根的绝对路径
4. 页面点「真机冲煮」→ 确认杯子 → 等进度遮罩走完

注意：任务每分钟运行一次检查队列，空闲一轮约 7 秒。不冲咖啡时建议停用任务（点任务卡片或叫 Kimi 停用），页面提交的任务会在队列里等着，重新启用后 1 分钟内接走，不会丢。

### 路径 C：系统 cron + 任意 agent（页面点按钮全自动）

适合会一点命令行的朋友。以 Codex 为例：

1. `~/.codex/config.toml` 添加：

```toml
[mcp_servers.coffeebuddy]
url = "https://cmap.citaly.com/mcp"
```

2. 首次在 Codex 里调用 coffeebuddy 工具完成 OAuth 登录和机器绑定
3. crontab 加一条（把路径换成你的项目路径）：

```
* * * * * cd /你的路径/coffee-lab && codex exec --sandbox read-only "你是 CoffeeBuddy Lab 真机冲煮执行器。严格按 docs/executor-prompt.md 的【执行器提示词】执行一轮队列消费，机器自动发现，不要有多余动作。" >> /tmp/coffee-executor.log 2>&1
```

页面体验和路径 B 一致。

### 路径 D：本地 agent 钩子（WorkBuddy / Codex CLI，秒级全自动）

适合 WorkBuddy（CodeBuddy CLI）等定时粒度太粗、但支持非交互执行的平台。**零定时任务，点击后秒级下发**。

1. 完成路径 A 第 1、2 步（MCP 登录 + 绑定机器）
2. 启用钩子：

```bash
cp bridge/agent-hook.example.sh bridge/agent-hook.sh
chmod +x bridge/agent-hook.sh
```

3. 打开页面点「真机冲煮」→ `server.py` 收到请求后立即唤起本地 agent 执行，进度照常回传页面

注意：

- 钩子与定时执行器**同时开着也安全**：执行器提示词内置「钩子优先」规则，检测到 `bridge/agent-hook.sh` 会自动让路
- 示例脚本里 `codebuddy -p -y` 的 `-y` 表示跳过执行权限确认，请知悉含义后使用；Codex 用户脚本里有现成备选行

## 常见问题

- **页面缩略图裂了？** 确认是从仓库完整克隆的，`assets/` 目录在。
- **内嵌预览点击「真机冲煮」没反应？** 请拉取当前版本。页面已改用内置确认框和轻提示，不再依赖 WebView 可能屏蔽的原生 `confirm()` / `alert()`。
- **更新后仍像旧版？** 本地 CSS、JS 引用已带版本号；继续修改前端时同步更新 `index.html` 中的 `?v=` 参数，再刷新预览。
- **旧版本 agent 绕过 Lab 直接冲煮？** 拉取当前版本后，路径 A 重新粘贴启动词，路径 B／C 更新执行器提示词；路径 D 还需重新复制 `bridge/agent-hook.example.sh` 为 `bridge/agent-hook.sh` 并赋予执行权限。已有的 `agent-hook.sh` 不会随 `git pull` 自动更新。
- **确认真机冲煮后机器不动？** 当前聊天执行路径需要再回聊天发送「开始」；确认框和进度页都会提示。需要点击后自动执行时，选择上面的本地钩子或定时任务。
- **真机冲煮报错「水量与目标液重不匹配」？** 自定义配方需满足：各段水量之和 = 目标液重 + 2 × 粉量。页面侧已自动配平；路径 A 手搓配方时自己算一下。
- **不想用了？** 停掉 `server.py` 和定时任务即可，机器不受影响。
