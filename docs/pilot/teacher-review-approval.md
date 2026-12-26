# Teacher review and approval

Status: implemented on the Phase 3 branch; no Muse confidence activation.

## Decision contract

Every AI interpretation starts as `SUGGESTED` and remains hidden from the student until the active teacher decides:

- `ACCEPTED` — the original suggestion may be shown to the student.
- `ADJUSTED` — the teacher's adjusted text may be shown to the student.
- `REJECTED` — no student feedback.
- `REQUEST_MORE_EVIDENCE` — no student feedback; the teacher explicitly records that the current evidence is insufficient.

Only the student's active teacher may make these decisions. The student/uploader cannot approve, adjust, reject, or request more evidence.

## Student projection

The student analysis endpoint filters strictly to `ACCEPTED` and `ADJUSTED` interpretations. `SUGGESTED`, `REJECTED`, and `REQUEST_MORE_EVIDENCE` never appear in student feedback.

The API tests cover both authorization and the student projection.

## Auditability

Every decision is audited as `ai_interpretation.<decision>` and records an empirical event tied to the interpretation.

A request for more evidence is terminal for the current interpretation. A future analysis may create a new interpretation after additional evidence is collected.

## Safety boundary

This flow does not activate Muse confidence, alter transcription thresholds, or allow Mistral to make progression decisions. It only controls the human review gate between structured AI interpretation and student-visible feedback.
