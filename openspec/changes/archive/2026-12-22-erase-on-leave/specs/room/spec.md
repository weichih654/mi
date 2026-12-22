## ADDED Requirements
### Requirement: Erase on explicit departure
When a participant selects Leave room, the client SHALL submit erasure of that page's text and images using the existing encrypted control before leaving when there are prior messages.
#### Scenario: Leave immediately after a send
- **WHEN** the participant sends a message and immediately selects Leave room
- **THEN** the client waits for pending delivery and erasure acknowledgement before closing the connection
#### Scenario: Preserve others
- **WHEN** a participant leaves
- **THEN** connected recipients can remove that page's messages while preserving other messages and the room
#### Scenario: Missing acknowledgement
- **WHEN** the relay does not acknowledge erasure
- **THEN** the client reports failure and allows the user to try again
