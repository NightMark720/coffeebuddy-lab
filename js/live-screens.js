(() => {
  const icon = document.querySelector(".topbar .brand .live-core-trigger");
  const roles = ["grammy", "kelvin", "baro"];
  const groups = roles.map(role => icon.querySelector("#" + role));
  let current = null;
  let timer, pending;

  function label() {
    const en = document.documentElement.lang === "en";
    const states = en ? ["unknown", "offline", "online"] : ["无法确认", "离线", "在线"];
    const text = roles.map(role => {
      const name = role[0].toUpperCase() + role.slice(1);
      return name + " " + states[current ? (current[role] ? 2 : 1) : 0];
    }).join(en ? ", " : "，");
    if (icon.getAttribute("aria-label") !== text) icon.setAttribute("aria-label", text);
  }

  function render(data) {
    const next = data?.available === true &&
      roles.every(role => typeof data.online?.[role] === "boolean") ? data.online : null;
    if (roles.every(role => current?.[role] === next?.[role])) return;
    current = next;
    groups.forEach((group, i) => group.classList.toggle("offline", !current?.[roles[i]]));
    label();
  }

  async function poll() {
    const request = new AbortController();
    pending = request;
    const timeout = setTimeout(() => request.abort(), 900);
    try {
      const response = await fetch("/api/live/screens", { signal: request.signal, cache: "no-store" });
      const data = response.ok ? await response.json() : null;
      if (pending === request) render(request.signal.aborted ? null : data);
    } catch {
      if (pending === request) render(null);
    } finally {
      clearTimeout(timeout);
      if (pending === request) {
        pending = null;
        timer = setTimeout(poll, 1000);
      }
    }
  }

  function sync() {
    clearTimeout(timer);
    pending?.abort();
    pending = null;
    if (document.hidden) render(null);
    else poll();
  }

  new MutationObserver(label).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  document.addEventListener("visibilitychange", sync);
  label();
  sync();
})();
