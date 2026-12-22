import { group, b64, bytes } from "./group.js";
const $ = (id) => document.getElementById(id);
const show = (v) => ($("status").textContent = v);
const pending = new Map();
let latest,
  seq = 0,
  validating = false;
let room = location.pathname.split("/")[2],
  secret,
  me,
  nick,
  proof,
  socket,
  rev,
  mls,
  names = new Map(),
  queue = Promise.resolve();
let stopped = false,
  deadline = Infinity,
  mono = Infinity,
  retry = 0,
  last = 0,
  changing,
  confirmed = false;
const left = () => Math.min(deadline - Date.now(), mono - performance.now());
const formatTime = (ms) =>
  new Date(Math.ceil(ms / 1000) * 1000).toISOString().slice(11, 19);
function sync(ms) {
  $("timer").textContent = formatTime(ms);
  deadline = Math.min(deadline, Date.now() + ms);
  mono = Math.min(mono, performance.now() + ms);
  last = Date.now();
}
$("why").onclick = () => $("info").showModal();
$("destroy").onclick = () => $("ask").showModal();
$("cancel").onclick = () => $("ask").close();
$("confirm").onclick = () => {
  if (socket?.readyState !== 1) return;
  confirmed = true;
  socket.send(JSON.stringify({ t: "destroy" }));
  $("ask").close();
  $("chat").hidden = true;
  show("正在銷毀…");
  setTimeout(() => finish("未收到銷毀確認"), 5000);
};
$("leave").onclick = () => finish("已離開房間");
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(
      location.origin + "/r/" + room + "#" + b64(secret),
    );
    $("copy").textContent = "已複製連結";
  } catch {
    $("copy").textContent = "複製失敗，請重試";
  }
  setTimeout(() => ($("copy").textContent = "複製邀請連結"), 1800);
};
function finish(reason = "房間已結束或連結無效") {
  if (stopped) return;
  stopped = true;
  pending.clear();
  socket?.close();
  socket = null;
  secret?.fill(0);
  mls = secret = nick = proof = room = null;
  names.clear();
  clearTimeout(changing);
  $("home").hidden = $("chat").hidden = true;
  $("members").replaceChildren();
  $("messages").replaceChildren();
  $("nick").value = $("text").value = "";
  $("ask").close();
  $("info").close();
  show("");
  $("reason").textContent = reason;
  $("end").hidden = false;
  history.replaceState(null, "", "/");
}
const duration = $("duration");
const selectedMinutes = () =>
  Number(duration.querySelector("input:checked").value);
if (room) {
  duration.hidden = true;
  const fragment = location.hash.slice(1);
  history.replaceState(null, "", location.pathname);
  try {
    secret = bytes(fragment);
    if (secret.length !== 32) finish();
  } catch {
    finish();
  }
  $("home").classList.add("guest");
  $("invite").hidden = $("guest-label").hidden = false;
  document.querySelector(".dial").hidden = true;
  document.title = "加入聊天室 · mi";
  $("title").textContent = "你收到一封密談邀請";
  $("intro").textContent = "請確認邀請來源，再輸入暱稱加入。";
  $("enter").textContent = "加入聊天室";
  $("nick").placeholder = "讓其他人知道怎麼稱呼你";
  $("note").textContent = "端對端加密 · 只能看到加入後的新訊息";
} else {
  const preview = () => {
    document.querySelector(".dial time").textContent = formatTime(
      selectedMinutes() * 60000,
    );
  };
  duration.onchange = preview;
  addEventListener("pageshow", preview);
}
if (!stopped) $("home").hidden = false;
$("login").onsubmit = async (e) => {
  e.preventDefault();
  nick = $("nick").value.trim();
  if (!nick || stopped) return;
  $("enter").disabled = true;
  duration.disabled = true;
  try {
    await Promise.all(
      ["Ed25519", "X25519"].map((name) =>
        crypto.subtle.generateKey(
          name,
          false,
          name === "Ed25519" ? ["sign", "verify"] : ["deriveBits"],
        ),
      ),
    );
    if (stopped) return;
    secret ??= crypto.getRandomValues(new Uint8Array(32));
    proof = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", secret)),
      (v) => v.toString(16).padStart(2, "0"),
    ).join("");
    connect();
  } catch {
    finish("請使用支援加密的新版瀏覽器與 HTTPS");
  }
};
function connect() {
  if (stopped) return;
  const s = (socket = new WebSocket(
    location.origin.replace(/^http/, "ws") + "/ws",
  ));
  last = Date.now();
  s.onopen = () =>
    s.send(
      JSON.stringify(
        room
          ? { t: "join", room, proof }
          : { t: "create", proof, minutes: selectedMinutes() },
      ),
    );
  s.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (s !== socket || stopped) return;
    if (msg.t === "roster") {
      latest = msg.rev;
      $("send").disabled = true;
    }
    if (msg.t === "ack") {
      const value = pending.get(msg.seq);
      if (value) {
        line(nick, value, true);
        pending.delete(msg.seq);
      }
      return;
    }
    run(s, () => receive(s, msg));
  };
  s.onclose = (e) => {
    if (s !== socket || stopped) return;
    if (e.code === 4000) return finish();
    if (confirmed) return finish("未收到銷毀確認");
    if (e.code === 4008) return finish("房間已滿或建立過於頻繁");
    if (!room || e.code === 4003) return finish("無法建立安全連線");
    clearTimeout(changing);
    retry ||= Date.now() + 30000;
    $("chat").hidden = true;
    $("ask").close();
    show("連線中斷，正在重新驗證房間…");
    mls = null;
    setTimeout(connect, 1200);
  };
}
function run(s, fn) {
  queue = queue
    .then(() => {
      if (!stopped && socket === s && s.readyState === 1) return fn();
    })
    .catch(() => {
      if (s === socket) finish("無法驗證安全連線，已離開房間");
    });
}
function line(name, value, mine = false) {
  const el = document.createElement("article");
  const label = document.createElement("small");
  label.textContent = name;
  el.append(label);
  if (value) {
    const div = document.createElement("div");
    div.textContent = value;
    el.append(div);
  }
  if (mine) el.className = "mine";
  const log = $("messages");
  log.append(el);
  log.scrollTop = log.scrollHeight;
}
function members() {
  $("members").replaceChildren(
    names.size + " 人",
    ...Array.from(names, ([id, n]) => {
      const span = document.createElement("span");
      span.textContent = n || "成員 #" + id.slice(0, 6);
      span.title = id.slice(0, 6);
      return span;
    }),
  );
}
async function receive(s, msg) {
  if (msg.t === "pong") {
    sync(msg.left);
    if (
      validating &&
      mls?.ready &&
      rev === latest &&
      !confirmed &&
      s.readyState === 1
    ) {
      validating = false;
      $("chat").hidden = false;
    }
    return;
  }
  if (msg.t === "in") {
    sync(msg.left);
    validating = false;
    me = msg.id;
    room = msg.room;
    history.replaceState(null, "", "/r/" + room);
    $("home").hidden = true;
    $("nick").value = "";
    return;
  }
  if (msg.rev !== latest) return;
  if (msg.t === "roster") {
    rev = msg.rev;
    clearTimeout(changing);
    changing = setTimeout(() => finish("安全連線逾時"), 15000);
    show("正在驗證成員與更新金鑰…");
    for (const [id, name] of names)
      if (!msg.ids.includes(id)) {
        names.delete(id);
        line((name || "成員") + " 已離開");
      }
    for (const id of msg.ids) if (!names.has(id)) names.set(id, null);
    names.set(me, nick);
    members();
    const next = await group(
      secret,
      room,
      rev,
      msg.ids,
      me,
      (m) =>
        !stopped &&
        socket === s &&
        latest === msg.rev &&
        s.readyState === 1 &&
        s.send(JSON.stringify({ ...m, rev: msg.rev })),
    );
    if (stopped || s !== socket || s.readyState !== 1 || latest !== msg.rev)
      return;
    mls = next;
  } else {
    if (rev !== msg.rev || !mls) return;
    const was = mls.ready;
    const v = await mls.receive(msg);
    if (stopped || socket !== s) return;
    if (v) {
      if (typeof v.name !== "string" || !v.name.trim() || v.name.length > 24)
        throw Error();
      if (!names.get(msg.from)) {
        names.set(msg.from, v.name);
        members();
        line(v.name + " 已加入");
      }
      if (typeof v.text === "string" && v.text.length <= 4096)
        line(names.get(msg.from), v.text);
    }
    if (was) return;
  }
  if (
    rev === latest &&
    mls.ready &&
    !stopped &&
    s === socket &&
    s.readyState === 1
  ) {
    await mls.write({ name: nick });
    if (
      latest !== rev ||
      stopped ||
      s !== socket ||
      confirmed ||
      s.readyState !== 1
    )
      return;
    clearTimeout(changing);
    retry = 0;
    show("");
    if (!validating) $("chat").hidden = false;
    $("send").disabled = false;
  }
}
$("compose").onsubmit = (e) => {
  e.preventDefault();
  const value = $("text").value.trim();
  if (!value || $("send").disabled || left() <= 0) return;
  $("text").value = "";
  const id = ++seq,
    at = latest;
  pending.set(id, value);
  setTimeout(() => {
    if (pending.delete(id) && !stopped)
      line("未確認送達，請重新傳送", value, true);
  }, 5000);
  run(socket, async () => {
    if (at === latest && mls?.ready)
      await mls.write({ name: nick, text: value }, id);
  });
};
setInterval(() => {
  if (stopped) return;
  if (left() <= 0 || (retry && Date.now() >= retry)) return finish();
  if (socket?.readyState === 1) {
    if (Date.now() - last > 15000) {
      disconnect();
      return;
    }
    socket.send(JSON.stringify({ t: "ping" }));
  }
}, 5000);
setInterval(() => {
  if (stopped || !isFinite(deadline)) return;
  if (left() <= 0 || (retry && Date.now() >= retry)) return finish();
  $("timer").textContent = formatTime(left());
  $("timer").className = left() < 60000 ? "red" : "";
}, 200);
addEventListener("pagehide", () => finish("已離開房間"));
function disconnect() {
  if (stopped || !room || !isFinite(deadline)) return;
  retry ||= Date.now() + 30000;
  $("chat").hidden = true;
  $("ask").close();
  $("send").disabled = true;
  socket?.close();
}
addEventListener("offline", disconnect);
document.addEventListener("visibilitychange", () => {
  if (stopped || !room || !isFinite(deadline)) return;
  if (left() <= 0) return finish();
  validating = true;
  $("chat").hidden = true;
  if (!document.hidden && socket?.readyState === 1) {
    if (Date.now() - last > 15000) return disconnect();
    socket.send(JSON.stringify({ t: "ping" }));
  }
});
