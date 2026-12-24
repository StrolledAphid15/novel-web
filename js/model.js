window.YeJian = { model: (() => {
  const GITHUB_MANIFEST_PATH = "sync/library-manifest.json";
  const GITHUB_READERS_INDEX_PATH = "sync/readers-index.json";
  const GITHUB_BOOKS_BRANCH = "sync-books";
  const DEMO_BOOK_ID = "sample-mist-port";
  const DEMO_TOMBSTONE_AT = 4102444800000;
  const LOCAL_FOLDER = "本地";
  const DEFAULT_READER = { id: "default", name: "默认读者" };
  const LEGACY_READER_IDS = ["reader-a", "reader-b"];
  const READING_FIELDS = ["progress", "scrollProgress", "cfi", "progressUpdatedAt", "lastOpenedAt"];

  function isValidReaderId(id) {
    return /^[a-z0-9][a-z0-9-]{0,48}$/.test(String(id || ""));
  }

  function createReaderId() {
    const rand = typeof crypto !== "undefined" && crypto.getRandomValues
      ? [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(36).padStart(2, "0")).join("").slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
    return `reader-${rand}`;
  }

  function readerBranchName(readerId) {
    const id = String(readerId || "").trim();
    return id.startsWith("reader-") ? `sync-${id}` : `sync-reader-${id}`;
  }

  function readerFilePath(readerId) {
    return `sync/readers/${String(readerId || "").trim()}.json`;
  }

  function isEmptyPlaceholderReader(reader) {
    if (!reader || reader.id !== DEFAULT_READER.id) return false;
    return !reader.nameUpdatedAt
      && !reader.settingsUpdatedAt
      && !reader.activeBookId
      && !Object.keys(reader.books || {}).length
      && !Object.keys(reader.readingStats || {}).length;
  }

  function normalizeReadingStats(raw) {
    const stats = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return stats;
    for (const key of Object.keys(raw).sort()) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
      const secs = Math.round(Number(raw[key]) || 0);
      if (Number.isFinite(secs) && secs > 0) stats[key] = secs;
    }
    return stats;
  }

  function mergeReadingStats(localStats, remoteStats) {
    const a = normalizeReadingStats(localStats);
    const b = normalizeReadingStats(remoteStats);
    const merged = {};
    for (const key of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      const secs = Math.max(a[key] || 0, b[key] || 0);
      if (secs > 0) merged[key] = secs;
    }
    return merged;
  }

  function emptyReader({ id, name, createdAt = 0 } = DEFAULT_READER) {
    return {
      id: isValidReaderId(id) ? id : DEFAULT_READER.id,
      name: typeof name === "string" && name.trim() ? name.trim() : DEFAULT_READER.name,
      createdAt: Number(createdAt) || 0,
      nameUpdatedAt: 0,
      settings: {
        fontSize: 18, theme: "paper",
        lineHeight: 2.1, pageWidth: 696, fontFamily: "reading",
        textIndent: true, t2s: "none", replaceRules: [], bossKey: "Alt+B"
      },
      settingsUpdatedAt: 0, activeBookId: "", activeBookUpdatedAt: 0, books: {}, readingStats: {}
    };
  }

  function normalizeReader(stored, defaults = DEFAULT_READER) {
    const fallback = {
      id: isValidReaderId(defaults?.id) ? defaults.id : (isValidReaderId(stored?.id) ? stored.id : DEFAULT_READER.id),
      name: typeof defaults?.name === "string" && defaults.name.trim() ? defaults.name.trim() : DEFAULT_READER.name,
      createdAt: Number(defaults?.createdAt) || 0
    };
    const base = emptyReader(fallback);
    if (!stored || typeof stored !== "object") return base;
    return {
      ...base, ...stored, id: base.id,
      createdAt: Number(stored.createdAt) || base.createdAt || 0,
      name: typeof stored.name === "string" && stored.name.trim() ? stored.name.trim() : base.name,
      settings: { ...base.settings, ...(stored.settings && typeof stored.settings === "object" ? stored.settings : {}) },
      books: stored.books && typeof stored.books === "object" && !Array.isArray(stored.books) ? stored.books : {},
      readingStats: normalizeReadingStats(stored.readingStats)
    };
  }

  function isLegacyDemoBook(book) {
    return book?.id === DEMO_BOOK_ID || (String(book?.title || "").trim() === "雾港来信" && normalizeTextChapters(book.chapters).some((chapter) => chapter.title.includes("雾起时分")));
  }

  function isLegacyDemoDescriptor(book) {
    return book?.id === DEMO_BOOK_ID || (book?.format === "text" && String(book.title || "").trim() === "雾港来信");
  }

  function mergeReader(local, remote) {
    if (!remote) return local;
    const name = (remote.nameUpdatedAt || 0) > (local.nameUpdatedAt || 0) ? remote : local;
    const settings = (remote.settingsUpdatedAt || 0) > (local.settingsUpdatedAt || 0) ? remote : local;
    const active = (remote.activeBookUpdatedAt || 0) > (local.activeBookUpdatedAt || 0) ? remote : local;
    const states = {};
    for (const id of [...new Set([...Object.keys(local.books || {}), ...Object.keys(remote.books || {})])].sort()) {
      const a = local.books?.[id];
      const b = remote.books?.[id];
      const aReset = a?.progressResetAt || 0;
      const bReset = b?.progressResetAt || 0;
      const chosen = !a || (b && (bReset > aReset || (bReset === aReset && (b.progressUpdatedAt || 0) > (a.progressUpdatedAt || 0)))) ? b : a;
      const sameEpoch = a && b && aReset === bReset;
      let bookmarks = chosen.bookmarks;
      if (sameEpoch && (Array.isArray(a.bookmarks) || Array.isArray(b.bookmarks))) {
        const map = new Map();
        for (const item of [...(a.bookmarks || []), ...(b.bookmarks || [])]) {
          if (item && item.id) map.set(item.id, item);
        }
        bookmarks = [...map.values()].sort((x, y) => (y.createdAt || 0) - (x.createdAt || 0));
      }
      states[id] = {
        ...chosen,
        ...(Array.isArray(bookmarks) ? { bookmarks } : {}),
        lastOpenedAt: sameEpoch ? Math.max(a?.lastOpenedAt || 0, b?.lastOpenedAt || 0) : chosen.lastOpenedAt || 0
      };
    }
    const readingStats = mergeReadingStats(local.readingStats, remote.readingStats);
    const localCreated = Number(local.createdAt) || 0;
    const remoteCreated = Number(remote.createdAt) || 0;
    const createdAt = localCreated && remoteCreated ? Math.min(localCreated, remoteCreated) : (localCreated || remoteCreated);
    return { id: local.id, name: name.name, createdAt, nameUpdatedAt: name.nameUpdatedAt || 0, settings: settings.settings, settingsUpdatedAt: settings.settingsUpdatedAt || 0, activeBookId: active.activeBookId || "", activeBookUpdatedAt: active.activeBookUpdatedAt || 0, books: states, readingStats };
  }

  function activeBook(state) {
    return state.books.find((book) => book.id === state.activeBookId) || state.books[0] || null;
  }

  function cloudDescriptor(state, id) {
    return state.cloudCatalog.books.find((book) => book.id === id) || null;
  }

  function isLocalBook(state, id) {
    return state.books.some((book) => book.id === id);
  }

  function bookMetadata(book) {
    const { chapters, data, locations, ...metadata } = book;
    return { ...metadata, chapterCount: book.format === "text" ? (chapters?.length ?? book.chapterCount ?? 0) : (book.chapterCount || 0) };
  }

  function normalizeTextChapters(chapters) {
    if (!Array.isArray(chapters)) return [];
    return chapters.map((chapter) => {
      const item = chapter && typeof chapter === "object" ? chapter : {};
      const paragraphs = Array.isArray(item.paragraphs) ? item.paragraphs.map((line) => String(line).trim()).filter(Boolean) : [];
      return { ...item, title: String(item.title || "正文").trim() || "正文", subtitle: String(item.subtitle || "").trim(), paragraphs };
    }).filter((chapter) => chapter.paragraphs.length);
  }

  function flattenToc(items, result = []) {
    for (const item of items || []) {
      if (item.href) result.push({ href: item.href, label: item.label || item.href });
      flattenToc(item.subitems, result);
    }
    return result;
  }

  function decodeTextFile(buffer) {
    const bytes = new Uint8Array(buffer);
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      try {
        return new TextDecoder("gb18030").decode(bytes);
      } catch {
        throw new Error("无法识别 TXT 文件编码，请将文件另存为 UTF-8 后重试");
      }
    }
  }

  async function splitIntoChapters(text) {
    const lines = text.replace(/\r/g, "").split("\n");
    const headings = /^(?:第[零〇一二三四五六七八九十百千万\d]+[章节回卷部篇].*|序章.*|楔子.*|序言.*|Chapter\s+\d+.*)$/i;
    const chapters = [];
    let current = { title: "正文", subtitle: "", paragraphs: [] };
    for (let start = 0; start < lines.length; start += 2000) {
      for (const raw of lines.slice(start, start + 2000)) {
        const line = raw.trim();
        if (!line) continue;
        if (headings.test(line) && (current.paragraphs.length || current.title !== "正文")) {
          chapters.push(current);
          current = { title: line, subtitle: "", paragraphs: [] };
        } else if (headings.test(line) && current.title === "正文" && !current.paragraphs.length) {
          current.title = line;
        } else {
          current.paragraphs.push(line);
        }
      }
      if (start + 2000 < lines.length) await new Promise(requestAnimationFrame);
    }
    if (current.paragraphs.length || !chapters.length) chapters.push(current);
    return normalizeTextChapters(chapters);
  }

  function encodeBackup(payload) {
    return JSON.stringify(payload, (key, value) => {
      if (!(value instanceof ArrayBuffer)) return value;
      const bytes = new Uint8Array(value);
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
      return { __arrayBuffer: true, data: btoa(binary) };
    });
  }

  function decodeBackup(text) {
    return JSON.parse(text, (key, value) => value && value.__arrayBuffer ? Uint8Array.from(atob(value.data), (char) => char.charCodeAt(0)).buffer : value);
  }

  function cloudContent(book) {
    return book.format === "epub" ? { format: "epub", data: book.data } : { format: "text", chapters: book.chapters };
  }

  function isCloudContent(value) {
    return Boolean(value && ((value.format === "text" && Array.isArray(value.chapters)) || (value.format === "epub" && value.data instanceof ArrayBuffer)));
  }

  async function contentHash(content) {
    const bytes = new TextEncoder().encode(encodeBackup(content));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
  }

  async function bookContentHash(book) {
    if (book.contentHash) return book.contentHash;
    book.contentHash = await contentHash(cloudContent(book));
    book.contentUpdatedAt ||= book.addedAt || book.updatedAt || Date.now();
    return book.contentHash;
  }

  function bookFolder(book) {
    if (typeof book?.folder === "string" && book.folder.trim()) return book.folder.trim();
    const match = typeof book?.filePath === "string" ? book.filePath.trim().match(/^sync\/books\/([^/]+)\/[^/]+$/) : null;
    if (match) {
      const sub = match[1];
      if (sub === "fanqie") return "番茄";
      if (sub === "local") return LOCAL_FOLDER;
      return sub;
    }
    return LOCAL_FOLDER;
  }

  function cloudBookPath(bookOrId, fallbackId = "") {
    const raw = typeof bookOrId === "string" ? "" : String(bookOrId?.filePath || "").trim();
    if (raw && !raw.includes("..") && !raw.startsWith("/")) return raw;
    const id = typeof bookOrId === "string" ? bookOrId : (bookOrId?.id || fallbackId);
    return `sync/books/${id}.json`;
  }

  function bookDescriptor(book, contentHash, fileSha) {
    const addedAt = Number(book.addedAt || 0);
    const updatedAt = Number(book.updatedAt || addedAt);
    const folder = typeof book.folder === "string" ? book.folder.trim() : "";
    const filePath = typeof book.filePath === "string" ? book.filePath.trim() : "";
    const progressResetAt = Number(book.progressResetAt || 0);
    return {
      id: book.id, title: book.title, author: book.author || "", format: book.format,
      addedAt, updatedAt,
      metadataUpdatedAt: book.metadataUpdatedAt || addedAt || updatedAt,
      contentUpdatedAt: book.contentUpdatedAt || addedAt || updatedAt,
      chapterCount: book.chapters?.length ?? book.chapterCount ?? 0,
      contentHash, fileSha,
      ...(folder ? { folder } : {}),
      ...(filePath ? { filePath } : {}),
      ...(progressResetAt ? { progressResetAt } : {})
    };
  }

  function mergeDescriptor(local, remote) {
    const metadata = (remote.metadataUpdatedAt || 0) > (local.metadataUpdatedAt || 0) ? remote : local;
    const folder = typeof metadata.folder === "string" && metadata.folder.trim() ? metadata.folder.trim() : (local.folder || remote.folder || "");
    const filePath = typeof metadata.filePath === "string" && metadata.filePath.trim() ? metadata.filePath.trim() : (local.filePath || remote.filePath || "");
    const progressResetAt = Math.max(Number(local.progressResetAt || 0), Number(remote.progressResetAt || 0));
    return {
      ...local,
      fileSha: local.fileSha || remote.fileSha || null,
      title: metadata.title,
      author: metadata.author,
      addedAt: Math.min(local.addedAt || local.updatedAt || 0, remote.addedAt || remote.updatedAt || 0),
      metadataUpdatedAt: metadata.metadataUpdatedAt,
      ...(folder ? { folder } : {}),
      ...(filePath ? { filePath } : {}),
      ...(progressResetAt ? { progressResetAt } : {})
    };
  }

  return { GITHUB_MANIFEST_PATH, GITHUB_READERS_INDEX_PATH, GITHUB_BOOKS_BRANCH, DEMO_BOOK_ID, DEMO_TOMBSTONE_AT, LOCAL_FOLDER, DEFAULT_READER, LEGACY_READER_IDS, READING_FIELDS, isValidReaderId, createReaderId, readerBranchName, readerFilePath, isEmptyPlaceholderReader, emptyReader, normalizeReader, normalizeReadingStats, mergeReadingStats, isLegacyDemoBook, isLegacyDemoDescriptor, mergeReader, activeBook, cloudDescriptor, isLocalBook, bookMetadata, normalizeTextChapters, flattenToc, decodeTextFile, splitIntoChapters, encodeBackup, decodeBackup, cloudContent, isCloudContent, contentHash, bookContentHash, bookFolder, cloudBookPath, bookDescriptor, mergeDescriptor };
})() };
