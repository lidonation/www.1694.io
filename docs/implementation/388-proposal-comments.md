# Proposal comments UI (#388)

Target: `release/2.0.0`. Based on the #475 upload-provenance implementation in !835, initially `b644d7a5`, as requested by Darlington. #475 has since merged in release commit `a8283e1c`; this branch is rebased onto that release. Keep this MR Draft until the acceptance holds below clear. No enablement, deployment or new API route.

## Contract and integration

- `ProposalDetailClient` mounts `ProposalComments` in the inline comments slot. Source IDs come from `proposalSourceId`, not a local record UUID. Closed records never fetch the live comment endpoint.
- Checked GovTool read envelopes use `proposalCommentsSchema`. Roots and descendants are normalized to one reply level; reply-to-reply sends the root ID. Roots/replies sort newest first; five roots show before expansion. DRep registration is read from the existing API hook, not inferred from an arbitrary supplied author ID.
- Comment eligibility comes from the existing private eligibility API, not wallet state. The signed-in username comes from `auth/govtool/status`; network is the eligibility API's network. Publication rechecks both and stops if the disclosed identity/network changed. Requests send only Markdown source and optional parent ID.
- GovTool sign-in reuses #386/#360's proof flow, with its cancellation support. Drafts are kept on the device by account, network and proposal ([#899](../specs/899-response-and-comment-drafts.md)); account/session generation changes cannot publish an old draft. No browser credential storage or logging is added.
- `ComposerImageUpload` remains the only picker/type/size/quota UI. The common transport lives in `uploadComposerImage`; note-response behavior is preserved. The comment adapter calls `POST /actions-proposals/:id/comments/images`. A 401 on that route does not by itself end the 1694 session, since it may be the separate GovTool sign-in.
- Preview receives only receipts uploaded in this box. Published comments receive only their own API receipts through `UserMarkdown`; no shared receipt allow-list, image fetch/proxy or additional sanitizer is introduced. Image insertion replaces the selection and places the caret in the alternative text.
- No counter or browser maxlength truncation. Source above 50,000 UTF-16 code units is refused without a POST and stays in the field; the server remains the security boundary. Pending publication makes source read-only and prevents duplicate submission. A verified publication receipt updates the list before showing confirmation. An uncertain reply retains exact source for #475's same-source idempotent retry.
- New UI copy is in `messages/proposal-comments.en.json`, with the established English fallback hook. Shared hint/refusals remain `noteResponses` keys. Translation work remains #389.

## Acceptance holds, not silently waived

1. The existing read route exposes only its first 25 comments and has no paging input. This UI expands the loaded roots and names partial data; it cannot fetch the missing comments or promise a full reply tree. The API owner must supply complete/paged reads before Ready.
2. No frozen comment-at-close API is available. Closed cycles show a localized unavailable state, no current comment read, no draft and no Reply. Do not label live GovTool data as an immutable snapshot. The API owner must supply a frozen read before this requirement is complete.
3. Spec 09 section 14.2 lists block quotes/code and external-image link labels. Spec 08's common renderer contract disallows quote/code and existing #344 displays disallowed image source literally. This implementation keeps the existing stricter shared renderer; no second renderer or silent common-contract expansion. Product/spec reconciliation and shared-renderer owner follow-up are required.
4. #475's purpose is disabled by default; #343/#390 live RustFS/session/browser/upstream-display acceptance and production fenced-authority holds carry forward. UI fixtures are not real GovTool/RustFS evidence.
5. Penpot pixel parity and human screen-reader/Preview acceptance are not established by the stubbed browser tests. Use the #388 linked boards and #390 for final acceptance.

## Local verification and operations

Node 26.13.1 and pnpm 12.21.0. Commands: `pnpm test --maxWorkers=6`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, and `pnpm test:comments-browser` in frontend. The browser fixture is `*.dev.tsx`, excluded from production by existing config. The Cypress suite stubs API reads/writes; no external publication occurs. Axe/jsdom covers composer semantics; browser checks cover narrow/wide reflow and publication/reply journeys. Exact counts and final head are recorded in the MR/report.

Remote CI not checked or manually triggered. Manual jobs remain `app-preview`, `production`, and optional `weblate_screenshots`; human authorization and prerequisite clearance required. No merge or deployment performed. Roll back by reverting #388 UI commits; do not enable or unwind #475's storage/migrations as part of this UI rollback.
