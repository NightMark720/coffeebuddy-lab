# 安装、连接与升级

想让 Agent 代为操作，可复制[分步提示词](install-prompt.md)。只用本机面板，完成第一节即可。

## 启动本机面板

正式版 ZIP 直接按 [README](../README.md) 解压启动，建议 Python 3.11 或更新版本。下方 Git 命令只适用于希望跟随 main 分支的开发者。

```bash
git clone https://github.com/NightMark720/coffeebuddy-lab.git
cd coffeebuddy-lab
python3 server.py
```

- Windows 可用 `py -3 server.py`。已装 npm 的环境也可以运行 `npm run dev`，它会调用 `python3 server.py`。
- 服务运行时保持终端打开，浏览器访问 <http://127.0.0.1:7100>。不要直接双击 HTML。只在本机回环地址运行，避免将个人库、队列或控制接口暴露到网络。
- 如果端口已被其他应用占用，用 `python3 server.py --port 7101`，对应打开 <http://127.0.0.1:7101>。
- 点击饮品卡上的「模拟演示」检查交互。切到豆仓，确认能看到包装。个人库读取成功时，同源的 `GET /api/library` 返回 `ok` 为真。请勿分享响应正文。
- 等冲煮结束、确认没有待处理任务后，在运行服务的终端按 Ctrl+C 停止。

## 连接真机

### 1. 选择连接方式

v0.4.2 提供两条路径。首次运行没有 Codex 时默认使用直接连接。检测到 Codex CLI 时默认保留原通道。手动切换后本机会记住选择，切换不会复制授权或撤销另一个通道的登录。

**直接连接（OAuth）**

1. 打开右上角咖啡机菜单，选择「直接连接」→「登录 CoffeeBuddy」。浏览器会转到 CoffeeBuddy 官方授权页，请本人完成授权。授权请求 5 分钟内有效，保持本机服务和访问地址不变。
2. 返回 Lab 后查看设备列表。服务只在本机处理授权码，凭据不会交给 Agent 或保存在配方库中。
3. 需要换账号时，确保没有未完成的冲煮或待确认方案。在「直接连接」下退出登录，再登录目标账号。退出不会解除咖啡机与账号的绑定。

默认使用 Python 标准库和系统 HTTPS 证书。若 Python 缺少 CA 证书，使用同一解释器运行 `python3 -m pip install certifi`。不要关闭证书校验。

希望跨重启保持登录的 macOS / Windows 用户，可在运行 Lab 的 Python 环境安装 `python3 -m pip install keyring`，重启并重新登录。Windows 上使用 `py -3 -m pip`。系统凭据存储可用且授权服务返回刷新令牌时，Lab 只在系统钥匙串或 Windows 凭据管理器保存续期凭据。显示「仅本次运行有效」时，停止服务后需重新登录。

**Codex CLI（沿用已有授权）**

Lab 在启动服务的同一个系统用户和环境下调用 Codex CLI。请在启动 Lab 的终端检查以下命令。缺少 CLI 时，先按 [Codex CLI 安装指南](https://developers.openai.com/codex/cli/)安装并登录。

```bash
codex --version
codex app-server --help
codex mcp get coffeebuddy
```

真机面板依赖支持 `mcpServer/tool/call` 的 `codex app-server --stdio`。其他 Agent 可以帮助安装，但仅在其他客户端添加 MCP 无法为此进程授权。聊天使用的 [CoffeeBuddy Skill](https://cmap.citaly.com/skills/coffeebuddy/SKILL.md) 可选。

**配置 Codex 中的 CoffeeBuddy MCP**

仅当 `coffeebuddy` 尚未添加时运行下面的命令。如果同名服务地址不同，先核对配置。

```bash
codex mcp add coffeebuddy --url https://cmap.citaly.com/mcp
```

如果还未授权，执行 `codex mcp login coffeebuddy`，在浏览器中登录绑定咖啡机的账号。不要将授权令牌、配对码或完整配置贴到公开仓库。

### 2. 核对设备

在右上角点「刷新设备」。直接连接登录返回时会自动读取一次。请检查当前账号和机器名。

| 绑定情况 | 操作 |
| --- | --- |
| 未绑定 | 选择「＋ 配对咖啡机」，由本人输入机器显示的六位配对码并点击「配对」。 |
| 仅一台 | 可直接使用。获取方案时仍会检查在线和就绪状态。 |
| 多台 | 点击目标设备。未指定目标时，即使只有一台在线也不会猜选。 |

配对结果未确认时先刷新列表。同一服务进程、同一通道下，10 分钟内再次提交相同配对码只查原请求。不要反复解绑或重新配对。若设备列表仍为空，请先核对登录账号。

手动选择在当前标签页和当前服务会话中使用。未手动选择时仍可通过启动环境的 `COFFEEBUDDY_DEVICE_ID` 指定默认设备。指定的设备不可用时不会改选。展示方案后，机器与配方锁定至取消或过期。不要在有任务时切换账号。

安装自检到设备列表即可。无需发送冲煮请求、配置定时任务或启用钩子。

### 3. 需要出杯时

在饮品卡点击「真机冲煮」。核对机器名和配方，确保物料充足、杯子已放在出液口下，再亲自点击「杯子已放好，确认冲泡」。取消或让方案过期均不会启动。启动后的「后台运行」只收起面板。

## 升级与备份

v0.4.2 的「删除卡片」会在个人库中保留原配方并单独标记删除状态。回到旧版后，旧版会再次显示这些卡片。重新使用 v0.4.2 和同一份个人库时，它们仍会隐藏。

**Windows、macOS 的 ZIP 安装**

1. 核对旧版没有待确认、未完成或结果未明的任务。等冲煮结束后，在旧版运行窗口按 Ctrl+C 停止 Lab。
2. 备份个人库。Windows 可在文件资源管理器打开 `%LOCALAPPDATA%\CoffeeBuddy Lab\`，macOS 可用 Finder「前往文件夹」打开 `~/Library/Application Support/CoffeeBuddy Lab/`。如原来设置了 `COFFEEBUDDY_LAB_DATA_DIR`，从原数据目录取文件。若目录已有 `library.sqlite3`，将它复制到另一个位置。
3. 下载 v0.4.2 安装包，完整解压到新的可写目录并保留旧目录。Windows 用「全部解压缩」后双击 `Start-Windows.cmd`。macOS 双击 ZIP 解压后运行 `Start-macOS.command`。若双击方式无法使用，请在新目录中按 [README](../README.md#先试一杯)用终端启动。
4. 沿用原系统用户、数据目录、端口和浏览器，确认标签页显示 v0.4.2，并检查豆仓、配方和卡面。保持同一完整地址，旧浏览器数据迁移时才能找到原来源。若只想试用，启动前将 `COFFEEBUDDY_LAB_DATA_DIR` 指向新程序目录外的空目录，并用新的浏览器配置文件。
5. 如需回到旧版，先停止新版，再从旧目录沿用原端口启动。升级前的备份只包含备份时的数据，直接恢复会丢失之后新增的记录。恢复备份前先保留当前库的副本。

**Git 用户**

1. 在项目目录执行 `git status --short --branch` 和 `git remote get-url origin`。确认是本仓库的 `main` 且无本地改动。有改动先保留现场，避免覆盖。
2. 等所有任务结束。若结果未明，先核实原任务。停止 Lab，将[个人库目录](../README.md#本机个人库)中的 `library.sqlite3` 备份到仓库外。
3. 在原目录执行 `git pull --ff-only origin main`。分支分叉时停止更新，保留本地提交。
4. 执行 `python3 -B -m unittest discover -s tests -v`。成功后使用原系统用户、环境变量和端口启动，刷新页面核对卡面、配方和豆仓。首次从旧版迁移时请使用原浏览器和完整地址。

个人库按电脑登录用户存放。更换 CoffeeBuddy 授权账号不会自动切换配方库。如需分开保存，可将 `COFFEEBUDDY_LAB_DATA_DIR` 指向不同的仓库外目录。不要把数据库、`brew-requests/`、`bridge/` 运行文件或 OAuth 凭据放进 Git。

## 常见问题

| 现象 | 先检查 |
| --- | --- |
| 面板能打开，真机方案获取失败 | 核对当前连接方式。直连请检查 HTTPS 证书、授权和设备，Codex 通道请检查 CLI、MCP 名称及授权。 |
| Codex 通道需要改用另一个账号 | 确认没有在途任务后停止服务，执行 `codex mcp logout coffeebuddy` 再执行 `codex mcp login coffeebuddy`。浏览器中选新账号，重新核对绑定及本机设备设置。 |
| 更新后个人数据看似丢失 | 先检查系统用户、数据目录、原浏览器与端口。不要用空库覆盖备份。 |
| 方案过期 | 尚未确认的方案可关闭后重新获取。 |
| 已确认但结果未明 | 只核对原任务，保留本机记录。不要重复点击、手动改队列或另发启动命令。 |

[返回 README](../README.md) · [执行器与任务计时](executor-prompt.md)
