/* CoffeeBuddy Lab · 交互层 */
"use strict";

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const NS = "http://www.w3.org/2000/svg";
const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);

let currentDrink = DRINKS[0];
let currentIndex = 0;

/* ============ 机器切换 ============ */
const MACHINE_KEY = "coffeelab_machine_v1";
try {
  const saved = localStorage.getItem(MACHINE_KEY);
  if (MACHINES.some((m) => m.id === saved)) MACHINE = MACHINES.find((m) => m.id === saved);
} catch { /* 隐私模式下使用默认机器 */ }

function closeMachineMenu(returnFocus = false) {
  $("#machine-menu").hidden = true;
  $("#machine-trigger").setAttribute("aria-expanded", "false");
  if (returnFocus) $("#machine-trigger").focus();
}

function renderMachineMenu() {
  $("#machine-name").textContent = MACHINE.name;
  $("#machine-status").textContent = MACHINE.id === "auto" ? "冲煮前核对设备" : `${MACHINE.online ? "在线" : "离线"} · 锅炉 ${MACHINE.boiler.current}°C`;
  $("#machine-dot").classList.toggle("off", !MACHINE.online);
  $("#machine-options").innerHTML = MACHINES.map((m) => `
    <button class="machine-option" type="button" role="menuitemradio" aria-checked="${m.id === MACHINE.id}" data-id="${m.id}">
      <span class="option-dot ${m.online ? "online" : ""}"></span>
      <span data-i18n-ignore>${escapeHTML(m.name)}</span>
      <span class="option-state">${m.id === MACHINE.id ? "当前" : (m.online ? "在线" : "离线")}</span>
    </button>`).join("");
  $$(".machine-option").forEach((btn) => btn.addEventListener("click", () => {
    if (realJob || confirmResolve) return;
    const next = MACHINES.find((m) => m.id === btn.dataset.id);
    if (!next) return;
    MACHINE = next;
    try { localStorage.setItem(MACHINE_KEY, MACHINE.id); } catch {}
    renderMachineMenu();
    closeMachineMenu(true);
  }));
}

$("#machine-trigger").addEventListener("click", () => {
  const menu = $("#machine-menu");
  if (menu.hidden) {
    menu.hidden = false;
    $("#machine-trigger").setAttribute("aria-expanded", "true");
    $(".machine-option[aria-checked='true']")?.focus();
  } else {
    closeMachineMenu();
  }
});
document.addEventListener("click", (e) => {
  if (!e.target.closest("#machine-control")) closeMachineMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("#machine-menu").hidden) closeMachineMenu(true);
});
$("#machine-menu").addEventListener("keydown", (e) => {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  e.preventDefault();
  const items = $$(".machine-option"), at = items.indexOf(document.activeElement);
  const next = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
  items[next]?.focus();
});

/* ============ 视图切换 ============ */
$$(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    $$(".nav-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    $$(".view").forEach((v) => v.classList.remove("active"));
    $(`#view-${btn.dataset.view}`).classList.add("active");
    if (btn.dataset.view === "lab") renderLab();
    if (btn.dataset.view === "beans") renderBeans();
  });
});

/* ============ 平滑曲线路径（Catmull-Rom → Bezier） ============ */
function smoothPath(pts) {
  if (pts.length < 2) return "";
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

/* ============ 选豆状态与迷你豆仓 ============ */
const OPEN_BEAN_IMAGES = {
  qinglan: "assets/bean_qinglan_open.webp",
  maninte: "assets/bean_maninte_open.webp",
  whitesea: "assets/bean_whitesea_open.webp",
  oborahe_caturra: "assets/bean_oborahe_caturra_open.webp",
  oborahe_bourbon: "assets/bean_oborahe_bourbon_open.webp",
  flannel: "assets/bean_flannel_open.webp",
  melon: "assets/bean_melon_open.webp",
  summer_rain: "assets/bean_summer_rain_open.webp",
  fuji: "assets/bean_fuji_open.webp",
};
let miniVaultTimer = null;
let packCloseTimer;

async function saveLibraryItem(collection, key, value) {
  try {
    await PersonalLibrary.save(collection, key, value);
    return true;
  } catch {
    showToast("个人库写入失败，请重试。");
    return false;
  }
}

function availableBeans() {
  const hidden = PersonalLibrary.all("hiddenBeans");
  return BEANS.filter((bean) => hidden[bean.id] !== true);
}

function currentBean() {
  return beanOf(currentDrink.bean) || availableBeans()[0] || BEANS[0];
}

function beanNameForLanguage(bean) {
  return bean.personal ? bean.name : [bean.name, I18N.t(bean.name, "en")];
}

function applySavedBeanSelections() {
  const saved = PersonalLibrary.all("beanSelections");
  const available = availableBeans();
  DRINKS.forEach((drink) => {
    const candidate = saved[drink.key] || drink.bean;
    if (available.some((b) => b.id === candidate)) drink.bean = candidate;
    else if (!available.some((b) => b.id === drink.bean) && available[0]) drink.bean = available[0].id;
  });
}

async function selectCurrentBean(beanId) {
  const bean = availableBeans().find((b) => b.id === beanId);
  if (!bean) return;
  const drink = currentDrink;
  if (!await saveLibraryItem("beanSelections", drink.key, bean.id)) return;
  drink.bean = bean.id;
  if (drink !== currentDrink) return;
  renderCurrentBean(true);
  if ($("#spread").classList.contains("open")) {
    renderRecipeBean(bean);
  }
  closeMiniBeanVault(true);
}

function renderCurrentBean(justPicked = false) {
  const bean = currentBean();
  if (!bean) return;
  $("#db-pack-closed").src = `${bean.packageImage}?v=20261127`;
  const openImage = bean.personal ? bean.openImage : OPEN_BEAN_IMAGES[bean.id];
  $(".db-pack .pack-art")?.remove();
  if (bean.personal) $(".db-pack").insertAdjacentHTML("beforeend", BeanPack.art(bean, "overlay"));
  const pack = $(".db-pack");
  pack.style.setProperty("--bag-filter", bean.personal ? BeanPack.colors(bean.flavors, bean.appearance?.package).filter : "none");
  pack.classList.toggle("has-open", !!openImage);
  clearTimeout(packCloseTimer);
  pack.classList.toggle("just-picked", justPicked && bean.personal);
  if (justPicked && bean.personal) packCloseTimer = setTimeout(() => pack.classList.remove("just-picked"), 650);
  const open = $("#db-pack-open");
  open.hidden = !openImage;
  if (openImage) open.src = `${openImage}?v=20261127`;
  else open.removeAttribute("src");
  const fields = { bean: beanNameForLanguage(bean) };
  I18N.text($("#db-name"), "{bean}", fields);
  I18N.attribute($("#drink-bean-trigger"), "aria-label", "选择当前饮品使用的咖啡豆，当前为{bean}", fields);
}

function beanBrewed(bean) {
  return PersonalLibrary.all("beanCounts")[bean.id] ?? 0;
}

async function recordBeanBrew(drink, elapsed) {
  const bean = beanOf(drink.bean);
  if (!bean) return;
  try {
    await PersonalLibrary.recordBrew({
      drink: drink.key, bean: bean.id, name: drink.name, cn: drink.cn, at: Date.now(),
      recipe: drink.params, elapsed,
    }, bean);
  } catch {
    showToast("个人库写入失败，冲煮记录未保存。");
  }
  renderRecent();
  if ($("#view-beans").classList.contains("active")) renderBeans();
}

function renderMiniBeanVault() {
  const beans = availableBeans();
  $("#mbv-list").innerHTML = beans.length ? beans.map((bean) => `
    <button class="mbv-item" type="button" data-id="${bean.id}" aria-pressed="${bean.id === currentDrink.bean}">
      ${bean.personal ? BeanPack.art(bean, "picker") : `<img src="${bean.packageImage}?v=20261127" alt="">`}
      <span class="mbv-name"${bean.personal ? " data-i18n-ignore" : ""}>${escapeHTML(bean.name)}</span>
      <span class="mbv-count">冲煮 ${beanBrewed(bean)} 次</span>
    </button>`).join("") : `<span class="mbv-empty">暂无可选咖啡豆</span>`;
  $$(".mbv-item").forEach((button) => button.addEventListener("click", () => selectCurrentBean(button.dataset.id)));
}

function openMiniBeanVault() {
  clearTimeout(miniVaultTimer);
  renderMiniBeanVault();
  const vault = $("#mini-bean-vault");
  vault.hidden = false;
  $("#drink-bean-trigger").setAttribute("aria-expanded", "true");
  requestAnimationFrame(() => {
    vault.classList.add("open");
    vault.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  });
}

function closeMiniBeanVault(returnFocus = false) {
  const vault = $("#mini-bean-vault");
  if (vault.hidden) return;
  clearTimeout(miniVaultTimer);
  vault.classList.remove("open");
  $("#drink-bean-trigger").setAttribute("aria-expanded", "false");
  miniVaultTimer = setTimeout(() => { vault.hidden = true; }, 200);
  if (returnFocus) $("#drink-bean-trigger").focus({ preventScroll: true });
}

$("#drink-bean-trigger").addEventListener("click", () => {
  if ($("#mini-bean-vault").hidden) openMiniBeanVault();
  else closeMiniBeanVault(true);
});
$("#mbv-close").addEventListener("click", () => closeMiniBeanVault(true));
$("#mbv-list").addEventListener("wheel", (event) => {
  const list = event.currentTarget;
  if (list.scrollWidth <= list.clientWidth) return;
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? list.clientWidth : 1;
  const rawDelta = Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
  const delta = rawDelta * unit;
  if (!delta) return;
  const max = list.scrollWidth - list.clientWidth;
  const next = Math.max(0, Math.min(max, list.scrollLeft + delta));
  if (next === list.scrollLeft) return;
  event.preventDefault();
  list.scrollLeft = next;
}, { passive: false });
document.addEventListener("pointerdown", (event) => {
  if (!event.target.closest("#drink-bean-picker")) closeMiniBeanVault();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("#mini-bean-vault").hidden) {
    event.preventDefault();
    closeMiniBeanVault(true);
  }
});

/* ============ 饮品卡 ============ */
function renderThumbs() {
  $("#thumbs").innerHTML = DRINKS.map((d, i) => `
    <button class="thumb ${i === currentIndex ? "active" : ""}" data-i="${i}" title="${escapeHTML(d.name)}" data-i18n-ignore>
      <img src="${d.cover}" alt="${escapeHTML(d.name)}">
    </button>`).join("");
  $$(".thumb").forEach((button, index) => {
    const drink = DRINKS[index];
    if (drink.appearance || PersonalLibrary.all("cardAppearances")[drink.key]) {
      const appearance = resolveCardAppearance(drink);
      if (appearance) renderStickerThumb(button, drink, appearance);
    }
    button.addEventListener("click", () => switchDrink(index));
  });
}

function specLine(p) {
  const yieldTotal = p.water ? p.yield + p.water.vol : p.yield;
  return [`${p.grams}g`, `研磨 ${p.grind}`, `${yieldTotal}ml 液重`, `${p.temp}°C`].join(" · ");
}

function applyTilt() {
  $("#card3d").style.setProperty("--tilt", (TILT[currentDrink.key] ?? -1.2) + "deg");
}

function switchDrink(i) {
  if (i === currentIndex) return;
  closeSpread(true);
  const card = $("#card3d");
  card.classList.add("hide");
  setTimeout(() => {
    currentIndex = i;
    currentDrink = DRINKS[i];
    card.classList.add("enter");
    card.classList.remove("hide");
    $("#cover-img").src = currentDrink.cover;
    applyTilt();
    renderCaption();
    renderThumbs();
    applyFrontLayers();
    requestAnimationFrame(() => requestAnimationFrame(() => card.classList.remove("enter")));
  }, 300);
}

/* 正面呈现：有 layer 素材的饮品走分层磁贴，其余保持整张封面 */
function applyFrontLayers() {
  const appearance = resolveCardAppearance(currentDrink);
  const layer = appearance
    ? { ...currentDrink.layer, cup: appearance.cup.src, scatter: appearance.decoration.src }
    : currentDrink.layer;
  const front = $("#card-front");
  front.style.setProperty("--label-bottom", (layer?.labelBottom || 9.5) + "%");
  $("#magnet").hidden = !layer;
  positionCardStickers($("#magnet"), appearance);
  $("#cover-img").style.display = layer ? "none" : "";
  if (layer) {
    applyCardBlock(front, currentDrink);
    const cupUrl = new URL(layer.cup, document.baseURI).href;
    const scatterUrl = new URL(layer.scatter, document.baseURI).href;
    $("#m-cup").src = cupUrl;
    $("#m-scatter").src = scatterUrl;
    $("#m-cup-glaze").style.setProperty("--glaze-img", `url("${cupUrl}")`);
    $("#m-scatter-glaze").style.setProperty("--glaze-img", `url("${scatterUrl}")`);
    const blockImg = appearance ? appearance.paper.src : currentDrink.blockImg;
    front.style.setProperty("--block-img", `url("${new URL(blockImg, document.baseURI).href}")`);
    playAssemble();
  } else {
    const img = $("#cover-img");
    img.classList.remove("drop");
    void img.offsetWidth;
    img.classList.add("drop");
  }
}

/* 装配动效：卡片落位后，杯子先落下，散落元素随后落下（悬浮不做任何调整） */
function playAssemble() {
  const cups = $$("#m-cup,#m-cup-glaze"), scatters = $$("#m-scatter,#m-scatter-glaze");
  [...cups, ...scatters].forEach((el) => { el.classList.remove("drop"); el.style.animationDelay = ""; });
  void cups[0].offsetWidth;
  cups.forEach((el) => { el.style.animationDelay = ".18s"; el.classList.add("drop"); });
  scatters.forEach((el) => { el.style.animationDelay = ".5s"; el.classList.add("drop"); });
}

function renderCaption() {
  const p = currentDrink.params;
  const appearance = resolveCardAppearance(currentDrink);
  const yieldTotal = p.water ? p.yield + p.water.vol : p.yield;
  renderCardName($("#cl-name"), currentDrink);
  $("#cl-spec").textContent = `${yieldTotal}ml`;
  $("#card3d").style.setProperty("--label", appearance?.paper.label || LABEL_DARK[currentDrink.key] || "#ffffff");
  document.documentElement.style.setProperty("--accent", currentDrink.accent);
  renderCurrentBean();
}

function renderCardName(element, drink) {
  I18N.text(element, "{drink}", { drink: drink.name });
  const kind = document.createElement("span");
  I18N.text(kind, "{kind}", { kind: [drink.cn, drink.key.startsWith("custom-") ? "Custom" : ""] });
  element.append(kind);
}

/* ---- 展开内页 ---- */
function renderCurve(svg, stages, { w = 320, h = 200, pad = 14 } = {}) {
  const maxP = 12, n = stages.length;
  const pts = stages.map((s, i) => ({
    x: pad + (i * (w - pad * 2)) / Math.max(1, n - 1),
    y: h - pad - (s.p / maxP) * (h - pad * 2),
  }));
  // 区域填充
  const area = `${smoothPath(pts)} L ${pts[pts.length - 1].x} ${h - pad} L ${pts[0].x} ${h - pad} Z`;
  svg.innerHTML = `
    ${[3, 6, 9, 12].map((v) => {
      const y = h - pad - (v / maxP) * (h - pad * 2);
      return `<line x1="${pad}" y1="${y}" x2="${w - pad}" y2="${y}" stroke="rgba(23,23,19,.18)" stroke-width="1"/>
              <text x="${pad - 4}" y="${y + 3}" font-size="7" fill="#171713" text-anchor="end">${v}</text>`;
    }).join("")}
    <path d="${area}" fill="rgba(255,239,210,.24)"/>
    <path d="${smoothPath(pts)}" fill="none" stroke="#171713" stroke-width="1.8" stroke-linecap="round"/>
    ${pts.map((p, i) => `
      <circle cx="${p.x}" cy="${p.y}" r="4" fill="#FFEFD2" stroke="#171713" stroke-width="1.4"/>
      <text x="${p.x}" y="${p.y - 9}" font-size="8.5" fill="#171713" text-anchor="middle" font-weight="600">${stages[i].p} bar</text>
    `).join("")}
    <text x="${w - pad}" y="${h - 2}" font-size="7" fill="#171713" text-anchor="end">PRESSURE PROFILE</text>`;
}

function renderRecipeBean(bean) {
  const personal = bean.personal ? " data-i18n-ignore" : "";
  $("#sp-drink-bean").innerHTML = `咖啡豆 <b${personal}>${escapeHTML(bean.name)}</b> · <span${personal}>${escapeHTML(bean.origin)}</span> · <span${personal}>${escapeHTML(bean.roast)}</span>`;
}

function openSpread() {
  if (!realJob) void brewRequest("warmup", {}).catch(() => {});
  closeMiniBeanVault();
  $("#stage").classList.add("is-spread");
  $("#drink-bean-trigger").tabIndex = -1;
  const p = currentDrink.params;
  const bean = beanOf(currentDrink.bean);
  $("#sp-drink-name").textContent = currentDrink.name;
  I18N.text($("#sp-drink-cn"), "{kind}", {
    kind: [`${currentDrink.cn} _`, currentDrink.key.startsWith("custom-") ? "Custom _" : ""],
  });
  renderRecipeBean(bean);
  $("#btn-customize-card").hidden = !supportsCardCustomization(currentDrink);

  if (p.stages) renderCurve($("#curve-svg"), p.stages);

  $("#stage-chips").innerHTML = p.stages
    ? p.stages.map((s, i) => `<span class="chip">P${i + 1} <b>${s.p} bar</b> · ${s.vol}ml${s.rest ? ` · 静置${s.rest}s` : ""}</span>`).join("")
    : `<span class="chip"><b>${p.coldBrew.vol}ml</b> · 冰酿 ${p.coldBrew.minutes}h · 刻度 ${p.grind}</span>`;

  const water = p.stages ? p.stages.reduce((a, s) => a + s.vol, 0) : p.coldBrew.vol;
  const rows = [
    ["DOSE 粉量", `${p.grams} g`],
    ["GRIND 研磨度", `Level ${p.grind}`],
    ["TEMP 水温", `${p.temp} °C`],
    ["WATER 总水量", `${water} ml`],
  ];
  if (p.stages) {
    rows.push(["PRE-INFUSION 预浸", `${p.stages[0].vol} ml @ ${p.stages[0].p} bar`]);
    if (p.stages[0].rest) rows.push(["REST 静置", `${p.stages[0].rest} s`]);
  }
  if (p.milk) rows.push(["MILK 奶泡", `${p.milk.vol} ml · 密度 ${p.milk.density}/5`]);
  if (p.water) rows.push(["HOT WATER 热水", `${p.water.vol} ml @ ${p.water.temp} °C`]);
  rows.push(["YIELD 出品", `≈ ${p.yield} ml`], ["TIME 总时长", `${p.time} s`]);
  $("#sp-spec").innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("");

  const extSec = p.stages ? 12 : Math.min(60, p.time / 4);
  $("#timeline").innerHTML = `
    <div class="tl-row"><span style="width:52px">研磨</span><span class="bar"><i style="width:52%"></i></span><span style="width:38px;text-align:right">13s</span></div>
    <div class="tl-row"><span style="width:52px">萃取</span><span class="bar"><i style="width:${Math.min(96, extSec * 5)}%"></i></span><span style="width:38px;text-align:right">${p.stages ? extSec + "s" : p.coldBrew.minutes + "h"}</span></div>
    <div class="tl-row"><span style="width:52px">退渣</span><span class="bar"><i style="width:18%"></i></span><span style="width:38px;text-align:right">2s</span></div>`;

  $("#card3d").classList.add("flipped");
  setTimeout(() => {
    $("#card3d").style.opacity = "0";
    $("#spread").classList.add("open");
    $("#spread").setAttribute("aria-hidden", "false");
  }, 380);
}

function closeSpread(instant = false) {
  $("#stage").classList.remove("is-spread");
  $("#drink-bean-trigger").tabIndex = 0;
  $("#spread").classList.remove("open");
  $("#spread").setAttribute("aria-hidden", "true");
  const card = $("#card3d");
  card.style.opacity = "";
  card.classList.remove("flipped");
  if (instant) return;
}

$("#card-front").addEventListener("click", openSpread);
$("#btn-close-spread").addEventListener("click", () => closeSpread());
$("#btn-tune").addEventListener("click", () => {
  loadIntoLab(currentDrink);
  closeSpread();
  $('.nav-btn[data-view="lab"]').click();
});
$("#btn-brew").addEventListener("click", () => brewReal(currentDrink));
$("#btn-brew-sim").addEventListener("click", () => startBrew(currentDrink));

/* ============ 冲煮动效（模拟） ============ */
let brewTimer = null;

function brewStepsOf(drink) {
  const p = drink.params;
  if (p.coldBrew) {
    return [
      { name: "研磨", dur: 2.5, tempTo: 20 },
      { name: "冰酿浸泡", dur: 9, tempTo: 8 },
      { name: "过滤出品", dur: 3, tempTo: 12 },
      { name: "退渣", dur: 1.6, tempTo: 12 },
    ];
  }
  const ext = p.stages.reduce((a, s) => a + s.vol, 0);
  const steps = [
    { name: "研磨", dur: 2.5, tempTo: 62 },
    { name: "预浸", dur: 2 + (p.stages[0].rest || 5) / 4, tempTo: p.temp - 4, curveStart: 0 },
    { name: "萃取", dur: 9, tempTo: p.temp - 1, curveDraw: true },
  ];
  if (p.milk || p.water) steps.push({ name: p.milk ? "注入奶泡" : "注入热水", dur: 3, tempTo: p.milk ? 62 : p.water.temp });
  steps.push({ name: "退渣", dur: 1.6, tempTo: p.temp - 6 });
  return steps;
}

function renderBrewHeading(drink) {
  I18N.text($("#brew-title"), "{drink}{kind}", {
    drink: drink.name,
    kind: [` · ${drink.cn}`, drink.key.startsWith("custom-") ? " · Custom" : ""],
  });
  I18N.text($("#brew-bean"), "当前豆子 · {bean}", { bean: beanNameForLanguage(beanOf(drink.bean)) });
}

function startBrew(drink) {
  if (realJob) return resumeBrew();
  $("#bm-temp-label").textContent = "温度";
  $("#bm-clock").textContent = "时间";
  $("#bm-progress").hidden = true;
  const p = drink.params;
  const steps = brewStepsOf(drink);
  const total = steps.reduce((a, s) => a + s.dur, 0);
  const overlay = $("#brew-overlay");
  renderBrewHeading(drink);
  $("#brew-tag").textContent = "模拟数据";
  $("#btn-brew-cancel").textContent = "取消";
  $("#brew-bar").style.width = "0";
  $("#bm-temp").textContent = MACHINE.boiler.current.toFixed(1) + "°C";
  $("#bm-time").textContent = "00:00";
  overlay.classList.add("open", "brewing");
  overlay.setAttribute("aria-hidden", "false");

  // 预渲染完整曲线
  const svg = $("#brew-curve");
  const W = 640, H = 300, PAD = 30;
  let curvePath = "", curveLen = 0;
  if (p.stages) {
    const n = p.stages.length;
    const pts = p.stages.map((s, i) => ({
      x: PAD + (i * (W - PAD * 2)) / Math.max(1, n - 1),
      y: H - PAD - (s.p / 12) * (H - PAD * 2),
    }));
    curvePath = smoothPath(pts);
    const measure = document.createElementNS(NS, "path");
    measure.setAttribute("d", curvePath);
    curveLen = measure.getTotalLength ? measure.getTotalLength() : 1000;
  }
  svg.innerHTML = `
    ${[3, 6, 9, 12].map((v) => {
      const y = H - PAD - (v / 12) * (H - PAD * 2);
      return `<line x1="${PAD}" y1="${y}" x2="${W - PAD}" y2="${y}" stroke="#eee9e1" stroke-width="1"/>
              <text x="${PAD - 8}" y="${y + 4}" font-size="11" fill="#c4bcb0" text-anchor="end">${v}</text>`;
    }).join("")}
    ${p.stages ? `
      <path d="${curvePath}" fill="none" stroke="#d8d0c2" stroke-width="2"/>
      <path id="brew-live" d="${curvePath}" fill="none" stroke="${drink.accent}" stroke-width="3" stroke-linecap="round"
        stroke-dasharray="${curveLen}" stroke-dashoffset="${curveLen}"/>` : `
      <text x="${W / 2}" y="${H / 2}" font-size="14" fill="#a0a0a0" text-anchor="middle" letter-spacing="4">COLD BREW · 冰酿曲线待接入</text>`}
    <text x="${W - PAD}" y="${H - 8}" font-size="10" fill="#c4bcb0" text-anchor="end">bar</text>`;

  let elapsed = 0, acc = 0, cur = 0, temp = MACHINE.boiler.current;
  const extIdx = steps.findIndex((s) => s.curveDraw);
  const t0 = performance.now();

  clearInterval(brewTimer);
  brewTimer = setInterval(() => {
    elapsed = (performance.now() - t0) / 1000;
    const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
    const ss = String(Math.floor(elapsed % 60)).padStart(2, "0");
    $("#bm-time").textContent = `${mm}:${ss}`;
    $("#brew-bar").style.width = `${Math.min(100, (elapsed / total) * 100)}%`;

    while (cur < steps.length - 1 && elapsed > acc + steps[cur].dur) { acc += steps[cur].dur; cur++; }
    const st = steps[cur];
    const prog = Math.min(1, (elapsed - acc) / st.dur);
    $("#bm-step").textContent = `${st.name} ${cur + 1}/${steps.length}`;

    const from = cur === 0 ? MACHINE.boiler.current : steps[cur - 1].tempTo;
    temp = from + (st.tempTo - from) * prog;
    $("#bm-temp").textContent = temp.toFixed(1) + "°C";

    const live = $("#brew-live");
    if (live && cur === extIdx) {
      const draw = Math.min(1, prog * 1.15);
      live.style.strokeDashoffset = curveLen * (1 - draw);
    }
    if (cur === extIdx) $("#cup-fill").style.opacity = Math.min(0.85, prog * 1.2);

    if (elapsed >= total) {
      clearInterval(brewTimer);
      $("#bm-step").textContent = "完成";
      window.I18N?.refresh($("#brew-overlay"));
      setTimeout(() => { overlay.classList.remove("open", "brewing"); showDone(drink, elapsed); }, 700);
    }
  }, 90);
}

$("#btn-brew-cancel").addEventListener("click", () => {
  clearInterval(brewTimer);
  $("#brew-resume").hidden = !realJob;
  $("#brew-overlay").classList.remove("open", "brewing");
  $("#brew-overlay").setAttribute("aria-hidden", "true");
});

/* ============ 真机冲煮（经桥接队列） ============ */
let realJob = null;

const RECIPE_KEY_MAP = { coldbrew: "cold_brew" };

function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
}

/* 把饮品参数映射为 coffeebuddy 自定义配方（菜单饮品走 recipe_key 更稳） */
function customRecipeFromParams(p) {
  if (!p.stages) return null;
  // 机器硬校验：浓缩阶段总水量 = 目标液重 + 2 × 粉量（咖啡粉吸水肿胀补偿）。
  // 以压力曲线各段为准，把差值并入最后一段，再反推目标液重，保证配方必过校验。
  const required = p.yield + p.grams * 2;
  const stages = p.stages.map((s) => ({ ...s }));
  const sum0 = stages.reduce((a, s) => a + s.vol, 0);
  if (stages.length && sum0 !== required) {
    const last = stages[stages.length - 1];
    last.vol = Math.max(5, last.vol + (required - sum0));
  }
  const yieldMl = stages.reduce((a, s) => a + s.vol, 0) - p.grams * 2;
  const steps = [
    { step: 1, action: "grind_beans", params: { grams: p.grams, grind_level: p.grind } },
    {
      step: 2, action: "brew_espresso",
      params: {
        stages: stages.map((s) => ({
          pressure: s.p, volume_ml: s.vol, temperature: s.temp ?? p.temp,
          ...(s.rest ? { rest_seconds: s.rest, timeout_seconds: s.rest + 20 } : {}),
        })),
      },
      target_coffee_yield_ml: yieldMl,
    },
  ];
  let n = 3;
  if (p.milk) steps.push({ step: n++, action: "make_milk_foam", params: { volume_ml: p.milk.vol, ...(p.milk.density ? { foam_density: p.milk.density } : {}), temperature: 60 } });
  if (p.water) steps.push({ step: n++, action: "dispense_hot_water", params: { volume_ml: p.water.vol, temperature: p.water.temp || 88 } });
  steps.push({ step: n, action: "eject_grounds", params: {} });
  return { recipe_name: "CoffeeLab Custom", description: "CoffeeBuddy Lab 仪表盘配方", steps };
}

let confirmResolve = null;
let confirmReturnFocus = null;
let toastTimer = null;

const brewErrors = {
  no_device: "CoffeeBuddy 账号未绑定咖啡机",
  select_device: "已绑定多台机器，请在本机设置 COFFEEBUDDY_DEVICE_ID 后重启 Lab",
  busy: "机器忙 —— 已有进行中的冲煮任务", expired: "方案已过期，请重新确认",
  recipe: "配方不可用，请检查参数", rejected: "配方不可用，请检查参数", not_ready: "设备未就绪",
  rate_limited: "请求过于频繁，请稍后再试",
};
const brewRequest = (action, body, timeout = 30000) => fetch("/api/brew/" + action, {
  method: "POST", signal: AbortSignal.timeout(timeout), headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
}).then(response => response.json());

function discardPreview(token) {
  if (token) void brewRequest("cancel", { token }).catch(() => {});
}

function localizedSummary(summary) {
  return summary.replace(/; /g, "\n")
    .replace(/Grind: ([\d.]+) g, level (\d+)/gi, "研磨 $1 g · 刻度 $2")
    .replace(/Espresso: water input ([\d.]+) ml, (\d+) stages?/gi, "浓缩进水 $1 ml · $2 段萃取")
    .replace(/Eject grounds/gi, "排渣");
}

function askRealConfirm(drink) {
  confirmReturnFocus = document.activeElement;
  const button = $("#confirm-accept"), overlay = $("#confirm-overlay");
  button.disabled = true;
  I18N.text($("#confirm-text"), "正在核对机器和配方…");
  overlay.inert = false;
  overlay.classList.add("open");
  overlay.setAttribute("aria-hidden", "false");
  const choice = new Promise(resolve => {
    confirmResolve = resolve;
    $("#confirm-cancel").focus();
  });
  const dialog = confirmResolve;
  const fail = message => {
    if (dialog !== confirmResolve) return;
    button.disabled = true;
    I18N.text($("#confirm-text"), message);
  };
  brewRequest("prepare", {
    deviceId: MACHINE.id, drinkKey: drink.key, name: drink.name, cn: drink.cn,
    recipeKey: drink.key.startsWith("custom-") ? null : RECIPE_KEY_MAP[drink.key] || drink.key,
    recipe: drink.key.startsWith("custom-") ? customRecipeFromParams(drink.params) : null,
  }).then(data => {
    if (dialog !== confirmResolve) return discardPreview(data.token);
    if (!data.ok || !data.token || !data.machine || !data.summary) {
      return fail(brewErrors[data.error] || "无法获取方案，请检查 CoffeeBuddy 连接");
    }
    const ms = data.expiresAt * 1000 - Date.now();
    if (!(ms > 0)) return fail(brewErrors.expired);
    dialog.token = data.token;
    dialog.timer = setTimeout(() => fail(brewErrors.expired), ms);
    const summary = String(data.summary);
    I18N.text($("#confirm-text"), "{machine} · {drink}\n\n{summary}\n\n请将杯子放在出液口下方。确认后立即启动本杯。", {
      machine: data.machine, drink: drink.name, summary: [localizedSummary(summary), summary.replace(/; /g, "\n")],
    });
    button.disabled = false;
  }).catch(() => fail("无法获取方案，请检查 CoffeeBuddy 连接"));
  return choice;
}

function settleRealConfirm(value) {
  if (!confirmResolve || (value && $("#confirm-accept").disabled)) return;
  const resolve = confirmResolve;
  confirmResolve = null;
  clearTimeout(resolve.timer);
  $("#confirm-accept").disabled = true;
  $("#confirm-overlay").inert = true;
  $("#confirm-overlay").classList.remove("open");
  $("#confirm-overlay").setAttribute("aria-hidden", "true");
  if (!value) discardPreview(resolve.token);
  resolve(value ? resolve.token : null);
  confirmReturnFocus?.focus();
}

$("#confirm-cancel").addEventListener("click", () => settleRealConfirm(false));
$("#confirm-accept").addEventListener("click", () => settleRealConfirm(true));
$("#confirm-overlay").addEventListener("click", (e) => {
  if (e.target === $("#confirm-overlay")) settleRealConfirm(false);
});
$("#confirm-overlay").addEventListener("keydown", (e) => {
  if (e.key === "Escape") { e.preventDefault(); settleRealConfirm(false); }
  if (e.key === "Tab") {
    const items = [$("#confirm-cancel"), $("#confirm-accept")];
    if (items[1].disabled) { e.preventDefault(); items[0].focus(); return; }
    const at = items.indexOf(document.activeElement);
    if (e.shiftKey && at === 0) { e.preventDefault(); items[1].focus(); }
    else if (!e.shiftKey && at === 1) { e.preventDefault(); items[0].focus(); }
  }
});

function showToast(message) {
  clearTimeout(toastTimer);
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  toastTimer = setTimeout(() => toast.classList.remove("show"), 4500);
}

async function brewReal(drink) {
  if (realJob) return resumeBrew();
  if (confirmResolve) return;
  const token = await askRealConfirm(drink);
  if (!token) return;
  const job = { id: crypto.randomUUID(), drink, confirmed: Date.now() / 1000 };
  realJob = job;
  closeSpread(true);
  $("#machine-trigger").disabled = true;
  $("#machine-trigger").title = "当前冲煮完成后可切换机器";
  closeMachineMenu();
  renderBrewHeading(drink);
  $("#btn-brew-cancel").textContent = "后台运行";
  updateRealOverlay(job, { state: "sending" });
  resumeBrew();

  try {
    const data = await brewRequest("confirm", {
      id: job.id, token, confirmedAt: job.confirmed, cupPlaced: true, start: true,
    }, 8000);
    if (!data.ok) {
      releaseJob();
      $("#btn-brew-cancel").click();
      showToast(brewErrors[data.error] || "确认失败，请重新核对方案");
      return;
    }
  } catch {
    // 响应丢失时只按原 ID 查询，绝不重新提交。
    updateRealOverlay(job, { state: "unknown" });
  }
  pollReal(job);
}

function resumeBrew() {
  $("#brew-resume").hidden = true;
  $("#brew-overlay").classList.add("open", "brewing");
  $("#brew-overlay").setAttribute("aria-hidden", "false");
}
$("#brew-resume").addEventListener("click", resumeBrew);

function releaseJob() {
  realJob = null;
  $("#brew-resume").hidden = true;
  $("#machine-trigger").disabled = false;
  $("#machine-trigger").title = "";
}

const brewPhases = {
  sending: "正在确认本杯", queued: "等待接单", claimed: "已接单 · 连接机器",
  preparing: "预备冲煮方案", prepared: "正在核对机器状态", starting: "正在提交启动请求",
  submitted: "启动请求已提交，等待机器接收", preheating: "锅炉预热中", brewing: "冲煮中",
  cleaning: "清洁中", awaiting_completion: "等待完成确认",
  uncertain: "启动结果未明，请勿重复冲泡", unknown: "入队结果未知，请核对队列", done: "完成",
  unconfirmed: "未确认出杯", aborted: "已中止", stopped: "已中止", cancelled: "已中止", error: "错误", failed: "错误",
};
const brewActions = {
  grind_beans: "研磨中", pre_infusion: "预浸中", brew_espresso: "萃取中",
  steam_preheat: "蒸汽准备中", steaming: "蒸汽阶段", make_milk_foam: "打奶泡中", dispense_hot_water: "注热水中", eject_grounds: "排渣中",
  cold_brew: "冷萃中", preheating: "锅炉预热中",
};

function updateRealOverlay(job, s, disconnected = false) {
  const now = Date.now() / 1000;
  const t = s.timeline || {};
  const action = s.action || s.progress?.action;
  const step = action === "steaming" && job.drink.params.milk
    ? "奶泡 · 蒸汽阶段" : brewActions[action] || s.step;
  let state = s.state;
  if (state === "done" && (s.status !== "completed" || s.device_ack_status !== "completed")) state = "uncertain";
  if (state === "brewing" && /预热|加热/.test(step)) state = "preheating";
  if (state === "brewing" && ["方案已下发", "启动请求已提交，等待机器接收"].includes(step)) state = "submitted";
  const failed = ["error", "failed", "aborted", "cancelled", "stopped", "unconfirmed"].includes(state);
  const done = state === "done";
  const working = state === "brewing";
  const heating = state === "preheating";
  const steam = working && (action === "steam_preheat" || action === "steaming");
  const frothing = working && action === "make_milk_foam";
  const finishing = state === "cleaning" || state === "awaiting_completion";
  const stale = !done && !failed && (disconnected || state === "uncertain" ||
    (["starting", "submitted", "preheating", "brewing", "cleaning", "awaiting_completion"].includes(state) && now - s.at > 20));
  let tag = working || state === "cleaning" ? "真机执行中" : "真机";
  if (state === "queued") tag = "真机 · 待开始";
  if (failed) tag = brewPhases[state];
  if (stale) tag = disconnected ? "正在重新连接" : "回执更新延迟";
  const label = (failed && (s.detail || s.error)) || (working && step) || brewPhases[state] || "等待机器确认";
  // 只在步骤变化时更新朗读区。
  if (job.label !== label) {
    job.label = label;
    I18N.text($("#bm-step"), label);
  }
  I18N.text($("#brew-tag"), tag);
  I18N.text($("#bm-temp-label"), s.tempSource === "boiler" ? "锅炉温度" : "温度");
  $("#bm-temp").textContent = !stale && Number.isFinite(s.temp) ? s.temp.toFixed(1) + "°C" : "—";
  const end = stale || failed || done ? s.at : now;
  const workStart = t.firstWork ?? (working ? (job.firstWork ??= s.at || now) : job.firstWork);
  const hasWork = workStart != null && !heating;
  const start = steam || frothing ? (t.actions?.[action] ?? s.at) :
    finishing ? (t[state] ?? s.at) : hasWork ? workStart :
    heating ? (t.preheating ?? (job.heating ??= s.at || now)) : job.confirmed;
  const duration = Number.isFinite(s.elapsed) && s.elapsed >= 0 ? s.elapsed : null;
  let elapsed = end - start;
  if (working && !steam && !frothing && duration != null && s.at != null && t.firstWork != null) {
    elapsed = duration + Math.max(0, end - s.at);
  }
  if (done) elapsed = duration;
  const clock = steam ? "蒸汽用时" : frothing ? "奶泡用时" :
    state === "cleaning" ? "清洁用时" : state === "awaiting_completion" ? "等待时间" :
    heating ? "预热用时" : hasWork || done ? "工作用时" : "等待时间";
  I18N.text($("#bm-clock"), clock);
  $("#bm-time").textContent = Number.isFinite(elapsed) ? fmtTime(elapsed) : "—";

  // 缺少总进度时只显示已回报的步骤。完成回执前不显示 100%。
  const hasProgress = working && !stale && Number.isFinite(s.progress) && s.progress >= 0 && s.progress <= 1;
  const percent = hasProgress ? Math.min(99, Math.round(s.progress * 100)) : 0;
  $("#bm-progress").hidden = !hasProgress;
  I18N.text($("#bm-source"), s.progressSource === "machine" ? "机器进度" : "估算进度");
  $("#bm-percent").textContent = hasProgress ? percent + "%" : "";
  $("#brew-bar").style.width = (done ? 100 : percent) + "%";
  if (done) {
    setTimeout(() => {
      releaseJob();
      $("#btn-brew-cancel").click();
      showDone(job.drink, duration);
    }, 650);
  } else if (failed) {
    resumeBrew();
    releaseJob();
    $("#btn-brew-cancel").textContent = "关闭";
  }
  return done || failed;
}

async function pollReal(job) {
  let failures = 0, missing = 0;
  let status = { state: "unknown" };
  while (realJob === job) {
    try {
      const r = await fetch("/api/status?id=" + encodeURIComponent(job.id), {
        cache: "no-store", signal: AbortSignal.timeout(4000),
      });
      const data = await r.json();
      if (!r.ok || !data.ok || !data.status?.state) throw Error("Missing status");
      status = data.status;
      missing = status.state === "unknown" ? missing + 1 : 0;
      // 服务可达但原请求一直无记录时，结束本地等待，交由用户核对。
      if (missing >= 4) status = { state: "error", detail: brewPhases.unknown };
      failures = 0;
    } catch {
      failures++;
    }
    if (realJob !== job || updateRealOverlay(job, status, failures > 0)) return;
    // 本地文件读数与云端查账独立，前一次响应返回后再安排下一次请求。
    const interval = document.hidden ? 1500 : 400;
    await new Promise(resolve => setTimeout(resolve, failures ? Math.min(5000, failures * 1000) : interval));
  }
}

/* ============ 完成卡 & 分享 ============ */
function recipeJSON(drink) {
  return JSON.stringify({
    app: "coffeebuddy-lab", v: 1, drink: drink.name, cn: drink.cn,
    bean: beanOf(drink.bean).name, params: drink.params,
  });
}

function showDone(drink, elapsed, { record = true } = {}) {
  if (record) void recordBeanBrew(drink, elapsed);
  const p = drink.params;
  $("#done-overlay").classList.add("open");
  $("#done-overlay").setAttribute("aria-hidden", "false");
  $("#done-cover").src = drink.cover;
  $("#done-name").textContent = drink.name;
  $("#done-cn").textContent = `${drink.cn} · 萃取完成 · ${p.note || "风味峰值"}`;

  const water = p.stages ? p.stages.reduce((a, s) => a + s.vol, 0) : p.coldBrew.vol;
  const rows = [
    ["BEAN 咖啡豆", ""],
    ["DOSE 粉量", `${p.grams} g · 刻度 ${p.grind}`],
    ["PROFILE 压力", p.stages ? p.stages.map((s) => s.p).join(" - ") + " bar" : `${p.coldBrew.vol}ml 冷萃`],
    ["TEMP 水温", `${p.temp} °C`],
    ["TIME 用时", Number.isFinite(elapsed) ? `${elapsed.toFixed(1)} s` : "—"],
    ["DATE 日期", ""],
  ];
  $("#done-spec").innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${escapeHTML(v)}</td></tr>`).join("");
  I18N.text($("#done-spec td:nth-child(2)"), "{bean}", { bean: beanNameForLanguage(beanOf(drink.bean)) });
  const date = new Date();
  I18N.text($("#done-spec tr:last-child td:last-child"), "{date}", {
    date: [date.toLocaleDateString("zh-CN"), date.toLocaleDateString("en-US")],
  });

  const qr = $("#done-qr");
  qr.innerHTML = "";
  try {
    if (window.QRCode) new QRCode(qr, { text: recipeJSON(drink), width: 88, height: 88, correctLevel: QRCode.CorrectLevel.M });
  } catch (e) { /* 二维码失败不阻塞完成卡 */ }

  window.I18N?.refresh($("#done-overlay"));
}

$("#btn-done-close").addEventListener("click", () => {
  $("#done-overlay").classList.remove("open");
  $("#done-overlay").setAttribute("aria-hidden", "true");
});
$("#btn-copy-recipe").addEventListener("click", async (e) => {
  await navigator.clipboard.writeText(JSON.stringify(JSON.parse(recipeJSON(currentDrink)), null, 2));
  e.target.textContent = "已复制 ✓";
  setTimeout(() => (e.target.textContent = "复制配方 JSON"), 1500);
});
$("#btn-share").addEventListener("click", async () => {
  const name = currentDrink.name;
  const spec = specLine(currentDrink.params);
  const english = I18N.current === "en";
  const title = english ? `${name} brew recipe` : `${name} 冲煮配方`;
  const text = `${title} — ${I18N.t(spec)}\n\n${recipeJSON(currentDrink)}`;
  if (navigator.share) {
    try { await navigator.share({ title, text }); } catch {}
  } else {
    await navigator.clipboard.writeText(text);
    $("#btn-share").textContent = "已复制 ✓";
    setTimeout(() => ($("#btn-share").textContent = "分享参数"), 1500);
  }
});

/* ============ 最近冲煮 ============ */
function renderRecent() {
  const log = Object.values(PersonalLibrary.all("history")).sort((a, b) => b.at - a.at);
  const row = $("#recent-row");
  if (!log.length) {
    row.innerHTML = `<span class="recent-empty">还没有记录 —— 点一张卡片，冲第一杯。</span>`;
    return;
  }
  row.innerHTML = log.slice(0, 6).map((e, index) => {
    const d = DRINKS.find((x) => x.key === e.drink);
    const t = new Date(e.at);
    return `<button class="recent-chip" data-index="${index}">
      <img src="${d ? d.cover : "assets/cover_espresso.jpg"}" alt="">
      <span class="rc-name" data-i18n-ignore>${escapeHTML(e.name)}</span>
      <span class="rc-time">${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}</span>
    </button>`;
  }).join("");
  $$(".recent-chip").forEach((c) => c.addEventListener("click", () => {
    const entry = log[Number(c.dataset.index)];
    const drink = DRINKS.find((item) => item.key === entry.drink);
    if (drink) showDone({
      ...drink, bean: beanOf(entry.bean) ? entry.bean : drink.bean,
      name: entry.name, params: entry.recipe || drink.params,
    }, entry.elapsed, { record: false });
  }));
}

/* ============ 豆仓 ============ */
let disposeBeanInteraction = () => {};
async function deleteBean(id) {
  if (!await saveLibraryItem("hiddenBeans", id, true)) return;
  applySavedBeanSelections();
  renderCurrentBean();
  renderBeans();
}

function renderPassportFooter(b) {
  // 护照展示实际风味，包装上的装饰替换只影响袋面。
  const notes = b.personal ? BeanPack.flavorNotes(b.flavors)
    : b.flavors.map(name => ({ name, src: (FLAVOR_ICONS[b.id] || b.flavorIcons)?.[name] }));
  const icons = notes.filter(note => note.src).slice(0, 3).map(({ name, src }) => `
    <img src="${src}?v=20261127" alt="${escapeHTML(name)}" title="${escapeHTML(name)}">`).join("");
  const flavors = escapeHTML(b.flavors.join(" · "));
  return `
    <div class="bs-flavor-row">
      <div class="bs-flavor-icons"${b.personal ? ` title="${flavors}"` : ""}>
        ${icons || `<span data-i18n-ignore>${flavors}</span>`}
      </div>
      <span class="bs-brewed">冲煮 ${beanBrewed(b)} 次</span>
    </div>
    <div class="bs-passport-row">
      <span class="bs-passport">COFFEE<br>PASSPORT</span>
      <button class="bs-delete bs-delete-icon" type="button" tabindex="-1" aria-label="删除${escapeHTML(b.name)}">
        <img src="assets/layer/bean.png" alt=""><i aria-hidden="true"></i>
      </button>
    </div>`;
}

function renderPackagedBean(b) {
  const personal = b.personal ? " data-i18n-ignore" : "";
  const name = b.personal ? ` data-i18n-ignore title="${escapeHTML(b.name)}"` : "";
  return `
    <article class="bean-card bean-package-card${b.personal ? " personal-bean-card" : ""}" data-bean="${b.id}">
      <div class="bean-stage">
        <button class="bean-package" type="button" aria-expanded="false"
          aria-controls="bean-stamp-${b.id}" aria-label="查看${escapeHTML(b.name)}咖啡豆详细信息">
          ${b.personal ? BeanPack.art(b) : `<img src="${b.packageImage}?v=20261127" alt="" width="952" height="1400"
            loading="lazy" decoding="async" draggable="false">`}
        </button>
        <aside class="bean-stamp bean-stamp--figma" id="bean-stamp-${b.id}" aria-hidden="true"
          style="--stamp-bg:${b.stampBg};--stamp-text:#FFFFFF;--stamp-soft:#FFFFFF">
          <div class="bs-tab"><strong${personal}>${escapeHTML(b.name)}</strong><small>${b.nameEn}</small></div>
          <div class="bs-peek" aria-hidden="true"${personal}><span>${escapeHTML(b.origin)}</span><p>${escapeHTML(b.flavors.join(" · "))}</p></div>
          <div class="bs-full">
            <div class="bs-heading">
              <div><h3${name}>${b.figmaNameLines ? b.figmaNameLines.join("<br>") : escapeHTML(b.name)}</h3></div>
              ${b.personal ? `<button type="button" class="bs-edit" tabindex="-1" aria-label="编辑包装" title="编辑包装">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16-1 5 5-1L21 7l-4-4zM14 6l4 4"/></svg>
              </button>` : ""}
              <button class="bs-close" type="button" tabindex="-1" aria-label="关闭${escapeHTML(b.name)}介绍">
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>
              </button>
            </div>
            <p class="bs-origin"${personal}${b.personal ? ` title="${escapeHTML(b.origin)}"` : ""}>${escapeHTML(b.origin)}</p>
            <dl class="bs-spec">
              <div><dt>处理法</dt><dd${personal}>${escapeHTML(b.process)}</dd></div>
              <div><dt>烘焙度</dt><dd${personal}>${escapeHTML(b.roast)}</dd></div>
              <div><dt>海拔</dt><dd${personal}>${escapeHTML(b.altitude)}</dd></div>
              <div><dt>豆种</dt><dd${personal}>${escapeHTML(b.variety)}</dd></div>
            </dl>
            ${renderPassportFooter(b)}
          </div>
        </aside>
      </div>
    </article>`;
}

function bindPackagedBean(card) {
  const trigger = card.querySelector(".bean-package");
  const stamp = card.querySelector(".bean-stamp");
  const closeButton = card.querySelector(".bs-close");
  const deleteButton = card.querySelector(".bs-delete");
  const deleteButtonContent = deleteButton.innerHTML;
  const fields = { bean: beanNameForLanguage(beanOf(card.dataset.bean)) };
  I18N.attribute(trigger, "aria-label", "查看{bean}咖啡豆详细信息", fields);
  I18N.attribute(closeButton, "aria-label", "关闭{bean}介绍", fields);
  I18N.attribute(deleteButton, "aria-label", "删除{bean}", fields);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let isOpen = false;
  let activeAnimation = null;
  let deleteTimer = null;

  function setAccessible(open) {
    trigger.setAttribute("aria-expanded", String(open));
    stamp.setAttribute("aria-hidden", String(!open));
    closeButton.tabIndex = open ? 0 : -1;
    deleteButton.tabIndex = open ? 0 : -1;
    const edit = card.querySelector(".bs-edit");
    if (edit) edit.tabIndex = open ? 0 : -1;
  }

  function resetDelete() {
    clearTimeout(deleteTimer);
    deleteButton.dataset.armed = "false";
    deleteButton.innerHTML = deleteButtonContent;
    I18N.attribute(deleteButton, "aria-label", "删除{bean}", fields);
  }

  function finish(open) {
    isOpen = open;
    card.classList.toggle("is-open", open);
    setAccessible(open);
    trigger.disabled = false;
    closeButton.disabled = false;
    if (!open) resetDelete();
    (open ? closeButton : trigger).focus({ preventScroll: true });
  }

  function onDelete() {
    if (deleteButton.dataset.armed !== "true") {
      deleteButton.dataset.armed = "true";
      deleteButton.innerHTML = '<span class="bs-delete-confirm">确认</span>';
      I18N.attribute(deleteButton, "aria-label", "再次点击确认删除{bean}", fields);
      deleteTimer = setTimeout(resetDelete, 4000);
      return;
    }
    deleteBean(card.dataset.bean);
  }

  function toggle(open) {
    if (activeAnimation || open === isOpen) return;
    if (reducedMotion.matches) {
      finish(open);
      return;
    }

    const computed = getComputedStyle(stamp).transform;
    const current = computed === "none" ? "translate(0px, 0px) scale(.72)" : computed;
    const resting = card.matches(":hover")
      ? "translate(64px, 0px) scale(.78)"
      : "translate(0px, 0px) scale(.72)";
    const frames = open ? [
      { transform: current, zIndex: 1, offset: 0 },
      { transform: "translate(64px, 0px) scale(.78)", zIndex: 1, offset: 0.42 },
      { transform: "translate(64px, 0px) scale(.78)", zIndex: 4, offset: 0.43 },
      { transform: "translate(16px, -10px) scale(1)", zIndex: 4, offset: 1 },
    ] : [
      { transform: "translate(16px, -10px) scale(1)", zIndex: 4, offset: 0 },
      { transform: "translate(64px, 0px) scale(.78)", zIndex: 4, offset: 0.48 },
      { transform: "translate(64px, 0px) scale(.78)", zIndex: 1, offset: 0.49 },
      { transform: resting, zIndex: 1, offset: 1 },
    ];

    trigger.disabled = true;
    closeButton.disabled = true;
    if (!open) {
      card.classList.remove("is-open");
      setAccessible(false);
    }
    activeAnimation = stamp.animate(frames, {
      duration: 280,
      easing: "cubic-bezier(.22,1,.36,1)",
      fill: "forwards",
    });
    activeAnimation.onfinish = () => {
      activeAnimation.cancel();
      activeAnimation = null;
      finish(open);
    };
  }

  function onOutside(event) {
    if (isOpen && !card.contains(event.target) && !$("#personal-bean-dialog").open) toggle(false);
  }

  function onKeydown(event) {
    if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      toggle(false);
    }
  }

  trigger.addEventListener("click", () => toggle(!isOpen));
  closeButton.addEventListener("click", () => toggle(false));
  deleteButton.addEventListener("click", onDelete);
  document.addEventListener("pointerdown", onOutside);
  card.addEventListener("keydown", onKeydown);

  return () => {
    clearTimeout(deleteTimer);
    if (activeAnimation) activeAnimation.cancel();
    document.removeEventListener("pointerdown", onOutside);
    card.removeEventListener("keydown", onKeydown);
  };
}

function renderBeans() {
  disposeBeanInteraction();
  const visibleBeans = availableBeans();
  $("#bean-count").textContent = visibleBeans.length;
  $("#bean-row").innerHTML = visibleBeans.map((b) => b.packageImage ? renderPackagedBean(b) : `
    <article class="bean-card">
      ${b.mock ? `<span class="mock-tag">占位</span>` : ""}
      <div class="bc-top">
        <div class="bc-name">${b.name} <span class="sym">*</span></div>
        <div class="bc-name-en">${b.nameEn}</div>
        <div class="bc-sub"><span class="sym">+</span> ${b.origin} _</div>
      </div>
      <div class="bc-spec">
        <div><div class="k">PROCESS</div><div class="v">${b.process}</div></div>
        <div><div class="k">ROAST</div><div class="v">${b.roast}</div></div>
        <div><div class="k">ALTITUDE</div><div class="v">${b.altitude}</div></div>
        <div><div class="k">VARIETY</div><div class="v">${b.variety}</div></div>
      </div>
      <div class="bc-flavors">${b.flavors.map((f) => `<span class="flavor">${f}</span>`).join("")}</div>
      <div class="bc-img">
        ${b.image
          ? `<img src="${b.image}" alt="${b.name}">`
          : `<div class="ph blend" style="background:
              radial-gradient(120% 90% at 30% 100%, ${b.gradient[0]} 0%, transparent 60%),
              radial-gradient(120% 100% at 80% 90%, ${b.gradient[1]} 0%, transparent 55%),
              linear-gradient(180deg, #ffffff 8%, ${b.gradient[2]} 130%)"></div>`}
      </div>
      <div class="bc-meta"><span>已冲煮 ${beanBrewed(b)} 次</span><span>最近 ${b.last}</span></div>
    </article>`).join("");
  const cleanups = $$(".bean-package-card").map(bindPackagedBean);
  disposeBeanInteraction = () => cleanups.forEach((cleanup) => cleanup());
}

function personalBean(id, details) {
  return {
    id, personal: true, name: details.name, nameEn: "",
    origin: details.origin || "—", roast: details.roast || "—",
    process: details.process || "—", altitude: details.altitude || "—", variety: details.variety || "—", flavors: details.flavors,
    ...BeanPack.images(details.appearance?.package), appearance: details.appearance, stampBg: BeanPack.colors(details.flavors).stamp,
  };
}

BeanPack.bind();

/* ============ 参数编辑器 ============ */
const lab = {
  grams: 12, grind: 4, temp: 93, nodes: [], yield: 30, source: "espresso",
  hasMilk: false, milkLocked: true, hasWater: false, isColdBrew: false,
  milkVol: 0, milkDensity: 2, waterVol: 150, waterTemp: 88,
  coldVol: 200, coldMinutes: 8,
};

function normalizePressure(value, index) {
  const [machineMin, machineMax] = MACHINE.caps.pressure;
  const min = index === 0 ? Math.max(4, machineMin) : machineMin;
  return Math.min(machineMax, Math.max(min, Math.round(value)));
}

function loadIntoLab(drink) {
  const p = drink.params;
  lab.source = drink.key;
  lab.grams = p.grams; lab.grind = p.grind; lab.temp = p.temp;
  lab.nodes = p.stages ? p.stages.map((s, i) => ({ p: normalizePressure(s.p, i), vol: s.vol, rest: s.rest || 0, temp: s.temp ?? p.temp })) : [];
  lab.yield = p.yield;
  if (lab.nodes.length) normalizeLabWater();
  lab.hasMilk = !!p.milk;
  lab.milkLocked = !p.milk && !drink.key.startsWith("custom");
  lab.hasWater = !!p.water;
  lab.isColdBrew = !!p.coldBrew;
  lab.milkVol = p.milk?.vol ?? 0;
  lab.milkDensity = p.milk?.density ?? 2;
  lab.waterVol = p.water?.vol ?? 150;
  lab.waterTemp = p.water?.temp ?? 88;
  lab.coldVol = p.coldBrew?.vol ?? 200;
  lab.coldMinutes = p.coldBrew?.minutes ?? 8;
}

const SLIDERS = [
  { k: "grams", label: "粉量", min: 5, max: 14, step: 0.5, unit: " g" },
  { k: "grind", label: "研磨度 GRIND", min: 1, max: 7, step: 1, unit: "" },
  { k: "temp", label: "水温", min: 85, max: 98, step: 1, unit: " °C" },
  { k: "yield", label: "液重", min: 20, max: 60, step: 1, unit: " ml" },
];

function slidersForLab() {
  let list = SLIDERS.map((s) => lab.isColdBrew && s.k === "temp"
    ? { ...s, label: "冷萃水温", min: 0, max: 40 }
    : s);
  if (lab.isColdBrew) {
    list = list.filter((s) => s.k !== "yield");
    list.push(
      { k: "coldVol", label: "冷萃水量", min: 100, max: 300, step: 10, unit: " ml" },
      { k: "coldMinutes", label: "冷萃时间 TIME", min: 1, max: 24, step: 1, unit: " h" },
    );
  }
  list.push(
    { k: "milkVol", label: "牛奶", min: 0, max: 300, step: 10, unit: " ml", disabled: lab.milkLocked },
    { k: "milkDensity", label: "奶泡密度 FOAM", min: 1, max: 5, step: 1, unit: " / 5", disabled: lab.milkLocked },
  );
  if (lab.hasWater) list.push(
    { k: "waterVol", label: "后加热水 HOT WATER", min: 0, max: 300, step: 10, unit: " ml" },
    { k: "waterTemp", label: "热水温度 TEMP", min: 70, max: 98, step: 1, unit: " °C" },
  );
  return list;
}

let rotaryKey = "grams";
let rotaryDragging = false;
const ROTARY_START = 135;
const ROTARY_SWEEP = 270;
const ROTARY_COLORS = { milkVol: "#FFEFD2", grams: "#4F252E", temp: "#BFE7EA", yield: "#F47321", coldVol: "#F47321" };

function rotaryRingKeys() {
  return ["milkVol", "grams", "temp", lab.isColdBrew ? "coldVol" : "yield"];
}

function rotaryRadius(key) {
  return 48 + rotaryRingKeys().indexOf(key) * 26;
}

function rotaryDefinition() {
  return slidersForLab().find((s) => s.k === rotaryKey) || slidersForLab()[0];
}

function rotaryPoint(radius, degrees) {
  const angle = degrees * Math.PI / 180;
  return { x: 160 + radius * Math.cos(angle), y: 160 + radius * Math.sin(angle) };
}

function rotaryPath(fraction, radius = 100) {
  const start = rotaryPoint(radius, ROTARY_START);
  const end = rotaryPoint(radius, ROTARY_START + ROTARY_SWEEP * fraction);
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${ROTARY_SWEEP * fraction > 180 ? 1 : 0} 1 ${end.x} ${end.y}`;
}

function updateRotaryDisplay() {
  const definitions = slidersForLab();
  const definition = rotaryDefinition();
  if (!definition) return;
  $("#rotary-min").innerHTML = `<b>${definition.min}</b><small>${definition.unit}</small>`;
  $("#rotary-max").innerHTML = `<b>${definition.max}</b><small>${definition.unit}</small>`;
  $("#rotary-center-number").textContent = lab[definition.k];
  $("#rotary-center-unit").textContent = definition.unit;
  $("#rotary-center-name").textContent = definition.label;
  const ring = $("#rotary-ring");
  ring.setAttribute("aria-valuemin", definition.min);
  ring.setAttribute("aria-valuemax", definition.max);
  ring.setAttribute("aria-valuenow", lab[definition.k]);
  ring.setAttribute("aria-valuetext", `${lab[definition.k]}${definition.unit}`);
  ring.setAttribute("aria-label", definition.label);
  ring.setAttribute("aria-disabled", String(!!definition.disabled));
  ring.classList.toggle("disabled", !!definition.disabled);
  rotaryRingKeys().forEach((key) => {
    const current = definitions.find((s) => s.k === key);
    const path = $(`#rotary-progress-${key}`);
    if (!current || !path) return;
    const fraction = Math.max(0, Math.min(1, (lab[key] - current.min) / (current.max - current.min)));
    const radius = rotaryRadius(key);
    path.setAttribute("d", rotaryPath(fraction, radius));
    path.classList.toggle("active", key === definition.k);
    const badge = $(`#rotary-ring-value-${key}`);
    const point = rotaryPoint(radius, ROTARY_START + ROTARY_SWEEP * fraction);
    badge.setAttribute("transform", `translate(${point.x} ${point.y})`);
    badge.classList.toggle("active", key === definition.k);
    const text = badge.querySelector("text");
    text.textContent = lab[key];
    const width = Math.max(16, Math.ceil(text.getBBox().width) + 2);
    const rect = badge.querySelector("rect");
    rect.setAttribute("x", -width / 2);
    rect.setAttribute("width", width);
    rect.style.fill = key === definition.k ? "#171713" : "#fff";
    rect.style.stroke = ROTARY_COLORS[key];
  });
  updateParameterIcons();
}

function setRotaryValue(raw) {
  const definition = rotaryDefinition();
  if (!definition || definition.disabled) return;
  const stepped = definition.min + Math.round((raw - definition.min) / definition.step) * definition.step;
  const value = Math.min(definition.max, Math.max(definition.min, stepped));
  if (definition.k === "yield" && !lab.isColdBrew) adjustLastStageForYield(value);
  else {
    lab[definition.k] = value;
    if (definition.k === "grams") syncYieldFromWater();
  }
  renderLabReadout();
  updateRotaryDisplay();
  if (definition.k === "yield") {
    renderEditor();
    renderNodeVols();
  }
}

function setRotaryFromPointer(event) {
  const rect = $("#rotary-ring").getBoundingClientRect();
  const x = event.clientX - (rect.left + rect.width / 2);
  const y = event.clientY - (rect.top + rect.height / 2);
  const degrees = Math.atan2(y, x) * 180 / Math.PI;
  let relative = (degrees - ROTARY_START + 360) % 360;
  if (relative > ROTARY_SWEEP) relative = relative < ROTARY_SWEEP + 45 ? ROTARY_SWEEP : 0;
  const definition = rotaryDefinition();
  setRotaryValue(definition.min + (relative / ROTARY_SWEEP) * (definition.max - definition.min));
}

function renderSliders() {
  const definitions = slidersForLab();
  const ringKeys = rotaryRingKeys();
  if (!ringKeys.includes(rotaryKey)) rotaryKey = "grams";
  $("#sliders").innerHTML = `
    <div class="rotary-ring" id="rotary-ring" role="slider" tabindex="0" aria-label="${rotaryDefinition().label}">
      <svg viewBox="0 0 320 320" aria-hidden="true">
        ${ringKeys.map((key) => {
          const radius = rotaryRadius(key);
          return `<path class="rotary-track" d="${rotaryPath(1, radius)}"/>
            <path class="rotary-progress" id="rotary-progress-${key}" style="stroke:${ROTARY_COLORS[key]}" d=""/>`;
        }).join("")}
        ${ringKeys.slice(0, -1).map((key) => `<path class="rotary-separator" d="${rotaryPath(1, rotaryRadius(key) + 13)}"/>`).join("")}
        ${ringKeys.map((key) => {
          const radius = rotaryRadius(key);
          const current = definitions.find((s) => s.k === key);
          const namePoint = rotaryPoint(radius, 180);
          return `<g class="rotary-ring-name" transform="translate(${namePoint.x} ${namePoint.y}) rotate(-90)"><text text-anchor="middle" dominant-baseline="middle">${current.label.split(" ")[0]}${current.unit}</text></g>
            <g class="rotary-ring-value" id="rotary-ring-value-${key}"><rect x="-8" y="-8.5" width="16" height="17" rx="8.5"/><text text-anchor="middle" dominant-baseline="middle"></text></g>
            <path class="rotary-hit" data-key="${key}" d="${rotaryPath(1, radius)}"/>`;
        }).join("")}
        <g class="rotary-center">
          <text class="rotary-center-value" x="160" y="162" text-anchor="middle"><tspan id="rotary-center-number"></tspan><tspan class="rotary-center-unit" id="rotary-center-unit"></tspan></text>
          <text class="rotary-center-name" id="rotary-center-name" x="160" y="178" text-anchor="middle" dominant-baseline="middle"></text>
        </g>
      </svg>
    </div>
    <div class="rotary-limits"><span id="rotary-min"></span><span id="rotary-max"></span></div>
    ${lab.isColdBrew ? `<label class="cold-time-control">冷萃时间 <input id="cold-time-input" type="range" min="1" max="24" step="1" value="${lab.coldMinutes}"><b id="cold-time-value">${lab.coldMinutes} h</b></label>` : ""}` + (lab.milkLocked ? `<button class="slider-unlock" id="btn-unlock-milk" type="button">自定义奶泡（从 0 开始）</button>` : "");
  updateRotaryDisplay();

  const ring = $("#rotary-ring");
  $$(".rotary-hit").forEach((hit) => hit.addEventListener("pointerdown", (event) => {
    rotaryKey = hit.dataset.key;
    updateRotaryDisplay();
    if (rotaryDefinition().disabled) return;
    rotaryDragging = true;
    ring.setPointerCapture(event.pointerId);
    setRotaryFromPointer(event);
    event.preventDefault();
  }));
  ring.addEventListener("pointermove", (event) => {
    if (rotaryDragging) setRotaryFromPointer(event);
  });
  ring.addEventListener("pointerup", () => { rotaryDragging = false; });
  ring.addEventListener("pointercancel", () => { rotaryDragging = false; });
  ring.addEventListener("keydown", (event) => {
    const definition = rotaryDefinition();
    let next = lab[definition.k];
    if (["ArrowUp", "ArrowRight"].includes(event.key)) next += definition.step;
    else if (["ArrowDown", "ArrowLeft"].includes(event.key)) next -= definition.step;
    else if (event.key === "PageUp") next += definition.step * 10;
    else if (event.key === "PageDown") next -= definition.step * 10;
    else if (event.key === "Home") next = definition.min;
    else if (event.key === "End") next = definition.max;
    else return;
    event.preventDefault();
    setRotaryValue(next);
  });
  $("#cold-time-input")?.addEventListener("input", (event) => {
    lab.coldMinutes = +event.target.value;
    $("#cold-time-value").textContent = `${lab.coldMinutes} h`;
    renderLabReadout();
  });
  $("#btn-unlock-milk")?.addEventListener("click", () => {
    lab.milkLocked = false;
    lab.hasMilk = true;
    lab.milkVol = 0;
    renderLab();
  });
}

let openLevelOrbit = null;

function updateParameterIcons() {
  $("#grind-level").textContent = lab.grind;
  $("#burr-inner").setAttribute("r", 12 + lab.grind * 2);
  $("#foam-level").textContent = `${lab.milkDensity} / 5`;
  const bubbleRadius = 4.2 - lab.milkDensity * 0.55;
  $$("#foam-bubbles [data-bubble]").forEach((bubble) => bubble.setAttribute("r", bubbleRadius));
  $("#foam-control").disabled = lab.milkLocked;
  $("#foam-control").setAttribute("aria-disabled", String(lab.milkLocked));
  renderLevelOrbit("grind");
  renderLevelOrbit("foam");
}

function renderLevelOrbit(type) {
  const grinding = type === "grind";
  const orbit = $(`#${type}-orbit`);
  const disabled = !grinding && lab.milkLocked;
  if (disabled && openLevelOrbit === type) openLevelOrbit = null;
  if (openLevelOrbit !== type || disabled) {
    orbit.hidden = true;
    orbit.innerHTML = "";
    return;
  }
  const max = grinding ? 7 : 5;
  const current = grinding ? lab.grind : lab.milkDensity;
  const selectedAngle = grinding ? 0 : 180;
  orbit.innerHTML = Array.from({ length: max }, (_, index) => {
    const level = index + 1;
    const relative = level - current;
    const offset = relative < 0
      ? -90 + (index / Math.max(1, current - 1)) * 90
      : relative > 0
        ? (relative / Math.max(1, max - current)) * 90
        : 0;
    const angle = selectedAngle + offset;
    const radians = angle * Math.PI / 180;
    const x = Math.cos(radians) * 62;
    const y = Math.sin(radians) * 62;
    return `<button class="level-number" type="button" data-level="${level}" data-selected="${level === current}"
      aria-label="${grinding ? "研磨度" : "奶泡密度"} ${level}" aria-pressed="${level === current}"
      style="transform:translate(-50%,-50%) translate(${x}px,${y}px)">${level}</button>`;
  }).join("");
  orbit.hidden = false;
  orbit.querySelectorAll(".level-number").forEach((button) => button.addEventListener("click", () => {
    setIconLevel(type, +button.dataset.level);
  }));
}

function setIconLevel(type, level) {
  if (type === "grind") lab.grind = level;
  else if (!lab.milkLocked) lab.milkDensity = level;
  updateRotaryDisplay();
  renderLabReadout();
}

function toggleLevelOrbit(type) {
  openLevelOrbit = openLevelOrbit === type ? null : type;
  renderLevelOrbit("grind");
  renderLevelOrbit("foam");
  const control = $(type === "grind" ? "#grinder-control" : "#foam-control");
  control.setAttribute("aria-expanded", String(openLevelOrbit === type));
}

$("#grinder-control").addEventListener("click", () => toggleLevelOrbit("grind"));
$("#foam-control").addEventListener("click", () => toggleLevelOrbit("foam"));
document.addEventListener("pointerdown", (event) => {
  if (openLevelOrbit && !event.target.closest(".parameter-module")) {
    openLevelOrbit = null;
    $("#grinder-control").setAttribute("aria-expanded", "false");
    $("#foam-control").setAttribute("aria-expanded", "false");
    renderLevelOrbit("grind");
    renderLevelOrbit("foam");
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && openLevelOrbit) {
    openLevelOrbit = null;
    $("#grinder-control").setAttribute("aria-expanded", "false");
    $("#foam-control").setAttribute("aria-expanded", "false");
    renderLevelOrbit("grind");
    renderLevelOrbit("foam");
  }
});

let selectedNode = 0;

function renderNodeVols() {
  selectedNode = Math.min(selectedNode, Math.max(0, lab.nodes.length - 1));
  const current = lab.nodes[selectedNode];
  $("#node-vols").innerHTML = lab.nodes.map((n, i) => `
    <div class="node-vol" data-selected="${i === selectedNode}">
      <button class="nv-p" type="button" data-select="${i}">P${i + 1} · ${n.p} bar</button>
      <button data-i="${i}" data-d="-5">−</button><b>${n.vol} ml</b><button data-i="${i}" data-d="5">+</button>
    </div>`).join("") + (current ? `
    <div class="node-inspector">
      <span>当前 P${selectedNode + 1} · 压力拖动曲线</span>
      <div><small>温度</small><button data-detail="temp" data-d="-1">−</button><b>${current.temp ?? lab.temp}°C</b><button data-detail="temp" data-d="1">+</button></div>
      <div><small>静置</small><button data-detail="rest" data-d="-5">−</button><b>${current.rest || 0}s</b><button data-detail="rest" data-d="5">+</button></div>
    </div>` : "");
  $$("#node-vols button[data-d]").forEach((b) => b.addEventListener("click", () => {
    const n = lab.nodes[+b.dataset.i];
    n.vol = Math.max(5, Math.min(200, n.vol + +b.dataset.d));
    syncYieldFromWater();
    renderNodeVols(); renderEditor(); renderLabReadout(); updateRotaryDisplay();
  }));
  $$("#node-vols [data-select]").forEach((b) => b.addEventListener("click", () => {
    selectedNode = +b.dataset.select;
    renderNodeVols(); renderEditor();
  }));
  $$("#node-vols [data-detail]").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.detail === "temp") current.temp = Math.max(85, Math.min(98, (current.temp ?? lab.temp) + +b.dataset.d));
    else current.rest = Math.max(0, Math.min(30, (current.rest || 0) + +b.dataset.d));
    renderNodeVols(); renderEditor(); renderLabReadout();
  }));
}

const ED = { w: 640, h: 340, pad: 36 };
let draggingNode = -1;

function edX(i) { return ED.pad + (i * (ED.w - ED.pad * 2)) / Math.max(1, lab.nodes.length - 1); }
function edY(p) { return ED.h - ED.pad - (p / 12) * (ED.h - ED.pad * 2); }
function pFromY(y) { return Math.max(0, Math.min(12, ((ED.h - ED.pad - y) / (ED.h - ED.pad * 2)) * 12)); }

function renderEditor() {
  const svg = $("#editor-svg");
  const pts = lab.nodes.map((n, i) => ({ x: edX(i), y: edY(n.p) }));
  const path = smoothPath(pts);
  const area = `${path} L ${pts[pts.length - 1].x} ${ED.h - ED.pad} L ${pts[0].x} ${ED.h - ED.pad} Z`;
  svg.innerHTML = `
    ${lab.nodes.map((n, i) => `<line x1="${edX(i)}" y1="14" x2="${edX(i)}" y2="${ED.h - ED.pad}" stroke="#eee9e1" stroke-width="1"/>`).join("")}
    ${[0, 3, 6, 9, 12].map((v) => {
      const y = edY(v);
      return `<line x1="${ED.pad - 12}" y1="${y}" x2="${ED.pad}" y2="${y}" stroke="#d8d0c2" stroke-width="1"/>
              <text x="${ED.pad - 18}" y="${y + 4}" font-size="12" fill="#c4bcb0" text-anchor="end">${v}</text>`;
    }).join("")}
    <line x1="${ED.pad}" y1="${ED.h - ED.pad}" x2="${ED.w - ED.pad}" y2="${ED.h - ED.pad}" stroke="#d8d0c2" stroke-width="1.5"/>
    <path d="${area}" fill="rgba(242,155,98,.08)"/>
    <path d="${path}" fill="none" stroke="#f29b62" stroke-width="4" stroke-linecap="round"/>
    ${lab.nodes.map((n, i) => `
      <g class="ed-node${i === selectedNode ? " selected" : ""}" data-i="${i}" style="cursor:grab">
        <circle cx="${edX(i)}" cy="${edY(n.p)}" r="11" fill="transparent"/>
        <circle cx="${edX(i)}" cy="${edY(n.p)}" r="7" fill="${i === selectedNode ? "#111" : "#fff"}" stroke="#111" stroke-width="2"/>
        <text x="${edX(i)}" y="${edY(n.p) - 16}" font-size="13" font-weight="600" fill="#111" text-anchor="middle">${n.p}</text>
        ${n.rest ? `<text x="${edX(i)}" y="${edY(n.p) + 26}" font-size="11" fill="#a0a0a0" text-anchor="middle">rest ${n.rest}s</text>` : ""}
      </g>`).join("")}
    <text x="${ED.w - ED.pad}" y="${ED.h - 10}" font-size="11" fill="#c4bcb0" text-anchor="end">bar → · 首段最低 4 bar · 整数调节</text>`;

  $$("#editor-svg .ed-node").forEach((g) => {
    g.addEventListener("pointerdown", (e) => {
      selectedNode = +g.dataset.i;
      draggingNode = selectedNode;
      renderNodeVols();
      g.setPointerCapture(e.pointerId);
    });
    g.addEventListener("pointermove", (e) => {
      if (draggingNode < 0) return;
      const rect = svg.getBoundingClientRect();
      const y = ((e.clientY - rect.top) / rect.height) * ED.h;
      lab.nodes[draggingNode].p = normalizePressure(pFromY(y), draggingNode);
      renderEditor(); renderNodeVols(); renderLabReadout();
    });
    g.addEventListener("pointerup", () => { draggingNode = -1; renderEditor(); });
    g.addEventListener("dblclick", () => {
      if (lab.nodes.length > 2) {
        lab.nodes.splice(+g.dataset.i, 1);
        syncYieldFromWater();
        renderEditor(); renderNodeVols(); renderLabReadout(); updateRotaryDisplay();
      }
    });
  });
}

function waterTotal() { return lab.nodes.reduce((a, n) => a + n.vol, 0); }

function syncYieldFromWater() {
  if (!lab.isColdBrew && lab.nodes.length) lab.yield = waterTotal() - lab.grams * 2;
}

function normalizeLabWater() {
  const last = lab.nodes[lab.nodes.length - 1];
  const expected = lab.yield + lab.grams * 2;
  const drift = waterTotal() - expected;
  last.vol = Math.max(5, last.vol - drift);
  syncYieldFromWater();
}

function adjustLastStageForYield(value) {
  const last = lab.nodes[lab.nodes.length - 1];
  if (!last) return;
  const otherWater = waterTotal() - last.vol;
  const next = value + lab.grams * 2 - otherWater;
  if (next < 5 || next > 200) {
    showToast("目标液重超出当前曲线可调范围，请先调整其他阶段水量");
    return;
  }
  last.vol = next;
  syncYieldFromWater();
}

function renderLabReadout() {
  const source = DRINKS.find((d) => d.key === lab.source) || DRINKS[0];
  const bean = beanOf(source.bean);
  const confirmed = source.key.startsWith("custom");
  const actual = lab.isColdBrew ? lab.coldVol : waterTotal();
  const expected = lab.yield + lab.grams * 2;
  const drift = actual - expected;
  const milkLabel = `MILK 牛奶${lab.milkLocked ? " · 锁定" : ` · 密度 ${lab.milkDensity}/5`}`;
  const items = lab.isColdBrew ? [
    ["DOSE 粉量", `${lab.grams} g`],
    ["TEMP 水温", `${lab.temp} °C`],
    ["WATER 冷萃水量", `${lab.coldVol} ml`],
    ["TIME 冷萃时间", `${lab.coldMinutes} h`],
    ["GRIND 研磨度", `Level ${lab.grind}`],
    [milkLabel, `${lab.milkVol} ml`],
  ] : [
    ["DOSE 粉量", `${lab.grams} g`],
    ["TEMP 水温", `${lab.temp} °C`],
    ["YIELD 液重", `${lab.yield} ml`],
    ["WATER 总进水量", `${actual} ml`],
    ["GRIND 研磨度", `Level ${lab.grind}`],
    [milkLabel, `${lab.milkVol} ml`],
  ];
  const detail = lab.isColdBrew
    ? "冷萃不使用浓缩压力曲线。"
    : `粉水比 1 : ${(actual / lab.grams).toFixed(1)} · 理论匹配 ${expected} ml${Math.abs(drift) <= 4 ? " ✓" : `（差 ${drift > 0 ? "+" : ""}${drift}）`} · 段数 ${lab.nodes.length} / 6`;
  $("#lab-readout").innerHTML = `
    <article class="brew-confirm" aria-label="参数冲泡确认卡">
      <header class="brew-confirm-head"><span>BREW CHECK</span><span>COFFEEBUDDY LAB</span></header>
      <div class="brew-confirm-name-row${confirmed ? "" : " is-untyped"}">
        ${confirmed ? `<div class="brew-confirm-title" data-i18n-ignore>${escapeHTML(source.name)}</div>` : ""}
      </div>
      <div class="brew-confirm-grid">
        <div class="brew-confirm-sub">未选豆</div>
        ${items.map(([label, value]) => `
        <div class="brew-confirm-item"><small>${label}</small><b>${value}</b></div>`).join("")}
      </div>
      <div class="brew-confirm-detail">${detail}</div>
      ${lab.hasWater ? `<div class="brew-confirm-water">HOT WATER 热水 ${lab.waterVol} ml @ ${lab.waterTemp} °C</div>` : ""}
      <footer class="brew-confirm-foot">
        <span>${lab.isColdBrew ? "COLD BREW" : "首段 ≥ 4 bar 预浸 · 静置 ≥ 5 s"}</span>
        <span>${lab.isColdBrew ? "NO PRESSURE CURVE" : "WATER = YIELD + 2 × DOSE"}</span>
      </footer>
    </article>`;
  if (bean) I18N.text($(".brew-confirm-sub"), "{bean}", { bean: beanNameForLanguage(bean) });
  if (confirmed) I18N.attribute($(".brew-confirm"), "aria-label", "{drink} 参数冲泡确认卡", { drink: source.name });
}

$("#btn-add-node").addEventListener("click", () => {
  if (lab.nodes.length >= MACHINE.caps.maxStages) return;
  const last = lab.nodes[lab.nodes.length - 1];
  lab.nodes.push({ p: normalizePressure(last.p - 1, lab.nodes.length), vol: 15, rest: 0, temp: lab.temp });
  syncYieldFromWater();
  renderEditor(); renderNodeVols(); renderLabReadout(); updateRotaryDisplay();
});
$("#btn-reset-curve").addEventListener("click", () => {
  loadIntoLab(DRINKS.find((d) => d.key === "espresso"));
  renderLab();
});
let saveCardType = "espresso";
let saveReturnFocus = null;

function recipeParamsFromLab() {
  syncYieldFromWater();
  const params = lab.isColdBrew ? {
    grams: lab.grams, grind: lab.grind, temp: lab.temp,
    coldBrew: { vol: lab.coldVol, minutes: lab.coldMinutes },
    yield: lab.coldVol, time: lab.coldMinutes * 60,
  } : {
    grams: lab.grams, grind: lab.grind, temp: lab.temp,
    stages: lab.nodes.map((x, i) => ({ p: normalizePressure(x.p, i), vol: x.vol, rest: x.rest || undefined, temp: x.temp ?? lab.temp })),
    yield: lab.yield, time: 25 + lab.nodes.length * 4,
    ...(lab.hasWater ? { water: { vol: lab.waterVol, temp: lab.waterTemp } } : {}),
  };
  if (!lab.milkLocked && lab.milkVol > 0) params.milk = { vol: lab.milkVol, density: lab.milkDensity };
  return params;
}

function renderSaveTypeList() {
  $("#save-drink-type-list").innerHTML = DRINKS.filter((d) => !d.key.startsWith("custom")).map((d) => `
    <button class="save-type-card" type="button" data-k="${d.key}" aria-pressed="${d.key === saveCardType}">
      <img src="${d.cover}" alt=""><span>${d.name}</span>
    </button>`).join("");
  $$(".save-type-card").forEach((button) => button.addEventListener("click", () => {
    saveCardType = button.dataset.k;
    $$(".save-type-card").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
  }));
}

function openSaveDrinkDialog() {
  saveReturnFocus = document.activeElement;
  const source = DRINKS.find((d) => d.key === lab.source);
  saveCardType = source && !source.key.startsWith("custom") ? source.key : "espresso";
  $("#save-drink-name").value = "";
  $("#save-drink-error").hidden = true;
  renderSaveTypeList();
  $("#save-drink-overlay").removeAttribute("inert");
  $("#save-drink-overlay").classList.add("open");
  $("#save-drink-overlay").setAttribute("aria-hidden", "false");
  $("#save-drink-name").focus();
}

function closeSaveDrinkDialog(restore = true) {
  $("#save-drink-overlay").classList.remove("open");
  $("#save-drink-overlay").setAttribute("aria-hidden", "true");
  $("#save-drink-overlay").setAttribute("inert", "");
  if (restore) saveReturnFocus?.focus();
}

function materializeDrink(key, saved) {
  const card = DRINKS.find((drink) => drink.key === saved.cardType) || DRINKS[0];
  return {
    key, name: saved.name, cn: "自定义",
    cover: card.cover, accent: card.accent, blockImg: card.blockImg, layer: card.layer,
    cardType: card.key, bean: beanOf(saved.bean) ? saved.bean : card.bean,
    appearance: saved.appearance, params: saved.params,
  };
}

async function createCustomDrink() {
  const name = $("#save-drink-name").value.trim();
  if (!name) {
    $("#save-drink-error").hidden = false;
    $("#save-drink-name").focus();
    return;
  }
  const cardType = DRINKS.find((d) => d.key === saveCardType) || DRINKS[0];
  const source = DRINKS.find((d) => d.key === lab.source) || DRINKS[0];
  const appearance = resolveCardAppearance(cardType);
  const key = `custom-${crypto.randomUUID()}`;
  const saved = { name, cardType: cardType.key, bean: source.bean, appearance: appearance?.selection, params: recipeParamsFromLab() };
  const button = $("#save-drink-confirm");
  if (button.disabled) return;
  button.disabled = true;
  const stored = await saveLibraryItem("drinks", key, saved);
  button.disabled = false;
  if (!stored) return;
  DRINKS.push(materializeDrink(key, saved));
  currentIndex = DRINKS.length - 1;
  currentDrink = DRINKS[currentIndex];
  $("#cover-img").src = currentDrink.cover;
  applyTilt();
  renderThumbs(); renderCaption(); applyFrontLayers();
  closeSaveDrinkDialog(false);
  $('.nav-btn[data-view="drinks"]').click();
}

async function saveDrink() {
  const source = DRINKS.find((d) => d.key === lab.source);
  if (!source || !source.key.startsWith("custom")) {
    openSaveDrinkDialog();
    return;
  }
  const params = recipeParamsFromLab();
  const saved = PersonalLibrary.all("drinks")[source.key];
  const button = $("#btn-save-drink");
  button.disabled = true;
  const stored = await saveLibraryItem("drinks", source.key, { ...saved, params });
  button.disabled = false;
  if (!stored) return;
  source.params = params;
  currentIndex = DRINKS.indexOf(source);
  currentDrink = source;
  $("#cover-img").src = currentDrink.cover;
  applyTilt();
  renderThumbs(); renderCaption(); applyFrontLayers();
  showToast("已保存到原饮品卡");
  $('.nav-btn[data-view="drinks"]').click();
}

$("#btn-save-drink").addEventListener("click", saveDrink);
$("#save-drink-cancel").addEventListener("click", () => closeSaveDrinkDialog());
$("#save-drink-confirm").addEventListener("click", createCustomDrink);
$("#save-drink-name").addEventListener("keydown", (event) => {
  if (event.key === "Enter") { event.preventDefault(); createCustomDrink(); }
});
$("#save-drink-overlay").addEventListener("click", (event) => {
  if (event.target === $("#save-drink-overlay")) closeSaveDrinkDialog();
});
$("#save-drink-overlay").addEventListener("keydown", (event) => {
  if (event.key === "Escape") { event.preventDefault(); closeSaveDrinkDialog(); }
  if (event.key === "Tab") {
    const items = [$("#save-drink-name"), ...$$(".save-type-card"), $("#save-drink-cancel"), $("#save-drink-confirm")];
    const at = items.indexOf(document.activeElement);
    if (event.shiftKey && at <= 0) { event.preventDefault(); items[items.length - 1].focus(); }
    else if (!event.shiftKey && at === items.length - 1) { event.preventDefault(); items[0].focus(); }
  }
});

function renderLab() {
  if (!lab.nodes.length && !lab.isColdBrew) loadIntoLab(currentDrink);
  const cold = lab.isColdBrew;
  $("#cold-brew-panel").hidden = !cold;
  $("#editor-svg").toggleAttribute("hidden", cold);
  $("#editor-toolbar").hidden = cold;
  $("#node-vols").hidden = cold;
  renderSliders();
  if (!cold) {
    renderEditor();
    renderNodeVols();
  }
  renderLabReadout();
}

/* 图像动作按钮：默认静态首帧，hover / 键盘聚焦时才播放完整动画 */
$$(".action-visual").forEach((button) => {
  const image = button.querySelector("img");
  const still = image.getAttribute("src");
  const motion = image.dataset.motion;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const preload = new Image();
  preload.src = motion;
  const sync = () => {
    const active = !reduced.matches && (button.matches(":hover") || button.matches(":focus"));
    const next = active ? motion : still;
    if (image.getAttribute("src") !== next) image.setAttribute("src", next);
  };
  button.addEventListener("mouseenter", sync);
  button.addEventListener("mouseleave", sync);
  button.addEventListener("focusin", sync);
  button.addEventListener("focusout", sync);
  reduced.addEventListener("change", sync);
});

/* ============ 初始化 ============ */
async function initializeLab() {
  try { await PersonalLibrary.open(); }
  catch { showToast("个人库暂时无法读取，请检查本地服务后刷新。"); }
  for (const [id, details] of Object.entries(PersonalLibrary.all("beans"))) {
    if (id.startsWith("bean-") && typeof details.name === "string" && Array.isArray(details.flavors)) {
      BEANS.push(personalBean(id, details));
    }
  }
  for (const [key, saved] of Object.entries(PersonalLibrary.all("drinks"))) {
    if (key.startsWith("custom-") && typeof saved.name === "string" && (saved.params?.stages?.length || saved.params?.coldBrew)) {
      DRINKS.push(materializeDrink(key, saved));
    }
  }
  applySavedBeanSelections();
  renderMachineMenu();
  const qp = new URLSearchParams(location.search);
  if (qp.get("i") !== null && DRINKS[+qp.get("i")]) currentIndex = +qp.get("i");
  currentDrink = DRINKS[currentIndex];
  $("#cover-img").src = currentDrink.cover;
  renderThumbs();
  renderCaption();
  renderRecent();
  loadIntoLab(currentDrink);
  applyTilt();
  applyFrontLayers();
  const view = qp.get("view") || $(".nav-btn.active").dataset.view;
  $$(".nav-btn").find((button) => button.dataset.view === view)?.click();
  $("#lab-main").inert = false;
  if (qp.get("open") === "1") setTimeout(openSpread, 400);
  if (qp.get("done") === "1") setTimeout(() => showDone(currentDrink, currentDrink.params.time, { record: false }), 400);
}

void initializeLab();
