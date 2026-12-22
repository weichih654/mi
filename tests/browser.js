import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = process.env.SITE || "http://localhost:8080";
const browser = await chromium.launch({ channel: "chrome" });
const frames = [],
  errors = [];
async function open(url, name, mobile = false) {
  const p = await browser.newPage({
    ignoreHTTPSErrors: true,
    viewport: mobile
      ? { width: 375, height: 700 }
      : { width: 1200, height: 800 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  p.setDefaultTimeout(7000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("websocket", (ws) => ws.on("framesent", (e) => frames.push(e.payload)));
  await p.goto(url);
  await p.fill("#nick", name);
  await p.click("#enter");
  return p;
}
try {
  const a = await open(base, "測試甲");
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
  await say(a, "<script>secret-甲</script>");
  await see(b, "<script>secret-甲</script>");
  const c = await open(url, "測試丙");
  await see(c, "測試乙");
  assert.ok(!(await c.locator("body").innerText()).includes("secret-甲"));
  await say(c, "secret-丙");
  await see(a, "secret-丙");
  await a.click("#leave");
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
  await b.keyboard.press("Escape");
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
  const d = await open(url, "測試丁");
  await d.waitForSelector("#end");
  assert.deepEqual(errors, []);
  console.log(
    "PASS security dialog, encrypted frames, 3 clients, late join, leave, mobile, destruction, expired link",
  );
} finally {
  await browser.close();
}
