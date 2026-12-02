# #351 Edit note and owner controls

Started at 2026-12-02T08:29:19Z. Target `release/2.0.0`.

## Sources and precedence

Read ticket #351 and every comment; linked #242/#335/#340/#347/#349/#352–355 and comments. Current root AGENTS/CLAUDE, CONTRIBUTING, README, stack decisions 07, notes spec 08, #349 implementation notes, CI, frontend design tokens and installed UI SDK beta.10 docs apply. `.claude` constitution/spec paths and `.spec` are absent in this clone; ticket + merged notes specification are the implementation spec. No adjacent project-specific guidance in this isolated clone. Ticket's release target overrides generic dev contribution advice. SDK owns widget behaviour over generic native-dialog guidance. Graph is behind recently merged components; impact calls unresolved/UNKNOWN, supplemented by source references.

Penpot get-page inspection of board eec6325b-15df-504a-8259-9492753a6af5 (page e56525ae-f41f-5d22-a4da-5367b508198b) reads the actual title/status/fields/side-card/button copy. Reuse shared token-driven Write a note shell. Phone title is type-title-xl (28/36), overriding older drawings. Rendered design parity must be separately recorded.

## Requirements and slices

- R1 Owner-only server read before rendering any fields; non-owner unavailable, session changes clear fields.
- R2 Stored fields, publication/edit dates and sharing status; shared editor fields/preview/uploads/tags, Save changes / Save for only me, Cancel to note; no second notification on edit.
- R3 Delegators → everyone warning with real recursive response count and explicit SDK confirmation; safe initial focus, focus containment, Escape restores delegators, dismissal blocked in flight, single write.
- R4 Narrowing explains copies cannot be recalled, without confirmation.
- R5 Versioned editable-only update; saving/status, failure retains text, conflicts/deletion never overwrite and offer current version.
- R6 First publication (publishedAt null → shared) uses Note published; otherwise Changes saved; edited date remains visible.
- R7 Owner-only audience link to sharing, Manage/Edit mobile and desktop, existing merged rationale chooser with private/permanent explanation; private interactions explanation.
- R8 Message files English only, SDK interactions and design tokens, one h1 at 28px on phone; unit/agent/browser coverage.

Contract: GET notes/:id/single?ownerOnly=true is the authority, never a public read followed by a client check. Version and immutable metadata are validated at read. POST notes/:id/update contains notePayload editable fields + loaded version only. Backend owns publication/Timeline/notification atomicity (#340); no duplicate frontend notification mutation. Drafts version-scoped to prevent applying old work over a newer server version. #352 owns Delete; no dead placeholder. #335 is present, reuse its chooser.

Slices: contract; shared editor/edit authorization and transition states; owner cards/success receipts; regression verification and full-diff review. No merge/deploy/remote CI monitoring.
