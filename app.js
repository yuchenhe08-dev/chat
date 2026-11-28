const socket = io();
const $ = id => document.getElementById(id);
const messagesEl = $("messages");
let adminLoggedIn = false;
let myName = localStorage.getItem("chatNickname") || "访客";
$("nickname").value = myName;

$("saveName").onclick = () => {
  myName = $("nickname").value.trim().slice(0,24) || "访客";
  $("nickname").value = myName;
  localStorage.setItem("chatNickname", myName);
  $("status").textContent = "昵称已保存";
};

function addMessage(m) {
  const empty = messagesEl.querySelector(".welcome");
  if (empty) empty.remove();
  const wrap = document.createElement("div");
  wrap.className = "bubble" + (m.nickname === myName ? " mine" : "");
  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = m.nickname || "访客";
  const body = document.createElement("div");
  body.className = "body";
  if (m.content) body.textContent = m.content;
  if (m.image) {
    const img = document.createElement("img");
    img.src = m.image;
    img.alt = "聊天图片";
    img.loading = "lazy";
    body.appendChild(img);
  }
  const time = document.createElement("div");
  time.className = "time";
  time.textContent = new Date(m.time || Date.now()).toLocaleString();
  wrap.append(meta, body, time);
  messagesEl.appendChild(wrap);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}
socket.on("history", list => {
  messagesEl.innerHTML = "";
  if (!list.length) {
    const w = document.createElement("div");
    w.className = "welcome";
    w.textContent = "欢迎来到聊天室 ☁️";
    messagesEl.appendChild(w);
  } else list.forEach(addMessage);
});
socket.on("chat:new", addMessage);
socket.on("admin:poke", data => {
  const n = document.createElement("div");
  n.className = "welcome";
  n.textContent = "👉 " + (data.target === "所有人" ? "管理员戳了戳所有人" : "管理员戳了戳 " + data.target);
  messagesEl.appendChild(n);
  messagesEl.scrollTop = messagesEl.scrollHeight;
});
function send() {
  const content = $("messageInput").value.trim();
  if (!content) return;
  socket.emit("chat:send", { nickname: myName, content });
  $("messageInput").value = "";
}
$("sendBtn").onclick = send;
$("messageInput").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
});
$("emojiBtn").onclick = () => $("emojiPanel").classList.toggle("hidden");
$("emojiPanel").onclick = e => {
  const emoji = e.target.textContent.trim();
  if (emoji) $("messageInput").value += emoji;
  $("messageInput").focus();
};
$("imageInput").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  $("status").textContent = "正在上传图片…";
  const form = new FormData();
  form.append("image", file);
  try {
    const res = await fetch("/upload", { method: "POST", body: form });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || "上传失败");
    socket.emit("chat:send", { nickname: myName, image: result.url });
    $("status").textContent = "图片已发送";
  } catch (err) { $("status").textContent = err.message; }
  e.target.value = "";
};
$("adminBtn").onclick = () => $("adminModal").classList.remove("hidden");
$("closeAdmin").onclick = () => $("adminModal").classList.add("hidden");
$("adminLogin").onclick = () => socket.emit("admin:login", $("adminPassword").value);
socket.on("admin:result", result => {
  adminLoggedIn = result.ok;
  $("adminStatus").textContent = result.message;
  $("pokeBtn").disabled = !result.ok;
});
$("pokeBtn").onclick = () => {
  if (!adminLoggedIn) return;
  socket.emit("admin:poke", { target: $("pokeTarget").value.trim() || "所有人" });
  $("adminStatus").textContent = "戳一戳已发送";
};