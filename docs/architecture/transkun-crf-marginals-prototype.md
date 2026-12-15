# Transkun CRF interval-marginal prototype

This is an isolated research step for issue #57. It extracts the derivative of
Transkun's log-partition function with respect to the CRF interval scores and
reads the marginal for the exact intervals returned by the CRF decoder.

The score tensor uses Transkun's [end, begin, flattened-track] layout; decoded
intervals use (begin, end). The helper preserves track and interval order,
uses detached score tensors, and explicitly enables autograd even when the
normal inference path has disabled it.

## Interpretation and safety

These values are **raw, uncalibrated CRF inclusion marginals**. They are not
validated note confidence and must not be sent to alignment or exposed as
student feedback. The production endpoint continues to return
confidence: null, and the worker continues to abstain.

This first slice validates the mathematical extraction on controlled small
CRFs. It does not yet solve the harder mapping through Transkun's segmented
transcribeFrames / transcribe path, including incomplete-event merging,
segment-boundary handling, overlap resolution, or pedal semantics. Those
require a separate tested integration before any event-level use.

The Docker build runs the controlled tests against the exact pinned upstream
Transkun revision. No MIDI serialization or production transcription behavior
is changed by this helper.
