# room Specification

## Purpose
TBD - created by archiving change launch-mi. Update Purpose after archive.
## Requirements
### Requirement: Lifetime and admission
The relay SHALL allow at most 20 holders of a full invitation to join by nickname without accounts. It SHALL expire rooms within two hours of creation, close empty rooms after 60 seconds and permit any connected member to destroy the room.
#### Scenario: Invalid link
- **WHEN** a visitor lacks the invitation secret or the room has ended
- **THEN** admission fails and no history is returned
#### Scenario: Member destroys
- **WHEN** a guest confirms destruction
- **THEN** the relay rejects further joins and connected clients erase the conversation
#### Scenario: Reconnect
- **WHEN** connectivity is lost
- **THEN** hide messages, retry for up to 30 seconds and clear on failure or expiry

### Requirement: Confidential text
Clients SHALL use independent MLS groups, renew keys on membership changes and encrypt names and messages. No server history, persistent browser chat storage or payload logs SHALL be created.
#### Scenario: Late join
- **WHEN** a new member joins
- **THEN** they see only subsequent texts and the relay sees ciphertext

### Requirement: Explain protection
Each room SHALL show a link to a Traditional Chinese explanation of encryption, lifetime, metadata and limits.
#### Scenario: Open explanation
- **WHEN** a participant activates the security link
- **THEN** a dismissible dialog opens without leaving the room

### Requirement: Fail closed
Clients SHALL stop displaying chat when the room cannot be validated.
#### Scenario: Stale membership
- **WHEN** a device leaves and rekeying completes
- **THEN** the remaining clients use a new group without that device
#### Scenario: Offline destruction
- **WHEN** a disconnected participant rejoins a destroyed room
- **THEN** they cannot reopen the conversation
#### Scenario: Invalid roster
- **WHEN** credentials fail authentication or setup exceeds 15 seconds
- **THEN** the client leaves and clears chat
#### Scenario: Deadline reached
- **WHEN** two hours elapse even with new arrivals
- **THEN** the relay blocks further messages and admission

### Requirement: Selectable lifetime
The creator SHALL be able to preview and choose 5, 15, 30, 60 or 120 minutes before creating a room. The server SHALL enforce the selected initial deadline from creation and default to 120 minutes if omitted.
#### Scenario: Short room
- **WHEN** a creator selects five minutes
- **THEN** the preview shows five minutes and the server expires the room after five minutes
#### Scenario: Invalid duration
- **WHEN** a create request specifies any value outside the numeric choices
- **THEN** the server rejects creation
#### Scenario: Joining a room
- **WHEN** a guest joins or reconnects
- **THEN** the guest receives the current time and reset state without extending the room by joining

### Requirement: Plain-language privacy
The dialog SHALL explain in everyday Chinese that messages are encrypted before transit, relayed without chat history, and decrypted in participants' browsers. It SHALL distinguish intercepted traffic from access via an invitation.
#### Scenario: Read protection details
- **WHEN** a participant opens the explanation
- **THEN** these protections and link risks are visible without expanding technical details

### Requirement: Distinct invitation view
An invitation SHALL present an invitation card with a nickname field and explicit join action, without the creation dial or duration selector.
#### Scenario: Open invitation
- **WHEN** a recipient opens a complete invitation on mobile or desktop
- **THEN** they see the invitation and join only after submitting a nickname
#### Scenario: Home
- **WHEN** a creator opens the root URL
- **THEN** the original duration and creation controls are available

### Requirement: Erase only my prior messages
A participant SHALL be able to confirm erasure of their earlier messages from this page on connected clients, without closing the room, exposing plaintext controls to the relay, or affecting other senders, even with identical nicknames.
#### Scenario: Selective erasure
- **WHEN** two users share a nickname and one confirms erasure
- **THEN** only the confirming user's previous text disappears and later messages remain possible
#### Scenario: Cancel
- **WHEN** a participant cancels the prompt
- **THEN** all text remains
#### Scenario: Accessible effect
- **WHEN** an erase control is verified
- **THEN** text is removed before visual effects and reduced-motion clients skip the effect
#### Scenario: Membership change
- **WHEN** the room changes keys or the sender reconnects in the same page
- **THEN** the sender can still erase previous messages on recipients that receive the request
#### Scenario: Delayed welcome
- **WHEN** a connected recipient is still processing a welcome while an erasure arrives followed immediately by a new roster
- **THEN** the recipient processes the authenticated erase in order before changing groups

### Requirement: Self-destruct countdown copy
The room SHALL display its live countdown as part of a Traditional Chinese sentence explaining automatic destruction.
#### Scenario: Read remaining time
- **WHEN** a participant views the room on desktop or mobile
- **THEN** the timer stays readable with the automatic destruction message and invitation control visible

### Requirement: Visible security explanation
The security explanation SHALL have a prominent, distinct button on home, invitation and room screens.
#### Scenario: Find safety details
- **WHEN** a person opens the site or enters a room
- **THEN** a shield, contrasting background, border and label identify the existing security dialog trigger

### Requirement: Muted dark theme
The site SHALL use charcoal backgrounds and muted green actions with readable text. The security shield SHALL have a subtle breathing glow without flashing its label.
#### Scenario: Reduced motion
- **WHEN** the visitor prefers reduced motion
- **THEN** the security accent remains static

### Requirement: Uppercase brand
The site SHALL use only MI for the wordmark and browser titles, without punctuation or a descriptive subtitle.
#### Scenario: Open the site or an invitation
- **WHEN** a person opens the homepage, invitation or chat
- **THEN** the header and browser title read exactly MI, and home has no visible descriptive heading

### Requirement: Shared countdown reset
The relay SHALL allow at most one confirmed reset per live room, shared among all members. Reset SHALL restart the selected countdown subject to lifetime constraints, without changing history, membership, encryption or the 60-second empty grace.
#### Scenario: Concurrent requests
- **WHEN** multiple members request reset
- **THEN** only the first request changes the deadline and all members receive the consumed state
#### Scenario: Late arrivals
- **WHEN** a participant joins or reconnects after reset
- **THEN** the reset control stays disabled and the participant sees the updated remaining time
#### Scenario: Expired room
- **WHEN** reset arrives at or after expiry
- **THEN** the room cannot be revived
#### Scenario: Maximum lifetime
- **WHEN** the original duration is 120 minutes
- **THEN** the control is disabled and even a direct request cannot extend the two-hour limit

### Requirement: Encrypted image messages
The composer SHALL accept pasted or selected static PNG, JPEG, and WebP files and show a removable local preview. On send, the normalized image SHALL use the existing encrypted transport, transient memory and erasure behavior.
#### Scenario: Paste and send
- **WHEN** a participant pastes a supported image and confirms send
- **THEN** only room participants receive the image as an encrypted message
#### Scenario: Discard or erase
- **WHEN** a participant cancels a preview or erases a sent image
- **THEN** the corresponding image disappears from the relevant client views

### Requirement: Erase on explicit departure
When a participant selects Leave room, the client SHALL submit erasure of that page's text and images using the existing encrypted control before leaving when there are prior messages.
#### Scenario: Leave immediately after a send
- **WHEN** the participant sends a message and immediately selects Leave room
- **THEN** the client waits for pending delivery and erasure acknowledgement before closing the connection
#### Scenario: Preserve others
- **WHEN** a participant leaves
- **THEN** connected recipients can remove that page's messages while preserving other messages and the room
#### Scenario: Missing acknowledgement
- **WHEN** the relay does not acknowledge erasure
- **THEN** the client reports failure and allows the user to try again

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

### Requirement: Terminal palette
The site SHALL use the same near-black terminal palette and muted blue accent on the home, invitation and chat screens. Destructive controls SHALL remain visually distinct.
#### Scenario: Enter the room
- **WHEN** a participant moves from an entry screen to chat
- **THEN** the terminal palette and monospace typography remain consistent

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

### Requirement: Erase one sent message
The sender SHALL be able to confirm erasure of an individual text or image sent by the current page. Clients SHALL identify the target using the authenticated sender and message identifier.
#### Scenario: Erase only the selected message
- **WHEN** a sender confirms the per-message action
- **THEN** connected compatible clients clear only that message and preserve the room
#### Scenario: Cancel
- **WHEN** the sender cancels the confirmation
- **THEN** the message remains available

### Requirement: Progressive room countdown warnings
The room SHALL show progressively stronger countdown cues at or below 10 minutes, 5 minutes, 1 minute and 10 seconds, based on the displayed remaining seconds. A reset SHALL recompute the phase from the updated countdown.
#### Scenario: Final 10 seconds
- **WHEN** the timer displays at most ten seconds
- **THEN** the text stays legible and the separate border pulses once per displayed second
#### Scenario: Reduced motion
- **WHEN** the browser prefers reduced motion
- **THEN** the final-seconds border stays static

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

