import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = process.env.SITE || "http://localhost:8080";
const browser = await chromium.launch({ channel: "chrome" });
const frames = [],
  errors = [];
const sockets = new WeakMap();
async function open(url, name, mobile = false, expired = false) {
  const p = await browser.newPage({
    ignoreHTTPSErrors: true,
    viewport: mobile
      ? { width: 375, height: 700 }
      : { width: 1200, height: 800 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  p.setDefaultTimeout(7000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("websocket", (ws) => {
    sockets.set(p, ws);
    ws.on("framesent", (e) => frames.push(e.payload));
  });
  if (!mobile) await p.emulateMedia({ reducedMotion: "reduce" });
  await p.goto(url);
  async function checkBrand() {
    assert.equal(await p.innerText("header strong"), "MI");
    assert.equal(await p.title(), "MI");
  }
  await checkBrand();
  const terminalTheme = await p.evaluate(() => {
    const style = getComputedStyle(document.body);
    return (
      style.backgroundColor === "rgb(8, 13, 22)" &&
      style.color === "rgb(213, 226, 242)" &&
      style.fontFamily.includes("monospace")
    );
  });
  assert.ok(
    terminalTheme,
    "The MI terminal theme should apply to all entry points",
  );

  assert.ok(
    await p.evaluate(() => {
      const color = getComputedStyle(
        document.querySelector("#enter"),
      ).backgroundColor;
      return Math.max(...color.match(/\d+/g).map(Number)) < 150;
    }),
  );
  async function checkSecurityButton() {
    assert.ok(
      await p.locator("#why").evaluate((el) => {
        const style = getComputedStyle(el);
        const glow = getComputedStyle(el, "::before");
        return (
          (matchMedia("(prefers-reduced-motion: reduce)").matches
            ? glow.animationName === "none"
            : glow.animationName === "breathe") &&
          parseFloat(style.borderTopWidth) > 0 &&
          style.backgroundColor !== "rgba(0, 0, 0, 0)" &&
          el.offsetHeight >= 44
        );
      }),
    );
  }
  await checkSecurityButton();
  if (url === base) {
    async function assertHomeFormAligned() {
      const { duration, nick, enter } = await p.evaluate(() =>
        Object.fromEntries(
          ["duration", "nick", "enter"].map((id) => {
            const { left, right } = document
              .getElementById(id)
              .getBoundingClientRect();
            return [id, [left, right]];
          }),
        ),
      );
      for (const [left, right] of [nick, enter]) {
        assert.ok(Math.abs(left - duration[0]) < 1, "Form left edge");
        assert.ok(Math.abs(right - duration[1]) < 1, "Form right edge");
      }
      assert.equal(
        await p
          .locator("#set-room-password")
          .evaluate((button) => getComputedStyle(button).textAlign),
        "start",
      );
    }
    await assertHomeFormAligned();
    await p.click("#set-room-password");
    await assertHomeFormAligned();
    await p.click("#set-room-password");
    assert.doesNotMatch(await p.innerText("body"), /限時聊天室|限時密談/);
    assert.equal(await p.locator("[name=minutes]:checked").count(), 1);
    assert.equal(await p.inputValue("[name=minutes]:checked"), "120");
    for (const [v, preview] of [
      [15, "00:15:00"],
      [30, "00:30:00"],
      [60, "01:00:00"],
      [120, "02:00:00"],
      [5, "00:05:00"],
    ]) {
      await p
        .locator("label")
        .filter({ has: p.locator('input[value="' + v + '"]') })
        .click();
      assert.equal(await p.innerText(".dial time"), preview);
    }
    assert.equal(await p.isVisible("#invite"), false);
    assert.equal(await p.isVisible(".dial"), true);
  } else {
    assert.equal(await p.isVisible("#duration"), false);
    assert.equal(await p.isVisible(".dial"), false);
    assert.equal(await p.isVisible("#invite"), true);
    assert.equal(await p.innerText("#title"), "你收到一封密談邀請");
    assert.equal(await p.innerText("#enter"), "加入聊天室");
    assert.equal(await p.isVisible("#chat"), false);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  if (process.env.PREVIEW && url !== base)
    await p.screenshot({
      path: ".local/invite-" + p.viewportSize().width + ".png",
    });
  await p.fill("#nick", name);
  await p.click("#enter");
  if (!expired) {
    await p.waitForSelector("#chat");
    await checkBrand();
    await checkSecurityButton();
    const caption = await p.locator(".bar").innerText();
    assert.match(caption, /本聊天室將在\s*\d{2}:\d{2}:\d{2}\s*後自動銷毀…/);
    assert.ok(
      await p.evaluate(() => {
        const label = document
          .querySelector(".countdown")
          .getBoundingClientRect();
        const copy = document.querySelector("#copy").getBoundingClientRect();
        return label.right <= copy.left && copy.right <= innerWidth;
      }),
    );
  }
  return p;
}
try {
  const a = await open(base, "測試甲", true);
  await a.locator('#timer[data-phase="imminent"]').waitFor({ timeout: 2500 });
  assert.equal(await a.innerText("#countdown-warning"), "即將銷毀");
  await a.evaluate(() => {
    const chat = document.getElementById("chat");
    const timer = document.getElementById("timer");
    const before = timer.textContent;
    const changed = [];
    const observer = new MutationObserver((records) => {
      changed.push(...records.map(({ target }) => target.id));
    });
    observer.observe(chat, { attributes: true, attributeFilter: ["hidden"] });
    observer.observe(document.getElementById("reset"), {
      attributes: true,
      childList: true,
    });
    observer.observe(document.getElementById("reset-length"), {
      childList: true,
    });
    window.checkIdleRoom = () => {
      observer.disconnect();
      return { changed, countdownAdvanced: timer.textContent !== before };
    };
  });
  await sockets.get(a).waitForEvent("framereceived", {
    predicate: ({ payload }) => JSON.parse(payload).t === "pong",
    timeout: 7000,
  });
  const idle = await a.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => resolve(window.checkIdleRoom())),
      ),
  );
  assert.equal(idle.countdownAdvanced, true);
  assert.deepEqual(
    idle.changed,
    [],
    "Heartbeat should leave idle controls alone",
  );
  await a.click("#why");
  await a.waitForSelector("dialog[open]");
  await a.keyboard.press("Escape");
  await a.click("#copy");
  const url = await a.evaluate(() => navigator.clipboard.readText());
  assert.ok(url.includes("#"));
  const b = await open(url, "測試乙", true);
  async function say(p, v) {
    await p.fill("#text", v);
    await p.click("#send");
  }
  const see = (p, v) => p.getByText(v, { exact: true }).first().waitFor();
  await see(a, "測試乙");
  await say(b, "其他成員的同序號訊息");
  await see(a, "其他成員的同序號訊息");
  await say(a, "同字不同則");
  await say(a, "同字不同則");
  const repeatedMessages = (p) =>
    p.locator("#messages article").filter({ hasText: "同字不同則" });
  await b.waitForFunction(
    () =>
      [
        ...document.querySelectorAll("#messages article .message-content"),
      ].filter((el) => el.textContent === "同字不同則").length === 2,
  );
  const eraseFirst = a
    .getByRole("button", { name: "銷毀這則訊息", exact: true })
    .first();
  await eraseFirst.click({ timeout: 2500 });
  await a
    .getByRole("dialog", { name: "銷毀這則訊息？" })
    .getByRole("button", { name: "取消" })
    .click();
  assert.equal(await repeatedMessages(b).count(), 2);
  assert.equal(
    await repeatedMessages(b)
      .first()
      .getByRole("button", { name: "銷毀這則訊息" })
      .count(),
    0,
  );
  await eraseFirst.click();
  await a
    .getByRole("dialog", { name: "銷毀這則訊息？" })
    .getByRole("button", { name: "確認銷毀" })
    .click();
  await b.waitForFunction(
    () =>
      [
        ...document.querySelectorAll("#messages article .message-content"),
      ].filter((el) => el.textContent === "同字不同則").length === 1,
  );
  await a.waitForFunction(
    () =>
      [
        ...document.querySelectorAll("#messages article .message-content"),
      ].filter((el) => el.textContent === "同字不同則").length === 1,
  );
  await see(a, "其他成員的同序號訊息");
  await see(b, "其他成員的同序號訊息");

  const editor = a.locator("#text.tiptap");
  await editor.waitFor({ timeout: 2500 });
  await editor.fill("第一行");
  await editor.press("End");
  await editor.press("ArrowLeft");
  await a.getByRole("button", { name: "表情符號", exact: true }).click();
  await a.getByRole("button", { name: "笑臉", exact: true }).click();
  await editor.press("End");
  await editor.press("Shift+Enter");
  await a.keyboard.insertText("第二行");
  await editor.evaluate((el) => {
    const event = new KeyboardEvent("keydown", {
      key: "Enter",
      isComposing: true,
      bubbles: true,
      cancelable: true,
    });
    el.dispatchEvent(event);
  });
  assert.equal(await b.getByText("第二行", { exact: false }).count(), 0);
  await editor.press("Enter");
  await b.waitForFunction(() =>
    [...document.querySelectorAll("#messages article div")].some(
      (el) => el.textContent === "第一😀行\n第二行",
    ),
  );

  await editor.fill("長".repeat(4097));
  await a.click("#send");
  await a.getByText("訊息太長，請縮短後再傳送").waitFor();
  assert.equal((await editor.innerText()).trim().length, 4097);
  assert.equal(
    await b.getByText("長".repeat(4097), { exact: true }).count(),
    0,
  );
  await editor.fill("");
  const composerViewport = a.viewportSize();
  await a.setViewportSize({ width: 320, height: composerViewport.height });
  assert.ok(
    await a
      .locator("#compose")
      .evaluate(
        (form) =>
          form.scrollWidth <= form.clientWidth + 1 &&
          form.querySelector("#text").getBoundingClientRect().width >= 80,
      ),
  );
  await a.setViewportSize(composerViewport);

  for (const p of [a, b])
    assert.match(await p.innerText("#timer"), /^00:0(5:00|4:[0-5]\d)$/);
  await say(a, "<script>secret-甲</script>");
  await see(b, "<script>secret-甲</script>");
  const timed = a.getByRole("checkbox", { name: "我的訊息自動銷毀" });
  await timed.check({ timeout: 2500 });
  const seconds = a.getByLabel("自動銷毀秒數");
  assert.deepEqual(
    await seconds
      .locator("option")
      .evaluateAll((options) => options.map((o) => Number(o.value))),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
  await seconds.selectOption("2");
  await say(a, "timed-first");
  const firstMessage = (p) =>
    p.locator("#messages article").filter({ hasText: "timed-first" });
  for (const p of [a, b])
    await firstMessage(p)
      .getByText(/^[12] 秒$/)
      .waitFor();
  const firstTimer = firstMessage(b).getByRole("timer");
  assert.ok(
    await firstTimer.evaluate((el) => {
      const timer = getComputedStyle(el);
      const name = getComputedStyle(el.previousElementSibling);
      return (
        parseFloat(timer.fontSize) < parseFloat(name.fontSize) &&
        timer.color !== name.color
      );
    }),
  );
  const firstBubble = firstMessage(b).locator("div");
  const firstDuration = await firstBubble.evaluate(
    (el) => el.getAnimations()[0]?.effect.getTiming().duration,
  );
  assert.ok(firstDuration > 0 && firstDuration <= 2000);
  await b.waitForFunction(() => {
    const bubble = [
      ...document.querySelectorAll("#messages article > div"),
    ].find((el) => el.textContent === "timed-first");
    const opacity = bubble && Number(getComputedStyle(bubble).opacity);
    return opacity > 0 && opacity < 0.95;
  });
  await seconds.selectOption("5");
  await say(a, "timed-second");
  await see(b, "timed-second");
  const secondDuration = await b
    .getByText("timed-second", { exact: true })
    .evaluate(
      (el) => el.parentElement.getAnimations()[0]?.effect.getTiming().duration,
    );
  assert.ok(secondDuration > firstDuration && secondDuration <= 5000);
  await timed.uncheck();
  for (const p of [a, b]) await firstMessage(p).waitFor({ state: "detached" });
  await see(b, "timed-second");
  await b
    .getByText("timed-second", { exact: true })
    .waitFor({ state: "detached" });
  await see(b, "<script>secret-甲</script>");

  const mask = b.getByRole("checkbox", { name: "遮蔽訊息（只有你的畫面）" });
  const autoMask = a.getByRole("checkbox", {
    name: "我的訊息自動遮蔽（雙方生效）",
  });
  await timed.check();
  await autoMask.check({ timeout: 2500 });
  assert.equal(await timed.isChecked(), false);
  const maskSeconds = a.getByLabel("自動遮蔽秒數");
  assert.deepEqual(
    await maskSeconds
      .locator("option")
      .evaluateAll((options) => options.map((el) => Number(el.value))),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
  const ownMask = a.getByRole("checkbox", { name: "遮蔽訊息（只有你的畫面）" });
  await ownMask.check();
  await maskSeconds.selectOption("5");
  await say(a, "自動遮蔽測試");
  const maskedArticle = (p) =>
    p.locator("#messages article").filter({ hasText: "自動遮蔽測試" });
  const maskedContent = (p) => maskedArticle(p).locator(".message-content");
  for (const p of [a, b]) await maskedArticle(p).getByRole("timer").waitFor();
  await autoMask.uncheck();
  await maskedContent(a).waitFor({ state: "hidden" });
  assert.equal(await maskedContent(b).isVisible(), true);
  for (const p of [a, b]) {
    await maskedContent(p).waitFor({ state: "hidden" });
    await maskedArticle(p)
      .getByRole("button", { name: "顯示", exact: true })
      .waitFor();
  }
  assert.equal(
    await maskedArticle(a)
      .getByRole("button", { name: "顯示", exact: true })
      .isDisabled(),
    true,
  );
  await ownMask.uncheck();
  assert.equal(await maskedContent(a).isVisible(), false);
  await maskedArticle(b)
    .getByRole("button", { name: "顯示", exact: true })
    .click();
  await maskedContent(b).waitFor();
  assert.equal(await maskedContent(a).isVisible(), false);
  await maskedArticle(b)
    .getByRole("button", { name: "再遮蔽", exact: true })
    .click();
  await maskedContent(b).waitFor({ state: "hidden" });
  await mask.check();
  assert.equal(
    await maskedArticle(b)
      .getByRole("button", { name: "顯示", exact: true })
      .isDisabled(),
    true,
  );
  await mask.uncheck();
  assert.equal(await maskedContent(b).isVisible(), false);

  const earlier = b.getByText("<script>secret-甲</script>", { exact: true });
  const messageContent = (p) => p.locator("#messages .message-content");
  const priorContent = b
    .locator(".message-content")
    .filter({ hasText: "secret-甲" });
  const bubble = earlier.locator("xpath=..");
  const originalSize = await bubble.boundingBox();
  await mask.check({ timeout: 2500 });
  await priorContent.waitFor({ state: "hidden" });
  const maskedSize = await bubble.boundingBox();
  assert.equal(maskedSize?.height, originalSize?.height);
  await see(a, "<script>secret-甲</script>");
  const firstSentAt = Date.now();
  await say(a, "mask-first");
  const first = messageContent(b).filter({ hasText: "mask-first" });
  await first.waitFor();
  await new Promise((resolve) => setTimeout(resolve, 750));
  const firstOpacity = await first.evaluate((el) =>
    Number(getComputedStyle(el).opacity),
  );
  assert.ok(
    firstOpacity > 0 && firstOpacity < 1,
    "Opacity should decrease during the first second",
  );
  await say(a, "mask-second");
  const second = messageContent(b).filter({ hasText: "mask-second" });
  await second.waitFor();
  assert.equal(await first.isVisible(), true);
  assert.equal(await second.isVisible(), true);
  await first.locator("xpath=..").evaluate(
    (bubble) =>
      new Promise((resolve) => {
        if (bubble.classList.contains("masked")) return resolve();
        const observer = new MutationObserver(() => {
          if (!bubble.classList.contains("masked")) return;
          observer.disconnect();
          resolve();
        });
        observer.observe(bubble, {
          attributes: true,
          attributeFilter: ["class"],
        });
      }),
  );
  assert.ok(Date.now() - firstSentAt >= 2900);
  assert.equal(await first.evaluate((el) => el.inert), true);
  assert.equal(
    await first.evaluate((el) => Number(getComputedStyle(el).opacity)),
    0,
  );
  assert.equal(await second.evaluate((el) => el.inert), false);
  await mask.uncheck();
  await first.waitFor();
  await new Promise((resolve) => setTimeout(resolve, 1200));
  assert.equal(await second.isVisible(), true);
  await mask.check();
  await second.waitFor({ state: "hidden" });
  await mask.uncheck();

  await a.click("#reset");
  const cancelReset = a.getByRole("button", { name: "取消", exact: true });
  const originalViewport = a.viewportSize();
  for (const width of [320, originalViewport.width, 1200]) {
    await a.setViewportSize({ width, height: originalViewport.height });
    assert.ok(
      await cancelReset.evaluate((cancel) => {
        const confirm = document.querySelector("#reset-confirm");
        const first = cancel.getBoundingClientRect();
        const second = confirm.getBoundingClientRect();
        const form = cancel.form.getBoundingClientRect();
        const lineHeight = parseFloat(getComputedStyle(cancel).lineHeight);
        return (
          first.left >= form.left &&
          first.right < second.left &&
          second.right <= form.right + 1 &&
          Math.abs(first.top - second.top) < 1 &&
          Math.abs(first.height - second.height) < 1 &&
          first.height <= lineHeight + 26
        );
      }),
      `Reset dialog buttons should fit on one line at ${width}px`,
    );
  }
  await a.setViewportSize(originalViewport);
  await cancelReset.click();
  assert.equal(await a.isVisible("#reset-dialog"), false);
  assert.equal(await a.isEnabled("#reset"), true);
  await a.click("#reset");
  await b.click("#reset");
  assert.match(await b.innerText("#reset-dialog"), /5 分鐘/);
  await b.click("#reset-confirm");
  for (const p of [a, b]) {
    await p.locator("#reset:disabled").filter({ hasText: "已重設" }).waitFor();
    assert.equal(await p.isVisible("#reset-dialog"), false);
    assert.equal(await p.innerText("#reset"), "已重設");
    assert.match(await p.innerText("#timer"), /^00:0(5:00|4:59)$/);
    await see(p, "<script>secret-甲</script>");
  }
  const c = await open(url, "測試丙");
  assert.equal(await c.isDisabled("#reset"), true);
  await see(c, "測試乙");
  assert.ok(!(await c.locator("body").innerText()).includes("secret-甲"));
  await say(c, "secret-丙");
  await see(a, "secret-丙");
  const twin = await open(url, "測試甲");
  await see(twin, "測試乙");
  await say(twin, "同名保留");
  await see(a, "同名保留");
  await say(a, "secret-before");
  await see(c, "secret-before");
  await a.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 24;
    canvas.getContext("2d").fillRect(0, 0, 24, 24);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve));
    const data = new DataTransfer();
    data.items.add(new File([blob], "preview.png", { type: "image/png" }));
    document.querySelector("#text").dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await a.waitForSelector("#image-preview img");
  const previewSrc = await a.locator("#image-preview img").getAttribute("src");
  await a.click("#remove-image");
  assert.equal(await a.isVisible("#image-preview"), false);
  await a.locator("#image-file").setInputFiles({
    name: "test.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(previewSrc.split(",")[1], "base64"),
  });
  await a.waitForSelector("#image-preview img");
  assert.equal(await b.locator("#messages img").count(), 0);
  await a.fill("#text", "另外保留的文字");
  await b.emulateMedia({ reducedMotion: "reduce" });
  await mask.check();
  await a.click("#send");
  await b.waitForFunction(
    () => document.querySelector("#messages img")?.naturalWidth === 24,
  );
  const maskedImage = b.locator("#messages img");
  assert.equal(await maskedImage.isVisible(), true);
  assert.equal(await a.innerText("#text"), "另外保留的文字");
  await maskedImage.waitFor({ state: "hidden" });
  assert.equal(
    await maskedImage.evaluate(
      (img) => getComputedStyle(img.parentElement).transitionDuration,
    ),
    "0s",
  );
  assert.equal(await a.locator("#messages img").isVisible(), true);
  await mask.uncheck();
  await b.locator("#messages img").waitFor();
  await autoMask.check();
  await maskSeconds.selectOption("2");
  await a.locator("#image-file").setInputFiles({
    name: "auto-mask.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(previewSrc.split(",")[1], "base64"),
  });
  await a.waitForSelector("#image-preview img");
  await a.click("#send");
  const autoMaskedImage = (p) =>
    p
      .locator("#messages article")
      .filter({
        has: p.getByRole("button", { name: "顯示", exact: true }),
      })
      .locator("img");
  const imageWithReveal = b
    .locator("#messages article")
    .filter({ has: b.locator("img") })
    .getByRole("button", { name: "顯示", exact: true });
  await imageWithReveal.waitFor();
  assert.equal(await autoMaskedImage(b).isVisible(), false);
  await imageWithReveal.click();
  assert.equal(await b.locator("#messages img:visible").count(), 2);
  await b
    .locator("#messages article")
    .filter({ has: b.locator("img") })
    .getByRole("button", { name: "再遮蔽", exact: true })
    .click();
  await autoMask.uncheck();
  await a
    .locator("#messages article")
    .filter({ has: a.locator("img") })
    .getByRole("button", { name: "顯示", exact: true })
    .click();
  // The image remains part of the transcript even while its contents are masked.
  await timed.check();
  await seconds.selectOption("2");
  await a.locator("#image-file").setInputFiles({
    name: "timed.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(previewSrc.split(",")[1], "base64"),
  });
  await a.waitForSelector("#image-preview img");
  await a.click("#send");
  const timedImage = (p) =>
    p
      .locator("#messages article")
      .filter({
        has: p.getByRole("timer"),
      })
      .locator("img");
  for (const p of [a, b]) await timedImage(p).waitFor();
  assert.equal(
    await timedImage(b).evaluate(
      (img) => img.closest("div").getAnimations().length,
    ),
    0,
  );
  await timed.uncheck();
  for (const p of [a, b]) {
    await timedImage(p).waitFor({ state: "detached" });
    assert.equal(await p.locator("#messages img").count(), 2);
  }
  assert.equal(await a.innerText("#text"), "另外保留的文字");
  await autoMask.check();
  await maskSeconds.selectOption("1");
  await a.locator("#image-file").setInputFiles({
    name: "erase-one.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(previewSrc.split(",")[1], "base64"),
  });
  await a.waitForSelector("#image-preview img");
  await a.click("#send");
  await b.waitForFunction(
    () => document.querySelectorAll("#messages img").length === 3,
  );
  await autoMask.uncheck();
  const imageToErase = a
    .locator("#messages article.mine")
    .filter({ has: a.locator("img") })
    .last();
  await imageToErase
    .getByRole("button", { name: "顯示", exact: true })
    .waitFor();
  assert.equal(await imageToErase.locator("img").isVisible(), false);
  await imageToErase
    .getByRole("button", { name: "銷毀這則訊息", exact: true })
    .click();
  await a
    .getByRole("dialog", { name: "銷毀這則訊息？" })
    .getByRole("button", { name: "確認銷毀" })
    .click();
  await b.waitForFunction(
    () => document.querySelectorAll("#messages img").length === 2,
  );
  assert.ok(!frames.some((f) => f.includes("data:image/")));
  await a.fill("#text", "草稿");
  await a.click("#erase");
  await a.keyboard.press("Escape");
  await see(b, "secret-before");
  await b.emulateMedia({ reducedMotion: "reduce" });
  async function erase(p) {
    await p.click("#erase");
    await p.click("#erase-confirm");
  }
  await b.evaluate(() => {
    const verify = crypto.subtle.verify.bind(crypto.subtle);
    const gate = new Promise((r) => (window.resumeVerification = r));
    crypto.subtle.verify = async (...args) => {
      window.blocked = true;
      await gate;
      return verify(...args);
    };
    window.melts = 0;
    document.addEventListener("animationstart", (e) => {
      if (e.animationName === "melt") window.melts++;
    });
  });
  await a.evaluate(() => {
    window.melts = 0;
    document.addEventListener("animationstart", (e) => {
      if (
        e.animationName === "melt" &&
        !e.target.closest("article").textContent
      )
        window.melts++;
    });
  });
  const transient = await open(url, "短暫成員");
  await see(a, "短暫成員");
  await b.waitForFunction(() => window.blocked);
  await erase(a);
  await a.waitForFunction(() => window.melts > 0);
  await transient.click("#leave");
  await a
    .locator("#members")
    .getByText("短暫成員")
    .waitFor({ state: "detached" });
  await b.evaluate(() => window.resumeVerification());
  for (const p of [a, b, c, twin]) {
    await p
      .getByText("secret-before", { exact: true })
      .waitFor({ state: "detached" });
    assert.ok(!(await p.innerText("#messages")).includes("secret-甲"));
    await see(p, "同名保留");
    assert.equal(await p.isVisible("#chat"), true);
  }
  assert.equal(await b.evaluate(() => window.melts), 0);
  assert.equal(await a.innerText("#text"), "草稿");
  for (const p of [a, b, c])
    assert.equal(await p.locator("#messages img").count(), 0);
  await see(a, "secret-丙");
  await say(a, "secret-after");
  await see(b, "secret-after");
  await twin.locator("#image-file").setInputFiles({
    name: "departing.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(previewSrc.split(",")[1], "base64"),
  });
  await twin.waitForSelector("#image-preview img");
  await twin.click("#send");
  await b.waitForSelector("#messages img");
  await twin.fill("#text", "離開前最後一則");
  await twin.evaluate(() => {
    document.querySelector("#compose").requestSubmit();
    document.querySelector("#leave").click();
  });
  await twin.waitForSelector("#end");
  await b.getByText("同名保留", { exact: true }).waitFor({ state: "detached" });
  await b
    .getByText("離開前最後一則", { exact: true })
    .waitFor({ state: "detached" });
  await b.locator("#messages img").waitFor({ state: "detached" });
  await see(b, "secret-after");
  await see(b, "secret-丙");
  const alicePresenceNotices = () =>
    b
      .locator("#messages article > small")
      .filter({ hasText: /^測試甲 已(?:加入|離開)$/ })
      .count();
  const noticesBeforeReconnect = await alicePresenceNotices();
  await a.evaluate(() => window.dispatchEvent(new Event("offline")));
  await a.waitForSelector("#chat");
  await b.locator("#members").getByText("測試甲", { exact: true }).waitFor();
  assert.equal(await alicePresenceNotices(), noticesBeforeReconnect);
  await see(b, "secret-after");
  assert.equal(await a.isDisabled("#reset"), true);
  await erase(a);
  await b
    .getByText("secret-after", { exact: true })
    .waitFor({ state: "detached" });
  await see(b, "secret-丙");
  assert.ok(
    !frames.some((f) => f.includes("eraseMine") || f.includes("同名保留")),
  );
  await say(a, "確認失敗後可重試");
  await see(b, "確認失敗後可重試");
  await a.waitForSelector("#erase:enabled");
  await a.evaluate(() => {
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (payload) {
      if (JSON.parse(payload).t === "data") {
        WebSocket.prototype.send = send;
        return;
      }
      return send.call(this, payload);
    };
  });
  await a.click("#leave");
  await see(a, "尚未確認發言已清除，請再按一次離開房間");
  assert.equal(await a.isVisible("#chat"), true);
  await see(b, "確認失敗後可重試");
  await a.click("#leave");
  await a.waitForSelector("#end");
  await b
    .getByText("確認失敗後可重試", { exact: true })
    .waitFor({ state: "detached" });
  await b
    .locator("#members")
    .getByText("測試甲")
    .waitFor({ state: "detached" });
  await say(b, "secret-乙");
  await see(c, "secret-乙");
  assert.equal(
    await b.evaluate(() => localStorage.length + sessionStorage.length),
    0,
  );
  assert.equal(
    await b.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
  assert.ok(
    !frames.some(
      (f) => /測試|secret-/.test(f) || f.includes(url.split("#")[1]),
    ),
  );
  await b.click("#why");
  await b.getByText("請保護你的邀請連結").waitFor();
  const privacy = await b.innerText("#info");
  for (const phrase of [
    "離開你的裝置前",
    "攔截",
    "不保存聊天紀錄",
    "轉送",
    "對方的瀏覽器",
    "完整連結",
  ])
    assert.ok(privacy.includes(phrase), phrase);
  await b.click("#info summary");
  assert.match(await b.innerText("#info"), /IP/);
  await b.keyboard.press("Escape");
  const closedPage = await open(url, "關閉瀏覽器測試");
  await say(closedPage, "關閉後清除這則訊息");
  await see(b, "關閉後清除這則訊息");
  await closedPage.locator("#image-file").setInputFiles({
    name: "closed.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(previewSrc.split(",")[1], "base64"),
  });
  await closedPage.waitForSelector("#image-preview img");
  await closedPage.click("#send");
  await b.waitForSelector("#messages img");
  await closedPage.close({ runBeforeUnload: true });
  await b
    .getByText("關閉後清除這則訊息", { exact: true })
    .waitFor({ state: "detached" });
  await b.locator("#messages img").waitFor({ state: "detached" });
  await see(b, "關閉瀏覽器測試 已離開");
  await see(b, "secret-乙");
  const online = await open(url, "測試戊");
  await see(online, "測試乙");
  await c.evaluate(() => window.dispatchEvent(new Event("offline")));
  assert.equal(await c.isVisible("#chat"), false);
  await b.click("#destroy");
  await b.click("#confirm");
  await online.waitForSelector("#end");
  await c.waitForSelector("#end");
  await b.waitForSelector("#end");
  assert.equal(await b.locator("#messages").innerText(), "");
  const d = await open(url, "測試丁", false, true);
  await d.waitForSelector("#end");
  await d.goto(url.split("#")[0]);
  await d.waitForSelector("#end");
  const clockPage = await browser.newPage({
    ignoreHTTPSErrors: true,
    viewport: { width: 320, height: 720 },
  });
  await clockPage.goto(base);
  await clockPage
    .locator("#duration label")
    .filter({
      has: clockPage.locator('input[name="minutes"][value="15"]'),
    })
    .click();
  await clockPage.fill("#nick", "倒數階段測試");
  await clockPage.click("#enter");
  await clockPage.waitForSelector("#chat");
  await clockPage.locator('#timer[data-phase="normal"]').waitFor();
  await clockPage.evaluate(() => {
    const systemNow = performance.now.bind(performance);
    window.roomTimeOffset = 0;
    performance.now = () => systemNow() + window.roomTimeOffset;
  });
  const advanceRoomClock = (seconds) =>
    clockPage.evaluate(
      (value) => {
        window.roomTimeOffset = value * 1000;
      },
      60 * 15 - seconds,
    );
  const assertPhase = async (seconds, phase, warning) => {
    await advanceRoomClock(seconds);
    await clockPage.locator(`#timer[data-phase="${phase}"]`).waitFor();
    assert.equal(await clockPage.innerText("#countdown-warning"), warning);
  };
  await assertPhase(590, "warning", "");
  await assertPhase(290, "imminent", "即將銷毀");
  await assertPhase(55, "critical", "最後一分鐘");
  await assertPhase(9, "final", "最後十秒");
  await clockPage.waitForFunction(
    () => document.querySelector("#timer-pulse").getAnimations().length > 0,
  );
  await clockPage.emulateMedia({ reducedMotion: "reduce" });
  await clockPage.waitForFunction(
    () => document.querySelector("#timer-pulse").getAnimations().length === 0,
  );
  assert.equal(
    await clockPage
      .locator("#timer-pulse")
      .evaluate((el) => getComputedStyle(el).opacity),
    "0",
  );
  assert.notEqual(
    await clockPage
      .locator(".timer-frame")
      .evaluate((el) => getComputedStyle(el).borderTopColor),
    "rgba(0, 0, 0, 0)",
  );
  assert.ok(
    await clockPage.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  if (process.env.PREVIEW)
    await clockPage.screenshot({ path: ".local/room-countdown-final.png" });
  await clockPage.click("#reset");
  await clockPage.click("#reset-confirm");
  await clockPage
    .locator("#reset:disabled")
    .filter({ hasText: "已重設" })
    .waitFor();
  await clockPage.locator('#timer[data-phase="normal"]').waitFor();
  await clockPage.click("#leave");
  const password = "用於測試的房間密碼";
  const protectedOwner = await browser.newPage({
    ignoreHTTPSErrors: true,
    permissions: ["clipboard-read", "clipboard-write"],
    viewport: { width: 375, height: 740 },
  });
  await protectedOwner.goto(base);
  await protectedOwner.fill("#nick", "加鎖房主");
  await protectedOwner
    .getByRole("button", { name: "設定入房密碼" })
    .click({ timeout: 2500 });
  await protectedOwner.getByLabel("入房密碼", { exact: true }).fill(password);
  await protectedOwner.click("#enter");
  await protectedOwner.waitForSelector("#chat");
  await protectedOwner.click("#copy");
  const protectedUrl = await protectedOwner.evaluate(() =>
    navigator.clipboard.readText(),
  );
  assert.ok(!decodeURIComponent(protectedUrl).includes(password));
  const protectedGuest = await browser.newPage({ ignoreHTTPSErrors: true });
  await protectedGuest.goto(protectedUrl);
  await protectedGuest.fill("#nick", "加鎖訪客");
  await protectedGuest.click("#enter");
  await protectedGuest.getByText("請輸入正確的入房密碼").waitFor();
  assert.equal(await protectedGuest.isVisible("#chat"), false);
  await protectedGuest
    .getByLabel("入房密碼", { exact: true })
    .fill(password + "錯");
  await protectedGuest.click("#enter");
  await protectedGuest.getByText("請輸入正確的入房密碼").waitFor();
  await protectedGuest.getByLabel("入房密碼", { exact: true }).fill(password);
  await protectedGuest.click("#enter");
  await protectedGuest.waitForSelector("#chat");
  await say(protectedGuest, "正確密碼才進得來");
  await see(protectedOwner, "正確密碼才進得來");
  await protectedGuest.evaluate(() =>
    window.dispatchEvent(new Event("offline")),
  );
  await protectedGuest.waitForSelector("#chat");
  await protectedGuest.click("#leave");
  await protectedGuest.waitForSelector("#end");
  await protectedOwner.click("#leave");
  assert.deepEqual(errors, []);
  console.log(
    "PASS security dialog, encrypted frames, 3 clients, late join, leave, mobile, destruction, expired link",
  );
} finally {
  await browser.close();
}
