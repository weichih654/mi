import test from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { once } from "node:events";
const proof = "a".repeat(64);
async function fixture(t) {
  const { serve } = await import("../server.js");
  let now = 0;
  const s = serve(0, () => now);
  await once(s, "listening");
  const origin = "http://localhost:" + s.address().port;
  const clients = [];
  t.after(() => {
    for (const c of clients) c.terminate();
    s.close();
  });
  async function enter(msg = { t: "create", proof }) {
    const c = new WebSocket(origin + "/ws", { origin });
    clients.push(c);
    let rev;
    c.on("message", (v) => {
      rev = JSON.parse(v).rev || rev;
    });
    await once(c, "open");
    const res = Promise.race([
      once(c, "message").then(([m]) => JSON.parse(m)),
      once(c, "close").then(() => null),
    ]);
    c.send(JSON.stringify(msg));
    const reply = await res;
    return {
      c,
      reply,
      getRev: () => rev,
      join: { t: "join", room: reply?.room, proof },
    };
  }
  return { enter, advance: (ms) => (now += ms) };
}
test("unique rooms, invalid credential, no revival", async (t) => {
  const { enter } = await fixture(t);
  const { join } = await enter();
  assert.notEqual((await enter()).join.room, join.room);
  assert.equal((await enter({ ...join, proof: "b".repeat(64) })).reply, null);
  const { c } = await enter(join);
  c.send(JSON.stringify({ t: "destroy" }));
  await once(c, "close");
  assert.equal((await enter(join)).reply, null);
});
test("join never extends two hours", async (t) => {
  const { advance, enter } = await fixture(t);
  const { join } = await enter();
  advance(7199999);
  assert.equal((await enter(join)).reply.left, 1);
  advance(1);
  assert.equal((await enter(join)).reply, null);
});
test("capacity stops at twenty", async (t) => {
  const { enter } = await fixture(t);
  const { join } = await enter();
  for (let i = 1; i < 20; i++) assert.ok((await enter(join)).reply);
  assert.equal((await enter(join)).reply, null);
});
test("empty expires independently", async (t) => {
  const { enter, advance } = await fixture(t);
  const { c, join } = await enter();
  c.close();
  await once(c, "close");
  await new Promise((r) => setTimeout(r, 20));
  advance(60001);
  assert.equal((await enter(join)).reply, null);
});
test("relay acknowledges accepted messages", async (t) => {
  const { enter } = await fixture(t);
  const { c, getRev } = await enter();
  await new Promise((r) => setTimeout(r, 25));
  const rev = getRev();
  c.send(JSON.stringify({ t: "package", tag: "a".repeat(44), body: "a", rev }));
  c.send(JSON.stringify({ t: "data", seq: 1, body: "a", rev }));
  const [result] = await Promise.race([
    once(c, "message"),
    new Promise((r) => setTimeout(() => r(["{}"]), 350)),
  ]);
  assert.equal(JSON.parse(result).seq, 1);
});
for (const minutes of [5, 15, 30, 60]) {
  test("deadline fixed at " + minutes + " minutes", async (t) => {
    const { enter, advance } = await fixture(t);
    const { join, reply, c } = await enter({ t: "create", proof, minutes });
    assert.equal(reply.left, minutes * 60000);
    advance(minutes * 60000 - 1);
    assert.equal((await enter({ ...join, minutes: 120 })).reply.left, 1);
    advance(1);
    const closed = once(c, "close");
    c.send(JSON.stringify({ t: "ping" }));
    assert.equal((await closed)[0], 4000);
    assert.equal((await enter(join)).reply, null);
  });
}
for (const minutes of [0, -1, 5.5, "15", null, 121, {}, [5], true, 10]) {
  test("reject invalid minutes " + JSON.stringify(minutes), async (t) => {
    const { enter } = await fixture(t);
    assert.equal((await enter({ t: "create", proof, minutes })).reply, null);
  });
}
