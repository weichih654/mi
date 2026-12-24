import * as m from "ts-mls";
const enc = (s) => new TextEncoder().encode(s),
  dec = (b) => new TextDecoder().decode(b);
export function b64(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 16384)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 16384));
  return btoa(binary);
}
export const bytes = (s) => Uint8Array.from(atob(s), (v) => v.charCodeAt(0));
const pack = (v) => b64(m.encode(m.mlsMessageEncoder, v));
const unpack = (s) => m.decode(m.mlsMessageDecoder, bytes(s));
const suites = {
  standard: "MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519",
  pqc: "MLS_256_XWING_AES256GCM_SHA512_Ed25519",
};
export function roomCipherSuite(mode) {
  check(Object.hasOwn(suites, mode));
  return m.getCiphersuiteImpl(suites[mode]);
}
function check(ok) {
  if (!ok) throw Error("Invalid group");
}
export async function group(
  secret,
  room,
  rev,
  ids,
  me,
  post,
  mode = "standard",
) {
  const gid = JSON.stringify(
    mode === "pqc" ? [mode, room, rev, ...ids] : [room, rev, ...ids],
  );
  check(
    ids.includes(me) && new Set(ids).size === ids.length && ids.length <= 20,
  );
  const auth = await crypto.subtle.importKey(
    "raw",
    secret,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  const cipherSuite = await roomCipherSuite(mode);
  const credential = {
    credentialType: m.defaultCredentialTypes.basic,
    identity: enc(me),
  };
  const pair = await m.generateKeyPackage({ credential, cipherSuite });
  const keys = new Map([[me, pair.publicPackage]]);
  function valid(leaf) {
    const key = keys.get(dec(leaf.credential.identity));
    return (
      key &&
      b64(key.leafNode.signaturePublicKey) === b64(leaf.signaturePublicKey)
    );
  }
  const context = {
    cipherSuite,
    authService: {
      batchSize: 20,
      async validateCredentialBatch(batch) {
        return batch.flat().every(valid)
          ? { kind: "ok" }
          : { kind: "error", error: "unknown signer" };
      },
    },
  };
  const body = pack({
    keyPackage: pair.publicPackage,
    wireformat: m.wireformats.mls_key_package,
    version: m.protocolVersions.mls10,
  });
  const signed = (id, data) => enc(JSON.stringify([gid, id, data]));
  post({
    t: "package",
    body,
    tag: b64(
      new Uint8Array(await crypto.subtle.sign("HMAC", auth, signed(me, body))),
    ),
  });
  let state;
  function advance(result) {
    state = result.newState;
    result.consumed.forEach(m.zeroOutUint8Array);
  }
  async function start() {
    state = await m.createGroup({
      context,
      groupId: enc(gid),
      keyPackage: pair.publicPackage,
      privateKeyPackage: pair.privatePackage,
    });
    if (ids.length === 1) return;
    const extraProposals = await Promise.all(
      ids
        .slice(1)
        .map((id) =>
          m.processKeyPackage({ context, state, keyPackage: keys.get(id) }),
        ),
    );
    const res = await m.createCommit({
      context,
      state,
      extraProposals,
      ratchetTreeExtension: true,
    });
    advance(res);
    post({ t: "welcome", body: pack(res.welcome) });
  }
  if (ids.length === 1) await start();
  return {
    get ready() {
      return !!state;
    },
    async receive(msg) {
      const { from, body, t } = msg;
      check(ids.includes(from) && from !== me);
      if (t === "package") {
        check(
          !keys.has(from) &&
            (await crypto.subtle.verify(
              "HMAC",
              auth,
              bytes(msg.tag),
              signed(from, body),
            )),
        );
        const key = unpack(body).keyPackage;
        check(dec(key.leafNode.credential.identity) === from);
        keys.set(from, key);
        if (keys.size === ids.length && me === ids[0]) await start();
      } else if (t === "welcome") {
        check(!state && from === ids[0] && keys.size === ids.length);
        state = await m.joinGroup({
          context,
          welcome: unpack(body).welcome,
          keyPackage: pair.publicPackage,
          privateKeys: pair.privatePackage,
        });
        const leaves = state.ratchetTree
          .filter((n) => n?.leaf)
          .map((n) => n.leaf);
        check(
          dec(state.groupContext.groupId) === gid &&
            leaves.length === ids.length &&
            leaves.every(valid) &&
            new Set(leaves.map((l) => dec(l.credential.identity))).size ===
              ids.length,
        );
      } else {
        const message = unpack(body);
        check(message.wireformat === m.wireformats.mls_private_message);
        const res = await m.processMessage({ context, state, message });
        check(
          res.kind !== "newState" &&
            dec(
              state.ratchetTree[2 * res.senderLeafIndex].leaf.credential
                .identity,
            ) === from,
        );
        advance(res);
        return JSON.parse(dec(res.message));
      }
    },
    async write(value, seq) {
      const res = await m.createApplicationMessage({
        context,
        state,
        message: enc(JSON.stringify(value)),
      });
      advance(res);
      post({
        t: "data",
        seq,
        body: pack(res.message),
        timed: value?.ttlSeconds !== undefined ? true : undefined,
        timedMask: value?.maskSeconds !== undefined ? true : undefined,
      });
    },
  };
}
