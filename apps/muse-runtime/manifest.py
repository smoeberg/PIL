from __future__ import annotations

import json
from pathlib import Path
from typing import Any

SPLITS = frozenset({"train", "validation", "test"})
REQUIRED_STRING_FIELDS = (
    "id",
    "split",
    "group_id",
    "audio",
    "reference_midi",
    "instrument",
    "recording_device",
    "room",
    "repertoire",
    "level",
    "annotation_uncertainty",
)
# Child recordings remain categorically excluded until a separate governance
# decision and corresponding code review explicitly change this allow-list.
SUBJECT_TYPES = frozenset({"adult", "synthetic"})
CONSENT_STATUSES = frozenset({"approved", "not-applicable"})


class ManifestValidationError(ValueError):
    """Raised when a benchmark manifest does not satisfy its contract."""


def _error(line_number: int, message: str) -> ManifestValidationError:
    return ManifestValidationError(f"Manifest line {line_number}: {message}")


def _required_string(item: dict[str, Any], key: str, line_number: int) -> str:
    value = item.get(key)
    if not isinstance(value, str) or not value.strip() or value != value.strip():
        raise _error(line_number, f"{key} must be a non-empty string without surrounding whitespace.")
    return value


def _validate_provenance(provenance: Any, line_number: int) -> None:
    if not isinstance(provenance, dict):
        raise _error(line_number, "provenance must be an object.")
    for key in ("source", "legal_basis", "retention"):
        _required_string(provenance, key, line_number)
    subject_type = _required_string(provenance, "subject_type", line_number)
    if subject_type not in SUBJECT_TYPES:
        raise _error(line_number, "provenance.subject_type must be adult or synthetic; child recordings are not permitted.")
    consent_status = _required_string(provenance, "consent_status", line_number)
    if consent_status not in CONSENT_STATUSES:
        raise _error(line_number, "provenance.consent_status must be approved or not-applicable.")
    if provenance.get("access_approved") is not True:
        raise _error(line_number, "provenance.access_approved must be true.")
    if provenance.get("original_recording") is not True:
        raise _error(line_number, "provenance.original_recording must be true.")
    quality_control = provenance.get("reference_midi_qc")
    if not isinstance(quality_control, dict):
        raise _error(line_number, "provenance.reference_midi_qc must be an object.")
    if quality_control.get("status") != "independent":
        raise _error(line_number, "provenance.reference_midi_qc.status must be independent.")
    _required_string(quality_control, "reviewer_id", line_number)
    if subject_type == "adult" and consent_status != "approved":
        raise _error(line_number, "Adult recordings require approved consent.")
    if subject_type == "synthetic" and consent_status != "not-applicable":
        raise _error(line_number, "Synthetic fixtures must use consent_status not-applicable.")


def resolve_manifest_path(
    manifest_path: str | Path,
    value: str,
    line_number: int | None = None,
) -> Path:
    prefix = f"Manifest line {line_number}: " if line_number is not None else "Manifest path: "
    root = Path(manifest_path).parent.resolve()
    relative = Path(value)
    if relative.is_absolute():
        raise ManifestValidationError(f"{prefix}paths must be relative to the manifest.")
    resolved = (root / relative).resolve()
    try:
        resolved.relative_to(root)
    except ValueError as exc:
        raise ManifestValidationError(f"{prefix}paths must stay within the manifest directory.") from exc
    return resolved


def load_manifest(
    manifest_path: str | Path,
    *,
    check_files: bool = True,
) -> list[dict[str, Any]]:
    manifest_path = Path(manifest_path)
    entries: list[dict[str, Any]] = []
    seen_ids: dict[str, int] = {}
    seen_files: dict[Path, tuple[str, str]] = {}
    group_splits: dict[str, str] = {}

    for line_number, line in enumerate(
        manifest_path.read_text(encoding="utf-8").splitlines(), start=1
    ):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        try:
            item = json.loads(line)
        except json.JSONDecodeError as exc:
            raise _error(line_number, f"invalid JSON: {exc.msg}") from exc
        if not isinstance(item, dict):
            raise _error(line_number, "each JSONL entry must be an object.")
        for key in REQUIRED_STRING_FIELDS:
            _required_string(item, key, line_number)
        if "noise" in item:
            _required_string(item, "noise", line_number)
        if item["split"] not in SPLITS:
            raise _error(line_number, "split must be train, validation or test.")
        _validate_provenance(item.get("provenance"), line_number)

        recording_id = item["id"]
        if recording_id in seen_ids:
            raise _error(
                line_number,
                f"duplicate recording id {recording_id!r}; first seen on line {seen_ids[recording_id]}.",
            )
        seen_ids[recording_id] = line_number

        audio_path = resolve_manifest_path(manifest_path, item["audio"], line_number)
        midi_path = resolve_manifest_path(manifest_path, item["reference_midi"], line_number)
        for kind, path in (("audio", audio_path), ("reference_midi", midi_path)):
            if path in seen_files:
                previous_kind, previous_id = seen_files[path]
                raise _error(
                    line_number,
                    f"duplicate {kind} file reference for {recording_id!r}; "
                    f"already used by {previous_kind} for {previous_id!r}.",
                )
            seen_files[path] = (kind, recording_id)

        if check_files:
            if not audio_path.is_file():
                raise FileNotFoundError(f"Missing audio file for recording {recording_id}")
            if not midi_path.is_file():
                raise FileNotFoundError(f"Missing reference MIDI for recording {recording_id}")

        group_id = item["group_id"]
        previous_split = group_splits.setdefault(group_id, item["split"])
        if previous_split != item["split"]:
            raise _error(
                line_number,
                f"performer group {group_id!r} appears in multiple splits.",
            )
        entries.append(item)

    return entries
