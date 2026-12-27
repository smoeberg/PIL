# Teacher review and approval

Status: backend enforcement implemented on the P0.3 branch; no Muse confidence activation.

## Decision contract

Every AI interpretation starts as `SUGGESTED` and remains unavailable to the student until the student's active teacher decides:

- `ACCEPTED` — the original suggestion may be used for student feedback.
- `ADJUSTED` — only the teacher's adjusted text may be used for student feedback. It is student-visible; the teacher may refine it or finalize it as accepted, but cannot later withdraw it or mark the same interpretation as rejected/insufficient.
- `REJECTED` — no student feedback.
- `REQUEST_MORE_EVIDENCE` — no student feedback; the current interpretation is terminal and additional evidence requires a new analysis/interpretation.

Only the active teacher assigned to the student's relationship may make any of these decisions. The student/uploader and unrelated users cannot accept, adjust, reject, or request more evidence.

## Server-side enforcement

- The decision endpoint validates the authenticated user's teacher role and active teaching relationship.
- AI feedback cannot be created from an interpretation unless its status is `ACCEPTED` or `ADJUSTED`.
- Existing AI feedback drafts cannot be changed to `SHARED` unless the linked interpretation is accepted or adjusted.
- The student analysis projection returns only accepted or adjusted interpretations and does not return raw observations or pending/rejected decisions.
- Decision events are recorded in the empirical event stream and audit log.

## Safety boundary

This gate does not activate Muse confidence, alter transcription thresholds, or allow Mistral to make progression decisions. It only enforces the human review boundary between structured AI interpretation and student-visible feedback.

## Verification

API integration tests cover teacher-only decisions, student/outsider denial, terminal decisions, request-more-evidence behavior, the student projection, and blocking feedback creation from an unapproved interpretation. The API route also checks the publication path for existing AI feedback drafts.
