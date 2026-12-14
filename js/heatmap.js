window.YeJian.createHeatmap = function ({ storage, view }) {
  const $ = (selector) => document.querySelector(selector);
  let timer = null;
  let pendingSeconds = 0;
  let expanded = false;

  function dateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function levelForMinutes(mins) {
    if (mins <= 0) return 0;
    if (mins < 15) return 1;
    if (mins < 40) return 2;
    if (mins < 90) return 3;
    return 4;
  }

  function flushSeconds() {
    if (pendingSeconds > 0) {
      storage.addReadingSeconds(pendingSeconds);
      pendingSeconds = 0;
    }
  }

  function startTracker() {
    if (timer) return;
    timer = setInterval(() => {
      const inReader = view.isReading() && document.visibilityState === "visible" && !document.body.classList.contains("boss-mode");
      if (!inReader) {
        flushSeconds();
        return;
      }
      pendingSeconds += 15;
      if (pendingSeconds >= 60) {
        flushSeconds();
      }
    }, 15000);
    window.addEventListener("pagehide", flushSeconds);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushSeconds();
    });
  }

  function render(containerSelector = "#reading-heatmap") {
    const host = $(containerSelector);
    if (!host) return;
    flushSeconds();
    const stats = storage.loadReadingStats();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const totalWeeks = 26;
    const endDow = today.getDay();
    const totalDays = (totalWeeks - 1) * 7 + (endDow + 1);
    const start = new Date(today);
    start.setDate(today.getDate() - totalDays + 1);

    const todayMins = Math.round((Number(stats[dateKey(today)]) || 0) / 60);
    let totalMins = 0;
    let streak = 0;
    let checkingStreak = true;
    for (let i = 0; i < 365; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const mins = Math.round((Number(stats[dateKey(d)]) || 0) / 60);
      totalMins += mins;
      if (checkingStreak) {
        if (mins > 0) streak += 1;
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
          const mins = Math.round((Number(stats[key]) || 0) / 60);
          const lvl = levelForMinutes(mins);
          cells.push(`<span class="hm-cell hm-l${lvl}" title="${key} · 阅读 ${mins} 分钟"></span>`);
        }
        cur.setDate(cur.getDate() + 1);
      }
      weeks.push(`<div class="hm-week">${cells.join("")}</div>`);
    }

    host.innerHTML = `
      <div class="hm-bar">
        <span class="hm-title">阅读足迹</span>
        <span class="hm-stats">今日 <strong>${todayMins}</strong> 分钟 · 连续 <strong>${streak}</strong> 天 · 近一年 <strong>${Math.round(totalMins / 60)}</strong> 小时</span>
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
