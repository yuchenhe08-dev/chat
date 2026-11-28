const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 8e6 });
const ROOT = __dirname;
const MESSAGE_FILE = path.join(ROOT, "message.json");
const PORT = process.env.PORT || 3000;

app.disable("x-powered-by");
app.use(express.json({ limit: "20kb" }));

// Admin password verifier (scrypt hash); the password itself is not stored in plain text.
const ADMIN_SALT = "chatroom-admin-v1";
const ADMIN_HASH = "rlG7KjDdkHMTknQUyK9F6AqLD6dUKULCMEeSima09UuC21P2LYYxNodWCD8/nUJ1HmCnCMDQJ/sYN0Hwy05/VA==";
function checkAdminPassword(password) {
  const actual = crypto.scryptSync(String(password || ""), ADMIN_SALT, 64);
  const expected = Buffer.from(ADMIN_HASH, "base64");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

let messages = [];
try {
  const parsed = JSON.parse(fs.readFileSync(MESSAGE_FILE, "utf8"));
  if (Array.isArray(parsed)) messages = parsed.slice(-1000);
} catch (_) {
  fs.writeFileSync(MESSAGE_FILE, "[]\n");
}

let saveQueue = Promise.resolve();
function saveMessages() {
  const snapshot = JSON.stringify(messages.slice(-1000), null, 2);
  saveQueue = saveQueue.then(() => fs.promises.writeFile(MESSAGE_FILE, snapshot));
  return saveQueue;
}

const allowedTypes = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, ROOT),
  filename: (_req, file, cb) => {
    const ext = ({ "image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif", "image/webp": ".webp" })[file.mimetype] || ".img";
    cb(null, "img-" + crypto.randomBytes(16).toString("hex") + ext);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, allowedTypes.has(file.mimetype))
});

app.get("/", (_req, res) => res.sendFile(path.join(ROOT, "index.html")));
app.get("/style.css", (_req, res) => res.sendFile(path.join(ROOT, "style.css")));
app.get("/app.js", (_req, res) => res.sendFile(path.join(ROOT, "app.js")));
app.get("/img-:name", (req, res) => {
  const name = "img-" + req.params.name;
  if (!/^img-[a-f0-9]{32}\.(jpg|png|gif|webp)$/.test(name)) return res.sendStatus(404);
  res.sendFile(path.join(ROOT, name));
});
app.get("/health", (_req, res) => res.json({ ok: true }));

app.post("/upload", (req, res) => {
  upload.single("image")(req, res, err => {
    if (err) return res.status(400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "图片不能超过 5MB" : "图片上传失败" });
    if (!req.file) return res.status(400).json({ error: "只支持 JPG、PNG、GIF、WebP 图片" });
    res.json({ url: "/" + req.file.filename });
  });
});

io.on("connection", socket => {
  socket.emit("history", messages.slice(-300));
  socket.data.isAdmin = false;

  socket.on("chat:send", async data => {
    const nickname = String(data && data.nickname || "访客").trim().slice(0, 24) || "访客";
    const content = String(data && data.content || "").trim().slice(0, 2000);
    const image = String(data && data.image || "");
    if (!content && !/^\/img-[a-f0-9]{32}\.(jpg|png|gif|webp)$/.test(image)) return;
    const message = {
      id: crypto.randomUUID(),
      nickname,
      content,
      image: image || null,
      time: new Date().toISOString()
    };
    messages.push(message);
    messages = messages.slice(-1000);
    try { await saveMessages(); } catch (e) { console.error("保存消息失败:", e); }
    io.emit("chat:new", message);
  });

  socket.on("admin:login", password => {
    const ok = checkAdminPassword(password);
    socket.data.isAdmin = ok;
    socket.emit("admin:result", { ok, message: ok ? "管理员登录成功" : "密码错误" });
  });

  socket.on("admin:poke", data => {
    if (!socket.data.isAdmin) return;
    const target = String(data && data.target || "所有人").trim().slice(0, 24) || "所有人";
    io.emit("admin:poke", { target, time: new Date().toISOString() });
  });
});

server.listen(PORT, "0.0.0.0", () => console.log("聊天室已启动，端口：" + PORT));
