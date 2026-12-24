window.YeJian.createBossKey = function ({ state, profiles, view }) {
  const $ = (selector) => document.querySelector(selector);
  const originalTitle = document.title;
  const appNameMeta = document.querySelector("meta[name='application-name']");
  const originalAppName = appNameMeta ? appNameMeta.getAttribute("content") : "页间";
  const iconEl = document.querySelector("link[rel='icon']");
  const originalIcon = iconEl ? iconEl.getAttribute("href") : "./icon.svg";
  const fakeTitle = "工作备忘 · Q4 需求与接口对齐文档";
  const fakeIcon = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#6b7280" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>');

  function getShortcut() {
    return state.readers[state.activeReaderId]?.settings?.bossKey || "Alt+B";
  }

  function setShortcut(value) {
    const reader = state.readers[state.activeReaderId];
    if (!reader) return;
    reader.settings.bossKey = value;
    reader.settingsUpdatedAt = Date.now();
    profiles.saveReaders();
  }

  function setPageTitle(title, appName) {
    document.title = title;
    const titleEl = document.querySelector("title");
    if (titleEl) titleEl.textContent = title;
    if (appNameMeta) appNameMeta.setAttribute("content", appName);
  }

  function toggle(force) {
    const active = typeof force === "boolean" ? force : !document.body.classList.contains("boss-mode");
    document.body.classList.toggle("boss-mode", active);
    const screen = $("#boss-screen");
    if (screen) screen.hidden = !active;
    if (active) {
      window.dispatchEvent(new CustomEvent("yejian:flush-stats"));
      setPageTitle(fakeTitle, "工作备忘");
      requestAnimationFrame(() => setPageTitle(fakeTitle, "工作备忘"));
      if (iconEl) iconEl.setAttribute("href", fakeIcon);
    } else {
      setPageTitle(originalTitle, originalAppName);
      if (iconEl) iconEl.setAttribute("href", originalIcon);
      window.dispatchEvent(new CustomEvent("yejian:view-change", { detail: { view: view.isReading() ? "reader" : view.isCloud() ? "cloud" : "library" } }));
    }
  }

  function matchShortcut(event, shortcut) {
    if (!shortcut || shortcut === "off") return false;
    if (shortcut === "Escape") {
      return event.key === "Escape" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    }
    const parts = shortcut.split("+");
    const key = parts[parts.length - 1].toLowerCase();
    const needAlt = parts.includes("Alt");
    const needCtrl = parts.includes("Ctrl");
    const needShift = parts.includes("Shift");
    return event.altKey === needAlt && event.ctrlKey === needCtrl && event.shiftKey === needShift && event.key.toLowerCase() === key;
  }

  function bindEvents() {
    document.addEventListener("keydown", (event) => {
      if (document.querySelector("dialog[open]") && event.key === "Escape") return;
      const target = event.target;
      const inInput = target?.closest?.("input, textarea, select");
      const shortcut = getShortcut();
      if (inInput && shortcut === "Escape") return;
      if (matchShortcut(event, shortcut)) {
        event.preventDefault();
        toggle();
      }
    });
    $("#boss-exit")?.addEventListener("click", () => toggle(false));
    $("#boss-key-select")?.addEventListener("change", (event) => {
      setShortcut(event.target.value);
      view.notify(`伪装快捷键已设为 ${event.target.value === "off" ? "关闭" : event.target.value}`);
    });
    $("#boss-preview-btn")?.addEventListener("click", () => {
      view.closeSettings();
      toggle(true);
    });
  }

  return { toggle, bindEvents, getShortcut };
};
