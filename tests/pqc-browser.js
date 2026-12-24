import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";

const base = process.env.SITE || "http://localhost:8080";
const engine = process.env.ENGINE || "chromium";
const browser = await { chromium, firefox, webkit }[engine].launch(
  engine === "chromium" ? { channel: "chrome" } : {},
);
const errors = [];
async function page(width) {
  const p = await browser.newPage({
    ignoreHTTPSErrors: true,
    viewport: { width, height: 740 },
  });
  p.setDefaultTimeout(8_000);
  p.on("pageerror", (error) => errors.push(error.message));
  await p.addInitScript(() => {
    Object.defineProperty(navigator.clipboard, "writeText", {
      value: async (value) => {
        window.copiedPqcLink = value;
      },
    });
  });
  return p;
}
async function join(p, url, name) {
  await p.goto(url);
  await p.fill("#nick", name);
  await p.click("#enter");
  await ready(p);
}
async function ready(p) {
  await p.waitForSelector("#room-encryption[data-state=ready]");
  assert.equal(await p.innerText("#room-encryption"), "PQC 已啟用");
}
async function send(p, value, recipients) {
  await p.locator(".tiptap").fill(value);
  await p.click("#send");
  await Promise.all(
    recipients.map((peer) =>
      peer.locator("#messages").getByText(value, { exact: true }).waitFor(),
    ),
  );
}
try {
  const host = await page(320);
  await host.goto(base);
  await host.click("#pqc-ready");
  await host.waitForSelector("#info[open] .pqc-badge");
  assert.equal(
    await host.locator("#info").evaluate((dialog) => dialog.scrollTop),
    0,
  );
  assert.match(await host.innerText("#info"), /建房時/);
  await host.keyboard.press("Escape");
  assert.equal(await host.locator("#enable-pqc").isChecked(), false);
  await host.check("#enable-pqc");
  await host.fill("#nick", "Host");
  await host.click("#enter");
  await host.waitForSelector("#room-encryption[data-state=waiting]");
  assert.equal(await host.innerText("#room-encryption"), "PQC 房間 · 等待成員");
  await host.click("#copy");
  const invite = await host.evaluate(() => window.copiedPqcLink);
  assert.match(invite, /#pqc\./);
  assert.ok(
    await host.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );

  const unsupported = await page(320);
  let connected = false;
  unsupported.on("websocket", () => {
    connected = true;
  });
  await unsupported.addInitScript(() => {
    const original = SubtleCrypto.prototype.generateKey;
    SubtleCrypto.prototype.generateKey = function (algorithm, ...args) {
      if (algorithm === "Ed25519")
        return Promise.reject(new Error("Unsupported"));
      return original.call(this, algorithm, ...args);
    };
  });
  await unsupported.goto(invite);
  await unsupported.fill("#nick", "Unsupported");
  await unsupported.click("#enter");
  await unsupported
    .getByText("此瀏覽器無法使用後量子加密", { exact: false })
    .waitFor();
  assert.equal(connected, false);
  assert.equal(await unsupported.isVisible("#chat"), false);

  const guest = await page(375);
  await join(guest, invite, "Guest");
  assert.equal(await guest.isVisible("#pqc-ready"), false);
  await ready(host);
  await send(host, "hybrid message before join", [guest]);

  const third = await page(1200);
  await host.evaluate(() => {
    const original = crypto.subtle.verify.bind(crypto.subtle);
    crypto.subtle.verify = async (...args) => {
      crypto.subtle.verify = original;
      await new Promise((resolve) => {
        window.resumePqcVerification = resolve;
      });
      return original(...args);
    };
  });
  await third.goto(invite);
  await third.fill("#nick", "Third");
  await third.click("#enter");
  await host.waitForFunction(() => window.resumePqcVerification);
  assert.equal(await host.innerText("#room-encryption"), "加密準備中");
  assert.equal(await host.locator("#send").isDisabled(), true);
  await host.evaluate(() => window.resumePqcVerification());
  await ready(third);
  await Promise.all([ready(host), ready(guest)]);
  assert.equal(await third.getByText("hybrid message before join").count(), 0);
  await send(third, "hybrid message after join", [host, guest]);
  await third.click("#leave");
  await third.waitForSelector("#end");
  await Promise.all([ready(host), ready(guest)]);
  await send(guest, "hybrid message after leave", [host]);
  assert.deepEqual(errors, []);
  console.log(
    "PASS PQC badges, invite, membership changes, encrypted chat (" +
      engine +
      ")",
  );
} finally {
  await browser.close();
}
