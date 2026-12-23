## ADDED Requirements
### Requirement: Progressive room countdown warnings
The room SHALL show progressively stronger countdown cues at or below 10 minutes, 5 minutes, 1 minute and 10 seconds, based on the displayed remaining seconds. A reset SHALL recompute the phase from the updated countdown.
#### Scenario: Final 10 seconds
- **WHEN** the timer displays at most ten seconds
- **THEN** the text stays legible and the separate border pulses once per displayed second
#### Scenario: Reduced motion
- **WHEN** the browser prefers reduced motion
- **THEN** the final-seconds border stays static
