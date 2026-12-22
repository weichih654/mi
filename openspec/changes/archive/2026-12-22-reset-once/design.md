## Context
The client normally only shortens its local clock when synchronizing.
## Goals / Non-Goals
Keep the room and conversation intact. No changes to empty-room grace, encryption or active destruction.
## Decisions
Any admitted member can send reset after confirmation. The relay checks expiry and atomically consumes a shared flag. Clock snapshots carry left (ms), minutes and resetUsed in in, pong and reset. Only the first false-to-true transition allows a local deadline increase. Ignore duplicate requests and caller-supplied durations.
## Risks / Trade-offs
Reconnect must synchronize missed resets. No offline extension without relay confirmation.
## Migration Plan
Deploy once the old relay is idle. No persistent data migration.
Two-hour rooms cannot be extended. The other supported durations are at most 60 minutes, so a single reset before expiry cannot exceed two hours from creation.
