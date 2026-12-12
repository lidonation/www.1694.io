# Action tie requests and the Ties queue (#619)

## Sources and scope

Issue #619, its discussions, dependencies #615 (!948) and #617 (!960), and the merged #618 (!969) and #620 (!964) were read against `release/2.0.0`. The contract is spec 18 §5.5 and spec 17 decision 14. The source design is the optimized **32 Review** Penpot file `a8717060-910c-81f7-8009-0d5b3a60d0ec`, page `11b3c7dd-9128-5de1-8e08-2811f790f6b2`, revision **98**. The manager form and Ties boards' text and structure were inspected through the API. This is not a new design approval or a claim of pixel parity.

Applicable guides: root AGENTS/CLAUDE, frontend README, release stack spec 07, ui-sdk beta.10 docs and existing Modal/Field/queue compositions. The `.claude/docs/project-constitution.md` referenced by CLAUDE is absent; the tracked spec documents above supply the requirements. No backend writer, migration, chain submission or deployment is changed.

## Requirements

| ID  | Contract                                                                                                                                   | Durable checks                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| R1  | Unlisted action opens a private dialog over Linked wallets; action ID or 1694.io action URL, required explanation, optional HTTPS evidence | `EntityWallets`, `EntityTieRequest`, `actionTies` tests    |
| R2  | Validation and not-found/failed/sent states keep writing appropriately; nothing public before approval                                     | `EntityTieRequest.test.tsx`, `ties.cy.ts`                  |
| R3  | Open requests stay on the manager's Linked wallets until decided, private and session-keyed                                                | `EntityPendingTies.test.tsx`, `ties.cy.ts`                 |
| R4  | Ties queue count, loading/list/empty/failure, item routing and access gate                                                                 | `TiesQueue`, `TiesRoute`, `ReviewArea`, `bareRoutes` tests |
| R5  | Action title, ID, kind, submission, metadata authors, current entities, manager words, evidence and chain caveat                           | `TiesQueue.test.tsx`                                       |
| R6  | Tie or reasoned refusal; exact live Record/message preview, retained save failure, stale warning and read-only receipt                     | `TiesQueue.test.tsx`, `actionTies.test.ts`, `ties.cy.ts`   |
| R7  | Public form in six catalogs; reviewer English only; shared tokens/controls, keyboard/focus and responsive layouts                          | catalog guards, axe unit checks, `ties.cy.ts`              |

## Decisions and boundaries

- Reuse the merged #617 routes: `POST /entities/:slug/tie-requests`, its private GET, `GET /entity-review/ties[/:id]`, and `POST /entity-review/ties/:id/decision`. The API authorizes managers and reviewers; the wallet never grants access.
- Normalize pasted IDs with the existing CIP-129 parser. A page URL must be HTTPS, have no credentials/query/fragment/custom port, belong to `1694.io`, `www.1694.io` or `preview.1694.io`, and match the actual action route with an optional supported locale. No URL is fetched.
- Evidence is optional and HTTPS without credentials; explanations/reasons respect the API's 5,000-character limit. User text is rendered as text, never HTML.
- Reviewer lists follow the API's oldest-first bounded list, with no invented extra pages. A vanished item is no longer waiting; 404/409 at save is stale, never a successful second decision.
- Ties counts default to zero only for an older queue-count answer during rollout. Current API answers include Ties; shared account menu and first-queue selection now consume it.
- The refusal board accidentally refers to a dispute and says the action page gains attribution. The implementation follows spec 18 and the server: **no public Record/attribution for refusal**, only the manager's private reason.
- Reviewer previews use the server's `action_tied` / `tie_refused` English templates and the public Record template. They do not promise email delivery; the existing outbox remains responsible.
- Manager translations are machine drafts for #523, not native-language approval. Reviewer UI stays English.
- The #620 “an action untied” alert needs an additional API read. It is not part of this request form/queue and is not expanded here.

## Local verification

Use Node **26.13.1** and pnpm **12.21.0**. Install with the frozen frontend lockfile. Run format, lint, both TypeScript projects and the frontend unit suite.

For production-browser checks (fixture API on loopback only):

```sh
cd frontend
NEXT_PUBLIC_NETWORK_ID=0 NEXT_PUBLIC_NETWORK_MODE=preview \
  NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19460 pnpm build
pnpm test:action-ties-browser
```

The runner starts/stops its own local API, archive and standalone server. It never uses a real wallet or submits a transaction. The spec checks the reviewer at 375/1280 in light/dark and the manager dialog on the real owner route; it checks focus/error recovery, payloads, axe and overflow. Screenshots are generated locally, not committed. Browser evidence does not establish spoken screen-reader output, Safari/Firefox behaviour or full Penpot parity.

Manual release jobs remain human-owned: `app-preview`, `production`, and optional `weblate_screenshots` when the catalog capture release needs it. No job is triggered by this work, and routine release deployment is not billed again. Preview live-session acceptance remains #524.
