# Proposal route migration (#374)

Started 2026-12-02T15:42:34Z. Base and target: `release/2.0.0`.

## Locked requirements

- R1: Move the current budget list and detail to `/cardano-governance-proposals`
  and `/cardano-governance-proposals/[id]`, without redesigning their content,
  API requests, polling, error states, or interactions.
- R2: Exact old list/detail paths redirect on the server with permanent status,
  preserving every query value, duplicate parameter and supported locale in one
  hop. Unknown descendants do not redirect to home.
- R3: Internal proposal hrefs, copied URLs, route inventories and tests use the
  new path. Header/mobile/footer navigation is not rebuilt here.
- R4: `/cardano-governance-actions`, `/cardano-mbos-groups` and
  `/cardano-funded-entities` reuse ComingLater: one h1, no lower heading,
  localized subject/design-in-progress sentence, shared badge/breadcrumb/home
  action, metadata title and noindex. No action-detail placeholder is added.
- R5: Localized canonical destinations answer directly with a canonical on
  the new path. List canonicals retain meaningful list state, exclude tracking,
  and noindex filtered variants. Placeholders stay noindex.

## Decisions and boundaries

The five-minute question window used these defaults: keep the existing bare
language chooser; move the current implementation rather than the older ticket
snapshot. The current list has no layout file. Server metadata wrappers may
surround otherwise unchanged client content. Bare old paths redirect once to
bare new paths, which keep the site's HTTP-200 noindex language chooser and
English fallback. Browser language selection is not an extra HTTP redirect.
Six locale-prefixed destinations are the canonical content URLs.

Source context: #374 body and all comments, #245/#260 and linked phase tickets,
root README/CONTRIBUTING/AGENTS/CLAUDE, spec 09 sections 3/5/8.3/15 and locked
stack decisions, reader-routes, public metadata, bare-route policy and relevant
CI/browser/localization contracts. `.claude/docs/project-constitution.md`,
`.claude/docs/specs` and `.spec` are absent in this fresh target checkout;
`docs/specs` is the current tracked specification source. No adjacent task-local
instructions exist in this isolated clone. No backend/schema/seed changes.
Existing shared shell and ComingLater tokens/components are reused, not redrawn.
The historical placeholder boards are not a claim that the later features are
still undesigned. Native-speaker approval is not claimed for new draft copy.

GitNexus impact was attempted for ProposalCard, ProposalDetailPage,
comingLaterMetadata, getComingLaterProps and publicRouteMetadata. The graph
finds no callers for the legacy components and does not index the newer helpers;
risk is unknown, not low. Direct source-reference review supplements it.

## Slices

1. Contract (this document).
2. Server migration, canonical wrappers and link/test updates (R1–R3, R5).
3. Three shared placeholders and six-language drafts (R4).
4. Full local verification and adversarial full-diff review.

## Verification

Pending. No remote CI, deployment, merge or native accessibility acceptance
is claimed. No remote manual job will be triggered by this task.
