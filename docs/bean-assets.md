# CoffeeBuddy Lab · 豆仓素材制作规范

## 当前素材

项目根目录为 `coffeebuddy-lab/`，画布尺寸均按宽 × 高标注。已接入 5 款包装的 10 张开合图，以及 33 张产地章、36 张处理法标签、68 张风味插画。

[贴纸清单](../js/bean-assets.js) 按贴纸册顺序记录了文件名、中文名称、取色、分类和常用别名。豆仓和冲泡卡共用风味插画和[分类菜单](../js/flavor-filter.js)。每张风味贴纸只填一个分类，界面会自动把它加入「全部」。新增素材时保留已有文件名，方便个人库加载原来的贴纸。

## 包装底图

存放在 [assets/packages/](../assets/packages/)。每款的闭合图和开袋图都导出为 **1200 × 1600 px 的透明 WebP**。

| 款式 | 规格 | 文件名 |
| --- | --- | --- |
| 大袋 | 500 g | `pack_bag_l.webp` |
| 中袋 | 250 g | `pack_bag_m.webp` |
| 小袋 | 125 g | `pack_bag_s.webp` |
| 铁罐 | 250 g | `pack_tin.webp` |
| 瓶装 | 未标注 | `pack_special.webp` |

- 开袋图在闭合图文件名末尾加 `_open`，例如 `pack_bag_l_open.webp`。铁罐同样使用 `pack_tin_open.webp`。
- 同款两张图叠放检查。袋口或罐盖可以变化，主体大小、底边和贴纸区要对齐。两种状态共用同一层文字和贴纸。
- 五款共用一张画布模板。主体水平居中，包装底边对齐同一条参考线，导出时关闭自动裁边。
- 以中袋为比例参考，保留大、中、小袋的视觉大小差异。铁罐和瓶装保留各自轮廓。
- 三款纸袋沿用中袋原画的橙色纸面，铁罐和瓶装保留浅色正面供界面叠加彩色标签。第一种风味决定袋身或标签色，第二种风味决定护照底色。
- 保留材质、褶皱、封口和包装自身的明暗。正面留出连贯的可贴区域，避免用强烈的图案盖住文字或贴纸。
- 豆名、重量、产地、处理法和风味由界面叠加。底图不含这些内容，也不含参考线、选框或场景投影。

## 贴纸

新增贴纸每张单独导出为 **512 × 512 px 的透明 WebP**。主体居中，最长边两端各留约 8%～10% 的透明边距（约 41～51 px）。长条标签保留原始比例，上下可以留更多空白。保留印章肌理和手绘边缘，悬浮阴影、翘角由界面生成。

| 类别 | 存放目录 | 文件名规则 | 示例 |
| --- | --- | --- | --- |
| 产地章 | [assets/origins/](../assets/origins/) | `origin_<英文产地>.webp` | 埃塞俄比亚 `origin_ethiopia.webp`、巴西 `origin_brazil.webp` |
| 处理法标签 | [assets/processes/](../assets/processes/) | `process_<英文处理法>.webp` | 日晒 `process_natural.webp`、水洗 `process_washed.webp`、蜜处理 `process_honey.webp` |
| 风味插画 | [assets/flavors/](../assets/flavors/) | `<英文风味>.webp` | 蜜桃 `peach.webp`、红茶 `black-tea.webp` |

### 命名与匹配

- 文件名用小写英文和数字，扩展名统一为 `.webp`。类别前缀后用下划线，英文词组内部用短横线，例如 `origin_costa-rica.webp`、`process_wet-hulled.webp`。风味沿用现有命名，不加前缀。
- 同一含义只做一张图。例如「埃塞」「埃塞俄比亚」「Ethiopia」共用 `origin_ethiopia.webp`。中文、英文和简称由匹配表关联，不需要重复导出。
- 不同含义保留独立文件。例如「蜜桃」和「水蜜桃」在现有库中分别对应 `peach.webp` 和 `white-peach.webp`。
- 已接入的文件名保持稳定，避免加入日期、版本号或排序编号。新增素材放入目录后，还需在代码中登记名称和别名，才会参与自动匹配。

## 已有风味速查

以下 68 张风味插画已在 [assets/flavors/](../assets/flavors/)。

| 风味 | 文件名 | 风味 | 文件名 |
| --- | --- | --- | --- |
| 杏仁 | `almond.webp` | 金银花 | `honeysuckle.webp` |
| 苹果 | `apple.webp` | 茉莉花 | `jasmine.webp` |
| 杏子 | `apricot.webp` | 果冻橙 | `jelly-orange.webp` |
| 香蕉 | `banana.webp` | 薰衣草 | `lavender.webp` |
| 佛手柑 | `bergamot.webp` | 柠檬 | `lemon.webp` |
| 莓果 | `berries.webp` | 青柠 | `lime.webp` |
| 黑樱桃 | `black-cherry.webp` | 荔枝 | `lychee.webp` |
| 黑布林 | `black-plum.webp` | 橘子 | `mandarin.webp` |
| 红茶 | `black-tea.webp` | 芒果 | `mango.webp` |
| 黑加仑 | `blackcurrant.webp` | 油桃 | `nectarine.webp` |
| 血橙 | `blood-orange.webp` | 坚果 | `nuts.webp` |
| 蓝莓 | `blueberry.webp` | 橙花 | `orange-blossom.webp` |
| 红糖 | `brown-sugar.webp` | 桂花 | `osmanthus.webp` |
| 焦糖 | `caramel.webp` | 百香果 | `passion-fruit.webp` |
| 小豆蔻 | `cardamom.webp` | 蜜桃 | `peach.webp` |
| 洋甘菊 | `chamomile.webp` | 梨 | `pear.webp` |
| 樱桃 | `cherry.webp` | 松木 | `pine.webp` |
| 樱桃红苹果 | `cherry-apple.webp` | 菠萝 | `pineapple.webp` |
| 巧克力 | `chocolate.webp` | 李子 | `plum.webp` |
| 肉桂 | `cinnamon.webp` | 石榴 | `pomegranate.webp` |
| 柑橘 | `citrus.webp` | 柚子 | `pomelo.webp` |
| 可可 | `cocoa.webp` | 葡萄干 | `raisin.webp` |
| 椰子 | `coconut.webp` | 红苹果 | `red-apple.webp` |
| 奶油 | `cream.webp` | 烤坚果 | `roasted-nuts.webp` |
| 黑巧克力 | `dark-chocolate.webp` | 月季 | `rose.webp` |
| 无花果 | `fig.webp` | 雪莉 | `sherry.webp` |
| 水果冰茶 | `fruit-iced-tea.webp` | 草莓 | `strawberry.webp` |
| 姜 | `ginger.webp` | 甜橙 | `sweet-orange.webp` |
| 葡萄 | `grape.webp` | 香草 | `vanilla.webp` |
| 葡萄柚 | `grapefruit.webp` | 核桃 | `walnut.webp` |
| 青苹果 | `green-apple.webp` | 西瓜 | `watermelon.webp` |
| 榛子 | `hazelnut.webp` | 白葡萄 | `white-grape.webp` |
| 蜂蜜 | `honey.webp` | 水蜜桃 | `white-peach.webp` |
| 蜂蜜李 | `honey-plum.webp` | 白茶 | `white-tea.webp` |

## 导出检查

- [ ] 文件实际编码为 WebP，透明背景在深浅底色下均无白框或杂边。
- [ ] 包装画布为 1200 × 1600 px，基线一致，正面有空间排布豆名和贴纸。
- [ ] 新贴纸画布为 512 × 512 px，轮廓完整，无预制悬浮阴影或翘角。
- [ ] 文件名和目录与表格一致，没有覆盖已有风味素材。
