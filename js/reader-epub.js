window.YeJian.createEpubReader = function ({ state, storage, profiles, view, bindChapterGestures }) {
  const { flattenToc } = window.YeJian.model;
  const $ = (selector) => document.querySelector(selector);
  let epubBook = null;
  let rendition = null;
  let chapters = [];
  let activeChapter = 0;
  let currentEpubBookRecord = null;
  let readingSession = 0;
  let chapterNavigation = 0;
  let restoringPosition = false;
  let librariesPromise = null;

  function loadLibraries() {
    if (window.JSZip && window.ePub) return Promise.resolve();
    if (!librariesPromise) {
      const urls = ["./vendor/jszip-3.10.1.min.js", "./vendor/epub-0.3.93.min.js"];
      librariesPromise = urls.reduce((promise, url) => promise.then(() => new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = url;
        script.async = true;
        script.addEventListener("load", resolve, { once: true });
        script.addEventListener("error", () => { script.remove(); reject(new Error("EPUB 阅读组件缺失，请联网刷新一次以完成离线缓存")); }, { once: true });
        document.head.append(script);
      })), Promise.resolve()).then(() => {
        if (!window.JSZip || !window.ePub) throw new Error("EPUB 阅读组件未正确加载，请刷新页面重试。");
      }).catch((error) => { librariesPromise = null; throw error; });
    }
    return librariesPromise;
  }

  const scrollContainers = () => [rendition?.manager?.container, $("#epub-host")];

  function setTheme(theme) {
    if (!rendition) return;
    const ink = theme === "night" ? "#dddcd2" : theme === "warm" ? "#453d34" : "#373833";
    const background = theme === "night" ? "#222623" : theme === "warm" ? "#f4f0e7" : "#fbfbf9";
    const link = theme === "night" ? "#a8c7b3" : "#476b5c";
    rendition.themes.default({
      body: { color: `${ink} !important`, background: `${background} !important` },
      "body *": { color: `${ink} !important`, "-webkit-text-fill-color": `${ink} !important` },
      "a, a *": { color: `${link} !important`, "-webkit-text-fill-color": `${link} !important` }
    });
  }

  function setFontSize(size) {
    rendition?.themes.fontSize(`${size}px`);
  }

  function applyTypography() {
    if (!rendition) return;
    const settings = state.readers[state.activeReaderId]?.settings || {};
    const lineHeight = Math.max(1.5, Math.min(2.6, Number(settings.lineHeight) || 2.1));
    const width = Math.max(560, Math.min(920, Number(settings.pageWidth) || 696));
    const fontKey = settings.fontFamily || "reading";
    const fontMap = {
      reading: "'YeJianReading', 'Noto Serif SC', serif",
      serif: "'Noto Serif SC', serif",
      sans: "'Noto Sans SC', sans-serif",
      system: "system-ui, sans-serif"
    };
    const host = $("#epub-host");
    if (host) host.style.maxWidth = `${width + 80}px`;
    rendition.themes.default({
      body: { "line-height": `${lineHeight} !important`, padding: "18px !important" },
      "body, body *": { "font-family": `${fontMap[fontKey] || fontMap.reading} !important` }
    });
  }

  function close() {
    readingSession += 1;
    chapterNavigation += 1;
    restoringPosition = false;
    $("#reader-loading").hidden = true;
    rendition?.destroy();
    rendition = null;
    epubBook?.destroy();
    epubBook = null;
    chapters = [];
    activeChapter = 0;
  }

  async function open(book) {
    close();
    currentEpubBookRecord = book;
    const session = readingSession;
    const isCurrent = () => session === readingSession;
    restoringPosition = true;
    $("#text-page").hidden = true;
    $("#epub-host").hidden = false;
    $("#epub-host").replaceChildren();
    $("#chapter-title").textContent = book.title;
    $("#book-author").textContent = book.author || "";
    $("#chapter-subtitle").textContent = $("#chapter-reading-time").textContent = $("#chapter-counter").textContent = "";
    $("#chapter-select").replaceChildren();
    $("#progress-chapter").textContent = book.title;
    $("#progress-percent").textContent = "";
    $("#progress-fill").style.width = "0%";
    $("#prev-chapter").disabled = $("#next-chapter").disabled = true;
    $("#reader-loading-text").textContent = "正在打开 EPUB…";
    $("#reader-loading").hidden = false;
    try {
      await loadLibraries();
      await new Promise(requestAnimationFrame);
      if (!isCurrent()) return;
      const currentBook = ePub(book.data);
      epubBook = currentBook;
      const contentVersion = book.contentUpdatedAt || book.updatedAt || book.addedAt || 0;
      await currentBook.ready;
      if (!isCurrent()) return;
      if (book.locations) currentBook.locations.load(book.locations);
      if (!isCurrent()) return;
      const [navigation, metadata] = await Promise.all([
        currentBook.loaded.navigation.catch(() => ({ toc: [] })),
        currentBook.loaded.metadata.catch(() => ({}))
      ]);
      if (!isCurrent()) return;
      if (metadata.creator && metadata.creator !== book.author) {
        book.author = metadata.creator;
        book.metadataUpdatedAt = Date.now();
        const stored = state.books.find((item) => item.id === book.id);
        if (stored) {
          state.libraryRevision += 1;
          stored.author = book.author;
          stored.metadataUpdatedAt = book.metadataUpdatedAt;
          await storage.saveBookMetadata(stored);
        }
      }
      if (!isCurrent()) return;
      const spineItems = currentBook.spine.spineItems || [];
      const toc = flattenToc(navigation.toc);
      chapters = toc.length ? toc : spineItems.map((item, index) => ({ href: item.href, label: `第 ${index + 1} 节` }));
      if (!chapters.length) throw new Error("这本 EPUB 没有可读取的章节。");
      $("#chapter-select").innerHTML = chapters.map((item) => `<option value="${view.safeText(item.href)}">${view.safeText(item.label)}</option>`).join("");
      $("#prev-chapter").disabled = true;
      $("#next-chapter").disabled = chapters.length < 2;
      const currentRendition = currentBook.renderTo("epub-host", { manager: "default", width: "100%", height: "100%", flow: "scrolled-doc" });
      rendition = currentRendition;
      currentRendition.themes.default({
        body: { "line-height": "2 !important", padding: "18px !important" },
        "body, body *": { "font-family": "'YeJianReading', serif !important" }
      });
      const readingFontUrl = new URL("./fonts/FZFWZHUZGDLMCJW.TTF", document.baseURI).href;
      currentRendition.hooks.content.register((contents) => {
        if (!isCurrent()) return;
        const style = contents.document.createElement("style");
        style.textContent = `@font-face { font-family: "YeJianReading"; src: url("${readingFontUrl}") format("truetype"); font-style: normal; font-weight: 400; } body, body * { font-family: "YeJianReading", serif !important; }`;
        (contents.document.head || contents.document.documentElement).append(style);
        bindChapterGestures(contents.document);
      });
      setFontSize(state.fontSize);
      setTheme(state.activeTheme);
      applyTypography();
      const locationPercent = (cfi) => {
        try {
          if (!currentBook.locations.length()) return null;
          const percent = currentBook.locations.percentageFromCfi(cfi);
          return Number.isFinite(percent) ? Math.min(1, Math.max(0, percent)) : null;
        } catch { return null; }
      };
      const updateLocation = (location) => {
        if (!isCurrent() || $(".reader-stage").hidden) return;
        const href = (location.start.href || "").split("#")[0];
        const spineHref = spineItems[location.start.index]?.href;
        const chapter = chapters.find((item) => item.href.split("#")[0] === href) || chapters.find((item) => item.href.split("#")[0] === spineHref) || chapters[0];
        activeChapter = chapters.indexOf(chapter);
        const exactPercent = locationPercent(location.start.cfi);
        const percent = exactPercent ?? (spineItems.length ? Math.min(1, (Number(location.start.index) + 1) / spineItems.length) : 0);
        const progressState = profiles.readingState(book);
        if (progressState.cfi !== location.start.cfi || (exactPercent != null && progressState.progress !== exactPercent)) {
          profiles.updateReadingState(book, { cfi: location.start.cfi, progress: exactPercent ?? progressState.progress ?? 0, progressUpdatedAt: Date.now() }, { defer: true });
        }
        $("#chapter-title").textContent = chapter.label;
        $("#chapter-select").value = chapter.href;
        const tocLabel = $("#toolbar-chapter-title");
        if (tocLabel) tocLabel.textContent = chapter.label;
        $("#chapter-counter").textContent = `${String(activeChapter + 1).padStart(2, "0")} / ${String(chapters.length).padStart(2, "0")}`;
        $("#prev-chapter").disabled = activeChapter === 0;
        $("#next-chapter").disabled = activeChapter >= chapters.length - 1;
        $("#book-author").textContent = book.author || "未知作者";
        $("#progress-fill").style.width = `${Math.round(percent * 100)}%`;
        $("#progress-percent").textContent = `${Math.round(percent * 100)}%`;
        $("#progress-chapter").textContent = chapter.label;
        const card = $(`#collection-grid [data-book-id="${CSS.escape(book.id)}"]`);
        if (card) {
          const progressBar = card.closest(".collection-card")?.querySelector(".collection-progress i");
          const progressLabel = card.closest(".collection-card")?.querySelector(".collection-progress small");
          if (progressBar) progressBar.style.width = `${Math.min(100, Math.round(percent * 100))}%`;
          if (progressLabel) progressLabel.textContent = `${Math.round(percent * 100)}%`;
        }
      };
      currentRendition.on("relocated", updateLocation);
      const generateLocations = async () => {
        await currentBook.locations.generate(1000);
        if (!isCurrent()) return;
        book.locations = currentBook.locations.save();
        await storage.saveBookLocations(book.id, book.locations, contentVersion);
      };
      const savedCfi = profiles.readingState(book).cfi;
      if (savedCfi) $("#reader-loading-text").textContent = "正在恢复阅读位置…";
      // CFI targets work without the full-book percentage index.
      try {
        await currentRendition.display(savedCfi || chapters[0].href);
      } catch (error) {
        if (!isCurrent()) return;
        if (!savedCfi) throw error;
        await currentRendition.display(chapters[0].href);
      }
      if (!isCurrent()) return;
      $("#reader-loading").hidden = true;
      $("#reading-state").textContent = "正在阅读";
      const current = currentRendition.currentLocation();
      if (current?.start) updateLocation(current);
      $("#crumb-title").textContent = book.title;
      $("#reader-scroll").scrollTop = 0;
      restoringPosition = false;
      if (!book.locations) {
        generateLocations().then(() => {
          if (!isCurrent()) return;
          const location = currentRendition.currentLocation();
          if (location?.start) updateLocation(location);
        }).catch((error) => console.warn("生成 EPUB 位置索引失败：", error));
      }
    } catch (error) {
      if (!isCurrent()) return;
      close();
      $("#epub-host").hidden = true;
      $("#text-page").hidden = false;
      $("#chapter-title").textContent = "无法打开这本 EPUB";
      $("#chapter-content").textContent = error.message;
      $("#chapter-select").replaceChildren();
      $("#reading-state").textContent = "打开失败";
      view.notify(error.message);
    }
  }

  async function selectChapter(value, { position = "start" } = {}) {
    if (!rendition) return;
    const currentRendition = rendition;
    const session = readingSession;
    const navigation = ++chapterNavigation;
    const isCurrent = () => session === readingSession && navigation === chapterNavigation;
    restoringPosition = true;
    profiles.flushReadingState();
    try {
      await currentRendition.display(value);
      if (!isCurrent()) return;
      if (position === "start") {
        [...scrollContainers(), $("#reader-scroll")].filter(Boolean).forEach((scroller) => {
          scroller.scrollTop = 0;
        });
      } else if (position === "end") {
        // Wait for the chapter's font and iframe layout before measuring its bottom.
        await new Promise(requestAnimationFrame);
        if (!isCurrent()) return;
        let fontTimeout;
        try {
          // A stalled font request must not keep chapter gestures locked.
          await Promise.race([
            Promise.all(currentRendition.getContents().map((contents) => contents.document.fonts?.ready)),
            new Promise((resolve) => { fontTimeout = setTimeout(resolve, 1500); })
          ]);
        } finally {
          clearTimeout(fontTimeout);
        }
        if (!isCurrent()) return;
        // epub.js observes font reflow asynchronously; update the iframe before scrolling.
        currentRendition.getContents().forEach((contents) => contents.resizeCheck());
        await new Promise(requestAnimationFrame);
        if (!isCurrent()) return;
        [...scrollContainers(), $("#reader-scroll")].filter(Boolean).forEach((scroller) => {
          scroller.scrollTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        });
        // epub.js reports the new CFI on the next frame; flush after that report.
        await currentRendition.reportLocation();
        await new Promise(requestAnimationFrame);
      }
      if (isCurrent()) profiles.flushReadingState();
    } finally {
      if (isCurrent()) restoringPosition = false;
    }
  }

  function moveChapter(offset, options) {
    const index = activeChapter + offset;
    if (!chapters[index]) return;
    activeChapter = index;
    return selectChapter(chapters[index].href, options);
  }

  function getBookmarkPayload() {
    if (!epubBook || !rendition) return null;
    const loc = rendition.currentLocation();
    const cfi = loc?.start?.cfi || "";
    const ch = chapters[activeChapter];
    return {
      chapterIndex: activeChapter,
      cfi,
      chapterTitle: ch?.label || `第 ${activeChapter + 1} 节`,
      snippet: "",
      isHighlight: false
    };
  }

  async function jumpToBookmark(bm) {
    if (!rendition) return;
    if (bm.cfi) await selectChapter(bm.cfi);
    else if (chapters[bm.chapterIndex]) await selectChapter(chapters[bm.chapterIndex].href);
  }

  async function searchBookContent(query, onProgress) {
    if (!epubBook?.spine?.spineItems) return [];
    const items = epubBook.spine.spineItems;
    const results = [];
    const qLower = query.toLocaleLowerCase();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      try {
        const doc = await item.load(epubBook.load.bind(epubBook));
        const text = (doc?.body?.textContent || doc?.textContent || "").replace(/\s+/g, " ");
        let pos = 0;
        while (pos < text.length) {
          const idx = text.toLocaleLowerCase().indexOf(qLower, pos);
          if (idx === -1) break;
          const start = Math.max(0, idx - 22);
          const end = Math.min(text.length, idx + query.length + 34);
          const chTitle = chapters.find((c) => c.href.split("#")[0] === item.href)?.label || `第 ${i + 1} 节`;
          results.push({
            href: item.href,
            cfi: null,
            chapterIndex: i,
            chapterTitle: chTitle,
            snippet: `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`
          });
          if (results.length >= 100) {
            item.unload?.();
            return results;
          }
          pos = idx + query.length;
        }
        item.unload?.();
      } catch {
        // 忽略个别无法解析的 spine 节点
      }
      if (i % 5 === 4) {
        onProgress?.(i + 1, items.length);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    return results;
  }

  async function jumpToSearchResult(item) {
    if (item?.href) await selectChapter(item.href);
  }

  return {
    open, close, setTheme, setFontSize, applyTypography, selectChapter, moveChapter,
    chapterKey: () => rendition && !restoringPosition ? activeChapter : null,
    scrollContainers,
    getChapters: () => chapters,
    getActiveChapter: () => activeChapter,
    getBookmarkPayload,
    jumpToBookmark,
    searchBookContent,
    jumpToSearchResult
  };
};
