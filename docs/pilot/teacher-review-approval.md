# Teacher review and approval

Status: merged to `main` in PR #316 (2026-12-27); additional atomic-decision hardening and PostgreSQL regression coverage are being prepared in a follow-up PR. No Muse confidence activation.

## Decision contract

Every AI interpretation starts as `SUGGESTED` and remains hidden from the student until the active teacher decides:

- `ACCEPTED` — the original suggestion may be shown to the student.
- `ADJUSTED` — the teacher's adjusted text may be shown to the student. Once student-visible, it may be refined or finalized as accepted, but not withdrawn or changed to rejected/insufficient evidence.
- `REJECTED` — no student feedback.
- `REQUEST_MORE_EVIDENCE` — no student feedback; the teacher explicitly records that the current evidence is insufficient.

Only the student's active teacher may make these decisions. The student/uploader cannot approve, adjust, reject, or request more evidence.

## Student projection

The student analysis endpoint filters strictly to `ACCEPTED` and `ADJUSTED` interpretations. `SUGGESTED`, `REJECTED`, and `REQUEST_MORE_EVIDENCE` never appear in student feedback.

The API tests cover student/teacher authorization, the student projection, unrelated-teacher denial, competing decisions, revalidation of legacy AI feedback drafts before publication, and prevention of withdrawing student-visible adjustments. PostgreSQL coverage verifies the same authorization and concurrency boundary.

## Publication enforcement

AI feedback is checked both when created and again when a draft is published. This prevents a legacy draft from bypassing the teacher approval gate if its linked interpretation is no longer accepted or adjusted.

## Auditability

Every decision is audited as `ai_interpretation.<decision>` and records an empirical event tied to the interpretation. The follow-up hardening uses a versioned compare-and-set update against the previously observed decision version, so only one concurrent decision can commit; a losing request receives HTTP 409.

A request for more evidence is terminal for the current interpretation. A future analysis may create a new interpretation after additional evidence is collected.

## Safety boundary

This flow does not activate Muse confidence, alter transcription thresholds, or allow Mistral to make progression decisions. It only controls the human review gate between structured AI interpretation and student-visible feedback.
