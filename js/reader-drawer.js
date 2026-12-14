window.YeJian.createReaderDrawer = function ({ state, profiles, view, getReaderContext }) {
  const { convertText } = window.YeJian.textTools;
  const $ = (selector) => document.querySelector(selector);
  let activeTab = "toc";
  let tocReversed = false;
  let searchSession = 0;

  function isOpen() {
    return $("#reader-drawer")?.classList.contains("open") || false;
  }

  function open(tab) {
    const drawer = $("#reader-drawer");
    if (!drawer) return;
    if (tab) setTab(tab);
    drawer.classList.add("open");
    drawer.setAttribute("aria-hidden", "false");
    $("#reader-drawer-backdrop").hidden = false;
    if (activeTab === "toc") {
      renderToc();
      requestAnimationFrame(() => {
        const activeItem = $("#drawer-toc-list .drawer-toc-item.active");
        activeItem?.scrollIntoView({ block: "center" });
      });
    } else if (activeTab === "bookmarks") {
      renderBookmarks();
    } else if (activeTab === "search") {
      $("#drawer-search-input")?.focus();
    }
  }

  function close() {
    const drawer = $("#reader-drawer");
    if (!drawer) return;
    drawer.classList.remove("open");
    drawer.setAttribute("aria-hidden", "true");
    $("#reader-drawer-backdrop").hidden = true;
  }

  function setTab(tab) {
    activeTab = ["toc", "bookmarks", "search"].includes(tab) ? tab : "toc";
    document.querySelectorAll(".drawer-tab-btn").forEach((btn) => {
      const selected = btn.dataset.drawerTab === activeTab;
      btn.classList.toggle("active", selected);
      btn.setAttribute("aria-selected", selected ? "true" : "false");
    });
    document.querySelectorAll(".drawer-tab-panel").forEach((panel) => {
      panel.hidden = panel.dataset.drawerPanel !== activeTab;
    });
    if (activeTab === "toc") renderToc();
    if (activeTab === "bookmarks") renderBookmarks();
  }

  function renderToc() {
    const list = $("#drawer-toc-list");
    if (!list) return;
    const ctx = getReaderContext();
    const chapters = ctx.chapters || [];
    const activeIdx = ctx.activeChapter ?? 0;
    const query = ($("#drawer-toc-search")?.value || "").trim().toLocaleLowerCase();
    const t2s = state.readers[state.activeReaderId]?.settings?.t2s || "none";

    if (!chapters.length) {
      list.innerHTML = `<div class="drawer-empty">暂无章节目录</div>`;
      return;
    }

    let items = chapters.map((item, index) => ({
      index,
      value: item.href != null ? item.href : String(index),
      title: convertText(item.title || item.label || `第 ${index + 1} 章`, t2s)
    }));

    if (query) {
      items = items.filter((item) => item.title.toLocaleLowerCase().includes(query) || convertText(chapters[item.index].title || chapters[item.index].label || "", "none").toLocaleLowerCase().includes(query));
    }
    if (tocReversed) items = [...items].reverse();

    if (!items.length) {
      list.innerHTML = `<div class="drawer-empty">没有匹配的章节</div>`;
      return;
    }

    list.innerHTML = items.map((item) => {
      const isActive = item.index === activeIdx;
      return `<button class="drawer-toc-item${isActive ? " active" : ""}" type="button" data-toc-value="${view.safeText(item.value)}" data-toc-index="${item.index}"><span class="drawer-toc-num">${String(item.index + 1).padStart(2, "0")}</span><span class="drawer-toc-title">${view.safeText(item.title)}</span></button>`;
    }).join("");
  }

  function formatTime(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${m}-${day} ${hh}:${mm}`;
  }

  function renderBookmarks() {
    const list = $("#drawer-bookmark-list");
    if (!list) return;
    const ctx = getReaderContext();
    const book = ctx.book;
    if (!book) {
      list.innerHTML = `<div class="drawer-empty">未打开书籍</div>`;
      return;
    }
    const bookmarks = profiles.getBookmarks(book);
    if (!bookmarks.length) {
      list.innerHTML = `<div class="drawer-empty">暂无书签或摘录<br/>点击上方「+ 书签」或选中正文摘录</div>`;
      return;
    }
    const t2s = state.readers[state.activeReaderId]?.settings?.t2s || "none";
    list.innerHTML = bookmarks.map((bm) => {
      const title = convertText(bm.chapterTitle || `第 ${(bm.chapterIndex || 0) + 1} 章`, t2s);
      const snippet = bm.snippet ? convertText(bm.snippet, t2s) : "";
      return `<div class="drawer-bookmark-item" data-bookmark-id="${view.safeText(bm.id)}"><button class="drawer-bookmark-jump" type="button" data-bookmark-id="${view.safeText(bm.id)}"><div class="drawer-bookmark-head"><span class="drawer-bookmark-tag">${bm.isHighlight ? "摘录" : "书签"}</span><span class="drawer-bookmark-chapter">${view.safeText(title)}</span><span class="drawer-bookmark-time">${formatTime(bm.createdAt)}</span></div>${snippet ? `<p class="drawer-bookmark-snippet">${view.safeText(snippet)}</p>` : ""}</button><button class="icon-button small drawer-bookmark-del" type="button" data-bookmark-del="${view.safeText(bm.id)}" aria-label="删除书签" title="删除">×</button></div>`;
    }).join("");
  }

  function highlightKeywordHtml(text, query) {
    if (!query) return view.safeText(text);
    const lower = text.toLocaleLowerCase();
    const qLower = query.toLocaleLowerCase();
    let idx = 0;
    let html = "";
    while (idx < text.length) {
      const found = lower.indexOf(qLower, idx);
      if (found === -1) {
        html += view.safeText(text.slice(idx));
        break;
      }
      html += view.safeText(text.slice(idx, found));
      html += `<mark>${view.safeText(text.slice(found, found + query.length))}</mark>`;
      idx = found + query.length;
    }
    return html;
  }

  async function runSearch() {
    const input = $("#drawer-search-input");
    const list = $("#drawer-search-list");
    const status = $("#drawer-search-status");
    if (!input || !list) return;
    const query = input.value.trim();
    if (!query) {
      status.textContent = "输入关键词在全书正文中搜索";
      list.innerHTML = "";
      return;
    }
    const ctx = getReaderContext();
    if (!ctx.book) return;
    const session = ++searchSession;
    status.textContent = "正在检索…";
    list.innerHTML = "";
    try {
      const results = await ctx.searchBookContent(query, (done, total) => {
        if (session === searchSession) status.textContent = `正在检索 ${done} / ${total}…`;
      });
      if (session !== searchSession) return;
      if (!results.length) {
        status.textContent = "未找到匹配内容";
        list.innerHTML = `<div class="drawer-empty">换个关键词试试</div>`;
        return;
      }
      const truncated = results.length >= 100 ? "（仅展示前 100 条）" : "";
      status.textContent = `找到 ${results.length} 条结果${truncated}`;
      list.innerHTML = results.map((item, idx) => `<button class="drawer-search-item" type="button" data-search-idx="${idx}"><div class="drawer-search-chapter">${view.safeText(item.chapterTitle)}</div><p class="drawer-search-snippet">${highlightKeywordHtml(item.snippet, query)}</p></button>`).join("");
      list._results = results;
      list._query = query;
    } catch (error) {
      if (session !== searchSession) return;
      status.textContent = error.message || "搜索失败";
    }
  }

  function bindEvents() {
    $("#open-toc-drawer")?.addEventListener("click", () => open("toc"));
    $("#close-reader-drawer")?.addEventListener("click", close);
    $("#reader-drawer-backdrop")?.addEventListener("click", close);
    document.querySelectorAll(".drawer-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => setTab(btn.dataset.drawerTab));
    });
    $("#drawer-toc-search")?.addEventListener("input", renderToc);
    $("#drawer-toc-reverse")?.addEventListener("click", () => {
      tocReversed = !tocReversed;
      $("#drawer-toc-reverse").classList.toggle("active", tocReversed);
      $("#drawer-toc-reverse").textContent = tocReversed ? "↓ 正序" : "↑ 倒序";
      renderToc();
    });
    $("#drawer-toc-list")?.addEventListener("click", async (event) => {
      const btn = event.target.closest(".drawer-toc-item");
      if (!btn) return;
      const ctx = getReaderContext();
      close();
      try {
        await ctx.selectChapter(btn.dataset.tocValue);
      } catch (error) {
        view.notify(error.message);
      }
    });
    $("#drawer-add-bookmark")?.addEventListener("click", () => {
      const ctx = getReaderContext();
      const added = ctx.addCurrentBookmark?.();
      if (added) {
        renderBookmarks();
        view.notify("已添加书签");
      } else if (ctx.book) {
        view.notify("当前位置已有书签");
      }
    });
    $("#drawer-bookmark-list")?.addEventListener("click", async (event) => {
      const delBtn = event.target.closest("[data-bookmark-del]");
      const ctx = getReaderContext();
      if (delBtn && ctx.book) {
        profiles.removeBookmark(ctx.book, delBtn.dataset.bookmarkDel);
        renderBookmarks();
        ctx.refreshHighlights?.();
        return;
      }
      const jumpBtn = event.target.closest(".drawer-bookmark-jump");
      if (!jumpBtn || !ctx.book) return;
      const bm = profiles.getBookmarks(ctx.book).find((item) => item.id === jumpBtn.dataset.bookmarkId);
      if (!bm) return;
      close();
      await ctx.jumpToBookmark(bm);
    });
    $("#drawer-search-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      runSearch();
    });
    $("#drawer-search-list")?.addEventListener("click", async (event) => {
      const btn = event.target.closest(".drawer-search-item");
      if (!btn) return;
      const list = $("#drawer-search-list");
      const item = list._results?.[Number(btn.dataset.searchIdx)];
      if (!item) return;
      close();
      await getReaderContext().jumpToSearchResult(item, list._query);
    });
  }

  return { open, close, isOpen, setTab, renderToc, renderBookmarks, bindEvents };
};
