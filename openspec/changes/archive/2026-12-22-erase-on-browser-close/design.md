## Context
The explicit leave button already sends an authenticated encrypted erase.
## Goals / Non-Goals
Cover page closure and eventual loss of connectivity. Keep messages on brief reconnect. Do not persist content or credentials.
## Decisions
Use an ephemeral relay-issued resume token to maintain sender ID across reconnect. Fast purge on intentional close. Wait up to 30 seconds after detecting an unexpected disconnect. Resume snapshots include the IDs whose messages may be retained. The relay announces only its own departure decisions.
## Risks / Trade-offs
Abrupt loss can require heartbeat timeout plus reconnect grace. Offline copies and modified clients are outside the guarantee.
## Migration Plan
Recreate the relay and begin new rooms with the updated browser bundle.
