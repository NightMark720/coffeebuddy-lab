/* 两本贴纸册共用分类和顺序。每个编辑器各自保留当前筛选，保存时仍使用原素材 ID。 */
const FLAVOR_GROUPS = Object.entries({
  all: "全部", fruit: "水果", citrus: "柑橘", berries: "莓果", floral: "花香",
  nuts: "坚果", sweet: "甜感", spice: "香料", drinks: "茶酒",
}).map(([id, name]) => ({
  id, name, items: BEAN_ASSETS.flavor.filter(item => id === "all" || item.group === id),
}));

function createFlavorFilter(root, onChange) {
  const dialog = root.closest("dialog");
  root.innerHTML = `<summary title="风味分类"><span class="sr">风味分类</span><span></span></summary>
    <div class="flavor-options" role="group" aria-label="风味分类">
      ${FLAVOR_GROUPS.map(group => `<button type="button" data-group="${group.id}">
        <span>${group.name}</span><span class="flavor-count">${group.items.length}</span>
      </button>`).join("")}
    </div>`;
  const summary = root.querySelector("summary");
  let current;

  function set(id) {
    current = FLAVOR_GROUPS.find(group => group.id === id);
    summary.lastElementChild.textContent = current.name;
    for (const option of root.querySelectorAll("button")) {
      option.setAttribute("aria-pressed", String(option.dataset.group === id));
    }
    root.open = false;
  }

  root.addEventListener("click", event => {
    const option = event.target.closest("button");
    if (!option) return;
    set(option.dataset.group);
    summary.focus({ preventScroll: true });
    onChange();
  });
  function dismiss(event) {
    if (root.open && !root.contains(event.target)) root.open = false;
  }
  dialog.addEventListener("pointerdown", dismiss);
  dialog.addEventListener("focusin", dismiss);
  root.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !root.open) return;
    event.preventDefault();
    event.stopPropagation();
    root.open = false;
    summary.focus({ preventScroll: true });
  });

  set("all");
  return {
    get items() { return current.items; },
    reset() { set("all"); },
    // 编辑袋上已有贴纸或撤销时，自动定位被当前分类隐藏的素材。
    reveal(item) {
      if (item && !current.items.includes(item)) set(item.group);
      return current.items.indexOf(item);
    },
  };
}
