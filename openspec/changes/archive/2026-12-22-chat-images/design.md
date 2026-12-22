## Context
The relay caps encrypted frames at 60000 characters.
## Goals / Non-Goals
Keep images ephemeral and use the same encrypted transport as text. No remote image URLs or file hosting.
## Decisions
Decode supported raster images locally and resize to a bounded JPEG data URL. Preview before sending. Use the existing acknowledgement and sender erasure path.
## Risks / Trade-offs
Large or detailed images lose resolution. Animated formats are outside this change.
## Migration Plan
Clients loaded before the release must reopen MI to render images.
