# Remembered sign-in contract (#277)

Based on #277 and docs/specs/ui-ux/04-wallet-and-ownership.md sections 4, 6 and decision 3. Base and target: release/2.0.0. Requires #288 (!626, ce6c81e4), now merged into release/2.0.0. The feature was rebased onto the updated target; no prerequisite implementation is duplicated.

## Requirements and slices

- R1: POST /auth/login accepts optional boolean rememberMe. False/omitted retain 24 hours; non-booleans are rejected and unknown durations stripped.
- R2: Only the server selects JWT lifetime: true gives 14 days. Login session metadata reports the signed token's absolute expiry for both browser wallets and CardanoSigner (the current replacement for login files).
- R3: The host-only HttpOnly/Secure/SameSite=Lax cookie expires with the JWT. GET /auth/session reports that expiry, including after 24 hours on a remembered session.
- R4: The existing localized checkbox forwards the chosen boolean through both sign-in paths and AuthenticationService; the client sends no duration. Unchecked is the default and retry/tab changes preserve the explicit choice within the open modal.
- R5: Preserve #288 cookie-only transport, token-free responses, input validation and origin checks. No readable long-lived JWT is introduced.
- R6: Preview acceptance: remembered sign-in survives beyond 24 hours and stops after 14 days. Local clock-controlled JWT/HTTP coverage is not real-wallet Preview acceptance.

Slices: shared request types; backend lifetime/validation/HTTP tests; frontend checkbox/service/UI tests; full verification and review.

## Decisions and boundaries

- #278 owns session-ended UI and interrupted action recovery. #286 owns translations; existing checkbox copy is unchanged.
- No new refresh route, sliding expiry, duration configuration, signature changes or GovTool credential changes.
- Repo-specific ticket target overrides CONTRIBUTING's generic dev target.
- CLAUDE.md references .claude/docs/project-constitution.md, specs and template that are absent in the clean checkout. The tracked wallet design spec and this implementation contract are applicable; no missing guidance invented.
- Local dependency graph refreshed on this isolated checkout. FTS unavailable; structural impact and text call-site inspection used instead.
- No merge, deployment, remote configuration edits or manual CI triggers. Real Preview-wallet acceptance remains a release checklist item.
