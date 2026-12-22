import test from "node:test";
import assert from "node:assert/strict";
for (const scenario of [
  "unique ownership",
  "invalid capability",
  "fresh batch",
]) {
  test(scenario, async () => {
    const { batch, commitment } = await import("../erase.js");
    const a = await batch(),
      b = await batch();
    if (scenario === "unique ownership") {
      assert.equal(await commitment(a.proof), a.tag);
      assert.notEqual(await commitment(b.proof), a.tag);
    } else if (scenario === "invalid capability") {
      for (const invalid of [
        null,
        {},
        true,
        "",
        a.proof.slice(1),
        "0".repeat(5000),
      ])
        assert.equal(await commitment(invalid), null);
    } else {
      assert.notEqual(a.tag, b.tag);
      assert.notEqual(a.tag, a.proof);
    }
  });
}
