## ADDED Requirements
### Requirement: Erase only my prior messages
A participant SHALL be able to confirm erasure of their earlier messages from this page on connected clients, without closing the room, exposing plaintext controls to the relay, or affecting other senders, even with identical nicknames.
#### Scenario: Selective erasure
- **WHEN** two users share a nickname and one confirms erasure
- **THEN** only the confirming user's previous text disappears and later messages remain possible
#### Scenario: Cancel
- **WHEN** a participant cancels the prompt
- **THEN** all text remains
#### Scenario: Accessible effect
- **WHEN** an erase control is verified
- **THEN** text is removed before visual effects and reduced-motion clients skip the effect
#### Scenario: Membership change
- **WHEN** the room changes keys or the sender reconnects in the same page
- **THEN** the sender can still erase previous messages on recipients that receive the request
#### Scenario: Delayed welcome
- **WHEN** a connected recipient is still processing a welcome while an erasure arrives followed immediately by a new roster
- **THEN** the recipient processes the authenticated erase in order before changing groups
