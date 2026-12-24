import { Editor } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import HardBreak from "@tiptap/extension-hard-break";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import { isChatImage, prepareImage } from "./image.js";
import { batch, commitment, dissolve } from "./erase.js";
import { group, b64, bytes, roomCipherSuite } from "./group.js";
const $ = (id) => document.getElementById(id);
const show = (v) => ($("status").textContent = v);
const pending = new Map();
const pendingMasks = new Map();
const messageTimers = new Map();
let relayClockOffset;
const validLifetime = (seconds) =>
  Number.isInteger(seconds) && seconds >= 1 && seconds <= 10;
const timedSettings = [
  {
    toggle: "timed-messages",
    select: "message-expiry-seconds",
    field: "ttlSeconds",
  },
  {
    toggle: "auto-mask-messages",
    select: "message-mask-seconds",
    field: "maskSeconds",
  },
];
for (const setting of timedSettings) {
  $(setting.toggle).onchange = () => {
    for (const other of timedSettings) {
      if (other !== setting && $(setting.toggle).checked)
        $(other.toggle).checked = false;
      $(other.select).disabled = !$(other.toggle).checked;
    }
  };
}
function timedPresentation(value, sentAt) {
  if (value.maskSeconds !== undefined && value.ttlSeconds !== undefined) return;
  if (validLifetime(value.maskSeconds))
    return { mode: "mask", seconds: value.maskSeconds, sentAt };
  if (validLifetime(value.ttlSeconds))
    return { mode: "erase", seconds: value.ttlSeconds, sentAt };
}
const maskDurationMs = 3000;
let imageDraft;
let preparingImage = false;
let currentBatch, erasing, erasingMessage, eraseTarget, notice;
let leaving = false;
const previous = new Set();
function canErase() {
  return (
    !pending.size &&
    !erasing &&
    !confirmed &&
    !$("send").disabled &&
    socket?.readyState === 1 &&
    mls?.ready &&
    rev === latest
  );
}
function refreshErase() {
  const ready = canErase();
  $("erase").disabled = !ready || !previous.size || leaving;
  $("leave").disabled = leaving;
  $("leave").textContent = leaving ? "正在清除發言…" : "離開房間";
  if (!leaving || !ready) return;
  if (previous.size) requestErase();
  else finish("已離開房間");
}
function notifyErase(text) {
  clearTimeout(notice);
  show(text);
  notice = setTimeout(() => {
    if ($("status").textContent === text) show("");
  }, 3500);
}
function completeErase(id, accepted) {
  if (id !== erasing || stopped) return;
  const message = erasingMessage;
  erasing = erasingMessage = null;
  if (accepted) {
    if (message) {
      if (message.isConnected && message.dataset.messageId)
        dissolveMessages([message]);
      notifyErase("已送出這則訊息的銷毀通知");
    } else {
      if (leaving) return finish("已離開房間");
      previous.clear();
      dissolveMessages([...$("messages").querySelectorAll("article.mine")]);
      notifyErase("已清除我的發言，並通知在線成員");
    }
  } else {
    notifyErase(
      leaving ? "尚未確認發言已清除，請再按一次離開房間" : "未確認銷毀，請重試",
    );
    leaving = false;
  }
  refreshErase();
}
function showEraseDialog(message = null) {
  eraseTarget = message;
  $("erase-title").textContent = message
    ? "銷毀這則訊息？"
    : "只銷毀我的發言？";
  $("erase-description").textContent = message
    ? "你和在線成員的畫面會清除這則訊息，其他發言會保留。"
    : "你和在線成員的畫面會清除你在這個分頁先前送出的所有訊息。房間和其他人的發言都會保留。";
  $("erase-confirm").textContent = message ? "確認銷毀" : "銷毀我的發言";
  $("erase-dialog").showModal();
}
$("erase").onclick = () => showEraseDialog();
$("erase-dialog").onclose = () => {
  if (!$("erase-dialog").open) eraseTarget = null;
};
$("erase-confirm").onclick = () => {
  const message = eraseTarget;
  eraseTarget = null;
  $("erase-dialog").close();
  if (message) {
    if (!message.isConnected || !message.dataset.messageId) return;
    if (canErase() && !leaving) requestErase(message);
    else notifyErase("請等連線或傳送完成再銷毀");
  } else if (!$("erase").disabled) requestErase();
};
function requestErase(message = null) {
  const id = ++seq,
    at = rev;
  erasing = id;
  erasingMessage = message;
  const control = message
    ? { eraseOne: Number(message.dataset.messageId) }
    : { eraseMine: [...previous] };
  if (!message) currentBatch = null;
  refreshErase();
  setTimeout(() => completeErase(id, false), 5000);
  run(socket, async () => {
    if (at !== latest || !mls?.ready || erasing !== id)
      return completeErase(id, false);
    await mls.write({ name: nick, ...control }, id);
  });
}
let latest,
  seq = 0,
  validating = false;
let room = location.pathname.split("/")[2],
  mode = "standard",
  secret,
  me,
  nick,
  proof,
  resume,
  socket,
  rev,
  mls,
  names = new Map(),
  rosterIds = [],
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
const editor = new Editor({
  element: $("compose-editor"),
  extensions: [Document, Paragraph, Text, HardBreak],
  injectCSS: false,
  editorProps: {
    attributes: {
      id: "text",
      role: "textbox",
      "aria-label": "訊息",
      "aria-multiline": "true",
      "aria-placeholder": "輸入訊息…",
      spellcheck: "false",
    },
    handleKeyDown(view, event) {
      if (
        event.key !== "Enter" ||
        event.shiftKey ||
        event.isComposing ||
        view.composing ||
        event.keyCode === 229
      )
        return false;
      $("compose").requestSubmit();
      return true;
    },
    handlePaste(_view, event) {
      const image = [...(event.clipboardData?.items || [])].find(
        (item) => item.kind === "file" && item.type.startsWith("image/"),
      );
      if (!image) return false;
      void stageImage(image.getAsFile());
      return true;
    },
  },
});
function showEmojiPanel(open) {
  $("emoji-panel").hidden = !open;
  $("emoji-toggle").setAttribute("aria-expanded", String(open));
}
$("emoji-toggle").onclick = () => {
  const open = $("emoji-panel").hidden;
  showEmojiPanel(open);
  if (open) $("emoji-panel").querySelector("button").focus();
};
$("emoji-panel").onclick = (event) => {
  if (!(event.target instanceof HTMLButtonElement)) return;
  editor.chain().focus().insertContent(event.target.textContent.trim()).run();
  showEmojiPanel(false);
};
$("emoji-panel").onkeydown = (event) => {
  if (event.key !== "Escape") return;
  showEmojiPanel(false);
  $("emoji-toggle").focus();
};
document.addEventListener("pointerdown", (event) => {
  if (
    !$("emoji-panel").contains(event.target) &&
    !$("emoji-toggle").contains(event.target)
  )
    showEmojiPanel(false);
});
const roomCountdownPhases = [
  { seconds: 10, name: "final", warning: "最後十秒" },
  { seconds: 60, name: "critical", warning: "最後一分鐘" },
  { seconds: 300, name: "imminent", warning: "即將銷毀" },
  { seconds: 600, name: "warning", warning: "" },
];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let roomPulse;
reducedMotion.addEventListener("change", () => roomPulse?.cancel());

function updateRoomCountdown(ms) {
  const timer = $("timer");
  const time = formatTime(ms);
  const seconds = Math.ceil(ms / 1000);
  const phase = roomCountdownPhases.find((item) => seconds <= item.seconds);
  const phaseName = phase?.name ?? "normal";
  const tick = timer.textContent !== time;
  if (tick) timer.textContent = time;
  if (timer.dataset.phase !== phaseName) {
    timer.dataset.phase = phaseName;
    $("countdown-warning").textContent = phase?.warning ?? "";
    roomPulse?.cancel();
  }
  if (
    tick &&
    phaseName === "final" &&
    !document.hidden &&
    !reducedMotion.matches
  ) {
    roomPulse?.cancel();
    roomPulse = $("timer-pulse").animate([{ opacity: 0.75 }, { opacity: 0 }], {
      duration: 200,
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
    });
  }
}
let resetUsed = false;
function sync(msg) {
  const { left: ms, minutes, canReset } = msg;
  if (resetUsed && !msg.resetUsed) return;
  if (!resetUsed && msg.resetUsed) {
    resetUsed = true;
    deadline = mono = Infinity;
    $("reset-dialog").close();
    if (msg.t === "reset") line("全房已重新倒數 " + minutes + " 分鐘");
  }
  deadline = Math.min(deadline, Date.now() + ms);
  mono = Math.min(mono, performance.now() + ms);
  last = Date.now();
  updateRoomCountdown(Math.max(0, left()));
  const reset = $("reset");
  const label = resetUsed ? "已重設" : canReset ? "↻ 重設時間" : "已達上限";
  if (reset.disabled !== !canReset) reset.disabled = !canReset;
  if (reset.textContent !== label) reset.textContent = label;
  const resetLength = $("reset-length");
  const lengthLabel = minutes + " 分鐘";
  if (resetLength.textContent !== lengthLabel)
    resetLength.textContent = lengthLabel;
}
$("reset").onclick = () => $("reset-dialog").showModal();
$("reset-confirm").onclick = () => {
  $("reset-dialog").close();
  if ($("reset").disabled || socket?.readyState !== 1 || left() <= 0) return;
  $("reset").disabled = true;
  socket.send(JSON.stringify({ t: "reset" }));
};
$("why").onclick = $("pqc-ready").onclick = () => {
  const info = $("info");
  info.showModal();
  info.scrollTop = 0;
};
$("destroy").onclick = () => $("ask").showModal();
$("cancel").onclick = () => $("ask").close();
$("confirm").onclick = () => {
  if (socket?.readyState !== 1) return;
  confirmed = true;
  socket.send(JSON.stringify({ t: "destroy" }));
  $("ask").close();
  $("erase-dialog").close();
  $("chat").hidden = true;
  show("正在銷毀…");
  setTimeout(() => finish("未收到銷毀確認"), 5000);
};
$("leave").onclick = () => {
  if (leaving || stopped) return;
  if (!previous.size && !pending.size) return finish("已離開房間");
  leaving = true;
  refreshErase();
};
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(
      location.origin +
        "/r/" +
        room +
        "#" +
        (mode === "pqc" ? "pqc." : "") +
        b64(secret),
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
  roomPulse?.cancel();
  pending.clear();
  eraseTarget = erasingMessage = null;
  clearImageDraft();
  previous.clear();
  currentBatch = null;
  clearTimeout(notice);
  socket?.close(4001);
  socket = null;
  secret?.fill(0);
  mls = secret = nick = proof = resume = room = null;
  names.clear();
  clearTimeout(changing);
  $("home").hidden = $("chat").hidden = true;
  $("members").replaceChildren();
  clearMaskTimers();
  for (const node of messageTimers.keys()) stopMessageTimer(node);
  $("messages").replaceChildren();
  $("nick").value = "";
  $("room-password").value = "";
  editor.destroy();
  showEmojiPanel(false);
  $("ask").close();
  $("erase-dialog").close();
  $("reset-dialog").close();
  $("info").close();
  show("");
  $("reason").textContent = reason;
  $("end").hidden = false;
  history.replaceState(null, "", "/");
}
const duration = $("duration");
const pqc = $("enable-pqc");
function showEncryption(state) {
  const badge = $("room-encryption");
  badge.dataset.state = state;
  const labels = {
    preparing: "加密準備中",
    waiting: "PQC 房間 · 等待成員",
    ready: mode === "pqc" ? "PQC 已啟用" : "端對端加密",
  };
  badge.textContent = labels[state];
}
const selectedMinutes = () =>
  Number(duration.querySelector("input:checked").value);
if (room) {
  duration.hidden = true;
  $("pqc-option").hidden = $("pqc-ready").hidden = true;
  $("set-room-password").hidden = true;
  const fragment = location.hash.slice(1);
  history.replaceState(null, "", location.pathname);
  try {
    mode = fragment.startsWith("pqc.") ? "pqc" : "standard";
    secret = bytes(mode === "pqc" ? fragment.slice(4) : fragment);
    if (secret.length !== 32) finish();
  } catch {
    finish();
  }
  $("home").classList.add("guest");
  $("invite").hidden = $("guest-label").hidden = false;
  document.querySelector(".dial").hidden = true;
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
function showPasswordField(visible) {
  $("password-field").hidden = !visible;
  $("set-room-password").setAttribute("aria-expanded", String(visible));
  $("room-password").required = visible;
  if (visible) $("room-password").focus();
  else $("room-password").value = "";
}
$("set-room-password").onclick = () => {
  const visible = $("password-field").hidden;
  showPasswordField(visible);
  $("set-room-password").textContent = visible
    ? "取消設定密碼"
    : "設定入房密碼";
};

$("login").onsubmit = async (e) => {
  e.preventDefault();
  nick = $("nick").value.trim();
  if (!nick || stopped || $("enter").disabled) return;
  const password = $("room-password").value;
  if (password && !password.trim()) {
    show("入房密碼不能只有空白");
    return;
  }
  $("room-password").value = "";
  show("");
  $("enter").disabled = true;
  duration.disabled = true;
  pqc.disabled = true;
  if (!room) mode = pqc.checked ? "pqc" : "standard";
  try {
    await crypto.subtle.generateKey("Ed25519", false, ["sign", "verify"]);
    if (mode === "pqc") {
      const suite = await roomCipherSuite(mode);
      await suite.hpke.generateKeyPair();
    } else {
      await crypto.subtle.generateKey("X25519", false, ["deriveBits"]);
    }
    if (stopped) return;
  } catch {
    $("enter").disabled = duration.disabled = pqc.disabled = false;
    if (mode === "pqc")
      return show("此瀏覽器無法使用後量子加密，請用支援的新版瀏覽器重試。");
    return show("請使用支援加密的新版瀏覽器與 HTTPS。");
  }
  try {
    secret ??= crypto.getRandomValues(new Uint8Array(32));
    proof = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", secret)),
      (v) => v.toString(16).padStart(2, "0"),
    ).join("");
    connect(password);
  } catch {
    finish("請使用支援加密的新版瀏覽器與 HTTPS");
  }
};
function connect(password = "") {
  if (stopped) return;
  const s = (socket = new WebSocket(
    location.origin.replace(/^http/, "ws") + "/ws",
  ));
  last = Date.now();
  s.onopen = () => {
    const admission = room
      ? { t: "join", room, proof, resume, mode }
      : { t: "create", proof, minutes: selectedMinutes(), mode };
    admission.timedMessages = true;
    admission.timedMask = true;
    if (password) admission.password = password;
    password = "";
    s.send(JSON.stringify(admission));
  };
  s.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (s !== socket || stopped) return;
    const receivedAt = Date.now();
    if (Number.isFinite(msg.now)) relayClockOffset = receivedAt - msg.now;
    if (msg.t === "data" || msg.t === "ack") {
      msg.localSentAt =
        Number.isFinite(msg.sentAt) && Number.isFinite(relayClockOffset)
          ? Math.min(receivedAt, msg.sentAt + relayClockOffset)
          : receivedAt;
    }
    if (["in", "reset", "pong"].includes(msg.t)) sync(msg);
    if (msg.t === "reset") return;
    if (msg.t === "roster") {
      latest = msg.rev;
      showEncryption("preparing");
      $("send").disabled = true;
      refreshErase();
    }
    if (msg.t === "ack") {
      if (erasing && msg.seq === erasing) return completeErase(msg.seq, true);
      const value = pending.get(msg.seq);
      if (value) {
        const expiry = timedPresentation(value, msg.localSentAt);
        line(
          nick,
          value.text,
          true,
          undefined,
          value.image,
          me,
          expiry,
          msg.seq,
        );
        pending.delete(msg.seq);
        refreshErase();
      }
      return;
    }
    run(s, () => receive(s, msg));
  };
  s.onclose = (e) => {
    if (s !== socket || stopped) return;
    password = "";
    if (e.code === 4005 || e.code === 4013) {
      if (me) return finish("無法重新驗證入房資格，請重新開啟邀請連結");
      $("enter").disabled = false;
      duration.disabled = false;
      pqc.disabled = false;
      if (room) {
        $("password-help").textContent = "請向邀請者索取密碼。";
        showPasswordField(true);
      }
      show(
        e.code === 4005 ? "請輸入正確的入房密碼" : "驗證暫時忙碌，請稍後再試",
      );
      return;
    }
    if (e.code === 4000) return finish();
    if (confirmed) return finish("未收到銷毀確認");
    if (e.code === 4008) return finish("房間已滿或建立過於頻繁");
    if (!room || e.code === 4003) return finish("無法建立安全連線");
    clearTimeout(changing);
    retry ||= Date.now() + 30000;
    $("chat").hidden = true;
    $("ask").close();
    $("erase-dialog").close();
    $("reset-dialog").close();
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
function cancelPendingMask(content) {
  const entry = pendingMasks.get(content);
  if (!entry) return;
  clearTimeout(entry.timer);
  entry.animation?.cancel();
  pendingMasks.delete(content);
}
function clearMaskTimers() {
  for (const content of pendingMasks.keys()) cancelPendingMask(content);
}
function setMask(content, masked, source = "view-masked") {
  const bubble = content.parentElement;
  bubble.classList.toggle(source, masked);
  const viewMasked = bubble.classList.contains("view-masked");
  const autoMasked = bubble.classList.contains("auto-masked");
  bubble.classList.toggle("masked", viewMasked || autoMasked);
  content.inert = viewMasked || autoMasked;
  const button = bubble.parentElement.querySelector(".message-mask-button");
  if (button) {
    button.textContent = autoMasked ? "顯示" : "再遮蔽";
    button.disabled = viewMasked;
    button.title = viewMasked ? "先取消個人遮蔽才能顯示" : "";
  }
}
function applyPendingMask(content) {
  if (content.isConnected && $("mask-messages").checked) setMask(content, true);
  cancelPendingMask(content);
}
function fadeMessage(element, duration, opacity = 1) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  return element.animate([{ opacity }, { opacity: 0 }], {
    duration,
    easing: "linear",
    fill: "forwards",
  });
}
function startMessageFade(content) {
  const deadline = Date.now() + maskDurationMs;
  const animation = fadeMessage(content, maskDurationMs);
  const timer = setTimeout(() => applyPendingMask(content), maskDurationMs);
  pendingMasks.set(content, { deadline, timer, animation });
}
function stopMessageTimer(node) {
  const entry = messageTimers.get(node);
  if (!entry) return;
  clearTimeout(entry.timer);
  entry.animation?.cancel();
  messageTimers.delete(node);
}
function updateMessageTimer(node) {
  const entry = messageTimers.get(node);
  if (!entry) return;
  const left = Math.min(
    entry.expiresAt - Date.now(),
    entry.monotonicEnd - performance.now(),
  );
  if (left <= 0) {
    const content = node.querySelector(".message-content");
    stopMessageTimer(node);
    if (entry.mode === "mask") {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "message-mask-button";
      button.onclick = () =>
        setMask(
          content,
          !content.parentElement.classList.contains("auto-masked"),
          "auto-masked",
        );
      entry.label.replaceWith(button);
      setMask(content, true, "auto-masked");
      return;
    }
    cancelPendingMask(content);
    forgetMessage(node);
    node.replaceChildren();
    node.remove();
    return;
  }
  const label = Math.ceil(left / 1000) + " 秒";
  if (entry.label.textContent !== label) entry.label.textContent = label;
}
function trackMessageTimer(node, bubble, expiresAt, duration, mode) {
  const label = document.createElement("small");
  label.className = "message-countdown";
  label.setAttribute("role", "timer");
  node.firstElementChild.after(label);
  const remaining = Math.max(0, expiresAt - Date.now());
  const animation = fadeMessage(
    bubble,
    remaining,
    Math.min(1, remaining / duration),
  );
  const timer = setTimeout(() => updateMessageTimer(node), remaining);
  messageTimers.set(node, {
    label,
    expiresAt,
    mode,
    monotonicEnd: performance.now() + remaining,
    timer,
    animation,
  });
}
function forgetMessage(node) {
  delete node.dataset.messageId;
  if (eraseTarget === node) $("erase-dialog").close();
}
function dissolveMessages(nodes) {
  for (const node of nodes) {
    delete node.dataset.author;
    forgetMessage(node);
    stopMessageTimer(node);
    cancelPendingMask(node.querySelector(".message-content"));
  }
  dissolve(nodes);
}
$("mask-messages").onchange = (event) => {
  clearMaskTimers();
  for (const content of $("messages").querySelectorAll(".message-content"))
    setMask(content, event.target.checked);
};
const validMessageId = (value) => Number.isSafeInteger(value) && value > 0;
function line(
  name,
  value,
  mine = false,
  tag,
  image,
  author,
  expiry,
  messageId,
) {
  const duration = expiry && expiry.seconds * 1000;
  const expiresAt = expiry && expiry.sentAt + duration;
  if (stopped || (expiry?.mode === "erase" && expiresAt <= Date.now())) return;
  const el = document.createElement("article");
  const label = document.createElement("small");
  label.textContent = name;
  el.append(label);
  if (value || image) {
    const div = document.createElement("div");
    const content = document.createElement("span");
    content.className = "message-content";
    if (image) {
      const picture = document.createElement("img");
      picture.alt = "聊天圖片";
      picture.src = image;
      content.append(picture);
    }
    if (value) content.append(value);
    div.append(content);
    el.append(div);
    if (expiresAt) trackMessageTimer(el, div, expiresAt, duration, expiry.mode);
    if (validMessageId(messageId)) {
      el.dataset.messageId = String(messageId);
      if (mine) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "message-erase-button";
        button.textContent = "銷毀";
        button.setAttribute("aria-label", "銷毀這則訊息");
        button.onclick = () => showEraseDialog(el);
        div.before(button);
      }
    }
    if ($("mask-messages").checked) startMessageFade(content);
  }
  if (mine) el.className = "mine";
  if (author) el.dataset.author = author;
  if (typeof tag === "string" && tag.length === 44) el.dataset.tag = tag;
  const log = $("messages");
  log.append(el);
  if (expiresAt) updateMessageTimer(el);
  log.scrollTop = log.scrollHeight;
}
function members() {
  $("members").replaceChildren(
    rosterIds.length + " 人",
    ...rosterIds.map((id) => {
      const span = document.createElement("span");
      span.textContent = names.get(id) || "成員 #" + id.slice(0, 6);
      span.title = id.slice(0, 6);
      return span;
    }),
  );
}
function purgeMessages(predicate) {
  dissolveMessages(
    [...$("messages").querySelectorAll("article[data-author]")].filter((node) =>
      predicate(node.dataset.author, node.dataset.messageId),
    ),
  );
}
async function receive(s, msg) {
  if (msg.t === "purge") {
    const name = names.get(msg.id);
    names.delete(msg.id);
    purgeMessages((author) => author === msg.id);
    if (name) line(name + " 已離開");
    return;
  }
  if (msg.t === "pong") {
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
    if (msg.mode !== mode) return finish("房間加密模式與邀請不符");
    validating = false;
    me = msg.id;
    resume = msg.resume;
    if (Array.isArray(msg.retained)) {
      const retained = new Set(msg.retained);
      purgeMessages((author) => !retained.has(author));
      for (const id of names.keys()) if (!retained.has(id)) names.delete(id);
    }
    room = msg.room;
    history.replaceState(null, "", "/r/" + room);
    $("home").hidden = true;
    $("nick").value = "";
    return;
  }
  // Drain each generation in wire order. A newer roster must gate sends,
  // but cannot invalidate a queued welcome or erase from the preceding group.
  if (msg.t === "roster") {
    rev = msg.rev;
    clearTimeout(changing);
    changing = setTimeout(() => finish("安全連線逾時"), 15000);
    show("正在驗證成員與更新金鑰…");
    rosterIds = msg.ids;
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
      mode,
    );
    if (stopped || s !== socket || s.readyState !== 1) return;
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
      if (
        Array.isArray(v.eraseMine) &&
        v.eraseMine.length > 0 &&
        v.eraseMine.length <= 64
      ) {
        const tags = new Set(await Promise.all(v.eraseMine.map(commitment)));
        if (stopped || socket !== s) return;
        dissolveMessages(
          [...$("messages").querySelectorAll("article[data-tag]")].filter(
            (node) => tags.has(node.dataset.tag),
          ),
        );
      } else if (validMessageId(v.eraseOne)) {
        purgeMessages(
          (author, id) => author === msg.from && id === String(v.eraseOne),
        );
      } else {
        const text =
          typeof v.text === "string" && v.text.length <= 4096 ? v.text : "";
        const image = isChatImage(v.image) ? v.image : undefined;
        const expiry = timedPresentation(v, msg.localSentAt);
        const ordinary =
          v.ttlSeconds === undefined &&
          v.maskSeconds === undefined &&
          !msg.timed &&
          !msg.timedMask;
        if ((text || image) && (expiry || ordinary)) {
          line(
            names.get(msg.from),
            text,
            false,
            v.tag,
            image,
            msg.from,
            expiry,
            v.messageId,
          );
        }
      }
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
    showEncryption(
      mode === "pqc" && rosterIds.length === 1 ? "waiting" : "ready",
    );
    if (!validating) $("chat").hidden = false;
    $("send").disabled = false;
    refreshErase();
  }
}
function clearImageDraft() {
  imageDraft = undefined;
  $("image-preview").hidden = true;
  $("image-preview").querySelector("img").removeAttribute("src");
  $("image-file").value = "";
}
async function stageImage(file) {
  if (stopped || $("chat").hidden || preparingImage || !file) return;
  preparingImage = true;
  $("attach").disabled = true;
  try {
    const image = await prepareImage(file);
    if (stopped) return;
    imageDraft = image;
    $("image-preview").querySelector("img").src = image;
    $("image-preview").hidden = false;
  } catch (error) {
    if (!stopped)
      notifyErase(
        error instanceof DOMException ? "無法讀取這張圖片" : error.message,
      );
  } finally {
    preparingImage = false;
    $("attach").disabled = false;
  }
}
$("attach").onclick = () => $("image-file").click();
$("image-file").onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  void stageImage(file);
};
$("remove-image").onclick = clearImageDraft;
$("compose").onsubmit = (e) => {
  e.preventDefault();
  const text = editor.getText({ blockSeparator: "\n" }).trim();
  if (
    leaving ||
    (!text && !imageDraft) ||
    preparingImage ||
    $("send").disabled ||
    left() <= 0
  )
    return;
  if (!imageDraft && text.length > 4096)
    return notifyErase("訊息太長，請縮短後再傳送");
  const value = imageDraft ? { image: imageDraft } : { text };
  const setting = timedSettings.find(({ toggle }) => $(toggle).checked);
  if (setting) {
    const seconds = Number($(setting.select).value);
    if (!validLifetime(seconds)) return notifyErase("請選擇 1 到 10 秒");
    value[setting.field] = seconds;
  }
  if (erasing) return notifyErase("正在銷毀先前發言，請稍候");
  if (!currentBatch && previous.size >= 64)
    return notifyErase("請先重試銷毀我的發言");
  if (!imageDraft) editor.commands.clearContent();
  clearImageDraft();
  const id = ++seq,
    at = latest;
  pending.set(id, value);
  refreshErase();
  setTimeout(() => {
    const unsent = pending.get(id);
    if (pending.delete(id) && !stopped) {
      if (unsent.ttlSeconds || unsent.maskSeconds)
        notifyErase("未確認限時訊息送達");
      else
        line(
          "未確認送達，請重新傳送",
          unsent.text,
          true,
          undefined,
          unsent.image,
        );
      refreshErase();
    }
  }, 5000);
  run(socket, async () => {
    const owner = currentBatch || (await batch());
    if (stopped || !pending.has(id)) return;
    currentBatch = owner;
    previous.add(owner.proof);
    if (at === latest && mls?.ready)
      await mls.write(
        { name: nick, ...value, tag: owner.tag, messageId: id },
        id,
      );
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
  updateRoomCountdown(left());
  for (const node of messageTimers.keys()) updateMessageTimer(node);
}, 200);
addEventListener("pagehide", () => finish("已離開房間"));
function disconnect() {
  if (stopped || !room || !isFinite(deadline)) return;
  retry ||= Date.now() + 30000;
  $("chat").hidden = true;
  $("ask").close();
  $("erase-dialog").close();
  $("reset-dialog").close();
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
    for (const node of messageTimers.keys()) updateMessageTimer(node);
    for (const [content, entry] of pendingMasks)
      if (entry.deadline <= Date.now()) applyPendingMask(content);
    if (Date.now() - last > 15000) return disconnect();
    socket.send(JSON.stringify({ t: "ping" }));
  }
});
