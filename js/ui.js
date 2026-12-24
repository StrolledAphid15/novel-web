window.YeJian.createUi = function ({ state, storage, profiles }) {
  const { LOCAL_FOLDER, bookFolder } = window.YeJian.model;
  const isLocalBook = (id) => window.YeJian.model.isLocalBook(state, id);
  const $ = (selector) => document.querySelector(selector);
  let toastTimer;

  function notify(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("visible"), 2600);
  }

  function safeText(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }

  function renderReaders() {
    const readerList = Object.values(state.readers).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.id.localeCompare(b.id));
    const current = state.readers[state.activeReaderId] || readerList[0];
    const switcher = $("#reader-switcher");
    if (switcher) {
      switcher.innerHTML = readerList.map((reader) => {
        const active = reader.id === state.activeReaderId;
        return `<button class="reader-switch-btn${active ? " active" : ""}" type="button" data-reader-id="${safeText(reader.id)}" aria-pressed="${active ? "true" : "false"}">${safeText(reader.name)}</button>`;
      }).join("");
    }
    const nameInput = $("#reader-name");
    if (nameInput && current) nameInput.value = current.name;
    const deleteBtn = $("#delete-reader");
    if (deleteBtn) deleteBtn.disabled = readerList.length <= 1;
    if (current) {
      $("#collection-eyebrow").textContent = `${current.name} · 共用书库`;
      const readerSummary = $("#settings-reader-summary");
      if (readerSummary) readerSummary.textContent = current.name;
    }
  }

  function renderShelf() {
    $("#book-count").textContent = state.books.length;
    $("#cloud-book-count").textContent = state.cloudCatalog.books.length;
    const active = state.books.find((book) => book.id === state.activeBookId);
    const continueBtn = $("#nav-continue");
    if (continueBtn) {
      continueBtn.hidden = !active;
      continueBtn.title = active ? active.title : "";
    }
  }

  function bookProgressPercent(book) {
    const chapterCount = book.chapters?.length || book.chapterCount || 0;
    const progressState = profiles.readingState(book);
    if (!progressState.lastOpenedAt && !progressState.progress && !progressState.scrollProgress && !progressState.cfi) return 0;
    if (book.format === "text") return chapterCount ? Math.round((((Number(progressState.progress) || 0) + 1) / chapterCount) * 100) : 0;
    return Math.round((Number(progressState.progress) || 0) * 100);
  }

  function bookLastReadAt(book) {
    const progressState = profiles.readingState(book);
    const lastOpenedAt = Number(progressState.lastOpenedAt) || 0;
    const hasProgress = Boolean(progressState.progress || progressState.scrollProgress || progressState.cfi);
    const progressUpdatedAt = hasProgress ? (Number(progressState.progressUpdatedAt) || 0) : 0;
    return Math.max(lastOpenedAt, progressUpdatedAt);
  }

  function bookStatus(book) {
    const percent = bookProgressPercent(book);
    if (percent <= 0) return "unread";
    if (percent >= 100) return "finished";
    return "reading";
  }

  function updateFolderFilterOptions() {
    const select = $("#folder-filter");
    if (!select) return;
    const prev = select.value || "all";
    const folders = [...new Set(state.books.map((book) => bookFolder(book)))].sort((a, b) => a.localeCompare(b, "zh-CN"));
    select.innerHTML = `<option value="all">全部文件夹</option>` + folders.map((f) => `<option value="${safeText(f)}">${safeText(f)}</option>`).join("");
    select.value = folders.includes(prev) ? prev : "all";
  }

  function renderCollection() {
    if (state.libraryLoaded === false) {
      $("#collection-count").textContent = "正在载入本地书架…";
      $("#collection-grid").hidden = true;
      $("#collection-grid").innerHTML = "";
      $("#collection-empty").hidden = true;
      return;
    }
    updateFolderFilterOptions();
    const query = $("#collection-search").value.trim().toLocaleLowerCase();
    const statusFilter = document.querySelector("#status-filter-pills .filter-pill.active")?.dataset.statusFilter || "all";
    const folderFilter = $("#folder-filter")?.value || "all";
    const sortBy = $("#sort-select")?.value || "lastRead";

    const visibleBooks = [...state.books]
      .filter((book) => {
        if (query && !`${book.title} ${book.author || ""} ${bookFolder(book)}`.toLocaleLowerCase().includes(query)) return false;
        if (folderFilter !== "all" && bookFolder(book) !== folderFilter) return false;
        if (statusFilter !== "all" && bookStatus(book) !== statusFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const pinDiff = Number(profiles.isPinned(b)) - Number(profiles.isPinned(a));
        if (pinDiff) return pinDiff;
        if (sortBy === "title") return a.title.localeCompare(b.title, "zh-CN");
        if (sortBy === "updatedAt") return ((b.updatedAt || b.addedAt || 0) - (a.updatedAt || a.addedAt || 0));
        return (bookLastReadAt(b) - bookLastReadAt(a)) || ((b.addedAt || 0) - (a.addedAt || 0));
      });
    $("#collection-count").textContent = `${visibleBooks.length} 本书`;
    $("#collection-grid").hidden = visibleBooks.length === 0;
    $("#collection-empty").hidden = visibleBooks.length !== 0;
    const hasFilter = Boolean(query || statusFilter !== "all" || folderFilter !== "all");
    $("#collection-empty-title").textContent = state.books.length && hasFilter ? "没有找到匹配的书" : "这里还没有书";
    $("#collection-empty-copy").textContent = state.books.length && hasFilter ? "试试调整筛选条件或搜索关键词。" : "导入 TXT、Markdown 或 EPUB 开始阅读。";
    $("#collection-grid").innerHTML = visibleBooks.map((book) => {
      const chapterCount = book.chapters?.length || book.chapterCount || 0;
      const percent = bookProgressPercent(book);
      const pinned = profiles.isPinned(book);
      const format = book.format === "epub" ? "EPUB" : book.title.match(/\.md$/i) ? "MD" : "TXT";
      const meta = [book.author || "未知作者", bookFolder(book), ...(book.format === "text" && chapterCount ? [`${chapterCount} 章`] : [])].join(" · ");
      return `<article class="collection-card${pinned ? " is-pinned" : ""}"><button class="collection-open" data-book-id="${safeText(book.id)}" aria-label="阅读：${safeText(book.title)}"><span class="collection-cover"><span>${safeText(book.title.slice(0, 1))}</span><small>${format}</small></span><span class="collection-card-copy"><strong>${pinned ? `<span class="pin-badge">置顶</span>` : ""}${safeText(book.title)}</strong><span class="collection-author">${safeText(meta)}</span><span class="collection-progress"><span><i style="width:${Math.min(100, percent)}%"></i></span><small>${percent}%</small></span></span></button><span class="collection-card-actions"><button class="text-button book-pin" data-book-id="${safeText(book.id)}">${pinned ? "取消置顶" : "置顶"}</button><button class="text-button book-edit" data-book-id="${safeText(book.id)}">编辑</button><button class="text-button book-delete" data-book-id="${safeText(book.id)}">移出设备</button></span></article>`;
    }).join("");
  }

  function renderCloudBookCard(book, { showFolder = false } = {}) {
    const chapterCount = book.chapters?.length || book.chapterCount || 0;
    const percent = bookProgressPercent(book);
    const format = book.format === "epub" ? "EPUB" : book.title.match(/\.md$/i) ? "MD" : "TXT";
    const local = isLocalBook(book.id);
    const folder = showFolder ? bookFolder(book) : "";
    const status = folder ? `${folder} · ${local ? "已在本机" : "下载到本机"}` : (local ? "已在本机" : "下载到本机");
    const meta = [book.author || "未知作者", ...(book.format === "text" && chapterCount ? [`${chapterCount} 章`] : [])].join(" · ");
    return `<article class="collection-card cloud-card"><button class="collection-open cloud-book-open" data-book-id="${safeText(book.id)}" aria-label="${local ? "打开" : "下载并打开"}：${safeText(book.title)}"><span class="collection-cover"><span>${safeText(book.title.slice(0, 1))}</span><small>${format}</small><span class="cloud-download-overlay" hidden><span class="download-ring"><span>0%</span></span></span></span><span class="collection-card-copy"><strong>${safeText(book.title)}</strong><span class="collection-author">${safeText(meta)}</span><span class="cloud-book-status">${safeText(status)}</span><span class="collection-progress"><span><i style="width:${Math.min(100, percent)}%"></i></span><small>${percent}%</small></span></span></button><span class="collection-card-actions"><button class="text-button cloud-book-delete" data-book-id="${safeText(book.id)}">删除云端</button></span></article>`;
  }

  function renderCloudFolders(allBooks, declaredFolders) {
    const grouped = new Map();
    for (const name of declaredFolders) grouped.set(name, []);
    for (const book of allBooks) {
      const key = bookFolder(book);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(book);
    }
    const preferredOrder = new Map([["番茄", 0], [LOCAL_FOLDER, 1]]);
    const folders = [...grouped.entries()]
      .filter(([key, items]) => key !== LOCAL_FOLDER || items.length > 0 || declaredFolders.includes(LOCAL_FOLDER))
      .sort(([a], [b]) => {
        const pa = preferredOrder.has(a) ? preferredOrder.get(a) : 99;
        const pb = preferredOrder.has(b) ? preferredOrder.get(b) : 99;
        if (pa !== pb) return pa - pb;
        return a.localeCompare(b, "zh-CN");
      })
      .map(([key, items]) => ({
        key,
        label: key,
        count: items.length,
        localCount: items.filter((book) => isLocalBook(book.id)).length,
        preview: items.slice(0, 2).map((book) => `《${book.title}》`).join(" ") || "暂无书籍"
      }));
    $("#cloud-collection-eyebrow").textContent = "共用目录 · 云端";
    $("#cloud-collection-title").textContent = "云端书库";
    $("#cloud-folder-back").hidden = true;
    $("#cloud-crawl-form").hidden = false;
    if (!$("#cloud-view").hidden) $("#crumb-title").textContent = "文件夹";
    $("#cloud-collection-count").textContent = `${folders.length} 个文件夹 · ${allBooks.length} 本书`;
    $("#cloud-collection-grid").hidden = folders.length === 0;
    $("#cloud-collection-empty").hidden = folders.length !== 0;
    $("#cloud-empty-title").textContent = "还没有云端书籍";
    $("#cloud-empty-copy").textContent = "连接 GitHub 并同步，或先导入书籍。";
    $("#cloud-collection-grid").innerHTML = folders.map((folder) => `<article class="collection-card cloud-folder-card"><button class="collection-open cloud-folder-open" data-cloud-folder="${safeText(folder.key)}" aria-label="打开文件夹：${safeText(folder.label)}"><span class="collection-cover cloud-folder-cover"><span>${safeText(folder.label.slice(0, 1))}</span><small>DIR</small></span><span class="collection-card-copy"><strong>${safeText(folder.label)}</strong><span class="collection-author">${safeText(folder.preview)}</span><span class="cloud-book-status">${folder.count} 本书 · 已下载 ${folder.localCount} 本</span></span></button></article>`).join("");
  }

  function renderCloudCollection() {
    const query = $("#cloud-search").value.trim().toLocaleLowerCase();
    const allBooks = [...state.cloudCatalog.books].sort((a, b) => (b.addedAt || b.updatedAt || 0) - (a.addedAt || a.updatedAt || 0));
    const declaredFolders = Array.isArray(state.cloudCatalog.folders) ? state.cloudCatalog.folders.map((name) => String(name || "").trim()).filter(Boolean) : [];
    const hasFolders = declaredFolders.length > 0 || allBooks.length > 0;
    if (!hasFolders) state.activeCloudFolder = null;
    if (hasFolders && state.activeCloudFolder === null && !query) {
      renderCloudFolders(allBooks, declaredFolders);
      return;
    }
    const inFolder = hasFolders && state.activeCloudFolder !== null;
    const baseBooks = inFolder ? allBooks.filter((book) => bookFolder(book) === state.activeCloudFolder) : allBooks;
    const visibleBooks = baseBooks.filter((book) => `${book.title} ${book.author || ""} ${bookFolder(book)}`.toLocaleLowerCase().includes(query));
    $("#cloud-collection-eyebrow").textContent = inFolder ? "云端书库 · 文件夹" : query ? "云端书库 · 搜索结果" : "共用目录 · 云端";
    $("#cloud-collection-title").textContent = inFolder ? state.activeCloudFolder : "云端书库";
    $("#cloud-folder-back").hidden = !inFolder;
    $("#cloud-crawl-form").hidden = inFolder && state.activeCloudFolder !== "番茄";
    if (!$("#cloud-view").hidden) $("#crumb-title").textContent = inFolder ? state.activeCloudFolder : (query ? "搜索结果" : "文件夹");
    $("#cloud-collection-count").textContent = `${visibleBooks.length} 本书`;
    $("#cloud-collection-grid").hidden = visibleBooks.length === 0;
    $("#cloud-collection-empty").hidden = visibleBooks.length !== 0;
    $("#cloud-empty-title").textContent = query ? "没有找到匹配的云端书籍" : inFolder ? "这个文件夹里还没有书" : "还没有云端书籍";
    $("#cloud-empty-copy").textContent = query ? "试试其他书名、作者或文件夹名。" : inFolder ? "等待定时同步或返回上级查看其他文件夹。" : "连接 GitHub 并同步，或先导入书籍。";
    $("#cloud-collection-grid").innerHTML = visibleBooks.map((book) => renderCloudBookCard(book, { showFolder: hasFolders && !inFolder })).join("");
  }

  function openBookEditor(id) {
    const book = state.books.find((item) => item.id === id);
    if (!book) return;
    $("#edit-book-id").value = book.id;
    $("#edit-book-title").value = book.title;
    $("#edit-book-author").value = book.author || "";
    const folderInput = $("#edit-book-folder");
    if (folderInput) folderInput.value = bookFolder(book);
    $("#replace-book-file").value = "";
    $("#edit-book-dialog").showModal();
  }

  function setView(view) {
    document.querySelectorAll("[data-view]").forEach((item) => item.classList.toggle("active", item.dataset.view === view));
    const inLibrary = view === "library";
    const inCloud = view === "cloud";
    $("#nav-continue").classList.toggle("active", !inLibrary && !inCloud);
    $("#collection-view").hidden = !inLibrary;
    $("#cloud-view").hidden = !inCloud;
    $(".reader-stage").hidden = inLibrary || inCloud;
    const mainArea = document.querySelector(".main-area");
    mainArea.classList.remove("theme-paper", "theme-warm", "theme-night");
    if (!inLibrary && !inCloud) mainArea.classList.add(`theme-${state.activeTheme}`);
    $("#view-title").textContent = inCloud ? "云端书库" : inLibrary ? "我的书架" : "正在阅读";
    if (inLibrary) {
      $("#crumb-title").textContent = "共用书库";
      renderCollection();
    }
    if (inCloud) renderCloudCollection();
    window.dispatchEvent(new CustomEvent("yejian:view-change", { detail: { view } }));
  }

  function setCloudDownloadProgress(id, progress) {
    const overlay = $(`#cloud-collection-grid [data-book-id="${CSS.escape(id)}"] .cloud-download-overlay`);
    if (!overlay) return;
    overlay.hidden = false;
    const percent = progress == null ? null : Math.round(Math.min(1, Math.max(0, progress)) * 100);
    overlay.style.setProperty("--download-progress", percent == null ? "25%" : `${percent}%`);
    overlay.querySelector(".download-ring span").textContent = percent == null ? "…" : `${percent}%`;
  }

  const SETTINGS_PAGES = {
    root: { eyebrow: "偏好设置", title: "阅读与同步" },
    github: { eyebrow: "阅读与同步", title: "GitHub 配置" },
    reader: { eyebrow: "阅读与同步", title: "读者档案" }
  };

  function setSettingsPage(page = "root") {
    const target = SETTINGS_PAGES[page] ? page : "root";
    const meta = SETTINGS_PAGES[target];
    $("#settings-dialog").dataset.page = target;
    $("#settings-eyebrow").textContent = meta.eyebrow;
    $("#settings-title").textContent = meta.title;
    $("#settings-back").hidden = target === "root";
    document.querySelectorAll("[data-settings-page]").forEach((panel) => {
      panel.hidden = panel.dataset.settingsPage !== target;
    });
  }

  function updateSettingsSummary() {
    const { repository, token } = storage.loadGitHubConfig();
    const repoSummary = $("#settings-github-summary");
    if (repoSummary) repoSummary.textContent = repository || "未配置";
    const syncDot = $("#settings-sync-dot");
    if (syncDot) syncDot.classList.toggle("connected", Boolean(repository && token));
    const readerSummary = $("#settings-reader-summary");
    if (readerSummary && state.readers[state.activeReaderId]) {
      readerSummary.textContent = state.readers[state.activeReaderId].name;
    }
  }

  function openSettings(page = "root") {
    renderReaders();
    const config = storage.loadGitHubConfig();
    $("#github-repository").value = config.repository;
    $("#github-branch").value = config.sourceBranch;
    $("#github-token").value = config.token;
    $("#github-crawler-repo").value = config.crawlerRepo;
    const bossSelect = $("#boss-key-select");
    if (bossSelect) bossSelect.value = state.readers[state.activeReaderId]?.settings?.bossKey || "Alt+B";
    updateSettingsSummary();
    setSettingsPage(typeof page === "string" ? page : "root");
    if (!$("#settings-dialog").open) $("#settings-dialog").showModal();
  }

  function readGitHubConfig() {
    return {
      repository: $("#github-repository").value.trim(),
      token: $("#github-token").value.trim(),
      sourceBranch: ($("#github-branch").value || "main").trim(),
      crawlerRepo: $("#github-crawler-repo").value.trim()
    };
  }

  function setSyncFeedback(message) { $("#sync-feedback").textContent = message; }
  function setCloudCrawlStatus(message) { $("#cloud-crawl-status").textContent = message; }
  function setLocalStatus(message) { $("#local-status").textContent = message; }
  function isReading() { return !$(".reader-stage").hidden; }
  function isLibrary() { return !$("#collection-view").hidden; }
  function isCloud() { return !$("#cloud-view").hidden; }
  function closeSettings() { $("#settings-dialog").close(); }
  function closeBookEditor() { $("#edit-book-dialog").close(); }

  return { notify, safeText, renderReaders, renderShelf, renderCollection, renderCloudCollection, openBookEditor, setView, setCloudDownloadProgress, openSettings, setSettingsPage, updateSettingsSummary, readGitHubConfig, setSyncFeedback, setCloudCrawlStatus, setLocalStatus, isReading, isLibrary, isCloud, closeSettings, closeBookEditor };
};
