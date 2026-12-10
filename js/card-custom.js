/* CoffeeBuddy Lab · 可扩展卡面素材目录与中央轮播 */

const CARD_ASSETS = {
  cups: {
    espresso: [
      { id: "espresso-a", name: "经典杯碟 A", src: "assets/layer/cup_espresso.png" },
      { id: "espresso-b", name: "宽低杯 B", src: "assets/layer/cup_espresso_b.png" },
      { id: "espresso-c", name: "无柄杯 C", src: "assets/layer/cup_espresso_c.png" },
    ],
  },
  decorations: [
    { id: "beans-a", name: "四粒咖啡豆 A", src: "assets/layer/scatter_espresso.png" },
    { id: "beans-b", name: "三粒咖啡豆 B", src: "assets/layer/scatter_espresso_b.png" },
    { id: "beans-c", name: "五粒咖啡豆 C", src: "assets/layer/scatter_espresso_c.png" },
  ],
  papers: [
    { id: "paper-espresso", name: "色纸 01", src: "assets/layer/block_espresso.jpg", label: "#ffffff" },
    { id: "paper-americano", name: "色纸 02", src: "assets/layer/block_americano.jpg", label: "#ffffff" },
    { id: "paper-lungo", name: "色纸 03", src: "assets/layer/block_lungo.jpg", label: "#ffffff" },
    { id: "paper-latte", name: "色纸 04", src: "assets/layer/block_latte.jpg", label: "#4a3527" },
    { id: "paper-cappuccino", name: "色纸 05", src: "assets/layer/block_cappuccino.jpg", label: "#ffffff" },
    { id: "paper-macchiato", name: "色纸 06", src: "assets/layer/block_macchiato.jpg", label: "#ffffff" },
    { id: "paper-coldbrew", name: "色纸 07", src: "assets/layer/block_coldbrew.jpg", label: "#ffffff" },
  ],
};

const CARD_APPEARANCE_KEY = "coffeelab_card_appearance_v1";
const CARD_DEFAULT_APPEARANCE = { cup: "espresso-a", decoration: "beans-a", paper: "paper-espresso" };
const cardEditor = { drink: null, selection: null, kind: "cup" };
const reducedCardMotion = matchMedia("(prefers-reduced-motion: reduce)");
let cardReturnFocus = null;
let cardBodyOverflow = "";

function cardFamily(drink) {
  return drink?.cardType || drink?.key;
}

function supportsCardCustomization(drink) {
  return cardFamily(drink) === "espresso" && !!drink?.layer;
}

function cardOptions(kind) {
  if (kind === "cup") return CARD_ASSETS.cups.espresso;
  if (kind === "decoration") return CARD_ASSETS.decorations;
  return CARD_ASSETS.papers;
}

function normalizeCardSelection(selection = {}) {
  const normalized = {};
  for (const kind of ["cup", "decoration", "paper"]) {
    const options = cardOptions(kind);
    normalized[kind] = options.some((item) => item.id === selection[kind])
      ? selection[kind]
      : CARD_DEFAULT_APPEARANCE[kind];
  }
  return normalized;
}

function resolveCardSelection(selection) {
  const normalized = normalizeCardSelection(selection);
  return {
    selection: normalized,
    cup: cardOptions("cup").find((item) => item.id === normalized.cup),
    decoration: cardOptions("decoration").find((item) => item.id === normalized.decoration),
    paper: cardOptions("paper").find((item) => item.id === normalized.paper),
  };
}

function resolveCardAppearance(drink) {
  if (!supportsCardCustomization(drink)) return null;
  const saved = readBeanStore(CARD_APPEARANCE_KEY)[drink.key];
  return resolveCardSelection(saved || drink.appearance || CARD_DEFAULT_APPEARANCE);
}

function renderCardPreview() {
  if (!cardEditor.drink || !cardEditor.selection) return;
  const appearance = resolveCardSelection(cardEditor.selection);
  const drink = cardEditor.drink;
  $("#custom-preview-cup").src = appearance.cup.src;
  $("#custom-preview-decoration").src = appearance.decoration.src;
  $("#custom-preview-paper").style.setProperty("--block-img", `url("${new URL(appearance.paper.src, document.baseURI).href}")`);
  $("#custom-preview-card").style.setProperty("--label", appearance.paper.label);
  const name = $("#custom-preview-name");
  name.textContent = drink.name;
  const cn = document.createElement("span");
  cn.textContent = drink.cn;
  name.append(cn);
  const p = drink.params;
  $("#custom-preview-spec").textContent = `${p.water ? p.yield + p.water.vol : p.yield}ml`;
}

function playLayerDeckCover(kind, update) {
  if (reducedCardMotion.matches) {
    update();
    return;
  }
  const target = $(kind === "cup" ? "#custom-preview-cup" : kind === "decoration" ? "#custom-preview-decoration" : "#custom-preview-paper");
  const magnet = target.parentElement;
  const version = (playLayerDeckCover.version || 0) + 1;
  playLayerDeckCover.version = version;
  magnet.querySelectorAll(".deck-layer-old").forEach((clone) => clone.remove());
  magnet.querySelectorAll(".deck-layer-enter").forEach((element) => element.classList.remove("deck-layer-enter"));

  const previous = target.cloneNode(true);
  previous.removeAttribute("id");
  previous.classList.remove("deck-layer-enter");
  previous.classList.add("deck-layer-old");
  previous.setAttribute("aria-hidden", "true");
  previous.style.pointerEvents = "none";
  target.before(previous);

  update();
  void target.offsetWidth;
  target.classList.add("deck-layer-enter");
  const finish = () => {
    previous.remove();
    if (playLayerDeckCover.version === version) target.classList.remove("deck-layer-enter");
  };
  target.addEventListener("animationend", finish, { once: true });
  setTimeout(finish, 450);
}

function currentCardIndex() {
  return Math.max(0, cardOptions(cardEditor.kind).findIndex((item) => item.id === cardEditor.selection[cardEditor.kind]));
}

function renderSideAsset(button, option, kind, direction) {
  button.innerHTML = kind === "paper"
    ? `<span class="asset-paper" style="background-image:url('${option.src}')"></span>`
    : `<img src="${option.src}" alt="">`;
  button.dataset.index = cardOptions(kind).indexOf(option);
  button.setAttribute("aria-label", `${direction}${option.name}`);
}

function renderCarousel(animate = false) {
  const options = cardOptions(cardEditor.kind);
  const index = currentCardIndex();
  const previous = (index - 1 + options.length) % options.length;
  const next = (index + 1) % options.length;
  renderSideAsset($("#asset-side-prev"), options[previous], cardEditor.kind, "上一个：");
  renderSideAsset($("#asset-side-next"), options[next], cardEditor.kind, "下一个：");
  $("#asset-position").textContent = `${index + 1} / ${options.length}`;
  $("#card-kind-announce").textContent = `${cardEditor.kind === "cup" ? "杯型" : cardEditor.kind === "decoration" ? "装饰" : "色纸"}：${options[index].name}`;
  $$(".preview-hit").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.kind === cardEditor.kind)));
  if (!animate || reducedCardMotion.matches) return;
  [$("#asset-side-prev"), $("#asset-side-next")].forEach((button) => {
    button.classList.remove("side-swap");
    void button.offsetWidth;
    button.classList.add("side-swap");
  });
}

function chooseCardAsset(index, animate = true) {
  const options = cardOptions(cardEditor.kind);
  const normalizedIndex = (index + options.length) % options.length;
  const update = () => {
    cardEditor.selection[cardEditor.kind] = options[normalizedIndex].id;
    renderCardPreview();
    renderCarousel(animate);
  };
  if (animate) playLayerDeckCover(cardEditor.kind, update);
  else update();
}

function cycleCardAsset(direction) {
  chooseCardAsset(currentCardIndex() + direction);
}

function setCardKind(kind) {
  cardEditor.kind = kind;
  renderCarousel(true);
}

function openCardCustomizer() {
  if (!supportsCardCustomization(currentDrink)) return;
  cardReturnFocus = document.activeElement;
  cardEditor.drink = currentDrink;
  cardEditor.selection = { ...resolveCardAppearance(currentDrink).selection };
  cardBodyOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  $("#card-custom-overlay").removeAttribute("inert");
  $("#card-custom-overlay").classList.add("open");
  $("#card-custom-overlay").setAttribute("aria-hidden", "false");
  setCardKind("cup");
  renderCardPreview();
  $(".card-custom-dialog").focus();
}

function closeCardCustomizer(restore = true) {
  $("#card-custom-overlay").classList.remove("open");
  $("#card-custom-overlay").setAttribute("aria-hidden", "true");
  $("#card-custom-overlay").setAttribute("inert", "");
  document.body.style.overflow = cardBodyOverflow;
  if (restore) cardReturnFocus?.focus();
}

function saveCardAppearance() {
  const drink = cardEditor.drink;
  if (!drink || !cardEditor.selection) return;
  const selection = normalizeCardSelection(cardEditor.selection);
  drink.appearance = { ...selection };
  const stored = readBeanStore(CARD_APPEARANCE_KEY);
  stored[drink.key] = { ...selection };
  writeBeanStore(CARD_APPEARANCE_KEY, stored);
  currentIndex = DRINKS.indexOf(drink);
  currentDrink = drink;
  closeCardCustomizer(false);
  closeSpread(true);
  $('.nav-btn[data-view="drinks"]').click();
  $("#cover-img").src = currentDrink.cover;
  applyTilt();
  renderThumbs();
  renderCaption();
  applyFrontLayers();
  showToast("卡面已保存到当前饮品");
}

function bindCardCustomizer() {
  $("#btn-customize-card").addEventListener("click", openCardCustomizer);
  $("#card-custom-close").addEventListener("click", () => closeCardCustomizer());
  $("#card-custom-cancel").addEventListener("click", () => closeCardCustomizer());
  $("#card-custom-save").addEventListener("click", saveCardAppearance);
  $("#asset-prev").addEventListener("click", () => cycleCardAsset(-1));
  $("#asset-next").addEventListener("click", () => cycleCardAsset(1));
  [$("#asset-side-prev"), $("#asset-side-next")].forEach((button) => button.addEventListener("click", () => chooseCardAsset(+button.dataset.index)));
  $$(".preview-hit").forEach((button) => button.addEventListener("click", () => setCardKind(button.dataset.kind)));
  $("#card-custom-stage").addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    cycleCardAsset(event.key === "ArrowLeft" ? -1 : 1);
  });
  $("#card-custom-overlay").addEventListener("click", (event) => {
    if (event.target === $("#card-custom-overlay")) closeCardCustomizer();
  });
  $("#card-custom-overlay").addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeCardCustomizer();
      return;
    }
    if (event.key !== "Tab") return;
    const items = [$("#card-custom-close"), $("#asset-side-prev"), ...$$(".preview-hit"), $("#asset-side-next"), $("#asset-prev"), $("#asset-next"), $("#card-custom-cancel"), $("#card-custom-save")];
    const at = items.indexOf(document.activeElement);
    if (event.shiftKey && at <= 0) { event.preventDefault(); items[items.length - 1].focus(); }
    else if (!event.shiftKey && at === items.length - 1) { event.preventDefault(); items[0].focus(); }
  });
}

document.addEventListener("DOMContentLoaded", bindCardCustomizer);
