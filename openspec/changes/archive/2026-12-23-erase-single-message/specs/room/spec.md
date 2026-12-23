## ADDED Requirements
### Requirement: Erase one sent message
The sender SHALL be able to confirm erasure of an individual text or image sent by the current page. Clients SHALL identify the target using the authenticated sender and message identifier.
#### Scenario: Erase only the selected message
- **WHEN** a sender confirms the per-message action
- **THEN** connected compatible clients clear only that message and preserve the room
#### Scenario: Cancel
- **WHEN** the sender cancels the confirmation
- **THEN** the message remains available
