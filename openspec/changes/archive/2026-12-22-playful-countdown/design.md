## Context
The time element already receives the remaining time.
## Goals / Non-Goals
Explain expiry without changing timers or other screens.
## Decisions
Place a short phrase before and after the existing timer. Wrap before the digits on narrow screens. Keep the copy button accessible.
## Risks / Trade-offs
Avoid announcing every tick. Verify mobile widths and the last minute color.
## Migration Plan
Update frontend only after the relay is idle.
Keep the security button visible across screens with contrast and keyboard focus.
Use dark muted surfaces throughout. Only the decorative shield glow pulses. Reduced motion disables it.
