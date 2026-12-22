## ADDED Requirements
### Requirement: Erasure on browser departure
The relay SHALL notify attached clients to purge a departing participant's messages when browser departure is confirmed. A temporary reconnect MAY preserve that page's sender ID during the grace period.
#### Scenario: Browser closes
- **WHEN** a participant closes the page and departure is confirmed
- **THEN** connected clients remove only that participant's texts and images
#### Scenario: Unexpected disconnect
- **WHEN** the relay detects loss and the participant does not reconnect within 30 seconds
- **THEN** attached clients purge that participant and returning clients discard any stale messages
#### Scenario: Temporary reconnect
- **WHEN** the same page reconnects with a valid resume token before grace expires
- **THEN** its earlier messages are retained and the chat does not log an extra leave or join
