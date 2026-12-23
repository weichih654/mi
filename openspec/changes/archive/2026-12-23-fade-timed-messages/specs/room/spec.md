## MODIFIED Requirements
### Requirement: Per-message timed erasure
A participant SHALL be able to enable a per-message erasure duration selectable from 1 to 10 whole seconds. It SHALL apply only to subsequently submitted messages.
#### Scenario: Individual countdown
- **WHEN** a participant sends a timed message
- **THEN** supported clients display its remaining seconds in smaller muted text separated from the nickname, fade the bubble across its selected lifetime, and erase the text or image at expiry
#### Scenario: Settings change
- **WHEN** the sender toggles or changes the setting
- **THEN** existing messages keep their original expiration behavior
#### Scenario: Legacy client
- **WHEN** a client does not support timed erasure
- **THEN** the relay does not deliver timed messages to that client
#### Scenario: Reduced motion
- **WHEN** the browser prefers reduced motion
- **THEN** the bubble stays at full opacity until erasure
