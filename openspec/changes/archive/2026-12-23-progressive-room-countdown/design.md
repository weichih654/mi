## Context
The room timer currently turns red during its last minute.
## Goals / Non-Goals
Make the four phases legible without changing room duration or shifting controls.
## Decisions
Use the same remaining seconds the UI displays. Reserve a line for the warning and use a separate visual border for the final pulse. Play at most once per displayed second. Use a static border for reduced motion.
## Risks / Trade-offs
Clock resets must update the phase immediately. Layout needs to fit narrow phones.
## Migration Plan
Deploy client and stylesheet together on 112.
