# 让 Agent 安装和使用 CoffeeBuddy Lab

复制第一段给能读取本地文件、运行终端命令的 Agent，并附上 ZIP 或解压目录。只支持聊天的 Agent 可指导你按 [README](../README.md) 手动启动。Lab 自己处理直连授权，无需给 Agent 添加 MCP。

## 首次安装与打开

```text
请在本机启动 CoffeeBuddy Lab v0.4.0。优先使用我提供的正式版安装包或解压目录。
如果没有本地副本，从 https://github.com/NightMark720/coffeebuddy-lab/releases/tag/v0.4.0 下载 CoffeeBuddy-Lab-v0.4.0.zip 和对应的 .zip.sha256，核对 SHA-256 一致后解压。
完整解压到新的可写目录，已有解压目录就直接使用。不要拉取 GitHub main 或覆盖旧版。
先读 README.md，核对 package.json 版本及 Python 3。无需安装 Codex CLI 或配置 MCP。
在含 server.py 的目录启动 python3 server.py --open，Windows 用 py -3 server.py --open，保持服务运行。
仅监听 127.0.0.1。若 7100 已在运行同一版本就复用。遇到旧版 Lab 请先提醒我，不要并行启动或结束其他进程。
验证首页版本，并只读取 /api/library 的 ok 字段，告诉我地址和停止方法。不要输出个人库或凭据。
只打开面板，不代为授权、配对、冲煮或设置自动任务。需要连接时请指引我在右上角选择「直接连接」自行登录。
```

## 连接真机并只读检查

```text
请按 CoffeeBuddy Lab 的 docs/friend-setup.md 配置真机连接。
先检查本地版本是否已有右上角「直接连接」入口。已有可用 Codex 连接时保留它，未经确认不要切换账号。
如果没有 Codex CLI，请使用「直接连接」，无需为了 Lab 安装 Codex。旧版没有此入口时请说明版本限制。
引导我在浏览器亲自登录 CoffeeBuddy。不要索取令牌、代输配对码或操作已有任务。
仅用「刷新设备」检查连接，分别告诉我面板能否打开、有无绑定设备、是否需要我选择目标。
如需配对，请指出「＋ 配对咖啡机」入口，让我自己完成。不要公开设备编号或原始响应。
不要调用 prepare_brew 或 start_brew，不要操作已有任务，也不要点击冲泡确认按钮。
```

## 日常重新打开

```text
帮我重新打开本机 CoffeeBuddy Lab 的饮品页。先检查已有服务，能访问就复用，否则在原仓库启动。保留原来的个人库目录和端口。不要更新代码、切换账号或下单。
```

## 升级 ZIP 安装

```text
帮我把 ZIP 安装的 CoffeeBuddy Lab 升级到 v0.4.0。以 docs/friend-setup.md 的「升级与备份」为准。
先核对运行版本和任务状态。有待确认、未完成、结果未明的任务，或无法核实当前服务身份时，保留现场并告诉我。
确认旧任务已结束后停止旧 Lab，按 Windows 或 macOS 的原数据路径备份 library.sqlite3。保留旧目录，核对新版 ZIP 的 SHA-256 后完整解压到新的可写目录。
使用原系统用户、数据目录、浏览器和端口启动。核对首页版本和同源 /api/library 的 ok 字段。只报告检查结果，避免输出库内容。告知两个程序目录、备份位置和停止方式。
```

## 更新跟随 main 的 Git 安装

```text
帮我把 CoffeeBuddy Lab 更新到 GitHub 的 main。先核对 origin、当前分支、工作区和任务状态。
有未完成或结果未明的冲煮、本地改动或分支分叉就保留现场并告诉我。不要强制覆盖、清空队列或自动重发。
确认可以更新后，停止本项目服务，按 docs/friend-setup.md 备份个人库，执行 git pull --ff-only origin main。
运行本地测试，沿用原数据目录、设备配置和端口重启，验证页面和个人库可读，报告更新后的提交。
```

## 观察一次冲煮

```text
我会在 CoffeeBuddy Lab 面板亲自确认本杯。请按 docs/executor-prompt.md 只读记录这一轮的预览等待、确认到启动、首次工作回报和最终回执。含奶饮品另记蒸汽、打奶泡与清洁阶段。缺少的时间保留空缺。
不要替我点击确认、认领任务、另行下单或重发。请区分设备回报和我的现场观察，汇总时不要输出设备编号、请求键或原始日志。
```

面板中 **「杯子已放好，确认冲泡」** 就是本杯的启动确认。聊天中的「打开」「开始记录」都不代替这个操作。

[返回 README](../README.md) · [手动安装与排错](friend-setup.md) · [面板执行协议](executor-prompt.md)
