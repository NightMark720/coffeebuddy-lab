# 让 Agent 安装和使用 CoffeeBuddy Lab

按需要复制一段给能操作你电脑的 Agent。只想体验界面，复制第一段即可。真机功能另外需要本机 Codex CLI 和 CoffeeBuddy 授权。

## 首次安装与打开

```text
请帮我在本机安装并打开 CoffeeBuddy Lab。
仓库 https://github.com/NightMark720/coffeebuddy-lab

先检查本地是否已有这个仓库。有就复用，没有就把 main 克隆到可写的新目录。阅读 docs/friend-setup.md。
检查 Python 3，在仓库根目录运行 python3 server.py，Windows 可用 py -3 server.py。保持进程运行。
如果 7100 已经是这个 Lab，直接复用。若其他程序占用，使用空闲的回环端口，不要终止其他程序。
验证首页和 /api/library 可用，只报告检查结果，不输出个人库内容。帮我打开饮品页，告诉我地址和停止方法。
本轮只安装本地面板，不配置定时任务或钩子，不绑定设备，不启动真机。
```

## 连接真机并只读检查

```text
请按 CoffeeBuddy Lab 的 docs/friend-setup.md 配置真机连接。
检查启动 Lab 的环境能否找到 codex，以及 Codex 中是否已有名为 coffeebuddy 的 MCP 服务。
仅在缺失时添加 https://cmap.citaly.com/mcp 。遇到不同地址或账号时先告知我，不覆盖现有配置。
需要 OAuth 时让我在浏览器中登录，不索取令牌。通过 list_devices 只读检查绑定情况。
没有设备就告诉我如何配对。多台时等我选定目标，再通过本机环境变量指定，设备编号不写入仓库。
只对选定设备调用 get_device_context，报告是否在线、空闲、就绪以及阻塞原因。分别说明页面和真机连接是否可用。
不要调用 prepare_brew 或 start_brew，不要操作已有任务，也不要点击冲泡确认按钮。
```

## 日常重新打开

```text
帮我重新打开本机 CoffeeBuddy Lab 的饮品页。先检查已有服务，能访问就复用，否则在原仓库启动。保留原来的个人库目录和端口。不要更新代码、切换账号或下单。
```

## 更新已有安装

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
