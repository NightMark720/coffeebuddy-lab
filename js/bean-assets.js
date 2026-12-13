/* 文件名即素材 ID。保留原贴纸册前 25 项的顺序和颜色。 */
const BEAN_ASSETS = (() => {
  // 风味依次为文件名、名称、配色、分类和可选别名。分类不参与个人库的素材 ID。
  const flavor = [
    ["cherry-apple", "樱桃红苹果", "#D66651", "fruit"], ["chamomile", "洋甘菊", "#F3CA65", "floral"],
    ["white-grape", "白葡萄", "#D4DC8F", "fruit"], ["sweet-orange", "甜橙", "#F89838", "citrus"],
    ["white-peach", "水蜜桃", "#F5B58D", "fruit"], ["rose", "月季", "#E89898", "floral", "玫瑰"],
    ["bergamot", "佛手柑", "#C6CF78", "citrus"], ["honey", "蜂蜜", "#EDAC42", "sweet"],
    ["watermelon", "西瓜", "#E7877A", "fruit"], ["black-plum", "黑布林", "#885868", "fruit"],
    ["cream", "奶油", "#F2D8B5", "sweet"], ["nuts", "坚果", "#C47B2E", "nuts"],
    ["vanilla", "香草", "#F8D8B8", "sweet"], ["blood-orange", "血橙", "#DA553B", "citrus"],
    ["orange-blossom", "橙花", "#F58D58", "floral"], ["honey-plum", "蜂蜜李", "#EDB34C", "fruit"],
    ["white-tea", "白茶", "#C6D4BB", "drinks"], ["grapefruit", "葡萄柚", "#E6A08A", "citrus", "西柚"],
    ["sherry", "雪莉", "#C58B4A", "drinks"], ["pine", "松木", "#69845C", "spice"],
    ["pomegranate", "石榴", "#C85848", "fruit"], ["peach", "蜜桃", "#F39A72", "fruit", "桃子"],
    ["jelly-orange", "果冻橙", "#E9A34E", "citrus"], ["black-tea", "红茶", "#D9785B", "drinks"],
    ["fruit-iced-tea", "水果冰茶", "#94AF68", "drinks"],
    ["jasmine", "茉莉花", "#A5BC85", "floral", "茉莉"], ["honeysuckle", "金银花", "#C7B170", "floral"],
    ["osmanthus", "桂花", "#EBA440", "floral"], ["lavender", "薰衣草", "#A181BD", "floral"],
    ["cardamom", "小豆蔻", "#ACB765", "spice", "豆蔻"],
    ["citrus", "柑橘", "#EDAD45", "citrus", "柑桔"], ["mandarin", "橘子", "#EE893B", "citrus", "桔子", "蜜橘"],
    ["lemon", "柠檬", "#E8C946", "citrus"], ["lime", "青柠", "#AEC456", "citrus", "青柠檬"], ["pomelo", "柚子", "#DDCC68", "citrus"],
    ["berries", "莓果", "#B95773", "berries", "浆果", "berry"], ["blueberry", "蓝莓", "#6573AB", "berries"],
    ["strawberry", "草莓", "#E75E53", "berries"], ["blackcurrant", "黑加仑", "#70587E", "berries", "黑醋栗"],
    ["lychee", "荔枝", "#E7A29A", "fruit"],
    ["apple", "苹果", "#E7A56D", "fruit"], ["green-apple", "青苹果", "#ADCB60", "fruit"], ["red-apple", "红苹果", "#DE5148", "fruit"],
    ["pear", "梨", "#D8D26A", "fruit", "梨子"], ["fig", "无花果", "#A25766", "fruit"],
    ["cherry", "樱桃", "#D94C49", "fruit"], ["black-cherry", "黑樱桃", "#9C364A", "fruit"],
    ["plum", "李子", "#C76B5A", "fruit", "李"], ["apricot", "杏子", "#F1A657", "fruit", "杏"],
    ["nectarine", "油桃", "#ED805F", "fruit"], ["mango", "芒果", "#EEB239", "fruit"],
    ["banana", "香蕉", "#F0CA51", "fruit"], ["pineapple", "菠萝", "#EBC34A", "fruit", "凤梨"],
    ["passion-fruit", "百香果", "#9E536E", "fruit", "西番莲"], ["coconut", "椰子", "#B97C52", "fruit", "椰香"],
    ["grape", "葡萄", "#965C9E", "fruit"], ["raisin", "葡萄干", "#9A614B", "fruit"],
    ["cocoa", "可可", "#9D5940", "sweet"], ["chocolate", "巧克力", "#A96545", "sweet"],
    ["dark-chocolate", "黑巧克力", "#735047", "sweet", "黑巧"], ["caramel", "焦糖", "#D78A3F", "sweet"],
    ["brown-sugar", "红糖", "#B67D50", "sweet", "黑糖"], ["cinnamon", "肉桂", "#BD6237", "spice"],
    ["ginger", "姜", "#E7B567", "spice", "生姜"], ["almond", "杏仁", "#D09661", "nuts", "扁桃仁"],
    ["hazelnut", "榛子", "#B76B43", "nuts", "榛果"], ["walnut", "核桃", "#C58E57", "nuts"],
    ["roasted-nuts", "烤坚果", "#B06D41", "nuts", "烘烤坚果"],
  ];
  const origin = [
    ["ethiopia", "埃塞俄比亚", "埃塞", "衣索比亚"], ["colombia", "哥伦比亚", "哥伦比亚共和国"],
    ["brazil", "巴西"], ["panama", "巴拿马"], ["costa-rica", "哥斯达黎加", "哥斯达黎加共和国"],
    ["guatemala", "危地马拉", "瓜地马拉"], ["honduras", "洪都拉斯"], ["el-salvador", "萨尔瓦多"],
    ["nicaragua", "尼加拉瓜"], ["peru", "秘鲁"], ["bolivia", "玻利维亚"], ["mexico", "墨西哥"],
    ["ecuador", "厄瓜多尔"], ["venezuela", "委内瑞拉"], ["belize", "伯利兹"],
    ["jamaica", "牙买加"], ["cuba", "古巴"], ["haiti", "海地"], ["dominican-republic", "多米尼加共和国", "多米尼加"],
    ["puerto-rico", "波多黎各"], ["united-states-hawaii", "美国夏威夷", "夏威夷", "Hawaii", "Hawaii, USA"],
    ["australia", "澳大利亚", "澳洲"], ["papua-new-guinea", "巴布亚新几内亚", "巴新", "PNG"],
    ["timor-leste", "东帝汶", "East Timor"], ["philippines", "菲律宾"], ["laos", "老挝"],
    ["thailand", "泰国"], ["malaysia", "马来西亚"], ["myanmar", "缅甸"], ["sri-lanka", "斯里兰卡"],
    ["nepal", "尼泊尔"], ["argentina", "阿根廷"], ["paraguay", "巴拉圭"],
  ];
  const process = [
    ["natural", "日晒处理", "日晒", "干法"], ["washed", "水洗处理", "水洗", "wet process"],
    ["honey", "蜜处理", "蜜"], ["wet-hulled", "湿刨处理", "湿刨", "湿脱壳"],
    ["pulped-natural", "去果皮日晒", "半日晒"], ["white-honey", "白蜜处理", "白蜜"],
    ["yellow-honey", "黄蜜处理", "黄蜜"], ["red-honey", "红蜜处理", "红蜜"], ["black-honey", "黑蜜处理", "黑蜜"],
    ["anaerobic", "厌氧发酵", "厌氧", "anaerobic fermentation"],
    ["anaerobic-natural", "厌氧日晒", "厌氧发酵日晒"], ["anaerobic-washed", "厌氧水洗", "厌氧发酵水洗"],
    ["double-anaerobic", "双重厌氧发酵", "双重厌氧", "双厌氧"], ["aerobic", "有氧发酵", "有氧", "aerobic fermentation"],
    ["carbonic-maceration", "二氧化碳浸渍", "二氧化碳浸渍法", "CM"], ["maceration", "浸渍", "浸渍法"],
    ["co-fermentation", "共发酵", "协同发酵", "共同发酵"], ["co-fermented-natural", "共发酵日晒"],
    ["lactic-fermentation", "乳酸发酵"], ["acetic-fermentation", "醋酸发酵", "乙酸发酵"],
    ["cold-fermentation", "低温发酵", "冷发酵"], ["extended-fermentation", "延长发酵", "长时间发酵"],
    ["yeast-inoculation", "酵母接种", "接种酵母", "酵母发酵"], ["fruit-infusion", "水果浸渍", "水果浸泡"],
    ["thermal-shock", "热冲击", "热激"], ["thermal-shock-washed", "热冲击水洗", "热激水洗"],
    ["double-washed", "双重水洗", "双水洗", "二次水洗"], ["double-washed-cold-water", "双重冷水洗", "双重水洗冷水处理"],
    ["double-wash-cold-spring-ferment", "双相水洗冷泉发酵"], ["k72", "K72", "肯尼亚式水洗", "K72水洗"],
    ["barrel-aged", "桶陈", "酒桶陈酿"], ["barrel-aged-natural", "桶陈日晒", "酒桶日晒"],
    ["sherry-cask-aging", "雪莉酒桶发酵", "雪莉桶陈酿", "雪莉桶"], ["aged", "陈年", "陈化"],
    ["monsooned", "季风处理", "季风"], ["monsooned-malabar", "季风马拉巴", "风渍马拉巴"],
  ];

  function list(kind, rows) {
    return rows.map(([slug, name, ...aliases]) => {
      const id = kind === "flavor" ? slug : kind + "_" + slug;
      const [color, group] = kind === "flavor" ? aliases.splice(0, 2) : [];
      const en = slug.split("-").map((word, i) =>
        i === 0 || kind === "origin" ? word[0].toUpperCase() + word.slice(1) : word).join(" ");
      return { id, name, kind, color, group, en, aliases, slug, src: `assets/${kind === "process" ? "processes" : kind + "s"}/${id}.webp` };
    });
  }
  return { origin: list("origin", origin), process: list("process", process), flavor: list("flavor", flavor) };
})();
