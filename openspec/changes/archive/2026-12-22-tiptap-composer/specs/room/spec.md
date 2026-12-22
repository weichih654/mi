## ADDED Requirements
### Requirement: Multiline message composer
The composer SHALL support multiline plain text and insert Unicode emoji from a locally available picker. It SHALL preserve existing input limits, image preview and encrypted delivery.
#### Scenario: Compose and send
- **WHEN** a member enters multiple lines and inserts emoji
- **THEN** the recipient sees the same text, line breaks and emoji
#### Scenario: Enter during composition
- **WHEN** Enter is used to commit an input method composition
- **THEN** it does not send the draft
#### Scenario: Paste image
- **WHEN** a member pastes an image into the editor
- **THEN** it appears in the existing preview and can be sent independently of the text draft
