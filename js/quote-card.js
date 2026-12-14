window.YeJian.createQuoteCard = function ({ state, view }) {
  const $ = (selector) => document.querySelector(selector);
  const THEMES = {
    paper: { bg: "#fbfbf9", border: "#e7e7e1", ink: "#343631", muted: "#88897f", accent: "#476b5c", quote: "#c9d4cb" },
    warm: { bg: "#f4f0e7", border: "#e2d9c8", ink: "#453d34", muted: "#918577", accent: "#6d5b49", quote: "#d7cab7" },
    night: { bg: "#222623", border: "#363c37", ink: "#dddcd2", muted: "#8f968c", accent: "#88ad96", quote: "#3a443d" }
  };

  let currentText = "";
  let currentBookTitle = "";
  let currentAuthor = "";
  let currentCardTheme = "paper";

  function wrapLines(ctx, text, maxWidth) {
    const paragraphs = String(text || "").split(/\r?\n/);
    const lines = [];
    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) {
        if (lines.length && lines[lines.length - 1] !== "") lines.push("");
        continue;
      }
      let line = "";
      for (const char of trimmed) {
        const test = line + char;
        if (ctx.measureText(test).width > maxWidth && line) {
          lines.push(line);
          line = char;
        } else {
          line = test;
        }
      }
      if (line) lines.push(line);
    }
    return lines.length ? lines : [""];
  }

  function renderCanvas() {
    const canvas = $("#quote-card-canvas");
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 2, 2);
    const width = 640;
    const padX = 56;
    const padTop = 64;
    const padBottom = 52;
    const maxTextWidth = width - padX * 2;
    const fontFamily = getComputedStyle(document.documentElement).getPropertyValue("--reading-font") || '"Noto Serif SC", serif';
    const ctx = canvas.getContext("2d");

    const fontSize = currentText.length > 180 ? 22 : currentText.length > 90 ? 25 : 28;
    const lineHeight = Math.round(fontSize * 1.75);
    ctx.font = `400 ${fontSize}px ${fontFamily}`;
    const lines = wrapLines(ctx, currentText, maxTextWidth);
    const textBlockHeight = lines.length * lineHeight;
    const height = Math.max(360, padTop + 44 + textBlockHeight + 48 + 46 + padBottom);

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.scale(dpr, dpr);

    const palette = THEMES[currentCardTheme] || THEMES.paper;

    // 背景
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, height);

    // 细边框
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(18, 18, width - 36, height - 36);

    // 顶部引号
    ctx.fillStyle = palette.quote;
    ctx.font = `600 44px Georgia, serif`;
    ctx.fillText("“", padX - 4, padTop + 14);

    // 正文
    ctx.fillStyle = palette.ink;
    ctx.font = `400 ${fontSize}px ${fontFamily}`;
    ctx.textBaseline = "top";
    let y = padTop + 44;
    for (const line of lines) {
      if (line) ctx.fillText(line, padX, y);
      y += lineHeight;
    }

    // 底部分割线
    const metaY = y + 26;
    ctx.fillStyle = palette.accent;
    ctx.fillRect(padX, metaY, 28, 2);

    // 书名与作者
    const bookLine = `《${currentBookTitle || "未命名"}》${currentAuthor ? ` · ${currentAuthor}` : ""}`;
    ctx.fillStyle = palette.muted;
    ctx.font = `500 15px "Noto Sans SC", sans-serif`;
    ctx.fillText(bookLine, padX, metaY + 18, maxTextWidth - 100);

    // 水印
    ctx.textAlign = "right";
    ctx.font = `400 13px "DM Mono", "Noto Sans SC", monospace`;
    ctx.fillText("页间 · 书摘", width - padX, metaY + 19);
    ctx.textAlign = "left";
  }

  function open(text, book) {
    currentText = String(text || "").trim();
    if (!currentText) return;
    currentBookTitle = book?.title || "";
    currentAuthor = book?.author || "";
    currentCardTheme = state.activeTheme || "paper";
    document.querySelectorAll(".quote-theme-btn").forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.quoteTheme === currentCardTheme);
    });
    renderCanvas();
    $("#quote-card-dialog")?.showModal();
  }

  function downloadPng() {
    const canvas = $("#quote-card-canvas");
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `书摘-${currentBookTitle || "页间"}.png`;
      a.click();
      URL.revokeObjectURL(url);
      view.notify("书摘图已保存");
    }, "image/png");
  }

  async function copyImage() {
    const canvas = $("#quote-card-canvas");
    if (!canvas) return;
    try {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (blob && navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        view.notify("已复制书摘图到剪贴板");
      } else {
        await navigator.clipboard.writeText(`${currentText}\n—— 《${currentBookTitle}》`);
        view.notify("当前环境不支持复制图片，已复制文字");
      }
    } catch {
      view.notify("复制失败，请使用保存图片");
    }
  }

  function bindEvents() {
    $("#close-quote-card")?.addEventListener("click", () => $("#quote-card-dialog")?.close());
    $("#quote-card-download")?.addEventListener("click", downloadPng);
    $("#quote-card-copy")?.addEventListener("click", copyImage);
    document.querySelectorAll(".quote-theme-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        currentCardTheme = btn.dataset.quoteTheme;
        document.querySelectorAll(".quote-theme-btn").forEach((b) => b.classList.toggle("selected", b === btn));
        renderCanvas();
      });
    });
  }

  return { open, bindEvents };
};
