import test from "node:test";
import assert from "node:assert/strict";
import { group } from "../group.js";
test("MLS group roundtrip and per-message encryption", async () => {
  const ids = ["a", "b", "c"],
    key = crypto.getRandomValues(new Uint8Array(32)),
    out = [];
  const clients = await Promise.all(
    ids.map((id) =>
      group(key, "room", "rev", ids, id, (x) => out.push({ ...x, from: id })),
    ),
  );
  async function drain() {
    let msg;
    for (const x of out.splice(0))
      for (const [i, c] of clients.entries())
        if (ids[i] !== x.from) msg = await c.receive(x);
    return msg;
  }
  await drain();
  await drain();
  await clients[1].write("hello");
  const first = out[0].body;
  assert.equal(await drain(), "hello");
  await clients[1].write("hello");
  assert.notEqual(out[0].body, first);
  assert.equal(await drain(), "hello");
});
test("different room secret rejected", async () => {
  const init = (id, post) =>
    group(
      crypto.getRandomValues(new Uint8Array(32)),
      "room",
      "rev",
      ["a", "b"],
      id,
      post,
    );
  const a = await init("a", () => {});
  let msg;
  await init("b", (x) => (msg = x));
  await assert.rejects(a.receive({ ...msg, from: "b" }));
});
test("twenty participants agree on the same authenticated roster", async () => {
  const ids = Array.from({ length: 20 }, (_, i) =>
    i.toString(16).padStart(32, "0"),
  );
  const out = [],
    secret = crypto.getRandomValues(new Uint8Array(32));
  const clients = await Promise.all(
    ids.map((id) =>
      group(secret, "r", "v", ids, id, (msg) => out.push({ ...msg, from: id })),
    ),
  );
  async function deliver() {
    const batch = out.splice(0);
    await Promise.all(
      clients.map(async (c, i) => {
        for (const msg of batch) if (msg.from !== ids[i]) await c.receive(msg);
      }),
    );
  }
  await deliver();
  await deliver();
  assert.ok(clients.every((c) => c.ready));
  await clients.at(-1).write("hello");
  await deliver();
});
test("membership change separates past and future even with the same invitation", async () => {
  const secret = crypto.getRandomValues(new Uint8Array(32));
  async function setup(rev, ids) {
    const queue = [],
      members = {};
    for (const id of ids)
      members[id] = await group(secret, "room", rev, ids, id, (m) =>
        queue.push({ ...m, from: id }),
      );
    while (queue.length) {
      const m = queue.shift();
      for (const id of ids) if (id !== m.from) await members[id].receive(m);
    }
    return {
      members,
      async send(value) {
        await members.a.write(value);
        return queue.shift();
      },
    };
  }
  const before = await setup("one", ["a", "b"]);
  const old = await before.send("before");
  assert.equal(await before.members.b.receive(old), "before");
  const all = await setup("two", ["a", "b", "c"]);
  await assert.rejects(all.members.c.receive(old));
  const shared = await all.send("together");
  assert.equal(await all.members.b.receive(shared), "together");
  assert.equal(await all.members.c.receive(shared), "together");
  const after = await setup("three", ["a", "c"]);
  const next = await after.send("after");
  await assert.rejects(all.members.b.receive(next));
  assert.equal(await after.members.c.receive(next), "after");
});

test("PQC uses the hybrid suite at full capacity", async () => {
  const { decode, mlsMessageDecoder } = await import("ts-mls");
  const ids = Array.from({ length: 20 }, (_, i) =>
    i.toString(16).padStart(32, "0"),
  );
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const frames = [];
  const clients = await Promise.all(
    ids.map((id) =>
      group(
        secret,
        "r".repeat(32),
        "v".repeat(32),
        ids,
        id,
        (msg) => frames.push({ ...msg, from: id }),
        "pqc",
      ),
    ),
  );
  assert.equal(
    decode(
      mlsMessageDecoder,
      Uint8Array.from(atob(frames[0].body), (c) => c.charCodeAt(0)),
    ).keyPackage.cipherSuite,
    0xf00d,
  );
  assert.ok(frames.every(({ body }) => body.length <= 4096));
  async function deliver() {
    const batch = frames.splice(0);
    return Promise.all(
      clients.map(async (client, i) => {
        let value;
        for (const msg of batch)
          if (msg.from !== ids[i]) value = await client.receive(msg);
        return value;
      }),
    );
  }
  await deliver();
  assert.equal(frames[0].t, "welcome");
  assert.ok(frames[0].body.length > 60000 && frames[0].body.length <= 90000);
  await deliver();
  assert.ok(clients.every((c) => c.ready));
  await clients[0].write("hello");
  assert.equal((await deliver()).at(-1), "hello");
});
