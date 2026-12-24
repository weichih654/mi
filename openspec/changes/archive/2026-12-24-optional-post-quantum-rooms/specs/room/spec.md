## ADDED Requirements

### Requirement: Optional hybrid post-quantum rooms

MI SHALL let users opt into hybrid post-quantum key establishment at room creation and SHALL preserve the chosen mode for the lifetime of the room.

#### Scenario: Membership changes in a PQC room

- **GIVEN** a room was created with PQC enabled
- **WHEN** a participant joins or leaves
- **THEN** members establish fresh group keys using the same hybrid suite and can resume encrypted messaging.

#### Scenario: Incompatible or conflicting admission

- **GIVEN** an invitation for a room created with PQC
- **WHEN** the browser cannot use the hybrid suite or the request specifies the conventional mode
- **THEN** the join fails without falling back to conventional key establishment.

### Requirement: Distinct PQC capability and room status

The home screen and security dialog SHALL identify site support separately from the current room's encryption status.

#### Scenario: Home screen capability badge

- **WHEN** a visitor opens the home screen
- **THEN** a PQC Ready badge opens the security dialog.

#### Scenario: Room protection during membership changes

- **GIVEN** a PQC room whose current group is ready
- **WHEN** a roster update starts a new group
- **THEN** the active label changes to preparing until the new group is ready.

#### Scenario: A creator is alone in a PQC room

- **GIVEN** a room was created with PQC enabled
- **WHEN** only one browser is in the room
- **THEN** the room displays a PQC waiting state until a member joins and the current key exchange succeeds.

#### Scenario: A participant reconnects

- **GIVEN** the participant temporarily disconnects from a PQC room
- **WHEN** the participant reconnects
- **THEN** admission requires the same mode and the room resumes messaging after a new hybrid handshake.
