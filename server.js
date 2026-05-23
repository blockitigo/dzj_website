const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 3057);
const HOST = process.env.HOST || "0.0.0.0";
const BASE_PATH = (process.env.BASE_PATH || "/dzj_website").replace(/\/$/, "");
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || "change-me";
const INVITE_TOKEN = process.env.INVITE_TOKEN || "invite-change-me";
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const DATA_FILE = path.join(DATA_DIR, "annotations.json");
const BOOK_FILE = path.join(DATA_DIR, "book.json");
const INITIAL_BOOK_FILE = path.join(ROOT, "book-data.js");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

function ensureDataFile() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ annotations: [] }, null, 2));
  }
}

function parseInitialBook() {
  const source = fs.readFileSync(INITIAL_BOOK_FILE, "utf8");
  const match = source.match(/window\.BOOK_DATA\s*=\s*([\s\S]*?);\s*$/);
  if (!match) throw new Error("无法读取初始书稿");
  return JSON.parse(match[1]);
}

function ensureBookFile() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(BOOK_FILE)) {
    fs.writeFileSync(BOOK_FILE, JSON.stringify(validateBook(parseInitialBook()), null, 2));
  }
}

function readBook() {
  ensureBookFile();
  return JSON.parse(fs.readFileSync(BOOK_FILE, "utf8"));
}

function writeBook(book) {
  ensureBookFile();
  const tmp = `${BOOK_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(validateBook(book), null, 2));
  fs.renameSync(tmp, BOOK_FILE);
}

function validateBook(input) {
  const book = input && typeof input === "object" ? input : {};
  const title = String(book.title || "天气晴雨").trim().slice(0, 80);
  const subtitle = String(book.subtitle || "").trim().slice(0, 120);
  const source = Array.isArray(book.source) ? book.source.map((item) => String(item).slice(0, 120)).slice(0, 20) : [];
  const chapters = Array.isArray(book.chapters) ? book.chapters : [];
  if (!chapters.length) throw new Error("至少需要保留一个章节");
  return {
    title,
    subtitle,
    source,
    chapters: chapters.slice(0, 120).map((chapter, index) => {
      return validateChapter(chapter, index);
    }),
  };
}

function validateChapter(chapter, index = 0) {
  const title = String((chapter && chapter.title) || `第 ${index + 1} 章`).trim().slice(0, 120);
  const rawParagraphs = chapter && Array.isArray(chapter.paragraphs) ? chapter.paragraphs : [];
  const paragraphs = rawParagraphs
    .map((paragraph) => String(paragraph || "").trim())
    .filter(Boolean)
    .slice(0, 2000);
  if (!paragraphs.length) throw new Error("章节正文不能为空");
  return { title, paragraphs };
}

function readData() {
  ensureDataFile();
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
}

function writeData(data) {
  ensureDataFile();
  const tmp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function requireDzj(token) {
  const user = getUser(token);
  return user && user.username === "dzj" ? user : null;
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 5 * 1024 * 1024) {
        reject(new Error("请求内容过大"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("JSON 格式不正确"));
      }
    });
  });
}

function getUser(token) {
  if (token === tokenFor("dzj")) return { username: "dzj", id: "dzj" };
  if (token === tokenFor("wzl")) return { username: "wzl", id: "wzl" };
  const guest = parseGuestToken(token);
  if (guest) return guest;
  return null;
}

function tokenFor(username) {
  const secret = username === "dzj" ? INVITE_TOKEN : OWNER_PASSWORD;
  return crypto.createHash("sha256").update(`${username}:${secret}`).digest("hex").slice(0, 40);
}

function base64Url(input) {
  return Buffer.from(input, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(input) {
  const normalized = String(input || "").replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function signGuest(id, encodedName) {
  return crypto
    .createHmac("sha256", `${OWNER_PASSWORD}:${INVITE_TOKEN}`)
    .update(`guest:${id}:${encodedName}`)
    .digest("hex")
    .slice(0, 40);
}

function stableGuestId(username, passphrase) {
  return crypto
    .createHash("sha256")
    .update(`stable-guest:${username}:${passphrase}:${OWNER_PASSWORD}:${INVITE_TOKEN}`)
    .digest("hex")
    .slice(0, 32);
}

function tokenForGuest(username, passphrase = "") {
  const id = passphrase ? `stable-${stableGuestId(username, passphrase)}` : randomId();
  const encodedName = base64Url(username);
  return `guest.${id}.${encodedName}.${signGuest(id, encodedName)}`;
}

function parseGuestToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 4 || parts[0] !== "guest") return null;
  const [, id, encodedName, signature] = parts;
  if (!id || !encodedName || signature !== signGuest(id, encodedName)) return null;
  const username = sanitizeUsername(fromBase64Url(encodedName));
  if (!username) return null;
  return { username, id: `guest:${id}` };
}

function sanitizeUsername(value) {
  const username = String(value || "").trim().replace(/\s+/g, " ").slice(0, 24);
  if (!username) return "";
  if (/^(dzj|wzl)$/i.test(username)) return "";
  return username;
}

function sanitizePassphrase(value) {
  return String(value || "").trim().slice(0, 80);
}

function randomId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${crypto.randomBytes(16).toString("hex")}`;
}

function safeAnnotation(input, user) {
  const chapterIndex = Number(input.chapterIndex);
  const paragraphIndex = Number(input.paragraphIndex);
  const selectedText = String(input.selectedText || "").trim().slice(0, 240);
  const note = String(input.note || "").trim().slice(0, 1200);
  if (!Number.isInteger(chapterIndex) || chapterIndex < 0) throw new Error("章节无效");
  if (!Number.isInteger(paragraphIndex) || paragraphIndex < 0) throw new Error("段落无效");
  if (!selectedText) throw new Error("请选择要批注的文字");
  if (!note) throw new Error("批注内容不能为空");
  return {
    id: randomId(),
    chapterIndex,
    paragraphIndex,
    selectedText,
    note,
    author: user.username,
    authorId: user.id || user.username,
    replies: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function ownsItem(item, user) {
  const ownerId = item.authorId || item.author;
  if (ownerId === (user.id || user.username)) return true;
  return isAdmin(user) && ownerId !== "wzl" && ownerId !== "dzj";
}

function isAdmin(user) {
  return user && (user.username === "wzl" || user.username === "dzj");
}

function migrateAuthor(data, fromUser, toUser) {
  if (!fromUser || !toUser || fromUser.id === toUser.id) return 0;
  let count = 0;
  data.annotations.forEach((annotation) => {
    if (ownsItem(annotation, fromUser)) {
      annotation.author = toUser.username;
      annotation.authorId = toUser.id;
      annotation.updatedAt = new Date().toISOString();
      count += 1;
    }
    (annotation.replies || []).forEach((reply) => {
      if (ownsItem(reply, fromUser)) {
        reply.author = toUser.username;
        reply.authorId = toUser.id;
        annotation.updatedAt = new Date().toISOString();
        count += 1;
      }
    });
  });
  return count;
}

async function handleApi(req, res, apiPath) {
  if (req.method === "GET" && apiPath === "/book") {
    return sendJson(res, 200, { book: readBook() });
  }

  if (req.method === "PUT" && apiPath === "/book") {
    const body = await parseBody(req);
    if (!requireDzj(body.token)) return sendJson(res, 403, { error: "只有 dzj 可以编辑正文" });
    writeBook(body.book);
    return sendJson(res, 200, { book: readBook() });
  }

  const chapterMatch = apiPath.match(/^\/book\/chapters\/(\d+)$/);
  if (req.method === "PUT" && chapterMatch) {
    const body = await parseBody(req);
    if (!requireDzj(body.token)) return sendJson(res, 403, { error: "只有 dzj 可以编辑正文" });
    const data = readBook();
    const index = Number(chapterMatch[1]);
    if (!Number.isInteger(index) || index < 0 || index >= data.chapters.length) {
      return sendJson(res, 404, { error: "章节不存在" });
    }
    data.chapters[index] = validateChapter(body.chapter, index);
    writeBook(data);
    return sendJson(res, 200, { book: readBook() });
  }

  if (req.method === "DELETE" && chapterMatch) {
    const body = await parseBody(req);
    if (!requireDzj(body.token)) return sendJson(res, 403, { error: "只有 dzj 可以编辑正文" });
    const data = readBook();
    const index = Number(chapterMatch[1]);
    if (!Number.isInteger(index) || index < 0 || index >= data.chapters.length) {
      return sendJson(res, 404, { error: "章节不存在" });
    }
    if (data.chapters.length <= 1) {
      return sendJson(res, 400, { error: "至少需要保留一个章节" });
    }
    data.chapters.splice(index, 1);
    writeBook(data);

    const annotations = readData();
    annotations.annotations = (annotations.annotations || [])
      .filter((annotation) => annotation.chapterIndex !== index)
      .map((annotation) => {
        if (annotation.chapterIndex > index) annotation.chapterIndex -= 1;
        return annotation;
      });
    writeData(annotations);
    return sendJson(res, 200, { book: readBook(), annotations });
  }

  if (req.method === "POST" && apiPath === "/book/chapters") {
    const body = await parseBody(req);
    if (!requireDzj(body.token)) return sendJson(res, 403, { error: "只有 dzj 可以编辑正文" });
    const data = readBook();
    data.chapters.push(validateChapter(body.chapter, data.chapters.length));
    writeBook(data);
    return sendJson(res, 201, { book: readBook(), chapterIndex: data.chapters.length - 1 });
  }

  if (req.method === "GET" && apiPath === "/annotations") {
    return sendJson(res, 200, readData());
  }

  if (req.method === "POST" && apiPath === "/login") {
    const body = await parseBody(req);
    const rawUsername = String(body.username || "").trim();
    const username = rawUsername.toLowerCase();
    const password = String(body.password || "");
    const invite = String(body.invite || "");
    const passphrase = sanitizePassphrase(body.passphrase);
    if (username === "dzj") {
      if (invite === INVITE_TOKEN) {
        return sendJson(res, 200, { user: { username: "dzj", id: "dzj", token: tokenFor("dzj") } });
      }
      return sendJson(res, 401, { error: "需要有效邀请链接" });
    }
    if (username === "wzl" && password === OWNER_PASSWORD) {
      return sendJson(res, 200, { user: { username: "wzl", id: "wzl", token: tokenFor("wzl") } });
    }
    if (username === "wzl") {
      return sendJson(res, 401, { error: "用户名或密码不正确" });
    }
    const guestName = sanitizeUsername(rawUsername);
    if (!guestName) return sendJson(res, 400, { error: "请输入 1-24 个字的访客昵称，且不能使用 dzj 或 wzl" });
    const guestToken = tokenForGuest(guestName, passphrase);
    const guest = getUser(guestToken);
    let migrated = 0;
    if (passphrase && body.bindFrom) {
      const fromUser = getUser(body.bindFrom);
      if (fromUser && String(fromUser.id || "").startsWith("guest:")) {
        const data = readData();
        migrated = migrateAuthor(data, fromUser, guest);
        if (migrated) writeData(data);
      }
    }
    return sendJson(res, 200, { user: { username: guest.username, id: guest.id, token: guestToken }, migrated });
  }

  if (req.method === "POST" && apiPath === "/annotations") {
    const body = await parseBody(req);
    const user = getUser(body.token);
    if (!user) return sendJson(res, 401, { error: "请先登录" });
    const data = readData();
    data.annotations.unshift(safeAnnotation(body, user));
    writeData(data);
    return sendJson(res, 201, data);
  }

  const deleteAnnotationMatch = apiPath.match(/^\/annotations\/([^/]+)$/);
  if (req.method === "DELETE" && deleteAnnotationMatch) {
    const body = await parseBody(req);
    const user = getUser(body.token);
    if (!user) return sendJson(res, 401, { error: "请先登录" });
    const data = readData();
    const index = data.annotations.findIndex((item) => item.id === deleteAnnotationMatch[1]);
    if (index < 0) return sendJson(res, 404, { error: "批注不存在" });
    if (!ownsItem(data.annotations[index], user)) {
      return sendJson(res, 403, { error: "只能删除自己的批注" });
    }
    data.annotations.splice(index, 1);
    writeData(data);
    return sendJson(res, 200, data);
  }

  const replyMatch = apiPath.match(/^\/annotations\/([^/]+)\/replies$/);
  if (req.method === "POST" && replyMatch) {
    const body = await parseBody(req);
    const user = getUser(body.token);
    if (!user) return sendJson(res, 401, { error: "请先登录" });
    const note = String(body.note || "").trim().slice(0, 1200);
    if (!note) return sendJson(res, 400, { error: "回复内容不能为空" });
    const data = readData();
    const annotation = data.annotations.find((item) => item.id === replyMatch[1]);
    if (!annotation) return sendJson(res, 404, { error: "批注不存在" });
    annotation.replies = annotation.replies || [];
    annotation.replies.push({
      id: randomId(),
      author: user.username,
      authorId: user.id || user.username,
      note,
      createdAt: new Date().toISOString(),
    });
    annotation.updatedAt = new Date().toISOString();
    writeData(data);
    return sendJson(res, 201, data);
  }

  const deleteReplyMatch = apiPath.match(/^\/annotations\/([^/]+)\/replies\/([^/]+)$/);
  if (req.method === "DELETE" && deleteReplyMatch) {
    const body = await parseBody(req);
    const user = getUser(body.token);
    if (!user) return sendJson(res, 401, { error: "请先登录" });
    const data = readData();
    const annotation = data.annotations.find((item) => item.id === deleteReplyMatch[1]);
    if (!annotation) return sendJson(res, 404, { error: "批注不存在" });
    annotation.replies = annotation.replies || [];
    const replyIndex = annotation.replies.findIndex((reply) => reply.id === deleteReplyMatch[2]);
    if (replyIndex < 0) return sendJson(res, 404, { error: "回复不存在" });
    if (!ownsItem(annotation.replies[replyIndex], user)) {
      return sendJson(res, 403, { error: "只能删除自己的回复" });
    }
    annotation.replies.splice(replyIndex, 1);
    annotation.updatedAt = new Date().toISOString();
    writeData(data);
    return sendJson(res, 200, data);
  }

  return sendJson(res, 404, { error: "接口不存在" });
}

function serveStatic(req, res, pathname) {
  let relative = pathname.slice(BASE_PATH.length).replace(/^\/+/, "");
  if (!relative) relative = "index.html";
  const filePath = path.normalize(path.join(ROOT, relative));
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }
  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Not found");
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600",
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (!url.pathname.startsWith(BASE_PATH)) {
      res.writeHead(302, { Location: `${BASE_PATH}/` });
      return res.end();
    }
    const subPath = url.pathname.slice(BASE_PATH.length) || "/";
    if (subPath.startsWith("/api/")) {
      return await handleApi(req, res, subPath.slice(4));
    }
    return serveStatic(req, res, url.pathname);
  } catch (error) {
    return sendJson(res, 500, { error: error.message || "服务器错误" });
  }
});

ensureDataFile();
server.listen(PORT, HOST, () => {
  console.log(`dzj website listening on http://${HOST}:${PORT}${BASE_PATH}/`);
});
