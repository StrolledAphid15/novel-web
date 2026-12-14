window.YeJian.createTextReader = function ({ state, profiles, view }) {
  const { convertText, cleanParagraphs } = window.YeJian.textTools;
  const $ = (selector) => document.querySelector(selector);
  let currentBook = null;
  let activeChapter = 0;
  let readingSession = 0;
  let restoringTextPosition = false;
  let chapterSelectBook = null;
  let pendingHighlightQuery = "";
  let pendingParagraphIndex = null;

  function saveProgress({ defer = false } = {}) {
    const book = currentBook;
    if (!book || book.format !== "text" || $(".reader-stage").hidden || restoringTextPosition) {
      if (!defer) profiles.flushReadingState();
      return;
    }
    const scroller = $("#reader-scroll");
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const progress = activeChapter;
    const scrollProgress = maxScroll ? Math.min(1, Math.max(0, scroller.scrollTop / maxScroll)) : 0;
    const progressState = profiles.readingState(book);
    const changed = (progressState.progress || 0) !== progress || (progressState.scrollProgress || 0) !== scrollProgress;
    if (changed) {
      profiles.updateReadingState(book, { progress, scrollProgress, progressUpdatedAt: Date.now() }, { defer });
    }
    if (!defer) profiles.flushReadingState();
  }

  function getReaderSettings() {
    return state.readers[state.activeReaderId]?.settings || {};
  }

  function applyTypography() {
    const settings = getReaderSettings();
    const page = $("#text-page");
    const content = $("#chapter-content");
    if (!page || !content) return;
    const width = Math.max(560, Math.min(920, Number(settings.pageWidth) || 696));
    const lineHeight = Math.max(1.5, Math.min(2.6, Number(settings.lineHeight) || 2.1));
    const indent = settings.textIndent !== false;
    const fontKey = settings.fontFamily || "reading";
    const fontMap = {
      reading: '"YeJianReading", "Noto Serif SC", serif',
      serif: '"Noto Serif SC", "Source Han Serif SC", Songti SC, serif',
      sans: '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif',
      system: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    };
    document.documentElement.style.setProperty("--reading-font", fontMap[fontKey] || fontMap.reading);
    page.style.maxWidth = `${width}px`;
    content.style.lineHeight = String(lineHeight);
    content.classList.toggle("no-indent", !indent);
  }

  function renderParagraphWithHighlights(text, highlights, searchQuery) {
    let html = view.safeText(text);
    const terms = [];
    for (const bm of highlights) {
      if (bm.snippet && bm.snippet.length >= 2) terms.push(bm.snippet);
    }
    if (searchQuery) terms.push(searchQuery);
    for (const term of terms) {
      const safeTerm = view.safeText(term);
      if (!safeTerm) continue;
      const cls = term === searchQuery ? "reader-search-hit" : "reader-highlight";
      const idx = html.indexOf(safeTerm);
      if (idx !== -1) {
        html = html.slice(0, idx) + `<mark class="${cls}">${safeTerm}</mark>` + html.slice(idx + safeTerm.length);
      }
    }
    return html;
  }

  function renderChapter(index, save = true, { position = "start", paragraphIndex = null, highlightQuery = "" } = {}) {
    if (save) saveProgress();
    const book = currentBook;
    const chapters = book?.chapters || [];
    pendingHighlightQuery = highlightQuery || "";
    pendingParagraphIndex = paragraphIndex;
    if (!chapters.length) {
      $("#text-page").hidden = false;
      $("#epub-host").hidden = true;
      $("#chapter-title").textContent = book?.title || "无法显示正文";
      $("#chapter-subtitle").textContent = $("#chapter-reading-time").textContent = $("#chapter-counter").textContent = "";
      $("#chapter-content").textContent = "这本书没有可显示的正文，请重新导入原文件；从云端下载的书可以先移出设备再重新下载。";
      $("#prev-chapter").disabled = $("#next-chapter").disabled = true;
      $("#end-prev-chapter").disabled = $("#end-next-chapter").disabled = true;
      $("#chapter-select").replaceChildren();
      $("#progress-fill").style.width = "0%";
      $("#progress-percent").textContent = "";
      $("#progress-chapter").textContent = $("#crumb-title").textContent = book?.title || "";
      $("#reading-state").textContent = "正文缺失";
      view.notify("这本书没有可显示的正文");
      return;
    }
    activeChapter = Math.max(0, Math.min(index, chapters.length - 1));
    const chapter = chapters[activeChapter];
    const settings = getReaderSettings();
    const t2s = settings.t2s || "none";
    const globalRules = settings.replaceRules || [];
    const bookRules = profiles.readingState(book).replaceRules || [];
    const displayTitle = convertText(chapter.title, t2s);
    const displaySubtitle = convertText(chapter.subtitle || "", t2s);
    const displayParagraphs = cleanParagraphs(chapter.paragraphs, globalRules, bookRules, t2s);
    const chapterHighlights = profiles.getBookmarks(book).filter((bm) => bm.isHighlight && bm.chapterIndex === activeChapter);

    $("#text-page").hidden = false;
    $("#epub-host").hidden = true;
    applyTypography();
    $("#chapter-title").textContent = displayTitle;
    $("#chapter-subtitle").textContent = displaySubtitle;
    $("#book-author").textContent = convertText(book.author || "未知作者", t2s);
    $("#chapter-content").innerHTML = displayParagraphs.map((line, idx) => `<p data-p-idx="${idx}">${renderParagraphWithHighlights(line, chapterHighlights, pendingHighlightQuery)}</p>`).join("");
    $("#chapter-reading-time").textContent = `约 ${Math.max(1, Math.ceil(displayParagraphs.join("").length / 500))} 分钟`;
    $("#chapter-counter").textContent = `${String(activeChapter + 1).padStart(2, "0")} / ${String(chapters.length).padStart(2, "0")}`;
    if (chapterSelectBook !== book) {
      $("#chapter-select").innerHTML = chapters.map((item, i) => `<option value="${i}">${view.safeText(convertText(item.title, t2s))}</option>`).join("");
      chapterSelectBook = book;
    }
    $("#chapter-select").value = String(activeChapter);
    const tocLabel = $("#toolbar-chapter-title");
    if (tocLabel) tocLabel.textContent = displayTitle;
    $("#prev-chapter").disabled = activeChapter === 0;
    $("#next-chapter").disabled = activeChapter === chapters.length - 1;
    $("#end-prev-chapter").disabled = activeChapter === 0;
    $("#end-next-chapter").disabled = activeChapter === chapters.length - 1;
    $("#progress-fill").style.width = `${((activeChapter + 1) / chapters.length) * 100}%`;
    $("#progress-percent").textContent = `${Math.round(((activeChapter + 1) / chapters.length) * 100)}%`;
    $("#progress-chapter").textContent = `第 ${activeChapter + 1} 章 · ${displayTitle.replace(/^第.{1,8}章[　 ]*/, "")}`;
    const scroller = $("#reader-scroll");
    restoringTextPosition = true;
    scroller.scrollTop = 0;
    const scrollProgress = save ? (position === "end" ? 1 : 0) : Math.min(1, Math.max(0, Number(profiles.readingState(book).scrollProgress) || 0));
    const targetChapter = activeChapter;
    const session = readingSession;
    const restorePosition = () => {
      if (session !== readingSession || state.activeBookId !== book.id || activeChapter !== targetChapter) return;
      if (pendingParagraphIndex != null) {
        const targetEl = $(`#chapter-content p[data-p-idx="${pendingParagraphIndex}"]`) || $("#chapter-content .reader-search-hit");
        if (targetEl) targetEl.scrollIntoView({ block: "center" });
      } else {
        scroller.scrollTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight) * scrollProgress;
      }
      requestAnimationFrame(() => { if (session === readingSession && activeChapter === targetChapter) restoringTextPosition = false; });
    };
    requestAnimationFrame(restorePosition);
    $("#crumb-title").textContent = book.title;
    $("#reading-state").textContent = "正在阅读";
    if (save) {
      profiles.updateReadingState(book, { progress: activeChapter, scrollProgress, progressUpdatedAt: Date.now() });
    }
  }

  function open(book) {
    readingSession += 1;
    currentBook = book;
    restoringTextPosition = false;
    setFontSize(state.fontSize);
    renderChapter(Number(profiles.readingState(book).progress) || 0, false);
  }

  function setFontSize(size) {
    $("#chapter-content").style.fontSize = `${size}px`;
  }

  function close() {
    readingSession += 1;
    currentBook = null;
    chapterSelectBook = null;
    restoringTextPosition = false;
  }

  function refresh() {
    if (!currentBook) return;
    chapterSelectBook = null;
    renderChapter(activeChapter, false);
  }

  function getBookmarkPayload() {
    if (!currentBook) return null;
    const scroller = $("#reader-scroll");
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const scrollProgress = maxScroll ? Math.min(1, Math.max(0, scroller.scrollTop / maxScroll)) : 0;
    const chapter = currentBook.chapters?.[activeChapter];
    const firstVisible = Array.from(document.querySelectorAll("#chapter-content p")).find((p) => {
      const rect = p.getBoundingClientRect();
      return rect.bottom > 80;
    });
    return {
      chapterIndex: activeChapter,
      scrollProgress,
      chapterTitle: chapter?.title || `第 ${activeChapter + 1} 章`,
      snippet: (firstVisible?.textContent || chapter?.paragraphs?.[0] || "").slice(0, 80),
      isHighlight: false
    };
  }

  async function jumpToBookmark(bm) {
    if (!currentBook) return;
    renderChapter(bm.chapterIndex || 0, true);
    if (!bm.isHighlight) {
      const scroller = $("#reader-scroll");
      requestAnimationFrame(() => {
        scroller.scrollTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight) * (Number(bm.scrollProgress) || 0);
      });
    } else if (bm.snippet) {
      requestAnimationFrame(() => {
        const hit = Array.from(document.querySelectorAll("#chapter-content mark.reader-highlight")).find((el) => el.textContent.includes(bm.snippet.slice(0, 12)));
        hit?.scrollIntoView({ block: "center" });
      });
    }
  }

  async function searchBookContent(query, onProgress) {
    const chapters = currentBook?.chapters || [];
    const results = [];
    const qLower = query.toLocaleLowerCase();
    const settings = getReaderSettings();
    const t2s = settings.t2s || "none";
    const globalRules = settings.replaceRules || [];
    const bookRules = profiles.readingState(currentBook).replaceRules || [];
    for (let i = 0; i < chapters.length; i++) {
      const ch = chapters[i];
      const paras = cleanParagraphs(ch.paragraphs, globalRules, bookRules, t2s);
      for (let pIdx = 0; pIdx < paras.length; pIdx++) {
        const p = paras[pIdx];
        const idx = p.toLocaleLowerCase().indexOf(qLower);
        if (idx !== -1) {
          const start = Math.max(0, idx - 22);
          const end = Math.min(p.length, idx + query.length + 34);
          const prefix = start > 0 ? "…" : "";
          const suffix = end < p.length ? "…" : "";
          results.push({
            chapterIndex: i,
            chapterTitle: convertText(ch.title, t2s),
            paragraphIndex: pIdx,
            snippet: `${prefix}${p.slice(start, end)}${suffix}`
          });
          if (results.length >= 100) return results;
        }
      }
      if (i % 40 === 39) {
        onProgress?.(i + 1, chapters.length);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    return results;
  }

  function jumpToSearchResult(item, query) {
    renderChapter(item.chapterIndex, true, { paragraphIndex: item.paragraphIndex, highlightQuery: query });
  }

  return {
    open, close, saveProgress, setFontSize, applyTypography, refresh,
    selectChapter: (value) => renderChapter(Number(value)),
    moveChapter: (offset, options) => renderChapter(activeChapter + offset, true, options),
    chapterKey: () => restoringTextPosition ? null : activeChapter,
    scrollContainers: () => [],
    getChapters: () => currentBook?.chapters || [],
    getActiveChapter: () => activeChapter,
    getBookmarkPayload,
    jumpToBookmark,
    searchBookContent,
    jumpToSearchResult
  };
};
