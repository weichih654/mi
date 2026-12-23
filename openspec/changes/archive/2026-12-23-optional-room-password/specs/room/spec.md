## ADDED Requirements
### Requirement: Optional room password
A creator SHALL be able to set an optional room password of 8 to 128 characters. A protected room SHALL require a valid invitation plus the correct password to admit a new participant.
#### Scenario: Incorrect or missing password
- **WHEN** a guest with a valid link submits no password or an incorrect one
- **THEN** no room data is sent and the guest can retry within the attempt limit
#### Scenario: Successful entry
- **WHEN** a guest submits the correct password
- **THEN** normal encrypted admission proceeds and the password is excluded from the invite URL
#### Scenario: Existing connection resumes
- **WHEN** an admitted page reconnects within the grace period with its valid resume token
- **THEN** it can resume without typing its password again
