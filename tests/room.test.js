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
function eventOf(c, type, matches = () => true) {
  return new Promise((resolve, reject) => {
    const wait = setTimeout(() => {
      c.off("message", onMessage);
      reject(Error("No " + type));
    }, 1200);
    function onMessage(v) {
      const msg = JSON.parse(v);
      if (msg.t !== type || !matches(msg)) return;
      clearTimeout(wait);
      c.off("message", onMessage);
      resolve(msg);
    }
    c.on("message", onMessage);
  });
}
test("guest resets original duration once and late join cannot reset again", async (t) => {
  const { enter, advance } = await fixture(t);
  const a = await enter({ t: "create", proof, minutes: 5 });
  const b = await enter(a.join);
  advance(299999);
  const receipt = Promise.all([a, b].map((p) => eventOf(p.c, "reset")));
  b.c.send(JSON.stringify({ t: "reset", minutes: 120 }));
  for (const msg of await receipt) {
    assert.equal(msg.resetUsed, true);
    assert.equal(msg.left, 300000);
    assert.equal(msg.minutes, 5);
  }
  advance(20000);
  const late = await enter(a.join);
  assert.equal(late.reply.resetUsed, true);
  assert.equal(late.reply.left, 280000);
  const ping = eventOf(late.c, "pong");
  late.c.send(JSON.stringify({ t: "reset" }));
  late.c.send(JSON.stringify({ t: "ping" }));
  assert.equal((await ping).left, 280000);
  advance(280000);
  assert.equal((await enter(a.join)).reply, null);
});
test("concurrent resets broadcast only once", async (t) => {
  const { enter, advance } = await fixture(t);
  const a = await enter({ t: "create", proof, minutes: 15 });
  const b = await enter(a.join);
  let count = 0;
  a.c.on("message", (v) => {
    if (JSON.parse(v).t === "reset") count++;
  });
  advance(10000);
  const barrier = [a, b].map((p) => {
    const pong = eventOf(p.c, "pong");
    p.c.send(JSON.stringify({ t: "reset" }));
    p.c.send(JSON.stringify({ t: "ping" }));
    return pong;
  });
  for (const msg of await Promise.all(barrier))
    assert.equal(msg.resetUsed, true);
  const done = eventOf(a.c, "pong");
  a.c.send(JSON.stringify({ t: "ping" }));
  await done;
  assert.equal(count, 1);
});
test("reset cannot bypass empty-room expiry", async (t) => {
  const { enter, advance } = await fixture(t);
  const a = await enter({ t: "create", proof, minutes: 5 });
  advance(3000);
  const received = eventOf(a.c, "reset");
  a.c.send(JSON.stringify({ t: "reset" }));
  await received;
  a.c.close();
  await once(a.c, "close");
  await new Promise((r) => setTimeout(r, 20));
  advance(60000);
  assert.equal((await enter(a.join)).reply, null);
});
test("two-hour rooms cannot exceed the original maximum", async (t) => {
  const { enter, advance } = await fixture(t);
  const a = await enter();
  advance(7199999);
  const pong = eventOf(a.c, "pong");
  a.c.send(JSON.stringify({ t: "reset" }));
  a.c.send(JSON.stringify({ t: "ping" }));
  assert.equal((await pong).canReset, false);
  advance(1);
  assert.equal((await enter(a.join)).reply, null);
});
test("expiry wins over a last instant reset", async (t) => {
  const { enter, advance } = await fixture(t);
  const a = await enter({ t: "create", proof, minutes: 5 });
  assert.equal(a.reply.canReset, true);
  advance(300000);
  const closed = once(a.c, "close");
  a.c.send(JSON.stringify({ t: "reset" }));
  assert.equal((await closed)[0], 4000);
  assert.equal((await enter(a.join)).reply, null);
});

test("intentional page closure purges only its sender immediately", async (t) => {
  const { enter } = await fixture(t);
  const owner = await enter();
  const guest = await enter(owner.join);
  const purge = eventOf(owner.c, "purge");
  guest.c.close(4001);
  assert.equal((await purge).id, guest.reply.id);
});

test("unexpected disconnect can resume before grace and purges after grace", async (t) => {
  const { enter, advance } = await fixture(t);
  const owner = await enter();
  const guest = await enter(owner.join);
  assert.match(guest.reply.resume, /^[a-f0-9]{32}$/);
  const rotated = eventOf(owner.c, "roster");
  guest.c.terminate();
  await rotated;
  advance(29999);
  const rejoin = await enter({ ...owner.join, resume: guest.reply.resume });
  assert.equal(rejoin.reply.id, guest.reply.id);
  const heartbeat = eventOf(owner.c, "pong");
  owner.c.send(JSON.stringify({ t: "ping" }));
  await heartbeat;
  const left = eventOf(owner.c, "roster");
  rejoin.c.terminate();
  await left;
  const purge = eventOf(owner.c, "purge");
  advance(30000);
  assert.equal((await purge).id, guest.reply.id);
  const later = await enter({ ...owner.join, resume: guest.reply.resume });
  assert.notEqual(later.reply.id, guest.reply.id);
  assert.ok(!later.reply.retained.includes(guest.reply.id));
});

test("protected room needs both credentials and resumes without repeating the password", async (t) => {
  const { enter } = await fixture(t);
  const password = "測試用，不是真正的憑證";
  const owner = await enter({ t: "create", proof, password });
  assert.ok(owner.reply);
  assert.equal((await enter(owner.join)).reply, null);
  assert.equal(
    (await enter({ ...owner.join, password: password + "錯" })).reply,
    null,
  );
  assert.equal(
    (await enter({ ...owner.join, proof: "b".repeat(64), password })).reply,
    null,
  );
  assert.equal(
    (await enter({ ...owner.join, resume: owner.reply.id })).reply,
    null,
  );
  const guest = await enter({ ...owner.join, password });
  assert.ok(guest.reply);
  const removed = eventOf(owner.c, "roster");
  guest.c.terminate();
  await removed;
  const resumed = await enter({ ...owner.join, resume: guest.reply.resume });
  assert.equal(resumed.reply.id, guest.reply.id);
});

test("invalid creator password is rejected before allocating a room", async (t) => {
  const { enter } = await fixture(t);
  for (const password of [
    "short",
    "  ".repeat(8),
    "x".repeat(129),
    12345678,
    null,
  ]) {
    assert.equal((await enter({ t: "create", proof, password })).reply, null);
  }
});

test("password attempt limit expires without extending the room", async (t) => {
  const { enter, advance } = await fixture(t);
  const password = "僅供測試的密碼字串";
  const owner = await enter({ t: "create", proof, minutes: 5, password });
  for (let attempt = 0; attempt < 8; attempt++) {
    const denied = await enter({ ...owner.join, password: password + "錯" });
    assert.equal(denied.reply, null);
  }
  assert.equal((await enter({ ...owner.join, password })).reply, null);
  advance(30000);
  const guest = await enter({ ...owner.join, password });
  assert.equal(guest.reply.left, 270000);
  assert.equal(Object.hasOwn(guest.reply, "password"), false);
});

test("timed messages are timestamped and forwarded only to supporting clients", async (t) => {
  const { enter, advance } = await fixture(t);
  const sender = await enter({ t: "create", proof, timedMessages: true });
  const modern = await enter({ ...sender.join, timedMessages: true });
  const legacy = await enter(sender.join);
  let legacySawData = false;
  legacy.c.on("message", (raw) => {
    if (JSON.parse(raw).t === "data") legacySawData = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const rev = sender.getRev();
  sender.c.send(
    JSON.stringify({ t: "package", body: "opaque", tag: "a".repeat(44), rev }),
  );
  advance(125);
  const delivered = eventOf(modern.c, "data");
  const accepted = eventOf(sender.c, "ack");
  sender.c.send(
    JSON.stringify({ t: "data", body: "opaque", timed: true, seq: 1, rev }),
  );
  assert.equal((await accepted).sentAt, 125);
  assert.equal((await delivered).sentAt, 125);
  const barrier = eventOf(legacy.c, "pong");
  legacy.c.send(JSON.stringify({ t: "ping" }));
  assert.equal((await barrier).now, 125);
  assert.equal(legacySawData, false);
});

test("timed masking is delivered only to clients that can reveal it later", async (t) => {
  const { enter } = await fixture(t);
  const sender = await enter({ t: "create", proof, timedMask: true });
  const modern = await enter({ ...sender.join, timedMask: true });
  const eraseOnly = await enter({ ...sender.join, timedMessages: true });
  let eraseOnlySawData = false;
  eraseOnly.c.on("message", (raw) => {
    if (JSON.parse(raw).t === "data") eraseOnlySawData = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const rev = sender.getRev();
  sender.c.send(
    JSON.stringify({ t: "package", body: "opaque", tag: "a".repeat(44), rev }),
  );
  const delivery = eventOf(modern.c, "data");
  const ack = eventOf(sender.c, "ack");
  sender.c.send(
    JSON.stringify({ t: "data", body: "opaque", timedMask: true, seq: 1, rev }),
  );
  assert.equal((await delivery).timedMask, true);
  await ack;
  const barrier = eventOf(eraseOnly.c, "pong");
  eraseOnly.c.send(JSON.stringify({ t: "ping" }));
  await barrier;
  assert.equal(eraseOnlySawData, false);
});

test("room mode is fixed and PQC cannot downgrade", async (t) => {
  const { enter } = await fixture(t);
  const { reply, join } = await enter({ t: "create", proof, mode: "pqc" });
  assert.equal(reply.mode, "pqc");
  assert.equal((await enter(join)).reply, null);
  assert.equal((await enter({ ...join, mode: "standard" })).reply, null);
  assert.equal((await enter({ ...join, mode: "pqc" })).reply.mode, "pqc");
  const resume = { ...join, resume: reply.resume };
  assert.equal((await enter(resume)).reply, null);
  const returning = await enter({ ...resume, mode: "pqc" });
  assert.equal(returning.reply.mode, "pqc");
  assert.equal(returning.reply.id, reply.id);
  assert.equal(
    (await enter({ t: "create", proof, mode: "unknown" })).reply,
    null,
  );
  assert.equal((await enter()).reply.mode, "standard");
});

test("only PQC welcome frames can exceed the conventional relay limit", async (t) => {
  const { enter } = await fixture(t);
  const proofFrame = (rev) =>
    JSON.stringify({
      t: "package",
      body: "a",
      tag: "a".repeat(44),
      rev,
    });
  for (const { mode, type, length, expected } of [
    { mode: "pqc", type: "welcome", length: 89000, expected: true },
    { mode: "pqc", type: "welcome", length: 90001, expected: false },
    { mode: "standard", type: "welcome", length: 89000, expected: false },
    { mode: "pqc", type: "data", length: 89000, expected: false },
  ]) {
    const host = await enter({ t: "create", proof, mode });
    const roster = eventOf(host.c, "roster", (msg) => msg.ids.length === 2);
    const guest = await enter({ ...host.join, mode });
    const { rev } = await roster;
    const packaged = eventOf(guest.c, "package");
    host.c.send(proofFrame(rev));
    await packaged;
    const result = expected ? eventOf(guest.c, type) : once(host.c, "close");
    host.c.send(JSON.stringify({ t: type, rev, body: "a".repeat(length) }));
    if (expected) assert.equal((await result).body.length, length);
    else assert.equal((await result)[0], 4003);
  }
});
