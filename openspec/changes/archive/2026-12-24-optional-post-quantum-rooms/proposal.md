## Why

MI should offer post-quantum key establishment and give users separate indicators for site capability and room protection.

## What Changes

- Offer optional hybrid post-quantum key establishment when creating a room.
- Keep the selected mode fixed through joining, reconnecting and member changes.
- Add a linked PQC Ready badge to the landing page and security dialog and display active protection in the chat.

## Capabilities

### Modified Capabilities

- `room`: Optional post-quantum protection and visible encryption status.

## Impact

Browser MLS, invite fragments, ephemeral relay metadata, UI and tests.
