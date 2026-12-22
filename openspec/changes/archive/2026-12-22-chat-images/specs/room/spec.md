## ADDED Requirements
### Requirement: Encrypted image messages
The composer SHALL accept pasted or selected static PNG, JPEG, and WebP files and show a removable local preview. On send, the normalized image SHALL use the existing encrypted transport, transient memory and erasure behavior.
#### Scenario: Paste and send
- **WHEN** a participant pastes a supported image and confirms send
- **THEN** only room participants receive the image as an encrypted message
#### Scenario: Discard or erase
- **WHEN** a participant cancels a preview or erases a sent image
- **THEN** the corresponding image disappears from the relevant client views
