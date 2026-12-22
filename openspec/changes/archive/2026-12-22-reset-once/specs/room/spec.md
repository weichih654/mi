## MODIFIED Requirements
### Requirement: Selectable lifetime
The creator SHALL be able to preview and choose 5, 15, 30, 60 or 120 minutes before creating a room. The server SHALL enforce the selected initial deadline from creation and default to 120 minutes if omitted.
#### Scenario: Short room
- **WHEN** a creator selects five minutes
- **THEN** the preview shows five minutes and the server expires the room after five minutes
#### Scenario: Invalid duration
- **WHEN** a create request specifies any value outside the numeric choices
- **THEN** the server rejects creation
#### Scenario: Joining a room
- **WHEN** a guest joins or reconnects
- **THEN** the guest receives the current time and reset state without extending the room by joining

## ADDED Requirements
### Requirement: Shared countdown reset
The relay SHALL allow at most one confirmed reset per live room, shared among all members. Reset SHALL restart the selected countdown subject to lifetime constraints, without changing history, membership, encryption or the 60-second empty grace.
#### Scenario: Concurrent requests
- **WHEN** multiple members request reset
- **THEN** only the first request changes the deadline and all members receive the consumed state
#### Scenario: Late arrivals
- **WHEN** a participant joins or reconnects after reset
- **THEN** the reset control stays disabled and the participant sees the updated remaining time
#### Scenario: Expired room
- **WHEN** reset arrives at or after expiry
- **THEN** the room cannot be revived
#### Scenario: Maximum lifetime
- **WHEN** the original duration is 120 minutes
- **THEN** the control is disabled and even a direct request cannot extend the two-hour limit
