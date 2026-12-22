## Context
The client already erases messages through an encrypted control acknowledged by the relay.
## Goals / Non-Goals
Automatically erase a participant's earlier text and images when they use Leave room. Browser shutdown and temporary network interruptions are not explicit departures.
## Decisions
Stop accepting new submissions for the departing page. Wait for pending sends and key rotation, then reuse the existing erase control. Close only after the relay acknowledges. Report acknowledgement failure and allow another attempt.
## Risks / Trade-offs
The relay acknowledgement cannot confirm processing by every recipient. Offline copies remain outside the guarantee.
## Migration Plan
Existing encrypted control and relay require no protocol changes.
