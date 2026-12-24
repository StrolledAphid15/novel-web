(() => {
  const storage = window.YeJian.createStorage();
  const state = { books: [], cloudCatalog: { version: 3, updatedAt: 0, books: [], deleted: [] }, activeCloudFolder: null, activeBookId: "", readers: {}, activeReaderId: storage.loadActiveReader(), preferredReaderId: "", fontSize: 18, activeTheme: "paper", libraryRevision: 0, libraryLoaded: false };
  const profiles = window.YeJian.createProfiles({ state, storage });
  const view = window.YeJian.createUi({ state, storage, profiles });
  const reading = window.YeJian.createReader({ state, storage, profiles, view });
  const library = window.YeJian.createLibrary({ state, storage, profiles, view, reading, onReaderChanged: applyReader });
  const sync = window.YeJian.createSync({ state, storage, profiles, view, reading, onSelectBook: library.selectBook });
  const heatmap = window.YeJian.createHeatmap({ storage, profiles, view });
  const bossKey = window.YeJian.createBossKey({ state, profiles, view });
  let switchingReader = false;
  const { normalizeReader, emptyReader, isLegacyDemoBook, isLegacyDemoDescriptor, DEMO_BOOK_ID, DEFAULT_READER, READING_FIELDS, isValidReaderId, createReaderId } = window.YeJian.model;
  const saveReaders = () => profiles.saveReaders();
  const $ = (selector) => document.querySelector(selector);

  function applyReader() {
    const reader = state.readers[state.activeReaderId];
    reading.setTheme(["paper", "warm", "night"].includes(reader.settings.theme) ? reader.settings.theme : "paper", false);
    reading.setFontSize(Number(reader.settings.fontSize) || 18, false);
    reading.applyTypographySettings(false);
    state.activeBookId = state.books.find((book) => book.id === reader.activeBookId)?.id || state.books[0]?.id || "";
    view.renderReaders();
  }

  async function switchReader(id) {
    if (switchingReader || id === state.activeReaderId || !state.readers[id]) return;
    switchingReader = true;
    const setSwitchDisabled = (disabled) => {
      document.querySelectorAll("#reader-switcher .reader-switch-btn").forEach((btn) => { btn.disabled = disabled; });
    };
    setSwitchDisabled(true);
    try {
      heatmap.flushSeconds();
      await reading.saveProgress();
      reading.close();
      view.setView("library");
      state.activeReaderId = id;
      storage.saveActiveReader(id);
      applyReader();
      view.renderShelf();
      view.renderCollection();
      heatmap.render();
      $("#crumb-title").textContent = "共用书库";
      view.notify(`已切换到${state.readers[id].name}`);
    } finally {
      switchingReader = false;
      setSwitchDisabled(false);
    }
  }

  async function createReader() {
    const input = $("#new-reader-name");
    const name = (input?.value || "").trim();
    if (!name) { view.notify("请输入新读者名字"); return; }
    let id = createReaderId();
    while (state.readers[id]) id = createReaderId();
    const now = Date.now();
    state.readers[id] = emptyReader({ id, name, createdAt: now });
    state.readers[id].nameUpdatedAt = now;
    saveReaders();
    if (input) input.value = "";
    await switchReader(id);
    view.notify(`已新建读者“${name}”`);
  }

  async function deleteCurrentReader() {
    const ids = Object.keys(state.readers);
    if (ids.length <= 1) { view.notify("至少需要保留一位读者"); return; }
    const current = state.readers[state.activeReaderId];
    if (!current) return;
    if (!confirm(`确定删除读者“${current.name}”？\n\n这会移除该读者的阅读进度、书签、设置和阅读足迹（同步后也会从私有仓库目录移除），不会影响共享书库和其他读者。`)) return;
    const nextId = ids.find((id) => id !== current.id);
    heatmap.flushSeconds();
    await reading.saveProgress();
    reading.close();
    view.setView("library");
    const deleted = storage.loadDeletedReaders();
    deleted[current.id] = Date.now();
    storage.saveDeletedReaders(deleted);
    delete state.readers[current.id];
    state.activeReaderId = nextId;
    storage.saveActiveReader(nextId);
    saveReaders();
    applyReader();
    view.renderShelf();
    view.renderCollection();
    heatmap.render();
    view.updateSettingsSummary();
    view.notify(`已删除读者“${current.name}”`);
  }

  function exportGitHubConfigFile() {
    const form = view.readGitHubConfig();
    const saved = storage.loadGitHubConfig();
    const repository = form.repository || saved.repository;
    const token = form.token || saved.token;
    const sourceBranch = form.sourceBranch || saved.sourceBranch || "main";
    const crawlerRepo = form.crawlerRepo || saved.crawlerRepo || "";
    if (!repository || !token) {
      view.notify("请先填写私有仓库和访问令牌后再导出");
      return;
    }
    const payload = {
      type: "yejian-github-config",
      version: 1,
      exportedAt: new Date().toISOString(),
      repository,
      sourceBranch,
      crawlerRepo,
      token,
      activeReaderId: state.activeReaderId
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "yejian-github-config.json";
    link.click();
    URL.revokeObjectURL(link.href);
    view.notify("配置文件已导出");
  }

  async function importGitHubConfigFile(file) {
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      throw new Error("配置文件不是有效的 JSON");
    }
    const repository = String(data?.repository || "").trim();
    const token = String(data?.token || "").trim();
    const sourceBranch = String(data?.sourceBranch || "main").trim() || "main";
    const crawlerRepo = String(data?.crawlerRepo || "").trim();
    const activeReaderId = String(data?.activeReaderId || "").trim();
    if (!repository || !token || !/^[^/]+\/[^/]+$/.test(repository)) {
      throw new Error("配置文件缺少有效的私有仓库或访问令牌");
    }
    storage.saveGitHubConfig({ repository, token, sourceBranch, crawlerRepo });
    $("#github-repository").value = repository;
    $("#github-branch").value = sourceBranch;
    $("#github-crawler-repo").value = crawlerRepo;
    $("#github-token").value = token;
    if (isValidReaderId(activeReaderId)) state.preferredReaderId = activeReaderId;
    view.updateSettingsSummary();
    view.notify("配置已导入，正在连接并同步…");
    await sync.run();
  }

  function bindEvents() {
    $("#collection-grid").addEventListener("click", (event) => {
      const button = event.target.closest("button[data-book-id]");
      if (!button) return;
      const id = button.dataset.bookId;
      if (button.classList.contains("book-pin")) {
        const book = state.books.find((item) => item.id === id);
        if (book) {
          const pinned = profiles.togglePinned(book);
          view.renderCollection();
          view.notify(pinned ? "已置顶" : "已取消置顶");
        }
      }
      else if (button.classList.contains("book-edit")) view.openBookEditor(id);
      else if (button.classList.contains("book-delete")) library.removeBook(id).catch((error) => view.notify(error.message));
      else library.selectBook(id).catch((error) => view.notify(error.message));
    });
    $("#cloud-collection-grid").addEventListener("click", (event) => {
      const folderButton = event.target.closest("button[data-cloud-folder]");
      if (folderButton) {
        state.activeCloudFolder = folderButton.dataset.cloudFolder;
        $("#cloud-search").value = "";
        view.renderCloudCollection();
        return;
      }
      const button = event.target.closest("button[data-book-id]");
      if (!button) return;
      const operation = button.classList.contains("cloud-book-delete") ? sync.removeCloudBook : sync.downloadCloudBook;
      operation(button.dataset.bookId).catch((error) => view.notify(error.message));
    });
    $("#cloud-folder-back").addEventListener("click", () => {
      state.activeCloudFolder = null;
      $("#cloud-search").value = "";
      view.renderCloudCollection();
    });
    const setCloudCrawlBusy = (busy) => {
      $("#cloud-crawl-submit").disabled = busy;
      $("#cloud-check-updates").disabled = busy;
    };
    $("#cloud-crawl-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const input = $("#cloud-crawl-url");
      setCloudCrawlBusy(true);
      try {
        const synced = await sync.crawlFanqieUrl(input.value);
        if (synced) input.value = "";
      } catch (error) {
        view.setCloudCrawlStatus("");
        view.notify(error.message);
      } finally {
        setCloudCrawlBusy(false);
      }
    });
    $("#cloud-check-updates").addEventListener("click", async () => {
      setCloudCrawlBusy(true);
      try {
        await sync.checkFanqieUpdates();
      } catch (error) {
        view.setCloudCrawlStatus("");
        view.notify(error.message);
      } finally {
        setCloudCrawlBusy(false);
      }
    });
    $("#reader-switcher").addEventListener("click", (event) => {
      const button = event.target.closest("button[data-reader-id]");
      if (!button) return;
      switchReader(button.dataset.readerId).catch((error) => view.notify(error.message));
    });
    $("#rename-reader").addEventListener("click", () => {
      const name = $("#reader-name").value.trim();
      if (!name) { view.notify("读者名字不能为空"); return; }
      state.readers[state.activeReaderId].name = name;
      state.readers[state.activeReaderId].nameUpdatedAt = Date.now();
      saveReaders();
      view.renderReaders();
      view.notify("读者名字已保存");
    });
    $("#create-reader")?.addEventListener("click", () => createReader().catch((error) => view.notify(error.message)));
    $("#new-reader-name")?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        createReader().catch((error) => view.notify(error.message));
      }
    });
    $("#delete-reader")?.addEventListener("click", () => deleteCurrentReader().catch((error) => view.notify(error.message)));
    $("#github-config-export")?.addEventListener("click", exportGitHubConfigFile);
    $("#github-config-import")?.addEventListener("click", () => $("#github-config-input")?.click());
    $("#github-config-input")?.addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      if (file) importGitHubConfigFile(file).catch((error) => view.notify(error.message)).finally(() => { event.target.value = ""; });
    });
    reading.bindEvents();
    bossKey.bindEvents();
    heatmap.startTracker();
    $("#status-filter-pills")?.addEventListener("click", (event) => {
      const pill = event.target.closest("[data-status-filter]");
      if (!pill) return;
      document.querySelectorAll("#status-filter-pills .filter-pill").forEach((b) => b.classList.toggle("active", b === pill));
      view.renderCollection();
    });
    $("#folder-filter")?.addEventListener("change", view.renderCollection);
    $("#sort-select")?.addEventListener("change", view.renderCollection);
    $(".brand").addEventListener("click", async (event) => {
      event.preventDefault();
      await reading.saveProgress();
      view.setView("library");
    });
    $("#file-input").addEventListener("change", (event) => library.importFiles(event.target.files).catch((error) => view.notify(error.message)).finally(() => { event.target.value = ""; }));
    $("#backup-input").addEventListener("change", (event) => { const file = event.target.files[0]; if (file) library.importBackup(file).catch((error) => view.notify(error.message)).finally(() => { event.target.value = ""; }); });
    $("#add-book-side").addEventListener("click", () => $("#file-input").click());
    $("#import-books").addEventListener("click", () => $("#file-input").click());
    $("#export-backup").addEventListener("click", () => library.downloadBackup().catch((error) => view.notify(error.message)));
    $("#import-backup").addEventListener("click", () => $("#backup-input").click());
    $("#sync-open").addEventListener("click", () => view.openSettings("root"));
    $("#settings-back").addEventListener("click", () => view.setSettingsPage("root"));
    document.querySelectorAll("[data-settings-target]").forEach((button) => {
      button.addEventListener("click", () => view.setSettingsPage(button.dataset.settingsTarget));
    });
    $("#github-crawler-repo").addEventListener("change", () => {
      storage.saveGitHubConfig({ ...storage.loadGitHubConfig(), crawlerRepo: view.readGitHubConfig().crawlerRepo });
      view.updateSettingsSummary();
    });
    $("#github-sync").addEventListener("click", () => sync.run());
    $("#github-sync-quick").addEventListener("click", () => sync.run());
    $("#font-down").addEventListener("click", () => reading.setFontSize(state.fontSize - 1));
    $("#font-up").addEventListener("click", () => reading.setFontSize(state.fontSize + 1));
    document.querySelectorAll(".theme-swatch").forEach((button) => button.addEventListener("click", () => reading.setTheme(button.dataset.theme)));
    $("#mobile-menu").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
    $(".main-area").addEventListener("click", (event) => {
      if (window.innerWidth <= 760 && $("#sidebar").classList.contains("open") && !event.target.closest("#mobile-menu")) {
        $("#sidebar").classList.remove("open");
      }
    });
    $("#nav-continue").addEventListener("click", () => {
      if (!state.activeBookId) return;
      library.selectBook(state.activeBookId).catch((error) => view.notify(error.message));
      if (window.innerWidth <= 760) $("#sidebar").classList.remove("open");
    });
    $("#collection-search").addEventListener("input", view.renderCollection);
    $("#cloud-search").addEventListener("input", view.renderCloudCollection);
    $("#collection-import").addEventListener("click", () => $("#file-input").click());
    $("#collection-empty-import").addEventListener("click", () => $("#file-input").click());
    $("#edit-book-form").addEventListener("submit", (event) => library.updateBook(event).catch((error) => view.notify(error.message)));
    $("#close-edit-book").addEventListener("click", () => $("#edit-book-dialog").close());
    $("#cancel-edit-book").addEventListener("click", () => $("#edit-book-dialog").close());
    $("#clear-library").addEventListener("click", () => library.clearLocalBooks().catch((error) => view.notify(error.message)));
    document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", async () => {
      await reading.saveProgress();
      view.setView(button.dataset.view);
      if (button.dataset.view === "library") heatmap.render();
      if (window.innerWidth <= 760) $("#sidebar").classList.remove("open");
    }));
  }

  async function loadLibrary() {
    state.books = await storage.allBooks();
    const savedReaders = storage.loadReaders();
    const cloudListedIds = new Set(state.cloudCatalog.books.map((book) => book.id));
    const demoIds = new Set([DEMO_BOOK_ID]);
    for (const book of state.books.filter(isLegacyDemoDescriptor)) {
      if (book.id === DEMO_BOOK_ID || isLegacyDemoBook(await storage.getBook(book.id))) {
        demoIds.add(book.id);
        await storage.deleteBook(book.id);
      }
    }
    for (const book of state.cloudCatalog.books.filter(isLegacyDemoDescriptor)) demoIds.add(book.id);
    state.books = state.books.filter((book) => !demoIds.has(book.id));
    const hadDemoReaderData = Object.values(state.readers).some((reader) => [...demoIds].some((id) => Object.hasOwn(reader.books, id)) || demoIds.has(reader.activeBookId));
    for (const reader of Object.values(state.readers)) {
      for (const id of demoIds) delete reader.books[id];
      if (demoIds.has(reader.activeBookId)) reader.activeBookId = "";
    }
    if (hadDemoReaderData) saveReaders();
    if (state.cloudCatalog.books.some((book) => demoIds.has(book.id))) {
      state.cloudCatalog = { ...state.cloudCatalog, books: state.cloudCatalog.books.filter((book) => !demoIds.has(book.id)) };
      storage.saveCloudCatalog(state.cloudCatalog);
    }
    const extraCloudDeletes = [...demoIds].filter((id) => id !== DEMO_BOOK_ID && cloudListedIds.has(id));
    if (extraCloudDeletes.length) storage.saveDeletedBooks([...new Set([...storage.loadDeletedBooks(), ...extraCloudDeletes])]);
    const legacyBooks = state.books.filter((book) => READING_FIELDS.some((key) => Object.hasOwn(book, key)));
    if (!savedReaders || legacyBooks.length) {
      const legacy = storage.loadLegacyPreferences();
      const cleaned = profiles.migrateLegacyData(legacyBooks, savedReaders ? null : legacy.settings, legacy.settingsUpdatedAt, savedReaders ? "" : legacy.savedBookId);
      if (cleaned.length) {
        await storage.applyBookChanges(cleaned);
        state.books = await storage.allBooks();
      }
    }
    applyReader();
    view.renderShelf();
  }

  async function init() {
    storage.clearLegacyCredentials();
    if ("serviceWorker" in navigator && location.protocol !== "file:") {
      navigator.serviceWorker.register("./sw.js").catch((error) => console.warn("Service Worker 注册失败：", error));
    }
    const stored = storage.loadReaders() || {};
    state.cloudCatalog = storage.loadCloudCatalog();
    const storedEntries = Object.entries(stored).filter(([id, val]) => isValidReaderId(id) && val && typeof val === "object");
    if (storedEntries.length) {
      for (const [id, val] of storedEntries) state.readers[id] = normalizeReader(val, { id, name: val.name || id });
    } else {
      state.readers[DEFAULT_READER.id] = emptyReader(DEFAULT_READER);
    }
    if (!state.readers[state.activeReaderId]) {
      state.activeReaderId = Object.keys(state.readers)[0];
      storage.saveActiveReader(state.activeReaderId);
    }
    profiles.migrateLegacyReadingStats();
    applyReader();
    view.renderShelf();
    reading.setTheme(state.activeTheme, false);
    reading.setFontSize(state.fontSize, false);
    bindEvents();
    view.setView("library");
    $("#crumb-title").textContent = "共用书库";
    try { await loadLibrary(); }
    catch (error) { view.notify(`书架读取失败：${error.message}`); }
    state.libraryLoaded = true;
    view.renderCollection();
    heatmap.render();
    if (storage.loadGitHubConfig().token && storage.loadGitHubConfig().repository) {
      const start = () => sync.run({ automatic: true }).catch((error) => { $("#sync-feedback").textContent = error.message; });
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(start, { timeout: 3000 });
      else setTimeout(start, 1500);
    }
  }

  init().catch((error) => view.notify(`阅读器启动失败：${error.message}`));
})();
