# CoffeeBuddy Lab v0.4.2

把一杯咖啡做成一张可以收藏的冲泡卡。选豆、贴上风味、调好配方，先在浏览器里模拟一遍，再把这一杯交给 Citaly 咖啡机。

[下载 v0.4.2 安装包](https://github.com/NightMark720/coffeebuddy-lab/releases/download/v0.4.2/CoffeeBuddy-Lab-v0.4.2.zip) · [验收与反馈](TESTING.md) · [让 Agent 帮我安装](docs/install-prompt.md) · [手动安装与排错](docs/friend-setup.md) · [更新记录](CHANGELOG.md)

<p>
  <img src="assets/cover_espresso.jpg" width="29%" alt="Espresso 卡面">
  <img src="assets/cover_latte.jpg" width="29%" alt="Latte 卡面">
  <img src="assets/cover_coldbrew.jpg" width="29%" alt="Cold Brew 卡面">
</p>

## 先试一杯

先将安装包完整解压到可写的新文件夹，建议使用 Python 3.11 或更新版本。直接使用收到的文件，无需 Git、Node.js 或 Codex CLI。体验卡面、豆仓和模拟演示无需咖啡机或授权。

| 系统 | 启动方式 | 在解压目录中手动启动 |
| --- | --- | --- |
| Windows | 双击 `Start-Windows.cmd` | `py -3 server.py --open` |
| macOS | 双击 `Start-macOS.command` | `python3 server.py --open` |
| Linux | 在终端运行 | `python3 server.py --open` |

保持终端开启。如果浏览器没有自动打开，请访问 <http://127.0.0.1:7100/>。确认标签页显示 **v0.4.2**，打开饮品卡，选择「模拟演示」。确保没有未完成的任务后按 Ctrl+C 停止。已有旧版用户请先看[升级与备份](docs/friend-setup.md#升级与备份)。

<details>
<summary>开发者从 Git 获取源码</summary>

以下命令获取 main 分支，内容可能与本次安装包不同。

```bash
git clone https://github.com/NightMark720/coffeebuddy-lab.git
cd coffeebuddy-lab
python3 server.py
```

</details>

## 做一张自己的冲泡卡

| 从这里开始 | 可以做什么 |
| --- | --- |
| 饮品 | 在 7 款预设饮品间切换，点左下角包装选豆。每张卡记住自己的选择，界面可切换中文与英文。 |
| 自定义卡面 | 在右侧贴纸册挑选杯子、装饰、色纸和风味，在左侧卡面上调整贴纸位置，保存或导出 PNG。 |
| 豆仓 | 选一种包装，录入产地、处理法、海拔和豆种。第一种风味决定包装或标签颜色，第二种决定 COFFEE PASSPORT 底色。 |
| 调节 | 用参数盘修改配方，在 BREW CHECK 核对后保存为新饮品。自定义浓缩的分段水量总和按目标液重加两倍粉量配平。 |

Espresso、Americano、Latte 和 Cappuccino 调用咖啡机菜单。Lungo、滴滤和冷萃使用结构化配方。滴滤和冷萃支持 100–300 ml 总进水量及可选预浸，滴滤水温可调 70–88 °C。旧版 Macchiato 的历史和已保存个人配方仍可打开。

豆仓和卡面共用 68 张风味插画及同一套分类。要补充包装、产地章或处理法标签，请看[素材尺寸与命名规范](docs/bean-assets.md)。

## 连接真机

第一次连接可在右上角选择「直接连接」，通过浏览器授权 CoffeeBuddy。已有 Codex CLI 授权的用户可继续使用原通道，两条路径分别授权。按[真机配置指南](docs/friend-setup.md#连接真机)选择通道并核对设备。

1. 进入「饮品」首页，Lab 会在后台预连接，空闲 90 秒后释放。展开饮品卡时若连接已过期，Lab 会重新连接。这两步都不会启动机器。
2. 点击「真机冲煮」，核对设备名和方案摘要。方案最多保留 90 秒，过期后需重新获取。
3. 在出液口下放好杯子，点击 **「杯子已放好，确认冲泡」** 即授权启动这一杯。无需再回聊天发送「开始」。
4. 面板按机器回报更新阶段。选择「后台运行」会收起面板，点「查看冲煮进度」可返回。请保持本地服务运行。

**只有命令和设备都确认完成，Lab 才记杯。** 如果显示「结果未明」，请先核对原任务，避免重复下单。无需配置定时任务或执行钩子。

### 本杯方案与进度

- 确认弹窗、冲泡完成页和新记杯的历史沿用本杯方案中可核对的目标参数。已完成的杯次可在调节页取用方案参数，缺失项以页面提示为准。
- 奶咖按已确认方案中的制奶和萃取顺序识别机器回报，分别显示蒸汽和打奶泡。可信温度样本缺失时，温度显示为 `—`。

### 可选的 Live Core

同一台 Mac 上运行 Live Core 后，标题栏 USB 小屏图标可显示 Grammy、Kelvin 和 Baro 的连接状态。Live Core 通过 [Lab 本机只读状态接口](docs/live-status-api.md)获取展示快照。Lab 可单独使用。

## 本机个人库

在本机启动 Lab 后，通过「调节 → 保存饮品配方」保存自己的配方，通过「豆仓 → 添加咖啡豆」登记自己的咖啡豆。自定义卡面、每款饮品的选豆和冲煮记录也会保存。

展开自定义饮品卡，在「自定义卡面」下方点击「删除卡片」，核对卡名后确认。卡片会从饮品列表移除，个人库仍保留原配方和冲煮记录，咖啡豆使用计数不变。预设卡无法删除。

个人库文件名为 `library.sqlite3`，按电脑登录用户存放在 Git 仓库外。同一台电脑上的浏览器访问本机 Lab 时使用同一个库。更新或重新克隆代码后，Lab 会继续读取原来的数据路径。

| 系统 | 数据目录 |
| --- | --- |
| macOS | `~/Library/Application Support/CoffeeBuddy Lab/` |
| Windows | `%LOCALAPPDATA%\CoffeeBuddy Lab\` |
| Linux | `${XDG_DATA_HOME:-~/.local/share}/coffeebuddy-lab/` |

设置 `COFFEEBUDDY_LAB_DATA_DIR` 可指定另一个仓库外目录。换电脑时，关闭 Lab 后复制 `library.sqlite3` 到新电脑对应目录。

从旧版升级后，请用原来的浏览器和地址打开 Lab 一次。Lab 会导入现有选豆、豆仓隐藏状态、卡面和冲煮记录。同一条资料已存在时保留本机库中的版本。旧版只在页面内保存的配方，可从仍存在的冲煮记录恢复配方参数；原始卡型未写入旧记录时会按饮品参数选择卡型。

## 开发与验证

`server.py` 提供本机页面和 API，`library.py` 管理个人库。`connection.py` 管理通道与配对，`coffee_mcp.py` 和 `direct_mcp.py` 分别接入 Codex 与直连 MCP，`live_brew.py` 处理预览、单次确认和进度同步，`brew_job.py` 管理任务状态与计时。协议及旧客户端兼容方式见[执行器说明](docs/executor-prompt.md)。

在仓库根目录运行 Python 测试。安装了 Node.js 的开发者也可运行前端测试。测试使用本地临时目录和模拟设备。

```bash
python3 -B -m unittest discover -s tests -v
node --test tests/*.cjs
```
