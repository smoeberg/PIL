from __future__ import annotations

import json
from pathlib import Path
import tempfile
import unittest

from manifest import (
    REQUIRED_STRING_FIELDS,
    ManifestValidationError,
    load_manifest,
)


class ManifestValidationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_directory.cleanup)
        self.root = Path(self.temporary_directory.name)
        (self.root / "audio").mkdir()
        (self.root / "midi").mkdir()

    def entry(
        self,
        recording_id: str = "synthetic-train-001",
        split: str = "train",
        group_id: str = "synthetic-performer-a",
    ) -> dict:
        audio = f"audio/{recording_id}.wav"
        reference_midi = f"midi/{recording_id}.mid"
        (self.root / audio).write_bytes(b"synthetic audio fixture")
        (self.root / reference_midi).write_bytes(b"synthetic MIDI fixture")
        return {
            "id": recording_id,
            "split": split,
            "group_id": group_id,
            "audio": audio,
            "reference_midi": reference_midi,
            "instrument": "synthetic piano",
            "recording_device": "synthetic fixture",
            "room": "synthetic fixture",
            "noise": "synthetic fixture",
            "repertoire": "synthetic fixture",
            "level": "controlled-test",
            "annotation_uncertainty": "none-synthetic-fixture",
            "provenance": {
                "source": "synthetic-fixture",
                "subject_type": "synthetic",
                "consent_status": "not-applicable",
                "legal_basis": "synthetic-no-personal-data",
                "access_approved": True,
                "retention": "test-fixture-only",
                "original_recording": True,
                "reference_midi_qc": {
                    "status": "independent",
                    "reviewer_id": "synthetic-reviewer",
                },
            },
        }

    def write_manifest(self, entries: list[dict]) -> Path:
        path = self.root / "manifest.jsonl"
        path.write_text(
            "\n".join(json.dumps(entry) for entry in entries) + "\n",
            encoding="utf-8",
        )
        return path

    def test_valid_synthetic_entries_with_disjoint_performers(self) -> None:
        entries = [
            self.entry("synthetic-train-001", "train", "synthetic-performer-a"),
            self.entry("synthetic-validation-001", "validation", "synthetic-performer-b"),
            self.entry("synthetic-test-001", "test", "synthetic-performer-c"),
        ]

        loaded = load_manifest(self.write_manifest(entries))

        self.assertEqual([item["id"] for item in loaded], [item["id"] for item in entries])

    def test_missing_audio_or_reference_midi_is_rejected(self) -> None:
        for field in ("audio", "reference_midi"):
            with self.subTest(field=field):
                entry = self.entry()
                (self.root / entry[field]).unlink()
                with self.assertRaises(FileNotFoundError):
                    load_manifest(self.write_manifest([entry]))
                (self.root / entry[field]).write_bytes(b"synthetic fixture")

    def test_duplicate_recording_id_is_rejected(self) -> None:
        first = self.entry("duplicate", "train", "synthetic-performer-a")
        second = self.entry("duplicate", "train", "synthetic-performer-b")

        with self.assertRaisesRegex(ManifestValidationError, "duplicate recording id"):
            load_manifest(self.write_manifest([first, second]))

    def test_duplicate_file_reference_is_rejected(self) -> None:
        first = self.entry("first", "train", "synthetic-performer-a")
        second = self.entry("second", "train", "synthetic-performer-b")
        second["audio"] = first["audio"]

        with self.assertRaisesRegex(ManifestValidationError, "duplicate audio file reference"):
            load_manifest(self.write_manifest([first, second]))

    def test_invalid_split_is_rejected(self) -> None:
        entry = self.entry(split="development")

        with self.assertRaisesRegex(ManifestValidationError, "split must be"):
            load_manifest(self.write_manifest([entry]))

    def test_performer_cannot_appear_in_multiple_splits(self) -> None:
        first = self.entry("first", "train", "shared-performer")
        second = self.entry("second", "test", "shared-performer")

        with self.assertRaisesRegex(ManifestValidationError, "multiple splits"):
            load_manifest(self.write_manifest([first, second]))

    def test_required_recording_metadata_cannot_be_missing(self) -> None:
        for field in REQUIRED_STRING_FIELDS:
            with self.subTest(field=field):
                entry = self.entry()
                del entry[field]
                with self.assertRaises(ManifestValidationError):
                    load_manifest(self.write_manifest([entry]))

    def test_required_provenance_cannot_be_missing(self) -> None:
        fields = (
            "source",
            "subject_type",
            "consent_status",
            "legal_basis",
            "access_approved",
            "retention",
            "original_recording",
            "reference_midi_qc",
        )
        for field in fields:
            with self.subTest(field=field):
                entry = self.entry()
                del entry["provenance"][field]
                with self.assertRaises(ManifestValidationError):
                    load_manifest(self.write_manifest([entry]))

    def test_provenance_object_and_quality_control_details_are_required(self) -> None:
        entry = self.entry()
        del entry["provenance"]
        with self.assertRaises(ManifestValidationError):
            load_manifest(self.write_manifest([entry]))

        for field in ("status", "reviewer_id"):
            with self.subTest(field=field):
                entry = self.entry()
                del entry["provenance"]["reference_midi_qc"][field]
                with self.assertRaises(ManifestValidationError):
                    load_manifest(self.write_manifest([entry]))

    def test_unapproved_or_unverified_provenance_is_rejected(self) -> None:
        mutations = (
            ("access_approved", False),
            ("original_recording", False),
            ("reference_midi_qc", {"status": "self-review", "reviewer_id": "reviewer"}),
        )
        for field, value in mutations:
            with self.subTest(field=field):
                entry = self.entry()
                entry["provenance"][field] = value
                with self.assertRaises(ManifestValidationError):
                    load_manifest(self.write_manifest([entry]))

    def test_adult_recordings_with_approved_consent_are_accepted(self) -> None:
        entry = self.entry()
        entry["provenance"]["subject_type"] = "adult"
        entry["provenance"]["consent_status"] = "approved"

        loaded = load_manifest(self.write_manifest([entry]))

        self.assertEqual(loaded[0]["provenance"]["subject_type"], "adult")

    def test_child_recordings_are_rejected_even_with_approved_consent(self) -> None:
        entry = self.entry()
        entry["provenance"]["subject_type"] = "child"
        entry["provenance"]["consent_status"] = "approved"

        with self.assertRaisesRegex(ManifestValidationError, "child recordings are not permitted"):
            load_manifest(self.write_manifest([entry]))

    def test_adult_recordings_require_approved_consent(self) -> None:
        entry = self.entry()
        entry["provenance"]["subject_type"] = "adult"
        entry["provenance"]["consent_status"] = "not-applicable"

        with self.assertRaisesRegex(ManifestValidationError, "Adult recordings require approved consent"):
            load_manifest(self.write_manifest([entry]))

    def test_synthetic_recordings_require_not_applicable_consent(self) -> None:
        entry = self.entry()
        entry["provenance"]["consent_status"] = "approved"

        with self.assertRaisesRegex(ManifestValidationError, "Synthetic fixtures must use consent_status not-applicable"):
            load_manifest(self.write_manifest([entry]))

    def test_optional_noise_must_be_non_empty_when_present(self) -> None:
        entry = self.entry()
        entry["noise"] = " "

        with self.assertRaises(ManifestValidationError):
            load_manifest(self.write_manifest([entry]))

    def test_invalid_json_and_non_object_entries_are_rejected(self) -> None:
        path = self.root / "manifest.jsonl"
        for content in ("{not json}\n", "[]\n"):
            with self.subTest(content=content):
                path.write_text(content, encoding="utf-8")
                with self.assertRaises(ManifestValidationError):
                    load_manifest(path)

    def test_paths_cannot_escape_the_manifest_directory(self) -> None:
        entry = self.entry()
        entry["audio"] = "../outside.wav"

        with self.assertRaisesRegex(ManifestValidationError, "within the manifest directory"):
            load_manifest(self.write_manifest([entry]))

    def test_json_schema_is_valid_and_covers_the_manifest_contract(self) -> None:
        schema = json.loads(
            Path(__file__).with_name("manifest-schema.json").read_text(encoding="utf-8")
        )

        self.assertEqual(
            set(schema["required"]),
            set(REQUIRED_STRING_FIELDS) | {"provenance"},
        )
        self.assertEqual(
            schema["properties"]["provenance"]["properties"]["subject_type"]["enum"],
            ["adult", "synthetic"],
        )
        adult_gate = schema["allOf"][0]
        self.assertEqual(
            adult_gate["then"]["properties"]["provenance"]["properties"]["consent_status"]["const"],
            "approved",
        )
        self.assertIn("provenance", schema["properties"])


if __name__ == "__main__":
    unittest.main()
