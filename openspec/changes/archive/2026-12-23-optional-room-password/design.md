## Context
The relay currently admits invite holders and grants temporary resume credentials.
## Goals / Non-Goals
Add a separate join check. Do not use the room password as an encryption key.
## Decisions
Send the password over HTTPS/WSS only. Keep a salted scrypt verifier in room memory. Limit verification concurrency and attempts per room. An authenticated resume credential continues the same session. No password in invite URLs.
## Risks / Trade-offs
An invited user can temporarily exhaust a room's attempt budget. Clear the browser field on submission and do not log credentials.
## Migration Plan
Open rooms omit the password field. Release the client and relay together.
