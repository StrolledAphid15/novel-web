window.YeJian.createSync = function ({ state, storage, profiles, view, reading, onSelectBook }) {
  const { cloudContent, isCloudContent, isLegacyDemoBook, isLegacyDemoDescriptor, contentHash, bookContentHash, bookMetadata, cloudBookPath, GITHUB_MANIFEST_PATH, GITHUB_READERS_INDEX_PATH, GITHUB_BOOKS_BRANCH, LEGACY_READER_IDS, readerBranchName, readerFilePath, normalizeReader, isEmptyPlaceholderReader } = window.YeJian.model;
  const { mergeTombstones, planBookSync, planLibrarySync, mergeLibraryResults, mergeReaderState, readerChanged, createManifest, manifestChanged, localChanges, mergeReadersIndex, readersIndexChanged } = window.YeJian.syncModel;
  const activeBook = () => window.YeJian.model.activeBook(state);
  const cloudDescriptor = (id) => window.YeJian.model.cloudDescriptor(state, id);
  const isLocalBook = (id) => window.YeJian.model.isLocalBook(state, id);
  const saveReaders = () => profiles.saveReaders();
  const saveCloudCatalog = () => storage.saveCloudCatalog(state.cloudCatalog);
  const SYNC_LOCK_TTL = 30000;
  const SYNC_CONFLICT_RETRIES = 4;
  const syncOwner = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let syncInProgress = false;
  let syncPending = false;
  let manifestConflictRetries = 0;
  let syncRunId = 0;
  let syncLockTimer = null;

  function acquireSyncLock() {
    const now = Date.now();
    try {
      const current = storage.loadSyncLock();
      if (current?.owner !== syncOwner && current?.updatedAt && now - current.updatedAt < SYNC_LOCK_TTL) return false;
      storage.saveSyncLock({ owner: syncOwner, updatedAt: now });
      return true;
    } catch {
      return true;
    }
  }

  function refreshSyncLock() {
    try {
      const current = storage.loadSyncLock();
      if (current?.owner === syncOwner) storage.saveSyncLock({ owner: syncOwner, updatedAt: Date.now() });
    } catch {
      // A failed heartbeat must not interrupt an active sync.
    }
  }

  function releaseSyncLock() {
    clearInterval(syncLockTimer);
    syncLockTimer = null;
    try {
      const current = storage.loadSyncLock();
      if (current?.owner === syncOwner) storage.saveSyncLock(null);
    } catch {
      // The TTL will release a lock if localStorage is unavailable.
    }
  }

  async function downloadCloudBook(id) {
    if (isLocalBook(id)) {
      await onSelectBook(id);
      return;
    }
    if (navigator.onLine === false) throw new Error("这本书尚未下载到本机，请联网后下载");
    const { repository, token, sourceBranch } = storage.loadGitHubConfig();
    const client = window.YeJian.createGithub({ repository, token, storage });
    const branch = GITHUB_BOOKS_BRANCH;
    if (!repository || !token) throw new Error("请先在同步设置中连接 GitHub");
    await client.ensureGitHubBranch(branch, sourceBranch);
    let descriptor = cloudDescriptor(id);
    if (!descriptor) throw new Error("云端书籍目录中没有这本书");
    if (isLegacyDemoDescriptor(descriptor)) throw new Error("这本遗留演示书已停用，请重新同步目录");
    view.setLocalStatus(`正在下载《${descriptor.title}》`);
    view.setCloudDownloadProgress(id, 0);
    try {
      const manifestRead = await client.readGitHubJson(GITHUB_MANIFEST_PATH, branch);
      const freshDescriptor = manifestRead?.value?.books?.find((book) => book.id === id);
      if (manifestRead?.value && !freshDescriptor) throw new Error(`《${descriptor.title}》已从云端书库删除，请重新同步目录`);
      if (freshDescriptor) {
        descriptor = freshDescriptor;
        if (isLegacyDemoDescriptor(descriptor)) throw new Error("这本遗留演示书已停用，请重新同步目录");
        state.cloudCatalog = { ...state.cloudCatalog, ...manifestRead.value };
        saveCloudCatalog();
        view.renderCloudCollection();
        view.setCloudDownloadProgress(id, 0);
      }
      const contentRead = await client.readGitHubJson(cloudBookPath(descriptor, id), branch, { onProgress: (progress) => view.setCloudDownloadProgress(id, progress) });
      if (!contentRead) throw new Error(`云端缺少《${descriptor.title}》的书籍文件`);
      const actualHash = await contentHash(contentRead.value);
      if (actualHash !== descriptor.contentHash) {
        if (!isCloudContent(contentRead.value)) throw new Error(`《${descriptor.title}》的云端内容校验失败`);
        descriptor = { ...descriptor, contentHash: actualHash };
        state.cloudCatalog = { ...state.cloudCatalog, books: state.cloudCatalog.books.map((book) => book.id === id ? descriptor : book) };
        saveCloudCatalog();
        if (manifestRead?.value && manifestRead.sha) {
          const repairedManifest = { ...manifestRead.value, books: manifestRead.value.books.map((book) => book.id === id ? { ...book, contentHash: actualHash } : book) };
          try {
            await client.writeGitHubJson(GITHUB_MANIFEST_PATH, repairedManifest, branch, manifestRead.sha);
          } catch (error) {
            if (!error.isConflict) throw error;
          }
        }
      }
      const book = { ...descriptor, ...contentRead.value, fileSha: contentRead.sha };
      if (isLegacyDemoBook(book)) throw new Error("这本遗留演示书已停用，请重新同步目录");
      delete book.fileSha;
      await storage.saveBook(book);
      state.libraryRevision += 1;
      state.books = await storage.allBooks();
      view.renderShelf();
      view.renderCollection();
      view.renderCloudCollection();
      view.notify(`《${descriptor.title}》已下载到本机`);
      await onSelectBook(id);
    } finally {
      view.setLocalStatus("已连接 GitHub");
      view.renderCloudCollection();
    }
  }

  async function waitForSyncIdle(timeout = 60000) {
    const startedAt = Date.now();
    while (syncInProgress) {
      if (Date.now() - startedAt > timeout) throw new Error("当前同步仍在进行，请稍后再删除云端书籍");
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  async function removeCloudBook(id) {
    const descriptor = cloudDescriptor(id);
    if (!descriptor) throw new Error("云端书籍目录中没有这本书");
    if (!confirm(`从共享云端书库永久删除《${descriptor.title}》？\n\n这会删除云端书籍文件，并从所有设备移除这本书，同时删除所有读者对应的阅读记录。`)) return;
    if (!storage.loadGitHubConfig().repository || !storage.loadGitHubConfig().token) throw new Error("请先在同步设置中连接 GitHub");
    const deleted = storage.loadDeletedBooks();
    storage.saveDeletedBooks([...new Set([...deleted, id])]);
    view.notify(`正在从云端删除《${descriptor.title}》…`);
    await waitForSyncIdle();
    const synced = await syncToGitHub({ automatic: true });
    view.setView("cloud");
    if (!synced || state.cloudCatalog.books.some((book) => book.id === id)) throw new Error("云端删除未完成，请稍后重试");
    view.notify(`《${descriptor.title}》已从云端删除`);
  }

  async function syncReader(client, readerId, branch, remote, revision, removedIds, fallbackEntry = null) {
    window.dispatchEvent(new CustomEvent("yejian:flush-stats"));
    const localBase = state.readers[readerId] || normalizeReader(remote?.value, {
      id: readerId,
      name: fallbackEntry?.name || remote?.value?.name || readerId,
      createdAt: fallbackEntry?.createdAt || remote?.value?.createdAt || 0
    });
    const snapshot = JSON.parse(JSON.stringify(mergeReaderState(localBase, remote?.value, removedIds)));
    if (readerChanged(snapshot, remote?.value)) {
      await client.writeGitHubJson(readerFilePath(readerId), snapshot, branch, remote?.sha || null);
    }
    if (revision !== state.libraryRevision) { syncPending = true; return; }
    const isActive = readerId === state.activeReaderId;
    if (isActive) reading.saveProgress();
    const book = isActive ? activeBook() : null;
    const before = isActive ? JSON.stringify(profiles.readingState(book)) : "";
    const latestLocal = state.readers[readerId] || localBase;
    state.readers[readerId] = mergeReaderState(latestLocal, snapshot, removedIds);
    saveReaders();
    if (isActive && book && before !== JSON.stringify(profiles.readingState(book)) && view.isReading() && !removedIds.has(book.id)) {
      await reading.open(book);
    }
  }

  async function discoverLegacyReaders(client) {
    const discovered = [];
    const remoteCache = new Map();
    for (let i = 0; i < LEGACY_READER_IDS.length; i++) {
      const id = LEGACY_READER_IDS[i];
      const branch = readerBranchName(id);
      try {
        const remote = await client.readGitHubJson(readerFilePath(id), branch);
        if (remote?.value) {
          remoteCache.set(id, remote);
          discovered.push({
            id,
            name: String(remote.value.name || "").trim() || id,
            branch,
            createdAt: Number(remote.value.createdAt) || (i + 1)
          });
        }
      } catch {
        // Legacy branch does not exist; ignore.
      }
    }
    return { discovered, remoteCache };
  }

  async function transferBooks(client, plan) {
    const results = [];
    const steps = [];
    for (let step of plan.steps) {
      let body = null;
      const loadBody = async () => {
        body ||= await storage.getBook(step.local.id);
        if (!body) throw new Error(`本机缺少《${step.local.title}》的正文，请重新下载或导入`);
        return body;
      };
      if (step.action === "hash") {
        const local = { ...step.local, contentHash: await bookContentHash(await loadBody()) };
        step = planBookSync(local, step.remote, plan.tombstones);
      }
      steps.push(step);
      const { action, local, remote } = step;
      if (action === "merge" || action === "delete") { await new Promise((resolve) => setTimeout(resolve, 0)); continue; }
      const path = remote?.filePath ? cloudBookPath(remote, local.id) : cloudBookPath(local, local.id);
      let fileSha = remote?.fileSha || null;
      if (action === "download") {
        const read = await client.readGitHubJson(path, GITHUB_BOOKS_BRANCH);
        if (!read) throw new Error(`云端缺少《${remote.title}》的书籍文件`);
        const hash = await contentHash(read.value);
        if (hash !== remote.contentHash && !isCloudContent(read.value)) throw new Error(`《${remote.title}》的云端内容校验失败`);
        results.push({ id: local.id, content: read.value, contentHash: hash, fileSha: read.sha });
        continue;
      }
      const existing = action === "publish" ? await client.readGitHubJson(path, GITHUB_BOOKS_BRANCH) : null;
      if (existing && await contentHash(existing.value) === local.contentHash) fileSha = existing.sha;
      else {
        const book = await loadBody();
        const saved = await client.putCloudFile(path, cloudContent(book), GITHUB_BOOKS_BRANCH, action === "publish" ? existing?.sha || null : undefined);
        fileSha = saved.content.sha;
      }
      results.push({ id: local.id, fileSha });
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return { plan: { ...plan, steps }, results };
  }

  async function syncToGitHub({ automatic = false } = {}) {
    if (syncInProgress) { syncPending = syncPending || automatic; return false; }
    const savedConfig = storage.loadGitHubConfig();
    const { repository, token, sourceBranch, crawlerRepo } = automatic ? savedConfig : view.readGitHubConfig();
    const client = window.YeJian.createGithub({ repository, token, storage });
    const branch = GITHUB_BOOKS_BRANCH;
    if (!repository || !token) {
      if (!automatic) {
        view.setSettingsPage?.("github");
        view.notify("请填写 GitHub 仓库和访问令牌");
      }
      return false;
    }
    if (!/^[^/]+\/[^/]+$/.test(repository)) {
      if (!automatic) {
        view.setSettingsPage?.("github");
        view.notify("仓库格式应为 owner/repository");
      }
      return false;
    }
    if (navigator.onLine === false) {
      view.setSyncFeedback("当前离线，联网后可同步");
      view.setLocalStatus("离线 · 可阅读本机书籍");
      if (!automatic) view.notify("当前离线，可继续阅读本机书籍，联网后再同步");
      return false;
    }
    if (!acquireSyncLock()) {
      syncPending = true;
      view.setSyncFeedback("本机另一个页面正在同步…");
      setTimeout(() => syncToGitHub({ automatic: true }), 2000);
      return false;
    }
    syncInProgress = true;
    syncLockTimer = setInterval(refreshSyncLock, 5000);
    const runId = ++syncRunId;
    storage.saveGitHubConfig({ repository, token, sourceBranch, crawlerRepo });
    const localConfigSnapshot = storage.loadGitHubConfig();
    view.updateSettingsSummary?.();
    view.setSyncFeedback(automatic ? "正在自动同步…" : "正在连接 GitHub…");
    try {
      await reading.saveProgress();
      if (runId !== syncRunId) return false;
      await client.ensureGitHubBranch(GITHUB_BOOKS_BRANCH, sourceBranch);
      view.setSyncFeedback("正在核对书架与读者档案…");
      const readersIndexRead = await client.readGitHubJson(GITHUB_READERS_INDEX_PATH, branch);
      let remoteReadersIndex = readersIndexRead?.value || null;
      let legacyRemoteCache = new Map();
      if (!remoteReadersIndex) {
        const legacy = await discoverLegacyReaders(client);
        legacyRemoteCache = legacy.remoteCache;
        if (legacy.discovered.length) {
          remoteReadersIndex = { version: 1, updatedAt: 0, config: { crawlerRepo: "", updatedAt: 0 }, readers: legacy.discovered, deleted: [] };
        }
      }
      const localDeletedReaders = storage.loadDeletedReaders();
      const { index: mergedReadersIndex, deletedIds: deletedReaderIds, config: mergedConfig } = mergeReadersIndex(state.readers, localDeletedReaders, remoteReadersIndex, localConfigSnapshot);
      if (mergedConfig.crawlerRepo !== localConfigSnapshot.crawlerRepo || mergedConfig.updatedAt > localConfigSnapshot.configUpdatedAt) {
        storage.saveGitHubConfig({ repository, token, sourceBranch, crawlerRepo: mergedConfig.crawlerRepo, configUpdatedAt: mergedConfig.updatedAt });
        const crawlerInput = document.querySelector("#github-crawler-repo");
        if (crawlerInput) crawlerInput.value = mergedConfig.crawlerRepo;
      }
      await Promise.all(mergedReadersIndex.readers.map((entry) => client.ensureGitHubBranch(entry.branch, sourceBranch)));
      const manifestRead = await client.readGitHubJson(GITHUB_MANIFEST_PATH, branch);
      let cloudManifest = manifestRead?.value || null;
      if (cloudManifest && (cloudManifest.version || 1) < 3) {
        cloudManifest = { ...cloudManifest, books: profiles.migrateLegacyData(cloudManifest.books || [], cloudManifest.settings, cloudManifest.settingsUpdatedAt) };
      }
      const revision = state.libraryRevision;
      const localDeleted = storage.loadDeletedBooks();
      const tombstones = mergeTombstones(cloudManifest, localDeleted, Date.now());
      const initialPlan = planLibrarySync(state.books, cloudManifest, tombstones);
      const { plan, results } = await transferBooks(client, initialPlan);
      const { books: syncedBooks, localBooks: syncedLocalBooks, removedIds } = mergeLibraryResults(plan, results);
      if (revision !== state.libraryRevision) { syncPending = true; return false; }
      for (const remote of plan.remoteBooks) {
        if (!tombstones.has(remote.id)) continue;
        const id = remote.id;
        await client.deleteCloudFile(cloudBookPath(remote, id), branch);
      }
      const activeIds = new Set(mergedReadersIndex.readers.map((entry) => entry.id));
      for (const entry of mergedReadersIndex.readers) {
        const remoteReader = legacyRemoteCache.has(entry.id)
          ? legacyRemoteCache.get(entry.id)
          : await client.readGitHubJson(readerFilePath(entry.id), entry.branch);
        await syncReader(client, entry.id, entry.branch, remoteReader, revision, removedIds, entry);
        if (revision !== state.libraryRevision) { syncPending = true; return false; }
      }
      for (const existingId of Object.keys(state.readers)) {
        if (deletedReaderIds.has(existingId) || (!activeIds.has(existingId) && isEmptyPlaceholderReader(state.readers[existingId]))) {
          delete state.readers[existingId];
        } else if (!activeIds.has(existingId)) {
          syncPending = true;
        }
      }
      for (const reader of Object.values(state.readers)) {
        for (const id of removedIds) delete reader.books[id];
      }
      const prevActiveReaderId = state.activeReaderId;
      if (state.preferredReaderId && state.readers[state.preferredReaderId]) {
        state.activeReaderId = state.preferredReaderId;
        state.preferredReaderId = "";
        storage.saveActiveReader(state.activeReaderId);
      } else if (!state.readers[state.activeReaderId]) {
        state.activeReaderId = mergedReadersIndex.readers[0]?.id || Object.keys(state.readers)[0];
        storage.saveActiveReader(state.activeReaderId);
      }
      saveReaders();
      const finalReadersIndex = {
        ...mergedReadersIndex,
        readers: mergedReadersIndex.readers
          .map((entry) => ({
            ...entry,
            name: state.readers[entry.id]?.name || entry.name,
            createdAt: state.readers[entry.id]?.createdAt || entry.createdAt || 0
          }))
          .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.id.localeCompare(b.id))
      };
      if (readersIndexChanged(finalReadersIndex, readersIndexRead?.value || null)) {
        const latestIndexSha = await client.readGitHubFileSha(GITHUB_READERS_INDEX_PATH, branch);
        if ((latestIndexSha || null) !== (readersIndexRead?.sha || null)) { syncPending = true; return false; }
        finalReadersIndex.updatedAt = Date.now();
        await client.writeGitHubJson(GITHUB_READERS_INDEX_PATH, finalReadersIndex, branch, latestIndexSha);
      }
      const pendingDeletedReaders = storage.loadDeletedReaders();
      for (const id of Object.keys(localDeletedReaders)) {
        if (pendingDeletedReaders[id] === localDeletedReaders[id]) delete pendingDeletedReaders[id];
      }
      storage.saveDeletedReaders(pendingDeletedReaders);
      const currentReader = state.readers[state.activeReaderId];
      reading.setTheme(currentReader.settings.theme, false);
      reading.setFontSize(Number(currentReader.settings.fontSize) || 18, false);
      reading.applyTypographySettings?.(false);
      view.renderReaders();
      view.updateSettingsSummary?.();
      window.dispatchEvent(new CustomEvent("yejian:stats-updated"));
      const manifest = createManifest(syncedBooks, tombstones, cloudManifest?.updatedAt || 0, cloudManifest?.folders);
      if (manifestChanged(manifest, cloudManifest)) {
        const latestManifestSha = await client.readGitHubFileSha(GITHUB_MANIFEST_PATH, branch);
        if ((latestManifestSha || null) !== (manifestRead?.sha || null)) { syncPending = true; return false; }
        manifest.updatedAt = Date.now();
        await client.writeGitHubJson(GITHUB_MANIFEST_PATH, manifest, branch, latestManifestSha);
      }
      state.cloudCatalog = { ...manifest, updatedAt: manifest.updatedAt || cloudManifest?.updatedAt || Date.now() };
      saveCloudCatalog();
      if (revision !== state.libraryRevision) { syncPending = true; return false; }
      const previousBook = activeBook();
      const changes = localChanges(state.books, syncedLocalBooks);
      if (changes.books.length || changes.deletedIds.length) await storage.applyBookChanges(changes.books, changes.deletedIds);
      if (revision !== state.libraryRevision) { syncPending = true; return; }
      state.books = syncedLocalBooks.map(bookMetadata);
      if (prevActiveReaderId !== state.activeReaderId && !view.isReading()) {
        const nextActiveId = state.readers[state.activeReaderId]?.activeBookId;
        state.activeBookId = state.books.find((book) => book.id === nextActiveId)?.id || state.books[0]?.id || "";
      }
      const currentBook = state.books.find((book) => book.id === state.activeBookId);
      if (!currentBook && view.isReading()) {
        reading.close();
        state.activeBookId = "";
        view.setView("library");
      } else if (currentBook && view.isReading() && (!previousBook || previousBook.id !== currentBook.id || previousBook.contentUpdatedAt !== currentBook.contentUpdatedAt || previousBook.metadataUpdatedAt !== currentBook.metadataUpdatedAt)) {
        state.activeBookId = currentBook.id;
        await reading.open(currentBook);
      }
      view.renderCloudCollection();
      const pendingDeleted = storage.loadDeletedBooks();
      const syncedDeleted = new Set(localDeleted);
      const remainingDeleted = pendingDeleted.filter((id) => !syncedDeleted.has(id));
      storage.saveDeletedBooks(remainingDeleted);
      manifestConflictRetries = 0;
      view.setSyncFeedback(`已同步 · ${new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`);
      view.setLocalStatus("已连接 GitHub");
      view.renderShelf();
      if (view.isLibrary()) view.renderCollection();
      if (!automatic) {
        view.closeSettings();
        if (!view.isReading()) {
          if (view.isCloud()) view.renderCloudCollection();
          else {
            view.setView("library");
            view.renderCollection();
          }
        }
        view.notify("书架已同步到 GitHub");
      }
      return true;
    } catch (error) {
      if (runId !== syncRunId) return false;
      const isConflict = Boolean(error.isConflict);
      manifestConflictRetries = isConflict ? manifestConflictRetries + 1 : 0;
      const willRetry = isConflict && manifestConflictRetries <= SYNC_CONFLICT_RETRIES;
      if (willRetry) {
        syncPending = true;
      } else {
        syncPending = false;
      }
      const reason = isConflict && !willRetry ? `与云端连续冲突 ${manifestConflictRetries} 次，已暂停重试，请稍后手动同步` : error.message;
      view.setSyncFeedback(willRetry ? `检测到云端更新，2 秒后重新合并（第 ${manifestConflictRetries} 次）` : reason);
      if (willRetry) {
        view.setLocalStatus("正在重新同步到 GitHub");
      } else if (automatic) {
        view.setLocalStatus("自动同步未完成，请在设置中手动连接");
      } else {
        view.notify(reason);
      }
      if (!willRetry) manifestConflictRetries = 0;
      return false;
    } finally {
      if (runId === syncRunId) {
        syncInProgress = false;
        if (syncPending) {
          syncPending = false;
          setTimeout(() => syncToGitHub({ automatic: true }), 2000);
        }
        releaseSyncLock();
      }
    }
  }

  function parseFanqieInput(rawInput) {
    const text = String(rawInput || "").trim();
    if (!text) return "";
    const idMatch = text.match(/(?:fanqienovel\.com\/page\/|[?&]book_id=|^)(\d+)(?:[/?&#\s]|$)/);
    if (idMatch) return idMatch[1];
    const urlMatch = text.match(/https?:\/\/[^\s"'<>]+/i);
    if (urlMatch) return urlMatch[0];
    return text.replace(/^《|》$/g, "").trim();
  }

  async function dispatchAndWaitCrawler({
    workflowFile,
    inputs = {},
    dispatchText,
    waitingText,
    inProgressText,
    queuedText,
    timeoutText,
    failLabel,
    timeoutMs = 240000
  }) {
    if (navigator.onLine === false) throw new Error("当前离线，请联网后再操作");
    const { repository, token, crawlerRepo } = storage.loadGitHubConfig();
    if (!token) {
      view.openSettings("github");
      throw new Error("请先在同步设置中连接 GitHub 并填写访问令牌");
    }
    if (!/^[^/]+\/[^/]+$/.test(crawlerRepo || "")) {
      view.openSettings("github");
      throw new Error("请先在同步设置中填写「番茄抓取仓库」（如 owner/noveldl）");
    }
    const client = window.YeJian.createGithub({ repository: repository || crawlerRepo, token, storage });
    const dispatchedAt = Date.now();
    view.setCloudCrawlStatus(dispatchText);
    await client.triggerWorkflow(crawlerRepo, workflowFile, "main", inputs);
    view.setCloudCrawlStatus(waitingText);
    let finishedRun = null;
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      const data = await client.listWorkflowRuns(crawlerRepo, workflowFile);
      const run = (data.workflow_runs || []).find((item) => Date.parse(item.created_at) >= dispatchedAt - 15000);
      if (!run) continue;
      if (run.status === "completed") { finishedRun = run; break; }
      view.setCloudCrawlStatus(run.status === "in_progress" ? inProgressText : queuedText);
    }
    if (!finishedRun) {
      view.setCloudCrawlStatus(timeoutText);
      return false;
    }
    if (finishedRun.conclusion !== "success") {
      view.setCloudCrawlStatus("");
      throw new Error(`${failLabel}失败（${finishedRun.conclusion || "failed"}），请到 GitHub Actions 查看日志`);
    }
    return true;
  }

  async function crawlFanqieUrl(rawInput) {
    const target = parseFanqieInput(rawInput);
    if (!target) throw new Error("请输入番茄书名、分享链接或数字书号");
    const completed = await dispatchAndWaitCrawler({
      workflowFile: "crawl-fanqie.yml",
      inputs: { book_id: target },
      dispatchText: "正在派发番茄抓取任务…",
      waitingText: "已派发任务，等待 GitHub Actions 执行…",
      inProgressText: "正在分批高速抓取到最新章节…",
      queuedText: "抓取任务排队中…",
      timeoutText: "抓取任务仍在后台运行，请稍后点击“同步”查看",
      failLabel: "番茄抓取任务",
      timeoutMs: 240000
    });
    if (!completed) return false;
    view.setCloudCrawlStatus("抓取完成，正在同步书库…");
    state.activeCloudFolder = "番茄";
    await syncToGitHub({ automatic: true });
    view.setCloudCrawlStatus("已同步到「番茄」文件夹");
    view.notify("番茄小说已抓取并同步到云端");
    return true;
  }

  async function checkFanqieUpdates() {
    const beforeCounts = new Map(
      (state.cloudCatalog.books || [])
        .filter((book) => String(book.id || "").startsWith("fanqie-"))
        .map((book) => [book.id, Number(book.chapterCount) || 0])
    );
    const completed = await dispatchAndWaitCrawler({
      workflowFile: "crawl.yml",
      inputs: {},
      dispatchText: "正在触发番茄追更检查…",
      waitingText: "已派发检查任务，等待 GitHub Actions 执行…",
      inProgressText: "正在检查番茄更新并抓取新章节…",
      queuedText: "更新检查任务排队中…",
      timeoutText: "更新检查仍在后台运行，请稍后点击“同步”查看",
      failLabel: "番茄更新检查",
      timeoutMs: 240000
    });
    if (!completed) return false;
    view.setCloudCrawlStatus("检查完成，正在同步书库…");
    await syncToGitHub({ automatic: true });
    let addedBooks = 0;
    let addedChapters = 0;
    for (const book of state.cloudCatalog.books || []) {
      if (!String(book.id || "").startsWith("fanqie-")) continue;
      const diff = (Number(book.chapterCount) || 0) - (beforeCounts.get(book.id) || 0);
      if (diff > 0) {
        addedBooks += 1;
        addedChapters += diff;
      }
    }
    const summary = addedChapters > 0
      ? `更新完成：${addedBooks} 本书新增 ${addedChapters} 章`
      : "检查完成，番茄书库已是最新";
    view.setCloudCrawlStatus(summary);
    view.notify(summary);
    return true;
  }

  return { run: syncToGitHub, downloadCloudBook, removeCloudBook, crawlFanqieUrl, checkFanqieUpdates };
};
