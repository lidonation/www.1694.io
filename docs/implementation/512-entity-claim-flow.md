# Entity claim flow (#512)

Target: release/2.0.0. Specification: docs/specs/ui-ux/17-entities.md §7.

## Locked contract and slices

- R1: private, noindex claim route, canonical redirects and signed-out sign-in continuation.
- R2: two-step account-scoped draft; server-issued code, name, role, organisation email, HTTPS evidence, note and authorisation; field errors and summary focus.
- R3: review every input and session address; preserve draft/review after failure; clear after success. No representation inferred from signing in.
- R4: private receipt/current claim, human review with no promised time; no public claimant data.
- R5: fragment-only single-use confirmation, expired/unavailable recovery, claimant-only resend; already-confirmed only established through an authenticated private read.
- R6: claim entry points default off pending #510 and Preview verification; translations/native review remains #523.
- R7: keyboard/mobile/rendered validation and full local frontend checks.

Slices: shared validators and transport; claim flow and route; confirmation and release gate; verification and review.

Use existing #508 endpoints without changing their semantics. Mutation responses are validated and are never treated as approval. Confirmation token is never saved in a draft. The server decides permissions, email-domain match and rate limits. Browser checks are usability only.

## Decisions and limitations

No mail is sent and no production/Preview switch is activated. UI may be exercised only with local fixtures. Penpot source (file 567e025f-9099-812e-8008-f346ae1e37b3) could not be reached after two bounded attempts; rendered comparison against it remains unverified. GitNexus did not resolve the new entity symbols; text-search and direct caller inspection supplement its unknown result.
