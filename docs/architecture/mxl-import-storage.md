# MXL import and original-source storage

This slice adds a bounded MXL archive reader and a private local-development source
storage adapter. It is intentionally independent of any commercial score provider.

## Import contract

- Accepts ZIP-based MXL only; ZIP64, multi-disk, encrypted and unsupported compression
  methods are rejected.
- Reads the ZIP central directory and validates entry names, local-header agreement,
  duplicate paths, entry count, compressed/uncompressed sizes, compression ratio,
  decompressed byte count and CRC-32.
- Rejects absolute paths, traversal segments, backslashes, symlink entries and entries
  that overlap the central directory. Archive paths are never extracted to disk.
- Requires exactly one rootfile in `META-INF/container.xml`; DTDs and entity declarations
  are rejected. The rootfile must exist and parse as the supported MusicXML
  `score-partwise` structure.
- Preserves the original uploaded MXL bytes unchanged in source storage. The checksum
  is SHA-256 over the original archive, not the extracted XML.

## Storage

`createLocalSourceStorage(directory)` stores opaque UUID-named files with exclusive
creation and restrictive file permissions. User filenames and ZIP entry paths never
become filesystem paths. The storage directory is an operator-controlled private
directory and must not be exposed through the web server or static-file hosting.

This adapter is for local development and controlled tests. Production object storage,
retention/deletion policy, and download authorization remain deployment decisions.

## Deliberate boundary

This module is the import/storage foundation, not yet the authenticated upload API.
The API must bind the stored key and parsed structure to a `PieceVersion` and
`SourceAsset` inside a compensating transaction, with teacher/organization
authorization and an audit event. That endpoint is a separate follow-up so storage
writes cannot be mistaken for committed database records.
