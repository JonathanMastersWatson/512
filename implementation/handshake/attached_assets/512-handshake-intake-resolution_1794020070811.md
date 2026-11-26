RESOLUTION — INTAKE ITEM 4 REBUILT ON THE LIBRARY'S
ACTUAL MECHANISM

Your STOP is correct on all three points. The
commission's item 4 assumed a runtime profile
registration the library does not have, and a
profile block its record shape forbids. Do not
bypass either. The design changes; the goal doesn't:

DEFINITIONS BY RELEASE, VALUES BY PUSH.

1. THE PROFILE GETS REGISTERED — HERE, BY RELEASE.
   Additions-only to this service's copy of
   lib/kernel-512/src/profiles.ts:
   - one new field set, VEX_PRIME_FIELDS;
   - one new KERNEL_PROFILE_SCHEMAS entry:
     { id: "vex-prime", version: "1.0",
       additionalFields: VEX_PRIME_FIELDS }.
   No existing definition edited, moved, or
   deleted — the buy-side registration is the
   precedent. profiles.ts sits in NEITHER checksum
   manifest (kernel: invariants, checks, gate,
   serializer; worksheet: question spine,
   CORE_FIELDS, fixed attestations — verify this
   yourself in schema.ts/checks.ts and say so in
   your ack). Both pins must read identical after:
   kernel b80d0c7b…e1427cbb, worksheet
   6219b02c…41f2a171. If either moves: STOP.
   The library copy here becomes a superset of the
   old project's by exactly this one file's
   additions. That is a deliberate registry
   release, recorded as such — not drift.

2. THE REGISTERED SET, vex-prime v1.0 (all tier
   DEEP; labels/wordings live in the app beside the
   registration, listed in your ack):
   I   vex.account_id              text
   I   vex.channel_endpoint        text
   I   vex.channel_object_count    number
   I   vex.object_manifest_hash    text
   II  vex.fetch_access_mode       enum —
       "Registered accounts" / "Named accounts" /
       "Open"
   III vex.channel_closure_behaviour  text
   V   vex.channel_change_feed     text
   VI  vex.platform_escalation     text
   vex.hosted_terms_url is NOT registered in v1.0:
   VEX cannot fulfil it yet, and registering an
   unfulfillable field is a false promise. It joins
   the version that can fulfil it.

3. THE BUNDLE SHRINKS (v2 of the contract).
   Definitions no longer travel. A push is now:
   { "profile_id": "vex-prime",
     "profile_version": "1.0",
     "pushed_at": "<iso>",
     "fields": [{"id": "vex.account_id",
                 "value": "..."}],
     "prefill": {...}, "context": [...] }
   Validation, strengthened: profile_id must be a
   registered profile and version must equal the
   registered version; every field id must exist in
   that profile's registered set ON THE REGISTERED
   PANEL; anything else is refused by name with the
   reason. The definition_hash mechanism from the
   v2 prompt is WITHDRAWN — superseded by item 4.

4. THE RECORD USES ITS OWN NATIVE FIELDS. No
   invented profile block. Binding a pushed
   declaration calls the library with
   profile_id "vex-prime", profile_version "1.0",
   and profile_checksum =
   computeKernelProfileChecksum("vex-prime") —
   the library's own pin over the registered
   definition, recomputed by its validator. That
   is the definition's fingerprint in the record,
   stronger than any transported hash.
   pushed_at is NOT bound (it lives in the pushing
   platform's push log — their receipt). The source
   display name ("VEX PRIME") is the app's
   registered display string for profile_id
   "vex-prime". A valid push sets the draft's
   active profile to vex-prime and the header shows
   it; no push, the draft is 512-generic exactly
   as today.
   Strip evidence, restated: (a) the bound record
   validates under vex-prime; (b) the same answers
   minus the vex fields, bound under 512-generic,
   validate as a plain core record.

5. FIXTURE: the pre-encoded bundle string in the
   v2 prompt is withdrawn with the old bundle
   shape. Build the acceptance fixture as JSON in
   the new shape with the same values (account id
   acc_jonathan_m_watson; endpoint
   https://vex.example/mcp/machine-speed-economics;
   escalation support@vex.example; prefill
   accountable_party "Jonathan Watson" +
   escalation_contact "jonmwatson@gmail.com";
   context "Channel objects: 269").

6. THE TWO MISSING PREREQUISITES:
   - The governing spec IS attached to this
     message. Read it; where it describes the
     transported-definition model, THIS resolution
     supersedes the mechanism while keeping the
     spec's identifiability rules (chip, headings,
     PDF section, no blending) intact.
   - The agreement-PDF commission is separate and
     its GO is the operator's to give. Build
     everything in this commission EXCEPT the
     PDF's platform section; land that section
     only if the PDF feature exists when you get
     there, otherwise name it in your NOT-DONE list
     as blocked-on-PDF. Do not invent a PDF path.

Re-acknowledge against this resolution: the
profiles.ts additions named exactly, the checksum
verification you ran, the app-side label set, the
exact file list, and the acceptance plan updated
to items 3–5 above. Then STOP for my GO.
