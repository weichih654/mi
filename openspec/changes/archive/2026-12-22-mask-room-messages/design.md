## Context
Decrypted content exists in each participant's live page.
## Goals / Non-Goals
Prevent casual viewing on the participant's screen. Do not erase the content or communicate the setting to other participants.
## Decisions
Keep the layout dimensions. Mask existing messages immediately. Use independent arrival deadlines for visible text and images, then fade each one. Honor reduced motion. Clear deadlines on toggle, erasure and departure.
## Risks / Trade-offs
Local masking is reversible and is not a data deletion feature.
## Migration Plan
No protocol or storage migration.
