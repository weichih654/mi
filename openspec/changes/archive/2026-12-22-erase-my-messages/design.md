## Context
Temporary rooms have no account identity. Nicknames collide and connection IDs change on reconnect.
## Goals / Non-Goals
Clear prior text for this page on cooperating online clients. Preserve others, future messages and drafts. No offline delivery or guarantees about copies.
## Decisions
Attach a SHA-256 commitment to a random 32-byte per-batch capability inside encrypted text. Reveal it only inside an MLS erase control; recipients match commitments, never names. Start a fresh batch before sending more. Serialize with chat data. Relay ACK confirms acceptance only. On timeout warn and allow retry. Replace text immediately with empty decorative fragments; skip animation for reduced motion.
## Risks / Trade-offs
Disconnected or modified clients may keep copies. Reload loses authority. No persistent metadata or server changes. Avoid dropping accepted controls during membership transitions.
## Migration Plan
Deploy after room drain. Old cached clients may ignore controls.
