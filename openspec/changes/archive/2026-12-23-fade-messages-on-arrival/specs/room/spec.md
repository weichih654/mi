## MODIFIED Requirements
### Requirement: Local message masking
A participant SHALL be able to toggle masking for text and images in their own view.
#### Scenario: Toggle masking
- **WHEN** a participant enables masking
- **THEN** existing messages are immediately concealed while preserving layout
- **WHEN** they disable it
- **THEN** all remaining messages become visible and pending masks are canceled
#### Scenario: New messages
- **WHEN** new messages appear with masking active
- **THEN** each begins fading on arrival and is fully concealed three seconds later
#### Scenario: Reduced motion
- **WHEN** the browser prefers reduced motion
- **THEN** masking occurs without fading
