## ADDED Requirements
### Requirement: Local message masking
A participant SHALL be able to toggle masking for text and images in their own view.
#### Scenario: Toggle masking
- **WHEN** a participant enables masking
- **THEN** existing messages are immediately concealed while preserving layout
- **WHEN** they disable it
- **THEN** all remaining messages become visible and pending masks are canceled
#### Scenario: New messages
- **WHEN** new messages appear with masking active
- **THEN** each is readable for three seconds from its own arrival and then fades out
#### Scenario: Reduced motion
- **WHEN** the browser prefers reduced motion
- **THEN** masking occurs without fading

### Requirement: Terminal palette
The site SHALL use the same near-black terminal palette and muted blue accent on the home, invitation and chat screens. Destructive controls SHALL remain visually distinct.
#### Scenario: Enter the room
- **WHEN** a participant moves from an entry screen to chat
- **THEN** the terminal palette and monospace typography remain consistent
