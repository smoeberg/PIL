# Teacher review and approval

Status: merged to `main` in PR #316 (2026-12-27); additional atomic-decision hardening and PostgreSQL regression coverage are being prepared in a follow-up PR. No Muse confidence activation.

## Decision contract

Every AI interpretation starts as `SUGGESTED` and remains hidden from the student until the active teacher decides:

- `ACCEPTED` — the original suggestion may be shown to the student.
- `ADJUSTED` — the teacher's adjusted text may be shown to the student.
- `REJECTED` — no student feedback.
- `REQUEST_MORE_EVIDENCE` — no student feedback; the teacher explicitly records that the current evidence is insufficient.

Only the student's active teacher may make these decisions. The student/uploader cannot approve, adjust, reject, or request more evidence.

## Student projection

The student analysis endpoint filters strictly to `ACCEPTED` and `ADJUSTED` interpretations. `SUGGESTED`, `REJECTED`, and `REQUEST_MORE_EVIDENCE` never appear in student feedback.

The API tests cover student/teacher authorization, the student projection, and (in the follow-up hardening) an unrelated teacher and competing decisions. PostgreSQL coverage verifies the same authorization and concurrency boundary.

## Auditability

Every decision is audited as `ai_interpretation.<decision>` and records an empirical event tied to the interpretation. The follow-up hardening uses a versioned compare-and-set update against the previously observed decision version, so only one concurrent decision can commit; a losing request receives HTTP 409.

A request for more evidence is terminal for the current interpretation. A future analysis may create a new interpretation after additional evidence is collected.

## Safety boundary

This flow does not activate Muse confidence, alter transcription thresholds, or allow Mistral to make progression decisions. It only controls the human review gate between structured AI interpretation and student-visible feedback.
