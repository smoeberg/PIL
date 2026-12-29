# P2 messaging

## Scope

PIL now supports direct, non-AI messaging between an active teacher and student.

- One thread per active teacher/student relationship.
- Either participant may create/reuse the thread.
- Messages are plain user-authored text.
- Unread state is tracked with readAt.
- Only the two participants can read or send messages.
- Sending is blocked once the teaching relationship is no longer active.
- Message creation is audited without storing message content in the audit event.

## Data minimization

The messaging API exposes only participant display names, timestamps, message text and read state. It does not expose analysis observations, raw audio, AI prompts, or unrelated student history.

## Pilot boundary

Messaging is a P2 convenience feature. It is not used for safety-critical analysis decisions, teacher approval, progression, or automated feedback. AI-generated messages are not supported.

## Routes

- GET /messages/threads
- POST /messages/threads
- GET /messages/threads/:id
- POST /messages/threads/:id/messages
- POST /messages/threads/:id/read

The web portals expose the same panel to teachers and students.

## Retention

Messages follow the participants and are deleted with the user/thread through the database relations. A separate retention policy can be introduced later if the data controller requires a shorter period.

## CI trigger

This documentation-only change intentionally retriggers pull-request CI on the current messaging branch; it does not change product behavior.


<!-- CI trigger: messaging verification remains required before merge. -->
