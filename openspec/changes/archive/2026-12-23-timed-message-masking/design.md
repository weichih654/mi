## Context
Timed messages currently expire permanently. Viewing masks are local.
## Goals / Non-Goals
Fade a timed message across 1–10 seconds and retain it behind a reversible mask. No remote reveal, storage or changes to erasure.
## Decisions
Keep viewing and timed masking independent. Viewing masks take priority. Use a separate encrypted duration field and admit only compatible clients to that delivery flow.
## Risks / Trade-offs
The recipient can reveal masked content. Unsupported clients do not receive timed masked messages.
## Migration Plan
Deploy the browser bundle and relay together on the test host.
