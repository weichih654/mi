## Context
Masking currently starts a short fade after a three-second timer.
## Goals / Non-Goals
Fade each new message across the existing three-second window.
## Decisions
Start an opacity animation at arrival and keep the deadline as the point of complete hiding. Cancel pending work on toggle and erasure. Retain the existing reduced-motion behavior.
## Risks / Trade-offs
When tabs are suspended, apply expired masks before displaying chat again.
## Migration Plan
Client bundle only.
