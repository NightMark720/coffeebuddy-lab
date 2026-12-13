# CoffeeBuddy Lab

把一杯咖啡做成一张可以收藏的冲泡卡。选豆、贴上风味、调好配方，先在浏览器里模拟一遍，再把这一杯交给 Citaly 咖啡机。

[正式版 v0.2.0](https://github.com/NightMark720/coffeebuddy-lab/releases/tag/v0.2.0) · [让 Agent 帮我安装](docs/install-prompt.md) · [手动安装与排错](docs/friend-setup.md) · [真机测试记录](docs/brew-follow-ups.md)

<p>
  <img src="assets/cover_espresso.jpg" width="29%" alt="Espresso 卡面">
  <img src="assets/cover_latte.jpg" width="29%" alt="Latte 卡面">
  <img src="assets/cover_coldbrew.jpg" width="29%" alt="Cold Brew 卡面">
</p>

## 先试一杯

当前说明对应 `main` 分支。使用 Git 和 Python 3 即可运行。前端无需构建，体验卡面、豆仓和模拟演示无需咖啡机或 MCP 授权。

```bash
git clone https://github.com/NightMark720/coffeebuddy-lab.git
cd coffeebuddy-lab
python3 server.py
```

打开 <http://127.0.0.1:7100>，点击一张饮品卡，选择「模拟演示」，就能看到阶段、温度和萃取曲线。Windows 可用 `py -3 server.py`。已有旧版请看[升级步骤](docs/friend-setup.md#升级与备份)。

## 做一张自己的冲泡卡

| 从这里开始 | 可以做什么 |
| --- | --- |
| 饮品 | 在 7 款预设饮品间切换，点左下角包装选豆。每张卡记住自己的选择，界面可切换中文与英文。 |
| 自定义卡面 | 在右侧贴纸册挑选杯子、装饰、色纸和风味，在左侧卡面上调整贴纸位置，保存或导出 PNG。 |
| 豆仓 | 选一种包装，录入产地、处理法、海拔和豆种。第一种风味决定包装或标签颜色，第二种决定 COFFEE PASSPORT 底色。 |
| 调节 | 用四环参数盘修改配方，在 BREW CHECK 核对后保存为新饮品。自定义浓缩的分段水量总和按目标液重加两倍粉量配平。 |

豆仓和卡面共用 68 张风味插画及同一套分类。要补充包装、产地章或处理法标签，请看[素材尺寸与命名规范](docs/bean-assets.md)。

## 连接真机

先按[真机配置指南](docs/friend-setup.md#连接真机)完成 Codex CLI、CoffeeBuddy MCP 授权和设备绑定。安装工作可以交给其他 Agent，当前面板通过本机的 `codex app-server` 调用 MCP。

1. 展开饮品卡。Lab 会提前建立连接，空闲 90 秒后释放。此时不会启动机器。
2. 点击「真机冲煮」，核对设备名和方案摘要。方案最多保留 90 秒，过期后需重新获取。
3. 在出液口下放好杯子，点击 **「杯子已放好，确认冲泡」** 即授权启动这一杯。无需再回聊天发送「开始」。
4. 面板按机器回报更新阶段。选择「后台运行」会收起面板，点「查看冲煮进度」可返回。请保持本地服务运行。

**只有命令和设备都确认完成，Lab 才记杯。** 如果显示「结果未明」，请先核对原任务，避免重复下单。无需配置定时任务或执行钩子。

### 面板响应与奶泡同步

- Espresso 第 2、3 轮的方案预览等待分别为 6.779 秒和 2.377 秒。点击确认至首次收到研磨回报分别为 3.869 秒和 3.598 秒。
- Latte 第 2 轮，14 次蒸汽采样全部对应到蒸汽或奶泡阶段。现场开始出奶泡时，面板已显示「打奶泡中」。

以上是同一台机器的实测样本，受网络、初温和采样时机影响。详见[五轮测试与计时口径](docs/brew-follow-ups.md)。

## 本机个人库

在本机启动 Lab 后，通过「调节 → 保存饮品配方」保存自己的配方，通过「豆仓 → 添加咖啡豆」登记自己的咖啡豆。自定义卡面、每款饮品的选豆和冲煮记录也会保存。

个人库文件名为 `library.sqlite3`，按电脑登录用户存放在 Git 仓库外。同一台电脑上的浏览器访问本机 Lab 时使用同一个库。更新或重新克隆代码后，Lab 会继续读取原来的数据路径。

| 系统 | 数据目录 |
| --- | --- |
| macOS | `~/Library/Application Support/CoffeeBuddy Lab/` |
| Windows | `%LOCALAPPDATA%\CoffeeBuddy Lab\` |
| Linux | `${XDG_DATA_HOME:-~/.local/share}/coffeebuddy-lab/` |

设置 `COFFEEBUDDY_LAB_DATA_DIR` 可指定另一个仓库外目录。换电脑时，关闭 Lab 后复制 `library.sqlite3` 到新电脑对应目录。

从旧版升级后，请用原来的浏览器和地址打开 Lab 一次。Lab 会导入现有选豆、豆仓隐藏状态、卡面和冲煮记录。同一条资料已存在时保留本机库中的版本。旧版只在页面内保存的配方，可从仍存在的冲煮记录恢复配方参数；原始卡型未写入旧记录时会按饮品参数选择卡型。

## 开发与验证

`server.py` 提供本机页面和 API，`library.py` 管理个人库。`coffee_mcp.py` 负责连接，`live_brew.py` 处理预览、单次确认和进度同步，`brew_job.py` 管理任务状态与计时。协议及旧客户端兼容方式见[执行器说明](docs/executor-prompt.md)。

在仓库根目录运行以下测试。测试使用本地临时目录和模拟设备，不会启动咖啡机。

```bash
python3 -m unittest discover -s tests -v
```
