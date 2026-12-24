# Unverified DRep names

## Problem

Some DReps change the document behind their metadata anchor without submitting an update certificate. Everstake (`drep1yt8p080ajks6zdnxd9z6a6q60p9sm9j5rl7tc63mfna8r6cnp4wr3`) is one: its anchor now redirects to another domain, and the document there no longer matches the registered hash. The gateway reports `HASH_MISMATCH` and returns no document. The directory showed "Name not loaded" and the profile showed "No name provided", while explorers that skip hash checks still show the name.

## Decision

When the gateway reports a hash mismatch, 1694.io fetches the current document itself and shows **only its `givenName`**, flagged "Unverified". Everything else in that document stays hidden: image, bio, objectives, references and payment address. Whoever controls the URL can change the document at any time, so the name is the only thing shown.

## Behaviour

- One shared resolver (`backend/src/drep/unverified-drep-name.ts`) fetches through `MetadataFetcher`, so SSRF protection, redirect limits and size limits all apply. It reads `givenName` (plain or JSON-LD `@value`), removes control and format characters, and caps the name at 80 characters.
- Names are cached per anchor URL for 30 minutes. A failed fetch is cached for 1 minute. Concurrent requests share one fetch, and the cache holds at most 512 entries.
- **Directory** (`GET /dreps`): a row with `HASH_MISMATCH` gets `given_name` set and `metadataStatus: 'unverified'`. If no name can be read, the row stays `unavailable`.
- **Profile** (`GET /dreps/:id`): when the metadata is invalid, the response adds `unverified_name`. `given_name` and every other CIP-119 field stay null.
- **Frontend**: the directory row and the profile heading show the name next to a warning badge (`UnverifiedNameBadge`). On a narrow row the badge and the ADA Handle box wrap below the name together, and the box wraps below a long badge. Beside the badge, an info bubble (the shared `InfoBubble`) opens by tap, click or keyboard. It explains that the DRep changed its metadata after registering it on-chain, that only the name is shown, and that the rest stays hidden until the DRep updates its metadata on-chain. Unverified rows never render a picture. A verified name always takes precedence.

## Test cases

- The resolver returns only `givenName`, removes bidi and control characters, caps length, returns null for missing, blank or non-text names and for unreadable or unfetchable documents, and makes one fetch per URL.
- The directory flags a hash-mismatched row as unverified with no other fields, and keeps it unavailable when no name can be read.
- The profile returns `unverified_name` with every CIP-119 field null.
- The directory row shows the name, the badge and no picture. The profile heading shows the badge, and an authored name wins over an unverified one. The info bubble opens the explanation and has no accessibility violations.
