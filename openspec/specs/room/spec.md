# room Specification

## Purpose
TBD - created by archiving change launch-mi. Update Purpose after archive.
## Requirements
### Requirement: Lifetime and admission
The relay SHALL allow at most 20 holders of a full invitation to join by nickname without accounts. It SHALL expire rooms within two hours of creation, close empty rooms after 60 seconds and permit any connected member to destroy the room.
#### Scenario: Invalid link
- **WHEN** a visitor lacks the invitation secret or the room has ended
- **THEN** admission fails and no history is returned
#### Scenario: Member destroys
- **WHEN** a guest confirms destruction
- **THEN** the relay rejects further joins and connected clients erase the conversation
#### Scenario: Reconnect
- **WHEN** connectivity is lost
- **THEN** hide messages, retry for up to 30 seconds and clear on failure or expiry

### Requirement: Confidential text
Clients SHALL use independent MLS groups, renew keys on membership changes and encrypt names and messages. No server history, persistent browser chat storage or payload logs SHALL be created.
#### Scenario: Late join
- **WHEN** a new member joins
- **THEN** they see only subsequent texts and the relay sees ciphertext

### Requirement: Explain protection
Each room SHALL show a link to a Traditional Chinese explanation of encryption, lifetime, metadata and limits.
#### Scenario: Open explanation
- **WHEN** a participant activates the security link
- **THEN** a dismissible dialog opens without leaving the room

### Requirement: Fail closed
Clients SHALL stop displaying chat when the room cannot be validated.
#### Scenario: Stale membership
- **WHEN** a device leaves and rekeying completes
- **THEN** the remaining clients use a new group without that device
#### Scenario: Offline destruction
- **WHEN** a disconnected participant rejoins a destroyed room
- **THEN** they cannot reopen the conversation
#### Scenario: Invalid roster
- **WHEN** credentials fail authentication or setup exceeds 15 seconds
- **THEN** the client leaves and clears chat
#### Scenario: Deadline reached
- **WHEN** two hours elapse even with new arrivals
- **THEN** the relay blocks further messages and admission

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

### Requirement: Distinct invitation view
An invitation SHALL present an invitation card with a nickname field and explicit join action, without the creation dial or duration selector.
#### Scenario: Open invitation
- **WHEN** a recipient opens a complete invitation on mobile or desktop
- **THEN** they see the invitation and join only after submitting a nickname
#### Scenario: Home
- **WHEN** a creator opens the root URL
- **THEN** the original duration and creation controls are available

