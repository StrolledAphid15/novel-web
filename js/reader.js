window.YeJian.createReader = function ({ state, storage, profiles, view }) {
  const { isCloudContent } = window.YeJian.model;
  const $ = (selector) => document.querySelector(selector);
  const saveReaders = () => profiles.saveReaders();
  let currentBook = null;
  let activeAdapter = null;
  let readingSession = 0;
  const activeBook = () => currentBook;
  const chapterGestureState = { wheelAt: -Infinity, wheelChapter: "", wheelOffset: 0, wheelAtEdge: false, wheelUsed: false, wheelLockUntil: 0, wheelLockMaxUntil: 0, wheelLockOffset: 0, touchReady: null, touchScroll: null, changing: false };
  const textReader = window.YeJian.createTextReader({ state, profiles, view });
  const epubReader = window.YeJian.createEpubReader({ state, storage, profiles, view, bindChapterGestures });
  const quoteCard = window.YeJian.createQuoteCard({ state, view });
  let rulesScope = "global";
  let lastSelectionText = "";
  let immersive = false;

  const drawer = window.YeJian.createReaderDrawer({
    state,
    profiles,
    view,
    getReaderContext: () => ({
      book: currentBook,
      format: currentBook?.format || "text",
      chapters: activeAdapter?.getChapters?.() || [],
      activeChapter: activeAdapter?.getActiveChapter?.() ?? 0,
      selectChapter: (val) => activeAdapter?.selectChapter(val),
      jumpToSearchResult: (item, query) => activeAdapter?.jumpToSearchResult?.(item, query),
      jumpToBookmark: (bm) => activeAdapter?.jumpToBookmark?.(bm),
      addCurrentBookmark: () => addCurrentBookmark(),
      searchBookContent: (q, cb) => activeAdapter?.searchBookContent?.(q, cb) || [],
      refreshHighlights: () => activeAdapter?.refresh?.()
    })
  });

  const canMove = (offset) => !$(offset < 0 ? "#prev-chapter" : "#next-chapter").disabled;

  function getActiveScroller() {
    const candidates = [...(activeAdapter?.scrollContainers?.() || []), $("#reader-scroll")].filter(Boolean);
    return candidates.find((el) => el.scrollHeight - el.clientHeight > 1) || $("#reader-scroll");
  }

  function atEdge(offset) {
    // EPUB iframes expand to content height; their outer containers do the scrolling.
    const scrollers = [$("#reader-scroll"), ...(activeAdapter?.scrollContainers?.() || [])];
    return scrollers.filter(Boolean).every((scroller) => offset < 0
      ? scroller.scrollTop <= 3
      : scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 3);
  }

  function focusReaderScroll() {
    const scroller = $("#reader-scroll");
    if (!scroller || $(".reader-stage").hidden) return;
    if (document.activeElement && document.activeElement !== scroller && document.activeElement !== document.body) {
      document.activeElement.blur?.();
    }
    scroller.focus({ preventScroll: true });
  }

  async function turnChapter(offset) {
    const session = readingSession;
    resetChapterGesture();
    chapterGestureState.changing = true;
    try {
      await moveChapter(offset, { position: offset < 0 ? "end" : "start" });
    } catch (error) {
      if (session === readingSession) view.notify(error.message);
    } finally {
      if (session === readingSession) chapterGestureState.changing = false;
    }
  }

  function handleReaderKeydown(event) {
    if ($(".reader-stage").hidden || document.body.classList.contains("boss-mode") || document.querySelector("dialog[open]") || drawer.isOpen()) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (target?.closest?.("input, textarea, select, [contenteditable='true']")) return;

    const key = event.key;
    if (!event.shiftKey) {
      if (key === "f" || key === "F") {
        event.preventDefault();
        setImmersive();
        return;
      }
      if (key === "Escape" && immersive) {
        event.preventDefault();
        setImmersive(false);
        return;
      }
      if (key === "ArrowLeft" && canMove(-1)) {
        event.preventDefault();
        moveChapter(-1).catch((error) => view.notify(error.message));
        return;
      }
      if (key === "ArrowRight" && canMove(1)) {
        event.preventDefault();
        moveChapter(1).catch((error) => view.notify(error.message));
        return;
      }
      if (key === "ArrowDown" || key === "ArrowUp") {
        if (target?.closest?.(".typography-popover, .selection-popover")) return;
        const scroller = getActiveScroller();
        if (!scroller) return;
        event.preventDefault();
        scroller.scrollBy({ top: (key === "ArrowDown" ? 1 : -1) * 72, behavior: "auto" });
        return;
      }
    }

    if (event.code === "Space" || key === " ") {
      if (target?.closest?.(".typography-popover, .selection-popover")) return;
      event.preventDefault();
      if (chapterGestureState.changing) return;
      const offset = event.shiftKey ? -1 : 1;
      if (atEdge(offset)) {
        if (!event.repeat && activeAdapter?.chapterKey?.() != null && canMove(offset)) {
          turnChapter(offset);
        }
        return;
      }
      const scroller = getActiveScroller();
      if (!scroller) return;
      const step = Math.max(120, Math.round(scroller.clientHeight * 0.88));
      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      scroller.scrollBy({ top: offset * step, behavior: reducedMotion ? "auto" : "smooth" });
    }
  }

  function bindChapterGestures(target) {
    let touch = null;
    const chapterKey = () => {
      const book = activeBook();
      if (!book || $(".reader-stage").hidden || chapterGestureState.changing || document.querySelector("dialog[open]")) return "";
      const index = activeAdapter?.chapterKey();
      if (index == null) return "";
      return `${readingSession}:${book.id}:${index}`;
    };
    if (target !== $("#reader-scroll")) {
      target.addEventListener("keydown", handleReaderKeydown);
    }
    target.addEventListener("wheel", (event) => {
      if (event.ctrlKey || event.metaKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const now = performance.now();
      const offset = event.deltaY > 0 ? 1 : -1;
      if (chapterGestureState.changing) {
        event.preventDefault();
        chapterGestureState.wheelAt = now;
        return;
      }
      if (now < chapterGestureState.wheelLockUntil && offset === chapterGestureState.wheelLockOffset) {
        const isContinuousInertia = now - chapterGestureState.wheelAt <= 180;
        if (isContinuousInertia && now < chapterGestureState.wheelLockMaxUntil) {
          event.preventDefault();
          chapterGestureState.wheelAt = now;
          chapterGestureState.wheelLockUntil = Math.min(chapterGestureState.wheelLockMaxUntil, now + 180);
          return;
        }
        chapterGestureState.wheelLockUntil = 0;
      }
      const key = chapterKey();
      if (now - chapterGestureState.wheelAt > 200) {
        chapterGestureState.wheelChapter = key;
        chapterGestureState.wheelOffset = offset;
        chapterGestureState.wheelAtEdge = atEdge(offset);
        chapterGestureState.wheelUsed = false;
      }
      chapterGestureState.wheelAt = now;
      if (offset !== chapterGestureState.wheelOffset) chapterGestureState.wheelAtEdge = false;
      if (!key || key !== chapterGestureState.wheelChapter || !canMove(offset) || !chapterGestureState.wheelAtEdge || chapterGestureState.wheelUsed || !atEdge(offset)) return;
      event.preventDefault();
      chapterGestureState.wheelUsed = true;
      chapterGestureState.wheelLockOffset = offset;
      chapterGestureState.wheelLockUntil = now + 450;
      chapterGestureState.wheelLockMaxUntil = now + 900;
      turnChapter(offset);
    }, { passive: false, capture: true });
    target.addEventListener("scroll", () => {
      const key = chapterKey();
      if (!key) return;
      const ready = chapterGestureState.touchReady;
      const scrolling = chapterGestureState.touchScroll;
      if (ready && (ready.chapter !== key || !atEdge(ready.offset))) chapterGestureState.touchReady = null;
      if (scrolling?.chapter === key && canMove(scrolling.offset) && atEdge(scrolling.offset)) chapterGestureState.touchReady = scrolling;
    }, { passive: true, capture: true });
    target.addEventListener("touchstart", (event) => {
      touch = null;
      chapterGestureState.touchScroll = null;
      const key = chapterKey();
      if (event.touches.length !== 1 || !key) return;
      const ready = chapterGestureState.touchReady;
      if (ready && (ready.chapter !== key || !atEdge(ready.offset))) chapterGestureState.touchReady = null;
      const point = event.touches[0];
      touch = { id: point.identifier, x: point.screenX, y: point.screenY, chapter: key, startedAtTop: atEdge(-1), startedAtBottom: atEdge(1), readyOffset: chapterGestureState.touchReady?.offset };
    }, { passive: true, capture: true });
    target.addEventListener("touchmove", (event) => {
      if (event.touches.length !== 1) { touch = null; chapterGestureState.touchScroll = null; return; }
      if (!touch || touch.chapter !== chapterKey()) return;
      const point = event.touches[0];
      const distance = touch.y - point.screenY;
      const offset = distance > 0 ? 1 : -1;
      if (Math.abs(distance) > Math.abs(point.screenX - touch.x) && canMove(offset)) {
        chapterGestureState.touchScroll = { chapter: touch.chapter, offset };
        const startedAtEdge = offset < 0 ? touch.startedAtTop : touch.startedAtBottom;
        if (startedAtEdge && atEdge(offset) && event.cancelable) event.preventDefault();
      }
    }, { passive: false, capture: true });
    target.addEventListener("touchend", (event) => {
      const gesture = touch;
      touch = null;
      if (!gesture || gesture.chapter !== chapterKey()) return;
      const point = Array.from(event.changedTouches).find((item) => item.identifier === gesture.id);
      if (!point) return;
      const distance = gesture.y - point.screenY;
      const offset = distance > 0 ? 1 : -1;
      if (Math.abs(distance) < 48 || Math.abs(distance) <= Math.abs(point.screenX - gesture.x) || !canMove(offset)) return;
      const scrolling = { chapter: gesture.chapter, offset };
      chapterGestureState.touchScroll = scrolling;
      if (!atEdge(offset)) return;
      const startedAtEdge = offset < 0 ? gesture.startedAtTop : gesture.startedAtBottom;
      if (startedAtEdge && gesture.readyOffset === offset) turnChapter(offset);
      else chapterGestureState.touchReady = scrolling;
    }, { passive: true, capture: true });
    target.addEventListener("touchcancel", () => { touch = null; }, { passive: true, capture: true });
  }

  function setTheme(theme, sync = true) {
    theme = ["paper", "warm", "night"].includes(theme) ? theme : "paper";
    state.activeTheme = theme;
    const stage = document.querySelector(".reader-stage");
    stage.classList.remove("theme-paper", "theme-warm", "theme-night");
    stage.classList.add(`theme-${theme}`);
    document.querySelectorAll(".settings-dialog").forEach((dialog) => {
      dialog.classList.remove("theme-paper", "theme-warm", "theme-night");
      dialog.classList.add(`theme-${theme}`);
    });
    if (!$(".reader-stage").hidden) {
      const mainArea = document.querySelector(".main-area");
      mainArea.classList.remove("theme-paper", "theme-warm", "theme-night");
      mainArea.classList.add(`theme-${theme}`);
    }
    document.querySelectorAll(".theme-swatch").forEach((button) => button.classList.toggle("selected", button.dataset.theme === theme));
    document.querySelector("meta[name='theme-color']").content = theme === "night" ? "#222623" : theme === "warm" ? "#f4f0e7" : "#f7f7f4";
    if (sync) {
      state.readers[state.activeReaderId].settings.theme = theme;
      state.readers[state.activeReaderId].settingsUpdatedAt = Date.now();
      saveReaders();
    }
    activeAdapter?.setTheme?.(theme);
  }

  function setFontSize(size, sync = true) {
    state.fontSize = Math.max(14, Math.min(28, size));
    $("#font-size-value").textContent = state.fontSize;
    if (sync) {
      state.readers[state.activeReaderId].settings.fontSize = state.fontSize;
      state.readers[state.activeReaderId].settingsUpdatedAt = Date.now();
      saveReaders();
    }
    activeAdapter?.setFontSize?.(state.fontSize);
  }

  function applyTypographySettings(sync = true) {
    const reader = state.readers[state.activeReaderId];
    if (!reader) return;
    const s = reader.settings;
    const lh = Math.max(1.5, Math.min(2.6, Number(s.lineHeight) || 2.1));
    const width = Math.max(560, Math.min(920, Number(s.pageWidth) || 696));
    const font = s.fontFamily || "reading";
    const t2s = s.t2s || "none";
    const indent = s.textIndent !== false;
    s.lineHeight = Number(lh.toFixed(1));
    s.pageWidth = width;
    s.fontFamily = font;
    s.t2s = t2s;
    s.textIndent = indent;

    const lhEl = $("#line-height-value");
    if (lhEl) lhEl.textContent = s.lineHeight.toFixed(1);
    const wEl = $("#width-value");
    if (wEl) wEl.textContent = String(s.pageWidth);
    const indEl = $("#indent-toggle");
    if (indEl) indEl.checked = indent;
    document.querySelectorAll("#font-family-pills .typo-pill").forEach((b) => b.classList.toggle("active", b.dataset.font === font));
    document.querySelectorAll("#t2s-pills .typo-pill").forEach((b) => b.classList.toggle("active", b.dataset.t2s === t2s));

    if (sync) {
      reader.settingsUpdatedAt = Date.now();
      saveReaders();
    }
    activeAdapter?.applyTypography?.();
    if (currentBook?.format === "text") textReader.refresh();
    if (drawer.isOpen()) drawer.renderToc();
  }

  function setImmersive(next) {
    immersive = typeof next === "boolean" ? next : !immersive;
    $(".reader-stage")?.classList.toggle("immersive", immersive);
    document.querySelector(".app-shell")?.classList.toggle("immersive-reading", immersive);
    $("#typography-popover") && ($("#typography-popover").hidden = true);
    hideSelectionPopover();
    focusReaderScroll();
  }

  function addCurrentBookmark() {
    if (!currentBook || !activeAdapter?.getBookmarkPayload) return null;
    const payload = activeAdapter.getBookmarkPayload();
    if (!payload) return null;
    return profiles.addBookmark(currentBook, payload);
  }

  function hideSelectionPopover() {
    const pop = $("#selection-popover");
    if (pop) pop.hidden = true;
  }

  function showSelectionPopover() {
    if ($(".reader-stage").hidden || currentBook?.format !== "text") {
      hideSelectionPopover();
      return;
    }
    const sel = window.getSelection();
    const text = sel ? sel.toString().trim() : "";
    const content = $("#chapter-content");
    if (!text || text.length < 2 || !sel.rangeCount || !content?.contains(sel.anchorNode)) {
      hideSelectionPopover();
      return;
    }
    lastSelectionText = text;
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    const pop = $("#selection-popover");
    if (!pop || !rect.width) return;
    pop.hidden = false;
    const top = Math.max(12, rect.top - 44);
    const left = Math.min(window.innerWidth - 220, Math.max(12, rect.left + rect.width / 2 - 105));
    pop.style.top = `${top}px`;
    pop.style.left = `${left}px`;
  }

  function getRulesList(scope = rulesScope) {
    const reader = state.readers[state.activeReaderId];
    if (!reader) return [];
    if (scope === "book") {
      if (!currentBook) return [];
      const bs = profiles.readingState(currentBook);
      return Array.isArray(bs.replaceRules) ? bs.replaceRules : [];
    }
    return Array.isArray(reader.settings.replaceRules) ? reader.settings.replaceRules : [];
  }

  function saveRulesList(list, scope = rulesScope) {
    const reader = state.readers[state.activeReaderId];
    if (!reader) return;
    if (scope === "book") {
      if (!currentBook) return;
      profiles.updateReadingState(currentBook, { replaceRules: list, progressUpdatedAt: Date.now() });
    } else {
      reader.settings.replaceRules = list;
      reader.settingsUpdatedAt = Date.now();
      saveReaders();
    }
    if (currentBook?.format === "text") textReader.refresh();
  }

  function renderRulesList() {
    const host = $("#rules-list");
    if (!host) return;
    const bookTab = document.querySelector('[data-rules-scope="book"]');
    if (bookTab) bookTab.disabled = !currentBook;
    if (rulesScope === "book" && !currentBook) rulesScope = "global";
    document.querySelectorAll("[data-rules-scope]").forEach((b) => b.classList.toggle("active", b.dataset.rulesScope === rulesScope));

    const list = getRulesList(rulesScope);
    if (!list.length) {
      host.innerHTML = `<div class="drawer-empty">暂无规则，可手动添加或导入常见净化预设</div>`;
      return;
    }
    host.innerHTML = list.map((rule) => `
      <div class="rule-item" data-rule-id="${view.safeText(rule.id)}">
        <label class="rule-toggle"><input type="checkbox" data-rule-toggle="${view.safeText(rule.id)}" ${rule.enabled ? "checked" : ""} /></label>
        <div class="rule-copy">
          <strong>${view.safeText(rule.name || rule.pattern)}</strong>
          <span>${rule.isRegex ? "正则" : "文本"} · <code>${view.safeText(rule.pattern)}</code> → <code>${view.safeText(rule.replacement || "(删除)")}</code></span>
        </div>
        <button class="icon-button small" type="button" data-rule-del="${view.safeText(rule.id)}" aria-label="删除">×</button>
      </div>
    `).join("");
  }

  function saveProgress({ defer = false } = {}) {
    activeAdapter?.saveProgress?.({ defer });
    if (!defer) profiles.flushReadingState();
  }

  function resetChapterGesture() {
    chapterGestureState.touchReady = chapterGestureState.touchScroll = null;
  }

  async function moveChapter(offset, options) {
    resetChapterGesture();
    await activeAdapter?.moveChapter(offset, options);
    focusReaderScroll();
  }

  function close() {
    setImmersive(false);
    drawer.close();
    hideSelectionPopover();
    profiles.flushReadingState();
    readingSession += 1;
    resetChapterGesture();
    chapterGestureState.changing = false;
    activeAdapter?.close();
    activeAdapter = null;
    currentBook = null;
  }

  async function open(book) {
    close();
    const session = readingSession;
    book = isCloudContent(book) ? book : await storage.getBook(book.id);
    if (session !== readingSession) return;
    if (!book) throw new Error("这本书已不在本机，请重新下载或导入");
    $("#reader-loading").hidden = book.format !== "epub";
    $("#reading-state").textContent = book.format === "epub" ? "正在打开" : "正在阅读";
    currentBook = book;
    activeAdapter = book.format === "epub" ? epubReader : textReader;
    await activeAdapter.open(book);
    if (session === readingSession) {
      if (window.innerWidth <= 760) $("#sidebar").classList.remove("open");
      focusReaderScroll();
    }
  }

  function bindEvents() {
    window.addEventListener("pagehide", () => saveProgress());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") saveProgress();
    });
    $("#chapter-select").addEventListener("change", async (event) => {
      resetChapterGesture();
      try { await activeAdapter?.selectChapter(event.target.value); }
      catch (error) { view.notify(error.message); }
    });
    $("#prev-chapter").addEventListener("click", () => moveChapter(-1).catch((error) => view.notify(error.message)));
    $("#next-chapter").addEventListener("click", () => moveChapter(1).catch((error) => view.notify(error.message)));
    $("#end-prev-chapter").addEventListener("click", () => moveChapter(-1).catch((error) => view.notify(error.message)));
    $("#end-next-chapter").addEventListener("click", () => moveChapter(1).catch((error) => view.notify(error.message)));
    document.addEventListener("keydown", handleReaderKeydown);
    $("#reader-scroll").addEventListener("scroll", () => {
      saveProgress({ defer: true });
      hideSelectionPopover();
    }, { passive: true });
    bindChapterGestures($("#reader-scroll"));

    drawer.bindEvents();
    quoteCard.bindEvents();

    $("#open-search-drawer")?.addEventListener("click", () => drawer.open("search"));
    $("#quick-bookmark")?.addEventListener("click", () => {
      if (addCurrentBookmark()) {
        if (drawer.isOpen()) drawer.renderBookmarks();
        view.notify("已添加书签");
      } else if (currentBook) {
        view.notify("当前位置已有书签");
      }
    });
    $("#toggle-immersive")?.addEventListener("click", () => setImmersive());

    // 点击正文中央区域切换沉浸阅读（有选中文本时不触发）
    $("#text-page")?.addEventListener("click", (event) => {
      if (event.target.closest("button, a, input, select, mark")) return;
      const sel = window.getSelection();
      if (sel && sel.toString().trim()) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const yRatio = (event.clientY - rect.top) / Math.max(1, window.innerHeight);
      if (event.clientY > window.innerHeight * 0.22 && event.clientY < window.innerHeight * 0.82 && yRatio >= 0) {
        setImmersive();
      }
    });

    // 排版微调弹窗
    $("#typography-toggle")?.addEventListener("click", (event) => {
      event.stopPropagation();
      const pop = $("#typography-popover");
      if (pop) pop.hidden = !pop.hidden;
    });
    document.addEventListener("click", (event) => {
      const pop = $("#typography-popover");
      if (pop && !pop.hidden && !event.target.closest(".typography-popover-wrap")) {
        pop.hidden = true;
      }
      if (!event.target.closest("#selection-popover") && !event.target.closest("#chapter-content")) {
        hideSelectionPopover();
      }
    });
    $("#line-height-down")?.addEventListener("click", () => {
      const s = state.readers[state.activeReaderId].settings;
      s.lineHeight = Math.max(1.5, (Number(s.lineHeight) || 2.1) - 0.1);
      applyTypographySettings();
    });
    $("#line-height-up")?.addEventListener("click", () => {
      const s = state.readers[state.activeReaderId].settings;
      s.lineHeight = Math.min(2.6, (Number(s.lineHeight) || 2.1) + 0.1);
      applyTypographySettings();
    });
    $("#width-down")?.addEventListener("click", () => {
      const s = state.readers[state.activeReaderId].settings;
      s.pageWidth = Math.max(560, (Number(s.pageWidth) || 696) - 40);
      applyTypographySettings();
    });
    $("#width-up")?.addEventListener("click", () => {
      const s = state.readers[state.activeReaderId].settings;
      s.pageWidth = Math.min(920, (Number(s.pageWidth) || 696) + 40);
      applyTypographySettings();
    });
    $("#font-family-pills")?.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-font]");
      if (!btn) return;
      state.readers[state.activeReaderId].settings.fontFamily = btn.dataset.font;
      applyTypographySettings();
    });
    $("#t2s-pills")?.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-t2s]");
      if (!btn) return;
      state.readers[state.activeReaderId].settings.t2s = btn.dataset.t2s;
      applyTypographySettings();
    });
    $("#indent-toggle")?.addEventListener("change", (event) => {
      state.readers[state.activeReaderId].settings.textIndent = event.target.checked;
      applyTypographySettings();
    });

    // 选中文本操作条
    $("#chapter-content")?.addEventListener("mouseup", () => setTimeout(showSelectionPopover, 10));
    $("#chapter-content")?.addEventListener("touchend", () => setTimeout(showSelectionPopover, 60));
    $("#sel-highlight")?.addEventListener("click", () => {
      if (!currentBook || !lastSelectionText) return;
      const added = profiles.addBookmark(currentBook, {
        chapterIndex: activeAdapter?.getActiveChapter?.() ?? 0,
        scrollProgress: 0,
        chapterTitle: $("#chapter-title")?.textContent || "",
        snippet: lastSelectionText,
        isHighlight: true
      });
      hideSelectionPopover();
      window.getSelection()?.removeAllRanges();
      textReader.refresh();
      if (drawer.isOpen()) drawer.renderBookmarks();
      view.notify(added ? "已摘录并高亮" : "该摘录已存在");
    });
    $("#sel-quote-card")?.addEventListener("click", () => {
      if (!lastSelectionText) return;
      hideSelectionPopover();
      quoteCard.open(lastSelectionText, currentBook);
    });
    $("#sel-copy")?.addEventListener("click", async () => {
      if (!lastSelectionText) return;
      try {
        await navigator.clipboard.writeText(lastSelectionText);
        view.notify("已复制选中文本");
      } catch {
        view.notify("复制失败");
      }
      hideSelectionPopover();
    });

    // 正文净化规则弹窗
    $("#open-replace-rules")?.addEventListener("click", () => {
      $("#typography-popover") && ($("#typography-popover").hidden = true);
      renderRulesList();
      $("#replace-rules-dialog")?.showModal();
    });
    $("#close-replace-rules")?.addEventListener("click", () => $("#replace-rules-dialog")?.close());
    document.querySelectorAll("[data-rules-scope]").forEach((btn) => {
      btn.addEventListener("click", () => {
        rulesScope = btn.dataset.rulesScope;
        renderRulesList();
      });
    });
    $("#rules-add-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const pattern = $("#rule-pattern").value.trim();
      if (!pattern) return;
      const replacement = $("#rule-replacement").value;
      const isRegex = $("#rule-is-regex").checked;
      if (isRegex) {
        try { new RegExp(pattern, "gm"); } catch { view.notify("正则表达式语法有误"); return; }
      }
      const list = [...getRulesList(rulesScope), { id: crypto.randomUUID(), name: pattern, pattern, replacement, isRegex, enabled: true }];
      saveRulesList(list, rulesScope);
      $("#rule-pattern").value = "";
      $("#rule-replacement").value = "";
      renderRulesList();
      view.notify("规则已添加");
    });
    $("#rules-add-presets")?.addEventListener("click", () => {
      const existing = getRulesList(rulesScope);
      const existingIds = new Set(existing.map((r) => r.id));
      const additions = window.YeJian.textTools.PRESET_RULES.filter((r) => !existingIds.has(r.id)).map((r) => ({ ...r }));
      if (!additions.length) { view.notify("预设规则已全部导入"); return; }
      saveRulesList([...existing, ...additions], rulesScope);
      renderRulesList();
      view.notify(`已导入 ${additions.length} 条预设`);
    });
    $("#rules-list")?.addEventListener("click", (event) => {
      const del = event.target.closest("[data-rule-del]");
      if (del) {
        const next = getRulesList(rulesScope).filter((r) => r.id !== del.dataset.ruleDel);
        saveRulesList(next, rulesScope);
        renderRulesList();
      }
    });
    $("#rules-list")?.addEventListener("change", (event) => {
      const toggle = event.target.closest("[data-rule-toggle]");
      if (toggle) {
        const next = getRulesList(rulesScope).map((r) => r.id === toggle.dataset.ruleToggle ? { ...r, enabled: toggle.checked } : r);
        saveRulesList(next, rulesScope);
      }
    });
  }

  return { open, close, saveProgress, setTheme, setFontSize, applyTypographySettings, setImmersive, bindEvents };
};
