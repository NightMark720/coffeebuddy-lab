# 安装、连接与升级

想让 Agent 代为操作，可复制[分步提示词](install-prompt.md)。只用本机面板，完成第一节即可。

## 启动本机面板

准备 Git 和 Python 3。若已下载 ZIP，解压后在含有 `server.py` 的目录执行最后一行。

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

### 1. 检查运行环境

Lab 在启动服务的同一个系统用户和环境下调用 Codex CLI。请在启动 Lab 的终端检查以下命令。缺少 CLI 时，先按 [Codex CLI 安装指南](https://developers.openai.com/codex/cli/)安装并登录。

```bash
codex --version
codex app-server --help
codex mcp get coffeebuddy
```

真机面板依赖支持 `mcpServer/tool/call` 的 `codex app-server --stdio`。其他 Agent 可以帮助安装，但仅在其他客户端添加 MCP 无法为此进程授权。聊天使用的 [CoffeeBuddy Skill](https://cmap.citaly.com/skills/coffeebuddy/SKILL.md) 可选。

### 2. 配置 CoffeeBuddy MCP

仅当 `coffeebuddy` 尚未添加时运行下面的命令。如果同名服务地址不同，先核对配置。

```bash
codex mcp add coffeebuddy --url https://cmap.citaly.com/mcp
```

如果还未授权，执行 `codex mcp login coffeebuddy`，在浏览器中登录绑定咖啡机的账号。不要将授权令牌、配对码或完整配置贴到公开仓库。

### 3. 核对绑定和目标设备

请已连接的 Agent 只读调用 `list_devices`。若刚添加 MCP，可能需要重新打开 Agent 会话。

| 绑定情况 | 操作 |
| --- | --- |
| 未绑定 | 用目标账号完成 CoffeeBuddy 配对，再次查看设备列表。换账号前先核对原绑定关系。 |
| 仅一台 | 保持默认设置。获取方案时自动匹配该设备。 |
| 多台 | 明确选择目标，由启动 Lab 的进程设置 `COFFEEBUDDY_DEVICE_ID`。即使只有一台在线也不会猜选。 |

多台时，把示例中的占位符替换为所选设备的 `device_id`，只在本机使用。指定设备未绑定、离线或忙碌时，Lab 不会改用其他设备。

**macOS / Linux**

```bash
COFFEEBUDDY_DEVICE_ID='所选设备编号' python3 server.py
```

**Windows PowerShell**

```powershell
$env:COFFEEBUDDY_DEVICE_ID = '所选设备编号'
py -3 server.py
```

用 `get_device_context` 检查目标是否在线、空闲、无在途任务、已就绪且没有阻塞项。安装自检到此结束。无需发送冲煮请求、配置定时任务或启用钩子。

### 4. 需要出杯时

在饮品卡点击「真机冲煮」。核对机器名和配方，确保物料充足、杯子已放在出液口下，再亲自点击「杯子已放好，确认冲泡」。取消或让方案过期均不会启动。启动后的「后台运行」只收起面板。

## 升级与备份

1. 在项目目录执行 `git status --short --branch` 和 `git remote get-url origin`。确认是本仓库的 `main` 且无本地改动。有改动先保留现场，避免覆盖。
2. 等所有任务结束。若结果未明，先核实原任务。停止 Lab，将[个人库目录](../README.md#本机个人库)中的 `library.sqlite3` 备份到仓库外。
3. 在原目录执行 `git pull --ff-only origin main`。分支分叉时停止更新，保留本地提交。ZIP 用户可解压到新目录，保留旧目录中的本机运行记录。
4. 执行 `python3 -m unittest discover -s tests -v`。成功后使用原系统用户、环境变量和端口启动，刷新页面核对卡面、配方和豆仓。首次从旧版迁移时请使用原浏览器和完整地址。

个人库按电脑登录用户存放。更换 CoffeeBuddy 授权账号不会自动切换配方库。如需分开保存，可将 `COFFEEBUDDY_LAB_DATA_DIR` 指向不同的仓库外目录。不要把数据库、`brew-requests/`、`bridge/` 运行文件或 OAuth 凭据放进 Git。

## 常见问题

| 现象 | 先检查 |
| --- | --- |
| 面板能打开，真机方案获取失败 | 检查启动服务的终端能否找到 Codex CLI，MCP 名称、地址和授权是否正确。更新 CLI 或环境变量后重启 Lab。 |
| 需要改用另一个账号 | 确认没有在途任务后停止服务，执行 `codex mcp logout coffeebuddy` 再执行 `codex mcp login coffeebuddy`。浏览器中选新账号，重新核对绑定及本机设备设置。 |
| 更新后个人数据看似丢失 | 先检查系统用户、数据目录、原浏览器与端口。不要用空库覆盖备份。 |
| 方案过期 | 尚未确认的方案可关闭后重新获取。 |
| 已确认但结果未明 | 只核对原任务，保留本机记录。不要重复点击、手动改队列或另发启动命令。 |

[返回 README](../README.md) · [执行器与任务计时](executor-prompt.md)
