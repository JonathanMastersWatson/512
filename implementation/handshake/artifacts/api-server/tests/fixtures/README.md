# Agreement template 0.3 review fixture

`agreement-826204a4.json` contains the unmodified kernel record, exact terms,
and separately preserved consent evidence selected read-only from the filed
handoff named in the operator's golden-record acceptance. It contains publisher
declaration data, not signing keys, capabilities or the signed launch envelope.
Its declaration hash is verified by the kernel in the test.

The two identity-name claims did not exist on this historical launch. Both
explicit fallbacks are reported by the demonstration renderer; no names have
been added to its kernel record. This fixture and its PDF are demonstration
files, **not replacements** for the filed agreements.

`agreement-v0.3.golden.pdf`, `.txt` and `.sha256` are the candidate golden
output. Ordinary tests compare; they never rewrite it. Deliberate regeneration:

    pnpm --filter @workspace/api-server exec tsx tests/agreement-template-golden.ts --write-golden

Regeneration is not a review pass. Version 0.3 remains PENDING REVIEW, with no
reviewer, date or outcome recorded, and cannot be selected for binding.

Template 0.6 (canon home `implementation/handshake/agreement-template/`) has its own
golden from the same `826204a4` fixture, written only by the explicit generator:

    pnpm --filter @workspace/api-server exec tsx tests/agreement-canon-golden.ts --write-golden
