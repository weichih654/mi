## ADDED Requirements
### Requirement: Reversible timed masking
A sender SHALL be able to select automatic masking for new messages and choose 1–10 seconds. Automatic masking and timed erasure SHALL be mutually exclusive.
#### Scenario: Timed concealment
- **WHEN** a timed masked message is sent
- **THEN** supported clients display its countdown, fade it over the selected time, then preserve it behind a mask
#### Scenario: Local reveal
- **WHEN** a participant selects show or hide after the deadline
- **THEN** the action changes only their view and the viewing-only mask takes priority
#### Scenario: Legacy client
- **WHEN** a client does not support reversible timed masking
- **THEN** it does not receive these messages
