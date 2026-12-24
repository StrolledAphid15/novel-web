window.YeJian.createHeatmap = function ({ storage, profiles, view }) {
  const $ = (selector) => document.querySelector(selector);
  const TICK_MS = 5000;
  const MAX_STEP_SECONDS = 60;
  const FLUSH_THRESHOLD_SECONDS = 10;
  let timer = null;
  let lastTickAt = null;
  let pendingDateKey = "";
  let pendingSeconds = 0;
  let expanded = false;

  function dateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function parseDateKey(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }

  function levelForSeconds(secs) {
    if (secs <= 0) return 0;
    const mins = secs / 60;
    if (mins < 15) return 1;
    if (mins < 40) return 2;
    if (mins < 90) return 3;
    return 4;
  }

  function isActive() {
    return view.isReading() && document.visibilityState === "visible" && !document.body.classList.contains("boss-mode");
  }

  function loadStats() {
    return profiles ? profiles.getReadingStats() : storage.loadReadingStats();
  }

  function persistSeconds(secs, key) {
    if (secs <= 0) return;
    const targetDate = key ? parseDateKey(key) : new Date();
    if (profiles) profiles.addReadingSeconds(secs, targetDate);
    else storage.addReadingSeconds(secs, targetDate);
  }

  function flushSeconds() {
    if (lastTickAt !== null) {
      const now = Date.now();
      const elapsed = Math.min(MAX_STEP_SECONDS, Math.floor((now - lastTickAt) / 1000));
      if (elapsed > 0) {
        const key = dateKey(new Date(lastTickAt));
        if (pendingDateKey && pendingDateKey !== key && pendingSeconds > 0) {
          persistSeconds(pendingSeconds, pendingDateKey);
          pendingSeconds = 0;
        }
        pendingDateKey = key;
        pendingSeconds += elapsed;
      }
      lastTickAt = isActive() ? now : null;
    }
    if (pendingSeconds > 0) {
      persistSeconds(pendingSeconds, pendingDateKey || dateKey(new Date()));
      pendingSeconds = 0;
      pendingDateKey = "";
    }
  }

  function tick() {
    const now = Date.now();
    if (!isActive()) {
      flushSeconds();
      lastTickAt = null;
      return;
    }
    if (lastTickAt === null) {
      lastTickAt = now;
      return;
    }
    const rawElapsed = Math.floor((now - lastTickAt) / 1000);
    if (rawElapsed <= 0) return;
    const elapsed = Math.min(MAX_STEP_SECONDS, rawElapsed);
    const key = dateKey(new Date(lastTickAt));
    if (pendingDateKey && pendingDateKey !== key && pendingSeconds > 0) {
      persistSeconds(pendingSeconds, pendingDateKey);
      pendingSeconds = 0;
    }
    pendingDateKey = key;
    pendingSeconds += elapsed;
    lastTickAt = rawElapsed > MAX_STEP_SECONDS ? now : lastTickAt + elapsed * 1000;
    if (pendingSeconds >= FLUSH_THRESHOLD_SECONDS) {
      persistSeconds(pendingSeconds, pendingDateKey);
      pendingSeconds = 0;
      pendingDateKey = "";
    }
  }

  function startTracker() {
    if (timer) return;
    if (isActive()) lastTickAt = Date.now();
    timer = setInterval(tick, TICK_MS);
    window.addEventListener("pagehide", () => {
      flushSeconds();
      lastTickAt = null;
    });
    window.addEventListener("beforeunload", () => {
      flushSeconds();
      lastTickAt = null;
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        flushSeconds();
        lastTickAt = null;
      } else if (isActive()) {
        lastTickAt = Date.now();
      }
    });
    window.addEventListener("yejian:view-change", (event) => {
      const nextView = event?.detail?.view;
      if (nextView === "library") {
        flushSeconds();
        lastTickAt = null;
        render();
      } else if (isActive()) {
        lastTickAt = Date.now();
      } else {
        flushSeconds();
        lastTickAt = null;
      }
    });
    window.addEventListener("yejian:flush-stats", flushSeconds);
    window.addEventListener("yejian:stats-updated", () => render());
  }

  function formatDurationLabel(secs) {
    if (secs <= 0) return "0 分钟";
    if (secs < 60) return `<1 分钟（${secs} 秒）`;
    return `${Math.round(secs / 60)} 分钟`;
  }

  function render(containerSelector = "#reading-heatmap") {
    const host = $(containerSelector);
    if (!host) return;
    flushSeconds();
    const stats = loadStats();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const totalWeeks = 26;
    const endDow = today.getDay();
    const totalDays = (totalWeeks - 1) * 7 + (endDow + 1);
    const start = new Date(today);
    start.setDate(today.getDate() - totalDays + 1);

    const todaySecs = Number(stats[dateKey(today)]) || 0;
    const todayMins = todaySecs > 0 ? Math.max(1, Math.round(todaySecs / 60)) : 0;
    let totalSecs = 0;
    let streak = 0;
    let checkingStreak = true;
    for (let i = 0; i < 365; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const secs = Number(stats[dateKey(d)]) || 0;
      totalSecs += secs;
      if (checkingStreak) {
        if (secs > 0) streak += 1;
        else if (i > 0) checkingStreak = false;
      }
    }

    const weeks = [];
    const cur = new Date(start);
    for (let w = 0; w < totalWeeks; w++) {
      const cells = [];
      for (let d = 0; d < 7; d++) {
        if (cur > today) {
          cells.push(`<span class="hm-cell hm-empty"></span>`);
        } else {
          const key = dateKey(cur);
          const secs = Number(stats[key]) || 0;
          const lvl = levelForSeconds(secs);
          cells.push(`<span class="hm-cell hm-l${lvl}" title="${key} · 阅读 ${formatDurationLabel(secs)}"></span>`);
        }
        cur.setDate(cur.getDate() + 1);
      }
      weeks.push(`<div class="hm-week">${cells.join("")}</div>`);
    }

    host.innerHTML = `
      <div class="hm-bar">
        <span class="hm-title">阅读足迹</span>
        <span class="hm-stats">今日 <strong>${todayMins}</strong> 分钟 · 连续 <strong>${streak}</strong> 天 · 近一年 <strong>${Math.round(totalSecs / 3600)}</strong> 小时</span>
        <button class="hm-toggle" type="button" aria-expanded="${expanded ? "true" : "false"}">${expanded ? "收起 ▴" : "足迹图 ▾"}</button>
      </div>
      <div class="hm-panel" ${expanded ? "" : "hidden"}>
        <div class="hm-grid" role="img" aria-label="阅读热力图">${weeks.join("")}</div>
        <div class="hm-legend"><span>少</span><span class="hm-cell hm-l0"></span><span class="hm-cell hm-l1"></span><span class="hm-cell hm-l2"></span><span class="hm-cell hm-l3"></span><span class="hm-cell hm-l4"></span><span>多</span></div>
      </div>
    `;

    host.querySelector(".hm-toggle")?.addEventListener("click", () => {
      expanded = !expanded;
      render(containerSelector);
    });
  }

  return { startTracker, render, flushSeconds };
};
