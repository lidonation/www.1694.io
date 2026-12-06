# Group/entity handoffs (#535)

Target: `release/2.0.0`. Sources: work item #535, specs 15 §1/4.1 and 17 §6.1, #527 group-detail API, #531 identity and #504 profile. No `.spec` or `.claude/docs/project-constitution.md` exists in this checkout; current `AGENTS.md`, `CLAUDE.md` and release-2 stack decisions apply.

## Contract and scope

- `entity_groups` is the authoritative pairing. `GroupDetailService.read` already resolves it (rejecting ambiguity), emits `variant: entity-linked` and omits logo/description/site; the entity profile already returns `alsoOn1694.groups`. No new API, pairing inference or seed is needed.
- The paired group identity has only name, kind and an entity link block. Funding roles remain funding context elsewhere, not repeated in this identity.
- The entity profile replaces its non-clickable funding placeholder with existing localized `EntityLinkBlock` instances for **all** curated groups. Its governance actions/identity and optional DRep handoff stay intact. Figures and off-chain proposal lists remain suppressed by the existing group-entity contract.
- Unpaired groups keep full identity. No claim, wallet or identity-verification control is added to groups. Existing financial evidence marks are unchanged.
- The shared group link block uses neutral funding-record wording: recipient-only projects such as Amaru are not described as process administrators. Five non-English wording updates remain drafts pending human language review. No new dependencies or route names; no production/staging operations.

## Verification

- Red first: paired entity profile lacked group link; paired group lacked block. Two regression tests failed while 28 existing tests passed.
- Component coverage: `EntityProfile.test.tsx`, `MboDetail.test.tsx` (including standalone identity, minimal paired identity and funding suppression); multiple group pairings with concurrent DRep handoff.
- `pnpm test:group-entity-links`: production Cypress, reciprocal real Next routes at 375/1280 px; entity biography only on entity profile, no entity funds/proposals, retained governance actions, no horizontal overflow. Test-only combined fixture does not change the production registry. The spec lives under `cypress/dev` because it requires the dedicated server-side fixture; it is not part of the generic archive-backed CI inventory.
- Build with `NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19488 pnpm build` before running that command; client public API URL is compiled into Next.
- Full frontend unit suite, `pnpm typecheck`, `pnpm lint`, `pnpm format` and production build are delivery gates. No backend/queue package changed.
- GitNexus current hosted index cannot resolve these recent symbols (UNKNOWN). Direct import/call-site and contract/test review bounds the change to public entity profile/group identity; no database or authenticated write path changes.
