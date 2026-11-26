---
name: Schema PRIME authority
description: User's source-of-authority and no-fork rule for machine-speed agreement exports.
---

The authoritative Schema PRIME definition comes from the GitHub repository `schema-prime/core`, file `core.v5.json`. Fetch it there and verify its hash against the user-authorized published release pin before use. Never fork or edit the schema inside this project.

**Why:** The user explicitly required the authoritative definition and pin verification, not a locally adapted schema.

**How to apply:** Preserve release bytes unchanged. A checksum mismatch blocks use; do not adopt a project-computed digest to clear the mismatch.
