## Context
The timer currently sits next to the nickname, and the bubble disappears abruptly at expiry.
## Goals / Non-Goals
Separate the countdown visually and fade the bubble across its existing lifetime. Keep the sender and timer legible.
## Decisions
Use a separate opacity animation for the bubble and preserve the existing opacity animation on masked contents. Start at the appropriate opacity if processing was delayed. Respect reduced motion.
## Risks / Trade-offs
The bubble becomes harder to read toward expiry as requested. The existing timer still removes the message.
## Migration Plan
Update the browser bundle and stylesheet.
