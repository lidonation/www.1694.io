# Governance action page states (#421)

Source: [#421](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/421), [spec 14 section 5.9](../specs/ui-ux/14-governance-actions.md#59-page-states). Base and target: `release/2.0.0`.

## Requirements

| ID  | Contract                                                                                                                      | Verification                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| R1  | Loading sentence, skeleton title/cards, shared list placeholders                                                              | `ActionPageNavigation.test.tsx`, `GovernanceActionPageStates.test.tsx`, production action cases |
| R2  | Non-404 failures have the unavailable H1, sentence and document retry                                                         | Component, proxy, AppShell SSR and `GovernanceActions/action.cy.ts`                             |
| R3  | Unknown ID has a distinct H1, sentence, escaped typed ID, list link and server 404                                            | Component, proxy and pre-hydration production GET checks                                        |
| R4  | API-flagged stale state retains last-read cards, epoch/date and warning until explicit fresh success; Check again in the head | `GovernanceActionPageRead.test.tsx`, full-page production refresh cases                         |
| R5  | Successful full-ID copy announces Governance action ID copied beside the button                                               | Shared ActionId tests and full-page keyboard/axe cases                                          |
| R6  | Preview source badge/label and network-correct handoffs; noindex independent                                                  | Full-page network/axe cases, production Preview build, chart indexing guard                     |

## Integration and decisions

Prerequisite [!812](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/812) (#419) merged while this work was in progress. This branch was rebased onto release `5722b112`, rather than merging or modifying the prerequisite branch. The full action head/cards now consume the new states. A subsequent merge of release `41865105` preserves the full #420 identity, funding and anchor cards; these are retained as part of the same cached record. The later #422 Who voted card is preserved, including its non-blocking server stream and last-read content during failed refreshes.

- English feature strings use the existing `useFeatureTranslations` adapter (through `useActionPageStatesCopy`) and a dedicated message file. Translation remains #425, as the current frontend guide requires. Translated locales keep their catalogued `governanceActionRoutes` heading and list link on the error page and the proxy fallback; only the English-only sentence and retry are marked `lang="en"`. Superseded by #425: every locale catalog carries `governanceActionStates`, which now supplies the error heading, page title and list link, and no `lang="en"` markers remain.
- `skipProxyUrlNormalize` preserves Flight headers that Next otherwise strips before the proxy. This keeps real refreshes on the RSC path instead of returning an HTML 503 and discarding client state. The production regression checks the response MIME/status and the retained cards.
- Error documents retain the existing loopback status rendering with anonymous reads, `no-store`, server 404/503, noindex and 503 Retry-After. The minimal fallback escapes all reader text and has a normal document-retry link. Typed ID means the decoded segment at the requested URL; existing permanent canonical-alias redirects are unchanged.
- The API stale flag is authoritative, never a timestamp-derived age. Only explicit `stale: false` clears a warning. A failed read keeps the last record, fresh or stale, and shows it as stale with Check again; unknown freshness keeps an outstanding warning. A definitive 404 or a new ID discards it. State follows the existing list's guarded prop-update pattern, avoiding an effect-driven error flash.
- `ActionPageFreshness` sits in the detail head. GovTool voting uses the same explicit network as the source badge, including the fallback handoff. No wallet is needed.
- Loading uses Next Link's native pending status through `ActionPageNavigation`. The old page remains mounted, hidden and inert during a primary action handoff; skeletons appear in its place. Completion or failure clears pending. No streaming loading boundary hides resolved public content or turns a definitive missing action into HTTP 200. Initial document reads wait for the real server result.
- Preview checks cover every network-specific handoff and require the GovTool voting URL to use the Preview host. Published anchor and source URLs remain as published, rather than inventing Preview versions of third-party resources.
- UI SDK-backed StatePanel, Button, IconButton, Badge and shared LoadingPlaceholder/Skeleton are reused. Only design tokens style new UI.

## Public HTML regression

The first production acceptance run found that the locale loading boundary and decorative Background Suspense hid the real error H1 behind a generic loading heading. The prerequisite's shell isolation foundation now supplies public main content independently of header/decoration suspension. This branch places the status route under the same `(public-actions)` locale layout without inheriting the sibling loading boundary. `AppShellPublicHtml.test.tsx` verifies main/footer content survives a suspended header. Group-aware route inventories retain the same public routes. The existing breadcrumb assertion remains scoped to the action frame, not list pagination.

## Verification

Use Node 26.13.1 and pnpm 12.21.0 with a frozen install. Six workers were tried first; the final run uses two to avoid observed five-second test-budget timeouts under shared-computer contention. No timeout or assertion is weakened. After moving a route, clear only this checkout's generated `.next` types before regenerating them.

```sh
pnpm test --maxWorkers=2
pnpm format && pnpm lint
pnpm exec next typegen && pnpm typecheck
NEXT_PUBLIC_NETWORK_ID=0 NEXT_PUBLIC_NETWORK_MODE=preview \
NEXT_PUBLIC_IPFS_GATEWAY=https://ipfs.io pnpm build
GOVERNANCE_ACTION_FIXTURE_PORT=19640 \
GOVERNANCE_ACTION_STATE_PORT=19642 \
GOVERNANCE_ACTION_BROWSER_PORT=19641 \
CYPRESS_BROWSER=/path/to/chrome \
pnpm test:governance-action-routes
```

The documented IPFS gateway is a build-time fixture requirement for the #420 unreachable-anchor case; without a gateway the safe URL helper intentionally omits an unopenable IPFS link. Cypress network assertions import the pure external config, not the application URL helper with its Next-only alias dependency.

The production runner owns and closes its loopback fixtures and Next listener. It never uses a live indexer or submits a transaction. The wrapper's control endpoint only exists in the local test fixture. It changes read delay/status/freshness, so retry transitions exercise real server requests and RSC updates, not client-only mocks. `GOVERNANCE_ACTION_BROWSER_SPECS` optionally selects a comma-separated broader shell matrix. The default retains the governance routes, action and proposal route specs.

## Limits and sources

- Current AGENTS.md, CLAUDE.md, CONTRIBUTING.md, frontend README, stack decisions and spec 14 were consulted. The referenced historical `.claude/docs` constitution/spec directory is absent; no supplied or bounded project `.spec` directory was found.
- Penpot's authenticated API timed out. Exact Penpot parity is not claimed; current spec 14, tokens and shared components supplied the baseline.
- Shared GitNexus lacks these new symbols and cannot inspect this isolated clone. Direct caller searches and full diff review substitute; there is no graph-based safety claim.
- No remote pipeline is manually triggered, retried or watched. No merge or deployment is performed. Preview's separate gateway indexing protection is unchanged and its chart guard is tested.
