## Context
The old invitation reused the creation dial.
## Goals / Non-Goals
Separate the invitation visually. Preserve nickname entry, reload behavior, expiry, empty grace and protocol.
## Decisions
Show a chat illustration, invitation heading, stacked nickname field and join button. Hide the creation controls before first paint. Do not fetch status or show invented room information.
## Risks / Trade-offs
The relay checks availability only on submission. Explain this without claiming the room is active.
## Migration Plan
Update static client without interrupting active rooms.
