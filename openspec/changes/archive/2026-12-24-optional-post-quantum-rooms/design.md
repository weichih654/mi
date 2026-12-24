## Decisions

Use the existing ts-mls X-Wing, AES-256-GCM and Ed25519 suite, with the upstream HPKE dependency. This upgrades key establishment. Member signatures remain Ed25519. Continue using the existing suite for conventional rooms. No new ports, persistent storage or privileges are needed.

PQC invitations encode the mode in the fragment as `#pqc.<existing-base64-secret>`. Conventional invitations retain their format. The app sends a fixed `mode` value (`standard` or `pqc`) on WebSocket create and join. The relay stores it on the room in memory, treats absent mode as standard for legacy clients, rejects unknown values or mismatches with close code 4003, and echoes it on admission. The browser checks the echo and binds the PQC mode into the authenticated MLS group identifier. Compatibility failures stop admission.

Use separate capability and status labels. The room label switches to ready after the current group becomes ready, and changes to preparing whenever a new roster arrives. Document the draft MLS suite and scope in the privacy dialog.

PQC public key and welcome payload sizes are tested at room capacity. Any increased limit is scoped to the applicable message type and mode.

## Relay Contract

| Event | Validation |
| --- | --- |
| `create`, `join` | `mode` is `standard` or `pqc`. Missing mode means `standard`. The relay compares it with the stored room mode on join and resume. |
| `in` | The browser requires the room mode to equal its requested mode. |
| `package` | Up to 4,096 body characters with a 44-character HMAC tag. |
| `welcome` | Only the first member may send after submitting a package. Conventional rooms retain their 60,000-character body and 65,536-byte frame limits. PQC rooms allow up to 90,000 body characters within the WebSocket maximum of 98,304 bytes. |
| Other frames | At most 65,536 bytes and, for encrypted data, at most 60,000 body characters. |

The relay closes invalid room-mode requests or application-level size violations with code 4003. The WebSocket library handles frames above its transport limit.

## Security and Privilege Assessment

1. The app runs under the existing unprivileged container user. No new privileges are required.
2. The existing TLS and WebSocket ports remain the only entry points.
3. The relay validates requested modes and enforces message length and roster checks. The browser verifies membership package authentication and binds the selected PQC mode into the group ID. Admission fails on mode mismatch.
4. Invite secrets and MLS private keys stay in the browser. Room mode is non-secret relay metadata held in RAM; the existing password and TLS flow is unchanged. The PQC suite upgrades key establishment. Message signatures remain Ed25519.
5. The new dependency is `@hpke/hybridkem-x-wing@0.7.1`, locked in package-lock.json. On 2026-12-24, `npm audit --omit=dev` reported zero known vulnerabilities for the installed dependency tree. The audit checks advisories. Independent implementation or integration audit is outside this change.

```mermaid
flowchart LR
  A[Room creator browser] <-->|HTTPS and encrypted MLS frames| B[MI relay]
  C[Invited member browser] <-->|HTTPS and encrypted MLS frames| B
  A -.->|Invite carries mode and secret in fragment| C
```

## References

- Existing room requirements in `openspec/specs/room/spec.md` and implementation in `client.js`, `group.js` and `server.js`.
- [MLS hybrid cipher suites Internet-Draft](https://datatracker.ietf.org/doc/draft-ietf-mls-pq-ciphersuites/) and the suite table in the pinned ts-mls dependency.
