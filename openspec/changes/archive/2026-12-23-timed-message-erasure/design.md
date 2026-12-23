## Context
Messages are rendered from encrypted application payloads with acknowledgements.
## Goals / Non-Goals
Delete each individual message at its deadline. Keep the room, other messages and the local masking option independent.
## Decisions
Send the duration inside the encrypted payload. The relay stamps the acceptance time and forwards timed frames only to clients that advertise support. Use the relay clock and receipt time to avoid extending expiry while waiting for decryption. Clear expired DOM and countdown state immediately.
## Risks / Trade-offs
Only cooperating clients can remove rendered content. Older clients skip timed messages. No message persistence is introduced.
## Migration Plan
Deploy the client and relay together.
