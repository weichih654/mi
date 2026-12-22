## ADDED Requirements
### Requirement: Distinct invitation view
An invitation SHALL present an invitation card with a nickname field and explicit join action, without the creation dial or duration selector.
#### Scenario: Open invitation
- **WHEN** a recipient opens a complete invitation on mobile or desktop
- **THEN** they see the invitation and join only after submitting a nickname
#### Scenario: Home
- **WHEN** a creator opens the root URL
- **THEN** the original duration and creation controls are available
