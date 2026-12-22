## Context
MI sends plain text and separate encrypted image payloads.
## Goals / Non-Goals
Add multiline editing and common Unicode emoji. Rich formatting and mixed message payloads are out of scope.
## Decisions
Bundle Tiptap and only the required document nodes. Read plain text with newline separators. Keep the image preview, acknowledgement and erasure path. Enter sends, Shift+Enter inserts a newline. Input method composition cannot submit.
## Risks / Trade-offs
Check keyboard operation, narrow screens, strict content policy, pasted images and character limits.
## Migration Plan
Existing clients can display the same plaintext message format.
