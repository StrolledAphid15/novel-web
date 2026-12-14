window.YeJian.createProfiles = function ({ state, storage }) {
  const { emptyReader, mergeReader, READER_DEFAULTS, READING_FIELDS } = window.YeJian.model;
  let saveTimer = null;
  let progressDirty = false;

  function saveReaders() {
    storage.saveReaders(state.readers);
    clearTimeout(saveTimer);
    saveTimer = null;
    progressDirty = false;
  }

  function flushReadingState() {
    if (progressDirty) saveReaders();
  }

  function migrateLegacyData(rows, settings, settingsUpdatedAt = 0, savedBookId = "") {
    const legacy = emptyReader(READER_DEFAULTS[0]);
    if (settings) {
      legacy.settings = { fontSize: Number(settings.fontSize) || 18, theme: settings.theme || "paper" };
      legacy.settingsUpdatedAt = Number(settingsUpdatedAt) || 1;
    }
    legacy.activeBookId = savedBookId;
    legacy.activeBookUpdatedAt = savedBookId ? 1 : 0;
    const cleaned = rows.map((book) => {
      if (READING_FIELDS.some((key) => Object.hasOwn(book, key))) {
        legacy.books[book.id] = { progress: book.progress || 0, scrollProgress: book.scrollProgress || 0, cfi: book.cfi || "", progressUpdatedAt: book.progressUpdatedAt || book.updatedAt || book.addedAt || 1, lastOpenedAt: book.lastOpenedAt || 0, contentUpdatedAt: book.contentUpdatedAt || book.addedAt || book.updatedAt || 0 };
      }
      const shared = { ...book };
      READING_FIELDS.forEach((key) => delete shared[key]);
      return shared;
    });
    state.readers[legacy.id] = mergeReader(state.readers[legacy.id], legacy);
    saveReaders();
    return cleaned;
  }

  function readingState(book, readerId = state.activeReaderId) {
    if (!book) return {};
    const progressState = state.readers[readerId].books[book.id];
    const resetAt = book.progressResetAt || 0;
    if (!progressState || (resetAt && (progressState.progressResetAt || progressState.contentUpdatedAt || 0) < resetAt)) return {};
    return progressState;
  }

  function updateReadingState(book, changes, { defer = false } = {}) {
    state.readers[state.activeReaderId].books[book.id] = {
      ...readingState(book),
      ...changes,
      contentUpdatedAt: book.contentUpdatedAt || book.addedAt || 0,
      ...(book.progressResetAt ? { progressResetAt: book.progressResetAt } : {})
    };
    progressDirty = true;
    if (!defer) saveReaders();
    else if (saveTimer === null) saveTimer = setTimeout(() => { saveTimer = null; flushReadingState(); }, 500);
  }

  function getBookmarks(book) {
    if (!book) return [];
    const list = readingState(book).bookmarks;
    return Array.isArray(list) ? list : [];
  }

  function addBookmark(book, item) {
    if (!book) return null;
    const existing = getBookmarks(book);
    const chapterIndex = Number(item.chapterIndex) || 0;
    const scrollProgress = Number(item.scrollProgress) || 0;
    const cfi = item.cfi || "";
    const snippet = String(item.snippet || "").slice(0, 240);
    const isHighlight = Boolean(item.isHighlight);
    const duplicated = existing.some((bm) => {
      if (Boolean(bm.isHighlight) !== isHighlight) return false;
      if ((Number(bm.chapterIndex) || 0) !== chapterIndex) return false;
      if (isHighlight) return bm.snippet === snippet;
      if (cfi && bm.cfi) return bm.cfi === cfi;
      return Math.abs((Number(bm.scrollProgress) || 0) - scrollProgress) < 0.02;
    });
    if (duplicated) return null;
    const entry = {
      id: item.id || crypto.randomUUID(),
      chapterIndex,
      scrollProgress,
      cfi,
      chapterTitle: String(item.chapterTitle || ""),
      snippet,
      isHighlight,
      createdAt: item.createdAt || Date.now()
    };
    const next = [entry, ...existing];
    updateReadingState(book, { bookmarks: next, progressUpdatedAt: Date.now() });
    return entry;
  }

  function removeBookmark(book, bookmarkId) {
    if (!book) return;
    const next = getBookmarks(book).filter((item) => item.id !== bookmarkId);
    updateReadingState(book, { bookmarks: next, progressUpdatedAt: Date.now() });
  }

  function isPinned(book) {
    return Boolean(book && readingState(book).pinned);
  }

  function togglePinned(book) {
    if (!book) return false;
    const next = !isPinned(book);
    updateReadingState(book, { pinned: next, progressUpdatedAt: Date.now() });
    return next;
  }

  return { migrateLegacyData, readingState, updateReadingState, saveReaders, flushReadingState, getBookmarks, addBookmark, removeBookmark, isPinned, togglePinned };
};
