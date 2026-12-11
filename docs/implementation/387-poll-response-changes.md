# Poll response changes and withdrawal (#387)

## Contract

This interface extends #386 on `release/2.0.0`. It adds no route, migration,
wallet-held credential or local tally calculation. The private eligibility API
supplies the owned response and separate `canChange` and `canWithdraw` flags.
Each control additionally requires a verified DRep, poll, network and open poll.
A missing capability produces an explicit limitation sentence, not a disabled
promise. Closed polls offer neither control and call the standing response final.

Changing requires a different choice and a fresh review with the old response,
DRep, exact server power, destination and network. PUT carries only
`{ data: { vote_result: boolean } }`. Withdrawal requires confirmation and DELETE
has no body or caller-supplied response identity. Both recheck the session,
capability, reviewed metadata and owned response before writing. The server
remains authoritative and rechecks every request.

Pending dialogs cannot dismiss or submit twice. Definitive refusals, declined
signatures and closed-poll outcomes retain the earlier response and explain its
standing. A timeout is not a refusal: no blind retry or unsupported claim that
the earlier response is unchanged. Read-after-error reconciliation accepts a
withdrawal only from matching, usable eligibility with no active response;
an empty expired-sign-in response is not proof of deletion.

## Refresh and deletion

Mutations invalidate the public tally, proposal list and private eligibility.
Withdrawal also cancels/removes legacy private response queries, removes inactive
eligibility copies and resets public poll queries before their next read. The
card clears its choice, earlier-choice receipt and changed timestamp on success.
There is no response-history storage, local/session storage or synthesized public
withdrawn row. A new response uses the original #386 review and POST.

If a source returns a historical withdrawn response, the optional `withdrawn`
marker excludes it from the detail/list participation badges. The existing public
tally/list preserves only the rows actually returned by the service; it already
labels withdrawn rows and does not compute shares in the browser.

Optional source `createdAt`/`updatedAt` strings are displayed in the reader's
locale. A change rewrites the response in place, so the standing choice and the
"Replaces" row are dated by `updatedAt`, falling back to `createdAt`. The current eligibility producer does not supply these timestamps or
previous-response history. Missing dates explicitly say "Date not published".
A confirmed change records only the current screen's acknowledgement time and
earlier choice; neither survives a reload. No publication date or historical row
is invented. Source timestamp/history acceptance therefore remains blocked.

## Verification and release gates

Durable cases are in `PollResponseChanges.test.tsx`, `PollResponse.test.tsx`,
`ProposalResponse.test.tsx`, the budget `ConnectedProposalCard.test.tsx` and
`cypress/e2e/Proposals/pollResponse.cy.ts`. The ten-dialog axe matrix runs in
both theme attributes. jsdom excludes contrast because it has no layout;
production-browser axe includes it. Run the pinned Node/pnpm toolchain, frontend
format/lint/typecheck/full tests/build, then `pnpm test:poll-response-browser`.
For the dedicated fixture run, build and run with
`NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19683`,
`NEXT_PUBLIC_NETWORK_MODE=preview` and `NEXT_PUBLIC_NETWORK_ID=0`;
the dedicated runner starts that local stub API itself.
The browser sequence changes Yes to No, cancels and confirms withdrawal, then
responds afresh on the real detail route using local stubbed API responses.

No network, hot wallet, login file or deployed GovTool mutation was exercised.
The fixture reports Preview but it is not a Preview service acceptance result.
Intersect confirmation of deployed PUT/DELETE and delete/history semantics is
still absent from #245. No external party was contacted. The current API flags
are consumed, not replaced with client constants; their producer still needs
real-service evidence (#390 / production integration #474) before release.
Translations remain #389. Native Penpot visual-parity acceptance is not claimed.
The MR stays Draft while these service and source-metadata gates are unresolved.
No merge, deployment, remote CI trigger or remote CI watch is part of this run.
