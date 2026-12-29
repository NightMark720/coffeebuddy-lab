/* CoffeeBuddy Lab · 本地个人库与旧版浏览器数据迁移 */

const PersonalLibrary = (() => {
  const legacyKeys = {
    beanSelections: "coffeelab_drink_beans_v1",
    beanCounts: "coffeelab_beancounts_v1",
    cardAppearances: "coffeelab_card_appearance_v1",
  };
  const isKey = (value) => typeof value === "string" && /^[\w-]{1,120}$/.test(value);
  const entry = (collection, key, value) => ({ collection, key, value });
  const historyKey = (at, id) => `${at.toString().padStart(16, "0")}-${id}`;
  let data = {};
  let loaded = false;
  let pending = Promise.resolve();

  function legacyValue(key) {
    try { return JSON.parse(localStorage.getItem(key)); }
    catch { return null; }
  }

  function legacyEntries() {
    const entries = [];
    const types = { beanSelections: "string", beanCounts: "number", cardAppearances: "object" };
    for (const [collection, storageKey] of Object.entries(legacyKeys)) {
      const values = legacyValue(storageKey);
      if (!values || typeof values !== "object" || Array.isArray(values)) continue;
      for (const [key, value] of Object.entries(values)) {
        if (isKey(key) && value !== null && typeof value === types[collection] && !Array.isArray(value)) {
          if (collection === "beanCounts" && (!Number.isInteger(value) || value < 0)) continue;
          entries.push(entry(collection, key, value));
        }
      }
    }
    const hidden = legacyValue("coffeelab_deleted_beans_v1");
    if (Array.isArray(hidden)) {
      for (const key of hidden.filter(isKey)) entries.push(entry("hiddenBeans", key, true));
    }
    const history = legacyValue("coffeelab_brewlog_v1");
    if (Array.isArray(history)) {
      const recovered = new Set();
      for (const item of [...history].sort((a, b) => (b?.at || 0) - (a?.at || 0))) {
        if (!item || !isKey(item.drink) || !Number.isSafeInteger(item.at) || item.at < 0 || typeof item.name !== "string") continue;
        const { confirmedRecipe: _, ...legacy } = item;
        entries.push(entry("history", historyKey(item.at, item.drink), legacy));
        const recipe = item.recipe;
        if (!item.drink.startsWith("custom-") || recovered.has(item.drink) ||
            !(Array.isArray(recipe?.stages) && recipe.stages.length || filterBrewKind(recipe))) continue;
        const cardType = recipe.coldBrew ? "coldbrew" : recipe.drip ? "drip" : recipe.milk ? "latte" : recipe.water ? "americano" : "espresso";
        entries.push(entry("drinks", item.drink, { name: item.name, cardType, bean: item.bean, params: recipe }));
        recovered.add(item.drink);
      }
    }
    return entries;
  }

  async function request(body) {
    const response = await fetch("/api/library", body ? {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    } : { cache: "no-store" });
    if (response.status === 409 && body?.deleteDrink) throw new Error("drink_busy");
    if (!response.ok) throw new Error("Personal library is unavailable");
    const result = await response.json();
    data = result.data;
    loaded = true;
  }

  async function open() {
    const imports = legacyEntries();
    try {
      await request(imports.length ? { import: imports } : null);
    } catch (error) {
      for (const { collection, key, value } of imports) {
        const records = data[collection] ??= Object.create(null);
        records[key] ??= value;
      }
      throw error;
    }
  }

  function submit(body) {
    const next = pending.then(async () => {
      if (!loaded) await open();
      await request(body);
    });
    pending = next.catch(() => {});
    return next;
  }

  return {
    open,
    all: (collection) => data[collection] || {},
    save: (collection, key, value) => submit({ save: entry(collection, key, value) }),
    async deleteDrink(key) {
      await submit({ deleteDrink: key });
      if (data.hiddenDrinks?.[key] !== true) throw new Error("Drink deletion was not persisted");
    },
    refresh: () => submit(),
  };
})();
