## ADDED Requirements
### Requirement: Selectable lifetime
The creator SHALL be able to preview and choose 5, 15, 30, 60 or 120 minutes before creating a room. The server SHALL enforce the selected deadline from creation and default to 120 minutes if omitted.
#### Scenario: Short room
- **WHEN** a creator selects five minutes
- **THEN** the preview shows five minutes and the server expires the room after five minutes
#### Scenario: Invalid duration
- **WHEN** a create request specifies any value outside the numeric choices
- **THEN** the server rejects creation
#### Scenario: Joining a room
- **WHEN** a guest joins or reconnects
- **THEN** the guest cannot change the deadline and sees only the remaining time

### Requirement: Plain-language privacy
The dialog SHALL explain in everyday Chinese that messages are encrypted before transit, relayed without chat history, and decrypted in participants' browsers. It SHALL distinguish intercepted traffic from access via an invitation.
#### Scenario: Read protection details
- **WHEN** a participant opens the explanation
- **THEN** these protections and link risks are visible without expanding technical details
