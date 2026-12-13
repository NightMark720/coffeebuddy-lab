/* CoffeeBuddy Lab · 连接方式与设备。OAuth 凭据只由本机服务持有。 */
function closeMachineMenu(returnFocus = false) {
  $("#machine-menu").hidden = true;
  $("#machine-trigger").setAttribute("aria-expanded", "false");
  $("#machine-code").value = "";
  if (returnFocus) $("#machine-trigger").focus();
}

function initMachinePanel() {
  const menu = $("#machine-menu"), trigger = $("#machine-trigger");
  const note = message => I18N.text($("#connection-note"), message);
  let state, devices = [], busy = false, warming = false;
  const available = () => state?.mode === "direct" ? state.authorized : state?.codex;

  async function warmDrinksConnection() {
    if (busy || warming || !available() || document.hidden || !$("#view-drinks.active") ||
        realJob || confirmResolve || $("#brew-overlay.open, #done-overlay.open")) return;
    warming = true;
    try { await brewRequest("warmup", {}); }
    catch { /* 预连接失败不影响选饮品，展开卡片时可再试。 */ }
    finally { warming = false; }
  }

  const errors = {
    ...brewErrors,
    storage: "无法访问本机凭据存储",
    pair_code: "请输入六位配对码",
    pair_check: "配对尚未确认，请刷新设备或用原配对码查账",
    logout_first: "请先退出当前账号",
    connection: "连接失败，请检查网络与授权",
  };
  const setPair = show => {
    $("#machine-pair").hidden = !show;
    $("#machine-add").setAttribute("aria-expanded", String(show));
    $("#machine-code").value = "";
    I18N.text($("#machine-add"), show ? "取消配对" : "＋ 配对咖啡机");
    if (show) $("#machine-code").focus();
  };

  async function request(action, body = {}) {
    const response = await fetch("/api/connection/" + action, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: connectionVersion, ...body }),
      signal: AbortSignal.timeout(60000),
    });
    const data = await response.json();
    if (!data.ok) throw new Error(data.error);
    return data;
  }

  function render() {
    const direct = state.mode === "direct";
    const ready = available();
    $("#mode-direct").setAttribute("aria-pressed", String(direct));
    $("#mode-codex").disabled = !state.codex && direct;
    $("#mode-codex").setAttribute("aria-pressed", String(!direct));
    $("#machine-login").hidden = !direct || ready;
    $("#machine-logout").hidden = !direct || !ready;
    $("#machine-refresh").hidden = $("#machine-add").hidden = !ready;
    $("#machine-name").textContent = MACHINE.name;
    $("#machine-dot").classList.toggle("off", MACHINE.online !== true);
    I18N.text($("#machine-status"), MACHINE.online === true ? "在线" :
      MACHINE.online === false ? "离线" : ready ? "冲煮前核对设备" : "连接咖啡机");
    $("#machine-options").replaceChildren(...devices.map(device => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "machine-option";
      btn.setAttribute("aria-pressed", String(MACHINE.id === device.id));
      btn.innerHTML = '<span class="option-dot"></span><span data-i18n-ignore></span><span class="option-state"></span>';
      btn.children[0].classList.toggle("online", device.online === true);
      btn.children[1].textContent = device.name;
      I18N.text(btn.children[2], device.online === false ? "离线" : MACHINE.id === device.id ? "当前" :
        device.online === true ? "在线" : "选择");
      btn.addEventListener("click", () => {
        if (busy || realJob || confirmResolve) return;
        MACHINE = { ...MACHINES[0], ...device };
        try { sessionStorage.setItem("lab-machine-" + connectionVersion, device.id); } catch {}
        render();
        closeMachineMenu(true);
      });
      return btn;
    }));
  }

  function accept(data, selected) {
    const changed = connectionVersion !== data.version;
    connectionVersion = data.version;
    state = data;
    if (changed) {
      setPair(false);
      devices = [];
      MACHINE = MACHINES[0];
      try {
        const id = sessionStorage.getItem("lab-machine-" + connectionVersion);
        if (id) MACHINE = { ...MACHINE, id };
      } catch {}
    }
    if (data.devices) {
      devices = data.devices;
      let saved;
      try { saved = sessionStorage.getItem("lab-machine-" + connectionVersion); } catch {}
      const id = selected || saved || data.preferred || (devices.length === 1 ? devices[0].id : null);
      const match = devices.find(item => item.id === id);
      MACHINE = match ? { ...MACHINES[0], ...match } : MACHINES[0];
      if (id && !match) MACHINE = { ...MACHINE, id };
      if (selected && match) {
        try { sessionStorage.setItem("lab-machine-" + connectionVersion, selected); } catch {}
      }
    }
    render();
    if (state.mode === "codex" && !state.codex) note(errors.codex_missing);
    else if (state.mode === "codex" && !data.devices) note("刷新设备以查看已绑定的咖啡机");
    else if (data.devices && !devices.length) note("还没有绑定咖啡机");
    else if (data.devices && !devices.some(d => d.id === MACHINE.id)) note(errors.select_device);
    else if (state.authorized && !state.persistent) note("仅本次运行有效");
    else if (state.revoked === false) note("已退出本机，远端撤销未确认");
    else note("");
  }

  async function run(action, payload) {
    if (busy || realJob || confirmResolve) return;
    busy = true;
    menu.inert = true;
    menu.setAttribute("aria-busy", "true");
    note("正在连接…");
    try {
      const data = await request(action, payload);
      if (action === "login") {
        location.assign(data.url);
        return;
      }
      if (action === "pair") {
        setPair(false);
        accept(await request("devices"), data.paired);
        return;
      }
      accept(data);
      if (action !== "devices" && data.authorized) accept(await request("devices"));
    } catch (error) {
      if (error.message === "login" && state?.authorized) {
        note("授权已失效，请退出后重新登录");
        return;
      }
      if (error.message === "changed") {
        try { accept(await request("status")); } catch {}
      }
      note(errors[error.message] || errors.connection);
    } finally {
      busy = false;
      menu.inert = false;
      menu.removeAttribute("aria-busy");
    }
    // 直连刷新设备时已保留备用连接，Codex 需要单独预连接。
    if (state?.mode === "codex" && (action === "status" || action === "switch")) {
      void warmDrinksConnection();
    }
  }

  function open() {
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    if (!state) void run("status");
    menu.querySelector('button[aria-pressed="true"]')?.focus();
  }
  trigger.addEventListener("click", () => {
    if (!realJob && !confirmResolve) menu.hidden ? open() : closeMachineMenu();
  });
  document.addEventListener("click", e => {
    if (!e.target.closest("#machine-control")) closeMachineMenu();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && !menu.hidden) closeMachineMenu(true);
  });
  for (const mode of ["codex", "direct"]) {
    $("#mode-" + mode).onclick = () => {
      if (state?.mode !== mode && (mode !== "codex" || state?.codex)) void run("switch", { mode });
    };
  }
  $("#machine-refresh").onclick = () => run("devices");
  $("#machine-login").onclick = () => run("login");
  $("#machine-logout").onclick = () => run("logout");
  $("#machine-add").onclick = () => setPair($("#machine-pair").hidden);
  $("#machine-pair").onsubmit = event => {
    event.preventDefault();
    void run("pair", { code: $("#machine-code").value });
  };

  const url = new URL(location.href);
  const callback = url.searchParams.get("connection");
  if (callback) {
    url.searchParams.delete("connection");
    history.replaceState(null, "", url);
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
  }
  void run("status").then(() => {
    if (callback === "failed") note("登录未完成，请重试");
  });
  return warmDrinksConnection;
}
