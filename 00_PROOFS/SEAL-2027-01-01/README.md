# Seal backup — 512 — 1 January 2027

This folder backs up the final commons seal of 1 January 2027 into the primary repository.

This repository as sealed:
- Commit: c2d928e29199d847aca2af3b97f28c3f47b3e9e6
- Archive zip: 512-c2d928e29199d847aca2af3b97f28c3f47b3e9e6.zip
- Zip size: 10,006,751 bytes
- Zip SHA-256: a2434c7bca248f4b4b89ea333f438a6632a098fdea5a8c6c440df7904475cfdf

The full seal record for all four repositories stands beside this note as SEAL_RECORD.md
(its own SHA-256: f70284c398c52a8a97a5cb44602a8eb607bcc4befafdad43216c9a2b0a680b43).

Plainly: this backup commit lands after the sealed commit named above. It does not change
what was sealed. The sealed tree is the commit named; this folder is the anchor that names it.

The zip itself is not committed here. The record and the hashes are the backup anchor;
the zip is held by the operator, and anyone can rebuild it from the sealed commit and
check it against the hash above.
