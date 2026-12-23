## Context
The room already has an encrypted erasure control for all messages from a page.
## Goals / Non-Goals
Allow authors to erase a single text or image. Keep existing bulk erasure, deadlines and masking.
## Decisions
Use the send sequence as an encrypted message identifier. Scope erasure to that sequence and the sender identity authenticated by MLS. Reuse relay acknowledgement, confirmation and visual cleanup.
## Risks / Trade-offs
Older or offline clients may not process the request. The action cannot recall copies.
## Migration Plan
Existing messages without an identifier keep bulk erasure support.
