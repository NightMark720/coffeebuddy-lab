/* Yeema X8 冷萃和滴滤参数。粉量采用两台样本设备均支持的范围。 */
const FILTER_LIMITS = {
  grams: [6, 14],
  grind: [1, 7],
  volume: [100, 300],
  temperature: [70, 88],
  rest: [1, 120],
};

function filterBrewKind(params) {
  if (params?.coldBrew && !params.drip) return "coldBrew";
  if (params?.drip && !params.coldBrew) return "drip";
  return null;
}

function filterBrewError(params) {
  const kind = filterBrewKind(params);
  if (!kind || params.stages) return "配方不可用，请检查参数";
  const { grams, grind, volume, temperature, rest } = FILTER_LIMITS;
  const { vol, preInfusion } = params[kind];
  const doseOk = Number.isFinite(params.grams) && params.grams >= grams[0] && params.grams <= grams[1];
  if (!doseOk || !filterIntegerIn(params.grind, grind) || !filterIntegerIn(vol, volume)
      || (kind === "drip" && !filterIntegerIn(params.temp, temperature))) {
    return "配方参数超出范围，请先在调节页修正";
  }
  if (preInfusion != null && (!filterIntegerIn(preInfusion.vol, [1, vol - 1])
      || !filterIntegerIn(preInfusion.rest, rest))) {
    return "预浸需使用整数，水量须小于总水量，静置须为 1–120 秒";
  }
  return null;
}

function filterIntegerIn(value, [min, max]) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function filterBrewRecipe(params) {
  if (filterBrewError(params)) return null;
  const kind = filterBrewKind(params);
  const { vol, preInfusion } = params[kind];
  const method = kind === "drip" ? "Drip Coffee" : "Cold Brew";
  return {
    recipe_name: "CoffeeLab " + method,
    description: "CoffeeBuddy Lab " + method,
    steps: [
      { step: 1, action: "grind_beans", params: { grams: params.grams, grind_level: params.grind } },
      {
        step: 2,
        action: kind === "drip" ? "brew_drip_coffee" : "brew_cold_brew",
        params: {
          volume_ml: vol,
          ...(kind === "drip" ? { temperature: params.temp } : {}),
          ...(preInfusion ? { pre_infusion: { volume_ml: preInfusion.vol, rest_seconds: preInfusion.rest } } : {}),
        },
      },
      { step: 3, action: "eject_grounds", params: {} },
    ],
  };
}

// 只整理展示与复制使用的副本。旧库原始记录留到用户明确保存时再更新。
function filterParamsForDisplay(params) {
  const kind = filterBrewKind(params);
  if (!kind) return params;
  const { vol, preInfusion } = params[kind];
  return {
    grams: params.grams,
    grind: params.grind,
    ...(kind === "drip" ? { temp: params.temp } : {}),
    [kind]: { vol, ...(preInfusion ? { preInfusion } : {}) },
  };
}
