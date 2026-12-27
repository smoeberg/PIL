# Teacher review and approval

Status: backend enforcement implemented; no Muse confidence activation.

## Decision contract

Every AI interpretation starts as `SUGGESTED` and remains hidden from the student until the student's active teacher decides:

- `ACCEPTED` — the original suggestion may be used for student feedback.
- `ADJUSTED` — only the teacher's adjusted text may be used for student feedback. It is student-visible; the teacher may refine it or finalize it as accepted, but cannot later withdraw it or mark the same interpretation as rejected or insufficient.
- `REJECTED` — no student feedback.
- `REQUEST_MORE_EVIDENCE` — no student feedback; the current interpretation is terminal and additional evidence requires a new analysis/interpretation.

Only the active teacher assigned to the student's relationship may make any of these decisions. The student/uploader and unrelated users cannot accept, adjust, reject, or request more evidence.

## Student projection

The student analysis endpoint filters strictly to `ACCEPTED` and `ADJUSTED` interpretations. `SUGGESTED`, `REJECTED`, and `REQUEST_MORE_EVIDENCE` never appear in student feedback. For adjusted interpretations, only the teacher's adjusted text is eligible for student-facing feedback.

## Server-side enforcement

- The decision endpoint validates the authenticated user's teacher role and active teaching relationship.
- AI feedback cannot be created from an interpretation unless its status is `ACCEPTED` or `ADJUSTED`.
- Existing AI feedback drafts are revalidated when changed to `SHARED`; a stale or unapproved linked interpretation is rejected.
- The student analysis projection returns only accepted or adjusted interpretations and does not return raw observations or pending/rejected decisions.
- Decision events are recorded in the empirical event stream and audit log.

## Auditability

Every decision is audited as `ai_interpretation.<decision>` and records an empirical event tied to the interpretation. A request for more evidence is terminal for the current interpretation. A future analysis may create a new interpretation after additional evidence is collected.

## Safety boundary

This gate does not activate Muse confidence, alter transcription thresholds, or allow Mistral to make progression decisions. It only enforces the human review boundary between structured AI interpretation and student-visible feedback.

## Verification

API integration tests cover teacher-only decisions, student/outsider denial, terminal decisions, request-more-evidence behavior, the student projection, blocking feedback creation from an unapproved interpretation, and blocking publication of a legacy draft after its interpretation is no longer approved.
