let book = window.BOOK_DATA;
const basePath = (() => {
  const marker = "/dzj_website";
  return window.location.pathname.includes(marker) ? marker : "";
})();
const API_BASE = `${basePath}/api`;

const state = {
  chapter: Number(localStorage.getItem("weatherReader.chapter") || 0),
  theme: localStorage.getItem("weatherReader.theme") || "day",
  fontSize: Number(localStorage.getItem("weatherReader.fontSize") || 19),
  lineWidth: Number(localStorage.getItem("weatherReader.lineWidth") || 760),
  user: JSON.parse(localStorage.getItem("weatherReader.user") || "null"),
  annotations: [],
  pendingSelection: null,
  replyTarget: null,
  chapterEditMode: "edit",
};

const els = {
  body: document.body,
  library: document.getElementById("library"),
  chapterList: document.getElementById("chapterList"),
  chapterCount: document.getElementById("chapterCount"),
  readingTime: document.getElementById("readingTime"),
  currentTitle: document.getElementById("currentTitle"),
  chapterKicker: document.getElementById("chapterKicker"),
  chapterTitle: document.getElementById("chapterTitle"),
  chapterStats: document.getElementById("chapterStats"),
  editorActions: document.getElementById("editorActions"),
  editChapter: document.getElementById("editChapter"),
  addChapter: document.getElementById("addChapter"),
  deleteChapter: document.getElementById("deleteChapter"),
  chapterBody: document.getElementById("chapterBody"),
  readerPage: document.getElementById("readerPage"),
  prevChapter: document.getElementById("prevChapter"),
  nextChapter: document.getElementById("nextChapter"),
  footerPrev: document.getElementById("footerPrev"),
  footerNext: document.getElementById("footerNext"),
  footerTitle: document.getElementById("footerTitle"),
  progressBar: document.getElementById("progressBar"),
  menuToggle: document.getElementById("menuToggle"),
  themeToggle: document.getElementById("themeToggle"),
  fontSize: document.getElementById("fontSize"),
  lineWidth: document.getElementById("lineWidth"),
  searchInput: document.getElementById("searchInput"),
  searchResults: document.getElementById("searchResults"),
  userButton: document.getElementById("userButton"),
  selectionPop: document.getElementById("selectionPop"),
  annotateSelection: document.getElementById("annotateSelection"),
  noteDialog: document.getElementById("noteDialog"),
  noteDialogTitle: document.getElementById("noteDialogTitle"),
  selectedQuote: document.getElementById("selectedQuote"),
  noteText: document.getElementById("noteText"),
  saveNote: document.getElementById("saveNote"),
  chapterEditorDialog: document.getElementById("chapterEditorDialog"),
  chapterEditorTitle: document.getElementById("chapterEditorTitle"),
  chapterEditorHint: document.getElementById("chapterEditorHint"),
  chapterTitleInput: document.getElementById("chapterTitleInput"),
  chapterTextInput: document.getElementById("chapterTextInput"),
  saveChapter: document.getElementById("saveChapter"),
  loginDialog: document.getElementById("loginDialog"),
  loginUser: document.getElementById("loginUser"),
  loginNameWrap: document.getElementById("loginNameWrap"),
  loginName: document.getElementById("loginName"),
  loginPasswordWrap: document.getElementById("loginPasswordWrap"),
  loginPasswordLabel: document.getElementById("loginPasswordLabel"),
  loginPassword: document.getElementById("loginPassword"),
  loginHint: document.getElementById("loginHint"),
  loginSubmit: document.getElementById("loginSubmit"),
};

function clampChapter(index) {
  return Math.max(0, Math.min(book.chapters.length - 1, index));
}

function readingMinutes(paragraphs) {
  const chars = paragraphs.join("").length;
  return Math.max(1, Math.ceil(chars / 520));
}

function chapterNumber(index) {
  return String(index + 1).padStart(2, "0");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    }[char];
  });
}

function applySettings() {
  document.documentElement.style.setProperty("--font-size", `${state.fontSize}px`);
  document.documentElement.style.setProperty("--reader-width", `${state.lineWidth}px`);
  document.documentElement.dataset.theme = state.theme === "night" ? "night" : "day";
  els.body.dataset.theme = state.theme === "night" ? "night" : "day";
  els.fontSize.value = state.fontSize;
  els.lineWidth.value = state.lineWidth;
  els.userButton.textContent = state.user ? state.user.username : "登录";
  updateEditorControls();
}

function isDzj() {
  return state.user && state.user.username === "dzj";
}

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || "请求失败");
  }
  return payload;
}

async function loadAnnotations() {
  try {
    const payload = await api("/annotations");
    state.annotations = payload.annotations || [];
    renderChapter(state.chapter, true);
  } catch (error) {
    console.warn(error);
  }
}

async function loadBook() {
  try {
    const payload = await api("/book");
    if (payload.book && Array.isArray(payload.book.chapters)) {
      book = payload.book;
    }
  } catch (error) {
    console.warn(error);
  }
}

function renderNav() {
  const totalMinutes = book.chapters.reduce((sum, chapter) => sum + readingMinutes(chapter.paragraphs), 0);
  els.chapterCount.textContent = `${book.chapters.length} 章`;
  els.readingTime.textContent = `约 ${totalMinutes} 分钟`;
  els.chapterList.innerHTML = book.chapters
    .map((chapter, index) => {
      return `
        <button class="chapter-link" type="button" data-chapter="${index}">
          <span>${chapterNumber(index)}</span>
          <div>
            <strong>${escapeHtml(chapter.title)}</strong>
            <small>${chapter.paragraphs.length} 段 · 约 ${readingMinutes(chapter.paragraphs)} 分钟</small>
          </div>
        </button>
      `;
    })
    .join("");

  els.chapterList.querySelectorAll(".chapter-link").forEach((button) => {
    button.addEventListener("click", () => {
      renderChapter(Number(button.dataset.chapter));
      els.library.classList.remove("open");
    });
  });
}

function chapterAnnotations() {
  return state.annotations.filter((item) => item.chapterIndex === state.chapter);
}

function annotationsForParagraph(paragraphIndex) {
  return chapterAnnotations().filter((item) => item.paragraphIndex === paragraphIndex);
}

function canDeleteItem(item) {
  if (!state.user) return false;
  const currentId = state.user.id || state.user.username;
  const ownerId = item.authorId || item.author;
  if (ownerId === currentId) return true;
  if (state.user.username === "wzl" || state.user.username === "dzj") {
    return ownerId !== "wzl" && ownerId !== "dzj";
  }
  return item.authorId ? item.authorId === currentId : item.author === state.user.username;
}

function markText(paragraph, paragraphNotes) {
  let html = escapeHtml(paragraph);
  paragraphNotes.forEach((note) => {
    const quote = escapeHtml(note.selectedText);
    if (!quote || !html.includes(quote)) return;
    html = html.replace(quote, `<mark class="note-mark" title="${escapeHtml(note.note)}">${quote}</mark>`);
  });
  return html;
}

function renderNotes(paragraphIndex) {
  const notes = annotationsForParagraph(paragraphIndex);
  if (!notes.length) return "";
  return `
    <div class="notes-thread">
      ${notes
        .map((note) => {
          return `
            <section class="note-card">
              <div class="note-meta">
                <strong>${escapeHtml(note.author)}</strong>
                <span>${formatDate(note.createdAt)}</span>
              </div>
              <div class="note-quote">“${escapeHtml(note.selectedText)}”</div>
              <div class="note-text">${escapeHtml(note.note)}</div>
              <div class="note-actions">
                <button type="button" data-reply="${note.id}">回复批注</button>
                ${canDeleteItem(note) ? `<button type="button" data-delete-note="${note.id}">删除</button>` : ""}
              </div>
              ${renderReplies(note.replies || [])}
            </section>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderReplies(replies) {
  if (!replies.length) return "";
  return `
    <div class="reply-list">
      ${replies
        .map((reply) => {
          return `
            <div>
              <div class="note-meta">
                <strong>${escapeHtml(reply.author)}</strong>
                <span>${formatDate(reply.createdAt)}</span>
                ${canDeleteItem(reply) ? `<button type="button" data-delete-reply="${reply.id}">删除</button>` : ""}
              </div>
              <div class="reply-text">${escapeHtml(reply.note)}</div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
}

function formatDate(value) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function renderChapter(index, keepScroll = false) {
  state.chapter = clampChapter(index);
  const chapter = book.chapters[state.chapter];
  localStorage.setItem("weatherReader.chapter", String(state.chapter));

  els.currentTitle.textContent = chapter.title;
  els.chapterKicker.textContent = `Chapter ${chapterNumber(state.chapter)}`;
  els.chapterTitle.textContent = chapter.title;
  els.footerTitle.textContent = chapter.title;
  els.chapterStats.innerHTML = `
    <span>${chapter.paragraphs.length} 段正文</span>
    <span>约 ${readingMinutes(chapter.paragraphs)} 分钟阅读</span>
    <span>来源：${book.source.join(" / ")}</span>
  `;
  updateEditorControls();
  els.chapterBody.innerHTML = chapter.paragraphs
    .map((paragraph, index) => {
      const notes = annotationsForParagraph(index);
      return `
        <p data-paragraph="${index}" style="--i:${Math.min(index, 26)}">${markText(paragraph, notes)}</p>
        ${renderNotes(index)}
      `;
    })
    .join("");

  const isFirst = state.chapter === 0;
  const isLast = state.chapter === book.chapters.length - 1;
  [els.prevChapter, els.footerPrev].forEach((button) => (button.disabled = isFirst));
  [els.nextChapter, els.footerNext].forEach((button) => (button.disabled = isLast));
  els.chapterList.querySelectorAll(".chapter-link").forEach((button) => {
    button.classList.toggle("active", Number(button.dataset.chapter) === state.chapter);
  });

  els.chapterBody.querySelectorAll("[data-reply]").forEach((button) => {
    button.addEventListener("click", () => openReplyDialog(button.dataset.reply));
  });
  els.chapterBody.querySelectorAll("[data-delete-note]").forEach((button) => {
    button.addEventListener("click", () => deleteAnnotation(button.dataset.deleteNote));
  });
  els.chapterBody.querySelectorAll("[data-delete-reply]").forEach((button) => {
    const noteCard = button.closest(".note-card");
    const parentButton = noteCard ? noteCard.querySelector("[data-reply]") : null;
    if (parentButton) {
      button.addEventListener("click", () => deleteReply(parentButton.dataset.reply, button.dataset.deleteReply));
    }
  });

  els.readerPage.classList.remove("turning");
  requestAnimationFrame(() => els.readerPage.classList.add("turning"));
  if (!keepScroll) {
    window.scrollTo({ top: els.readerPage.offsetTop - 84, behavior: "smooth" });
  }
  updateProgress();
}

function updateEditorControls() {
  if (!els.editorActions) return;
  els.editorActions.hidden = !isDzj();
  if (els.deleteChapter) els.deleteChapter.disabled = book.chapters.length <= 1;
}

function next(delta) {
  renderChapter(state.chapter + delta);
}

function updateProgress() {
  const pageTop = els.readerPage.offsetTop;
  const pageHeight = Math.max(1, els.readerPage.offsetHeight - window.innerHeight + 120);
  const current = Math.max(0, window.scrollY - pageTop + 120);
  const localProgress = Math.min(1, current / pageHeight);
  const bookProgress = ((state.chapter + localProgress) / book.chapters.length) * 100;
  els.progressBar.style.width = `${Math.max(0, Math.min(100, bookProgress))}%`;
}

function searchBook(query) {
  const needle = query.trim();
  if (needle.length < 1) {
    els.searchResults.classList.remove("open");
    els.searchResults.innerHTML = "";
    return;
  }

  const results = [];
  book.chapters.forEach((chapter, chapterIndex) => {
    chapter.paragraphs.forEach((paragraph) => {
      const hit = paragraph.indexOf(needle);
      if (hit >= 0 && results.length < 8) {
        const start = Math.max(0, hit - 24);
        const end = Math.min(paragraph.length, hit + needle.length + 44);
        results.push({
          chapterIndex,
          title: chapter.title,
          text: `${start > 0 ? "..." : ""}${paragraph.slice(start, end)}${end < paragraph.length ? "..." : ""}`,
        });
      }
    });
  });

  els.searchResults.classList.add("open");
  if (!results.length) {
    els.searchResults.innerHTML = `<div class="result-item">没有找到“${escapeHtml(needle)}”。</div>`;
    return;
  }

  els.searchResults.innerHTML = results
    .map((result) => {
      const text = escapeHtml(result.text).replaceAll(escapeHtml(needle), `<mark>${escapeHtml(needle)}</mark>`);
      return `
        <button class="result-item" type="button" data-chapter="${result.chapterIndex}">
          <strong>${escapeHtml(result.title)}</strong>
          <span>${text}</span>
        </button>
      `;
    })
    .join("");

  els.searchResults.querySelectorAll(".result-item").forEach((button) => {
    button.addEventListener("click", () => renderChapter(Number(button.dataset.chapter)));
  });
}

function captureSelection() {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) {
    els.selectionPop.classList.remove("open");
    return;
  }
  const range = selection.getRangeAt(0);
  const paragraph = range.commonAncestorContainer.nodeType === Node.TEXT_NODE
    ? range.commonAncestorContainer.parentElement.closest("[data-paragraph]")
    : range.commonAncestorContainer.closest("[data-paragraph]");
  if (!paragraph) {
    els.selectionPop.classList.remove("open");
    return;
  }
  const text = selection.toString().trim();
  if (!text || text.length > 220) {
    els.selectionPop.classList.remove("open");
    return;
  }
  const rect = range.getBoundingClientRect();
  state.pendingSelection = {
    chapterIndex: state.chapter,
    paragraphIndex: Number(paragraph.dataset.paragraph),
    selectedText: text,
  };
  els.selectionPop.style.left = `${rect.left + rect.width / 2}px`;
  els.selectionPop.style.top = `${rect.bottom + 8}px`;
  els.selectionPop.classList.add("open");
}

function openNoteDialog() {
  if (!state.pendingSelection) return;
  if (!ensureLoggedIn()) return;
  state.replyTarget = null;
  els.noteDialogTitle.textContent = "添加批注";
  els.selectedQuote.textContent = state.pendingSelection.selectedText;
  els.noteText.value = "";
  els.selectionPop.classList.remove("open");
  els.noteDialog.showModal();
  els.noteText.focus();
}

function openReplyDialog(annotationId) {
  if (!ensureLoggedIn()) return;
  const note = state.annotations.find((item) => item.id === annotationId);
  if (!note) return;
  state.replyTarget = annotationId;
  state.pendingSelection = null;
  els.noteDialogTitle.textContent = "回复批注";
  els.selectedQuote.textContent = `${note.author}：${note.note}`;
  els.noteText.value = "";
  els.noteDialog.showModal();
  els.noteText.focus();
}

async function saveNote() {
  const note = els.noteText.value.trim();
  if (!note) return;
  if (!state.user) {
    els.noteDialog.close();
    openLoginDialog();
    return;
  }
  els.saveNote.disabled = true;
  try {
    if (state.replyTarget) {
      await api(`/annotations/${state.replyTarget}/replies`, {
        method: "POST",
        body: JSON.stringify({ token: state.user.token, note }),
      });
    } else if (state.pendingSelection) {
      await api("/annotations", {
        method: "POST",
        body: JSON.stringify({ token: state.user.token, note, ...state.pendingSelection }),
      });
    }
    els.noteDialog.close();
    await loadAnnotations();
  } catch (error) {
    alert(error.message);
  } finally {
    els.saveNote.disabled = false;
  }
}

function ensureLoggedIn() {
  if (state.user) return true;
  openLoginDialog();
  return false;
}

function openLoginDialog() {
  const current = state.user ? state.user.username : "";
  els.loginUser.value = current === "dzj" || current === "wzl" ? current : "visitor";
  els.loginName.value = current && current !== "dzj" && current !== "wzl" ? current : "";
  els.loginPassword.value = "";
  syncLoginFields();
  els.loginDialog.showModal();
  if (els.loginUser.value === "visitor") els.loginName.focus();
}

async function login() {
  els.loginSubmit.disabled = true;
  els.loginHint.textContent = "正在登录...";
  const selectedUser = els.loginUser.value;
  const username = selectedUser === "visitor" ? els.loginName.value : selectedUser;
  const bindFrom = state.user && String(state.user.id || "").startsWith("guest:")
    ? state.user.token
    : "";
  try {
    const payload = await api("/login", {
      method: "POST",
      body: JSON.stringify({
        username,
        passphrase: selectedUser === "visitor" ? els.loginPassword.value : "",
        bindFrom,
        password: els.loginPassword.value,
        invite: new URLSearchParams(window.location.search).get("invite") || "",
      }),
    });
    state.user = payload.user;
    localStorage.setItem("weatherReader.user", JSON.stringify(state.user));
    applySettings();
    await loadAnnotations();
    els.loginDialog.close();
  } catch (error) {
    els.loginHint.textContent = error.message;
  } finally {
    els.loginSubmit.disabled = false;
  }
}

function syncLoginFields() {
  const selectedUser = els.loginUser.value;
  els.loginNameWrap.hidden = selectedUser !== "visitor";
  els.loginPasswordWrap.hidden = selectedUser === "dzj";
  if (selectedUser === "visitor") {
    els.loginPasswordLabel.textContent = "口令（可选）";
    els.loginPassword.placeholder = "不填也能评论；填写后可跨设备管理";
    els.loginHint.textContent = state.user && String(state.user.id || "").startsWith("guest:")
      ? "可补一个口令，把当前设备的批注绑定成长期身份。"
      : "只填昵称即可评论；填写口令可在其他设备继续管理自己的批注。";
  } else if (selectedUser === "dzj") {
    els.loginHint.textContent = "dzj 需要使用邀请链接自动登录。";
  } else {
    els.loginPasswordLabel.textContent = "口令";
    els.loginPassword.placeholder = "请输入口令";
    els.loginHint.textContent = "请输入身份口令。";
  }
}

async function loginFromInvite() {
  const invite = new URLSearchParams(window.location.search).get("invite");
  if (!invite || state.user) return;
  try {
    const payload = await api("/login", {
      method: "POST",
      body: JSON.stringify({ username: "dzj", invite }),
    });
    state.user = payload.user;
    localStorage.setItem("weatherReader.user", JSON.stringify(state.user));
    applySettings();
    const cleanUrl = `${window.location.origin}${window.location.pathname}${window.location.hash}`;
    window.history.replaceState({}, "", cleanUrl);
  } catch (error) {
    console.warn(error);
  }
}

function paragraphsFromEditor(value) {
  return String(value || "")
    .split(/\n\s*\n/g)
    .map((paragraph) => paragraph.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function openChapterEditor(mode) {
  if (!isDzj()) return;
  state.chapterEditMode = mode;
  const chapter = book.chapters[state.chapter];
  const isNew = mode === "add";
  els.chapterEditorTitle.textContent = isNew ? "新建章节" : "编辑本章";
  els.chapterEditorHint.textContent = "正文会按空行分段保存。保存后所有读者都会看到新内容。";
  els.chapterTitleInput.value = isNew ? "" : chapter.title;
  els.chapterTextInput.value = isNew ? "" : chapter.paragraphs.join("\n\n");
  els.chapterEditorDialog.showModal();
  els.chapterTitleInput.focus();
}

async function saveChapter() {
  if (!isDzj()) return;
  const title = els.chapterTitleInput.value.trim();
  const paragraphs = paragraphsFromEditor(els.chapterTextInput.value);
  if (!title) return alert("请填写章节标题");
  if (!paragraphs.length) return alert("请填写正文内容");

  const nextChapter = { title, paragraphs };
  const isNew = state.chapterEditMode === "add";
  const targetChapter = isNew ? book.chapters.length : state.chapter;
  const startedAt = performance.now();

  els.saveChapter.disabled = true;
  const originalText = els.saveChapter.textContent;
  els.saveChapter.textContent = "保存中...";
  els.chapterEditorHint.textContent = "正在保存，请稍等。";
  try {
    const payload = await api(isNew ? "/book/chapters" : `/book/chapters/${state.chapter}`, {
      method: isNew ? "POST" : "PUT",
      body: JSON.stringify({ token: state.user.token, chapter: nextChapter }),
    });
    book = payload.book;
    const savedChapterIndex = payload.chapterIndex === undefined ? targetChapter : payload.chapterIndex;
    state.chapter = Math.min(savedChapterIndex, book.chapters.length - 1);
    renderNav();
    renderChapter(state.chapter, true);
    els.chapterEditorHint.textContent = `保存成功，用时 ${Math.max(0.1, (performance.now() - startedAt) / 1000).toFixed(1)} 秒。`;
    window.setTimeout(() => {
      if (els.chapterEditorDialog.open) els.chapterEditorDialog.close();
    }, 650);
  } catch (error) {
    els.chapterEditorHint.textContent = `保存失败：${error.message}`;
  } finally {
    els.saveChapter.disabled = false;
    els.saveChapter.textContent = originalText;
  }
}

async function deleteChapter() {
  if (!isDzj()) return;
  if (book.chapters.length <= 1) {
    alert("至少需要保留一个章节");
    return;
  }
  const chapter = book.chapters[state.chapter];
  if (!confirm(`删除「${chapter.title}」？该章节正文和这一章上的批注都会删除。`)) return;

  const targetChapter = Math.max(0, state.chapter - 1);
  els.deleteChapter.disabled = true;
  try {
    const payload = await api(`/book/chapters/${state.chapter}`, {
      method: "DELETE",
      body: JSON.stringify({ token: state.user.token }),
    });
    book = payload.book;
    state.chapter = Math.min(targetChapter, book.chapters.length - 1);
    state.annotations = (payload.annotations && payload.annotations.annotations) || state.annotations;
    renderNav();
    renderChapter(state.chapter, true);
  } catch (error) {
    alert(error.message);
  } finally {
    updateEditorControls();
  }
}

async function deleteAnnotation(id) {
  if (!state.user) return openLoginDialog();
  if (!confirm("删除这条批注？")) return;
  try {
    await api(`/annotations/${id}`, {
      method: "DELETE",
      body: JSON.stringify({ token: state.user.token }),
    });
    await loadAnnotations();
  } catch (error) {
    alert(error.message);
  }
}

async function deleteReply(annotationId, replyId) {
  if (!state.user) return openLoginDialog();
  if (!confirm("删除这条回复？")) return;
  try {
    await api(`/annotations/${annotationId}/replies/${replyId}`, {
      method: "DELETE",
      body: JSON.stringify({ token: state.user.token }),
    });
    await loadAnnotations();
  } catch (error) {
    alert(error.message);
  }
}

els.prevChapter.addEventListener("click", () => next(-1));
els.footerPrev.addEventListener("click", () => next(-1));
els.nextChapter.addEventListener("click", () => next(1));
els.footerNext.addEventListener("click", () => next(1));
els.menuToggle.addEventListener("click", () => els.library.classList.toggle("open"));
els.themeToggle.addEventListener("click", () => {
  state.theme = state.theme === "night" ? "day" : "night";
  localStorage.setItem("weatherReader.theme", state.theme);
  applySettings();
});
els.fontSize.addEventListener("input", (event) => {
  state.fontSize = Number(event.target.value);
  localStorage.setItem("weatherReader.fontSize", String(state.fontSize));
  applySettings();
});
els.lineWidth.addEventListener("input", (event) => {
  state.lineWidth = Number(event.target.value);
  localStorage.setItem("weatherReader.lineWidth", String(state.lineWidth));
  applySettings();
});
els.searchInput.addEventListener("input", (event) => searchBook(event.target.value));
els.annotateSelection.addEventListener("click", openNoteDialog);
els.saveNote.addEventListener("click", saveNote);
els.editChapter.addEventListener("click", () => openChapterEditor("edit"));
els.addChapter.addEventListener("click", () => openChapterEditor("add"));
els.deleteChapter.addEventListener("click", deleteChapter);
els.saveChapter.addEventListener("click", saveChapter);
els.userButton.addEventListener("click", () => {
  openLoginDialog();
});
els.loginUser.addEventListener("change", () => {
  syncLoginFields();
});
els.loginSubmit.addEventListener("click", login);
document.addEventListener("selectionchange", () => window.setTimeout(captureSelection, 0));
document.addEventListener("mousedown", (event) => {
  if (!els.selectionPop.contains(event.target)) {
    els.selectionPop.classList.remove("open");
  }
});
window.addEventListener("scroll", updateProgress, { passive: true });
window.addEventListener("resize", updateProgress);
window.addEventListener("keydown", (event) => {
  if (event.target.matches("input, textarea, select")) return;
  if (event.key === "ArrowLeft") next(-1);
  if (event.key === "ArrowRight") next(1);
});

async function init() {
  applySettings();
  await loadBook();
  renderNav();
  renderChapter(state.chapter, true);
  await loginFromInvite();
  await loadAnnotations();
}

init();
