import test from "node:test";
import assert from "node:assert/strict";

test("image payload accepts bounded JPEG data only", async () => {
  const { isChatImage } = await import("../image.js");
  assert.equal(isChatImage("data:image/jpeg;base64,/9j/2Q=="), true);
  for (const input of [
    null,
    "https://example.com/image.jpg",
    "data:image/svg+xml;base64,AAAA",
    "data:image/jpeg;base64," + "A".repeat(44000),
    "data:image/jpeg;base64,AA\nAA",
    "data:image/jpeg;base64,AA==AAAA",
  ])
    assert.equal(isChatImage(input), false);
});

test("max image message fits the relay limit after MLS and base64 encoding", async () => {
  const { group } = await import("../group.js");
  const image = "data:image/jpeg;base64,/9j/" + "A".repeat(42664);
  const events = [];
  const client = await group(
    new Uint8Array(32),
    "room",
    "revision",
    ["sender"],
    "sender",
    (message) => events.push(message),
  );
  await client.write({
    image,
    ttlSeconds: 10,
    messageId: Number.MAX_SAFE_INTEGER,
    name: "測".repeat(24),
    tag: "a".repeat(44),
  });
  assert.ok(events.at(-1).body.length <= 60000);
});
