# Release 2.0 gateway consumer audit

Baseline: app `0c0ae8ed`; [infrastructure OpenAPI 3.1](https://gitlab.2lovelaces.io/2lovelaces/infrastructure/-/blob/0d262de3/wiki/reference/openapi/dbsync-gateway.yaml) at `0d262de3`, rechecked after the final-nine merge (`54776125`) and its review fixes. Of the 55 operations, 34 have API or worker adapters here and 21 have no direct consumer (rows 18 and 20 lost theirs when #628 removed `GET /misc/proposal/:hash/metadata`; row 40 when #636 moved DRep analytics concentration onto the row 39 summary; row 41 when #635 took SPO default votes from the tally; rows 30 and 31 gained the activity feed in #631). The 55 operations are gateway reads, not 55 frontend pages. This audit concerns the app as a **consumer**; it does not change public app URLs or expose gateway credentials to browsers.

## Wire boundary

- For the covered v0 operations, the API and worker read `data` **before** validating list/item shape or amounts. A permitted provider answer has unknown freshness/history and null tip; it is not a native ledger assertion. The non-contract Blockfrost proxy paths (blocks, addresses, accounts, scripts, transactions/CBOR and submission) retain their original bodies.
- For native reads, validate the configured network, db-sync source, verified history and current freshness. A null block height is valid; a missing indexed slot or epoch is not. Failure, wrong-network data and malformed successes are unavailable, not an empty page. Gateway cursor tokens are opaque; list readers must not parse them as positions.
- Voting-power history and summary now read arrays; turnout reads an object. The app keeps its existing exact lovelace strings, units and public response shape. Vote-record rows/totals and anchor evidence now live inside `data`; vote freshness comes from the envelope. Action identities support the full two-byte index.
- In the final batch, the release consumes directory pages/figures and per-DRep note keys. A definitive ledger miss permits a first note key; an incomplete reader does not. Pool metadata reads, the generic note-key feed and survey gateway reads have no direct release consumer; app survey routes use the app's indexed model. No new gateway routes were exposed.
- **Rollout:** a merged implementation is not an activated network. Deploy the conforming gateway first. For signed live walks the reader needs its live-cursor contract enabled and its network-specific key; search has its own history/index/key prerequisites. Legacy, unattributed native pages must not be represented as verified. Confirm directory browse, search, vote pagination/rollback, DRep power/turnout, and an epoch/worker label read on each activated network. At `0d262de3`, inventory requests `liveCursorContract` on Preview only; `searchHistoryComplete` is off on both networks. The infrastructure runbook records all three Preview search indexes installed, not a completed search attestation. Inventory is not evidence of deployment. No infrastructure switch is changed here.

## Gateway operations

“—” means no direct HTTP reader found in this release's API or worker, **not** that the corresponding feature is absent. A named adapter can also exist without a reachable HTTP handler (queue, background or currently unused). Pagination is the upstream guarantee; app page numbers are not cursor tokens.

| # | Gateway GET | Pagination | Release consumer / adapter |
|---:|---|---|---|
| 1 | `/api/v0/pools/{pool}/metadata` | none | — |
| 2 | `/api/v2/governance/pools/metadata` | none | — |
| 3 | `/api/v0/governance/proposals/{tx_hash}/{cert_index}` | none | API `getProposal` |
| 4 | `/api/v0/governance/voting-power/{role}/{credential}` | none | Analytics DRep power history |
| 5 | `/api/v0/governance/voting-power/drep-summary` | none | Analytics network power history |
| 6 | `/api/v0/governance/proposals/{tx_hash}/{cert_index}/drep-turnout` | none | Analytics treasury turnout |
| 7 | `/api/v2/governance/drep-voting-record/{id}` | offset | DRep vote list, locator, participation and rationale rate; Timeline vote figures |
| 8 | `/api/v2/governance/drep-vote-anchor` | none | DRep rationale anchor authorization |
| 9 | `/api/v0/metadata/txs/labels/{label}` | upstream | Worker wallet-link proof label scan |
| 10 | `/api/v0/metadata/txs/labels/{label}/cbor` | upstream | — |
| 11 | `/api/v0/txs/{hash}/required_signers` | none | — |
| 12 | `/api/v0/governance/dreps` | upstream | API and worker DRep list; API directory compatibility reader |
| 13 | `/api/v0/governance/dreps/{drep_id}` | none | API and worker DRep detail; API direct profile reader |
| 14 | `/api/v0/governance/dreps/{drep_id}/metadata` | none | API DRep metadata and profile reader |
| 15 | `/api/v0/governance/dreps/{drep_id}/delegators` | upstream | API and worker `getDRepDelegators` |
| 16 | `/api/v0/governance/dreps/{drep_id}/updates` | upstream | — |
| 17 | `/api/v0/governance/dreps/{drep_id}/votes` | upstream | API `getDRepVotes` |
| 18 | `/api/v0/governance/proposals` | upstream | — |
| 19 | `/api/v0/governance/proposals/{tx_hash}/{cert_index}/votes` | upstream | API and worker `getProposalVotes` |
| 20 | `/api/v0/governance/proposals/{tx_hash}/{cert_index}/metadata` | none | — |
| 21 | `/api/v0/governance/proposals/{tx_hash}/{cert_index}/parameters` | none | — |
| 22 | `/api/v0/governance/proposals/{tx_hash}/{cert_index}/withdrawals` | upstream | API and worker `getProposalWithdrawals` |
| 23 | `/api/v0/epochs/latest` | none | API and worker latest epoch |
| 24 | `/api/v0/epochs/latest/parameters` | none | API and worker current protocol parameters |
| 25 | `/api/v0/epochs/{number}` | none | API `getEpoch` |
| 26 | `/api/v0/epochs/{number}/parameters` | none | API historical protocol parameters |
| 27 | `/api/v2/governance/tip` | none | Profile metrics, epoch dates, committee and action reads |
| 28 | `/api/v2/governance/search` | pinned | Directory and governance action search |
| 29 | `/api/v2/governance/delegation-stake` | none | — |
| 30 | `/api/v2/governance/activity/events` | live | Activity feed votes (Home, Pulse) |
| 31 | `/api/v2/governance/activity/epochs/{epoch}` | none | Activity epoch vote counts and Pulse vote figures |
| 32 | `/api/v2/governance/drep-directory` | pinned | DRep directory numbered pages |
| 33 | `/api/v2/governance/drep-directory/figures` | none | Directory capture figures and metrics |
| 34 | `/api/v2/governance/proposals` | live | Governance action catalogue |
| 35 | `/api/v2/governance/proposals/{tx_hash}/{cert_index}/tally` | none | Governance action vote tallies, including SPO default votes |
| 36 | `/api/v2/governance/votes` | live | Action votes, voter histories and notifications |
| 37 | `/api/v2/governance/anchors/{hash}` | none | Action rationale anchor reads |
| 38 | `/api/v2/governance/committee` | none | Governance committee context |
| 39 | `/api/v2/governance/drep-distribution/{epoch}` | none | DRep analytics distribution summary and concentration |
| 40 | `/api/v2/governance/drep-distribution/{epoch}/dreps` | live | — (funding-group seed script only) |
| 41 | `/api/v2/governance/spo-distribution/{epoch}` | live | — |
| 42 | `/api/v2/governance/treasury` | none | Analytics treasury snapshots |
| 43 | `/api/v2/governance/treasury/withdrawals` | live | — |
| 44 | `/api/v2/governance/note-keys` | live | — |
| 45 | `/api/v2/governance/dreps/{drep_id}/note-keys` | none | Voting Center note-key publication |
| 46 | `/api/v2/governance/dreps/{drep_id}/history` | none | — |
| 47 | `/api/v2/governance/dreps/{drep_id}/timeline` | live | DRep Timeline chain events |
| 48 | `/api/v2/governance/dreps/{drep_id}/delegators` | live | — |
| 49 | `/api/v2/governance/stake/{stake_address}/history` | none | — |
| 50 | `/api/v2/governance/stake/{stake_address}/delegations` | live | Voter delegation certificates |
| 51 | `/api/v2/governance/surveys` | live | — |
| 52 | `/api/v2/governance/surveys/cancellations` | live | — |
| 53 | `/api/v2/governance/surveys/malformed` | live | — |
| 54 | `/api/v2/governance/surveys/{tx_hash}/{index}` | none | — |
| 55 | `/api/v2/governance/surveys/{tx_hash}/{index}/responses` | live | — |

After this baseline, DRep matching moved off row 36 to `/api/v2/governance/votes/latest` (infrastructure [!551](https://gitlab.2lovelaces.io/2lovelaces/infrastructure/-/merge_requests/551)): one complete page of counted DRep votes for up to 25 actions, read by `DrepMatchService` (#638).

The public action votes list moved off row 36 to `/api/v2/governance/proposals/{tx_hash}/{cert_index}/voters` (infrastructure [!554](https://gitlab.2lovelaces.io/2lovelaces/infrastructure/-/merge_requests/554), offset pagination, `history: unverified`): one numbered page per request for DReps and pools, a one-row read per tab count and one committee page (#632). Row 36 still serves the committee vote walk behind tallies and committee analytics (the voters route has no `counted` flag) and the newest-first DRep walk in Voting Center Your record. The route needs `proposalVoters`, which inventory enables on Preview only.

## Inbound app API routes

Static inventory of 205 decorated Nest HTTP handlers (205 at the baseline; #628 removed one and #642 added `drep-batch/build-ballot`) in `backend/src`. Numbers refer to the table above. The trace follows TypeScript-resolved method/function references, including conditional and cached reads. It records **possible** reads, not a network trace or a promise that every branch dispatches. “—” means no contract read identified on that handler's statically resolved path; independent worker jobs, guards, runtime injection and proxy-only requests are not inferred from a URL. The frontend calls the app API; Next health, CIP history, robots, sitemap and development capture handlers are not direct Cardano gateway clients. The separate worker’s `GET /` greeting also makes no gateway request; its background reads are listed in the operation table.

| App method and route | Possible gateway reads | Handler under `backend/src/` |
|---|---|---|
| GET `/actions-proposals` | 3, 22, 27, 34, 37 | `actions-proposals/actions-proposals.controller.ts#findAll` |
| GET `/actions-proposals/:id` | 3, 22, 27, 34, 37 | `actions-proposals/actions-proposals.controller.ts#findOne` |
| GET `/actions-proposals/:id/comments` | — | `actions-proposals/actions-proposals.controller.ts#findComments` |
| POST `/actions-proposals/:id/comments` | — | `actions-proposals/actions-proposals.controller.ts#createComment` |
| POST `/actions-proposals/:id/comments/images` | — | `actions-proposals/actions-proposals.controller.ts#uploadCommentImage` |
| GET `/actions-proposals/:id/eligibility` | 13 | `actions-proposals/actions-proposals.controller.ts#eligibility` |
| GET `/actions-proposals/:id/poll/tally` | — | `actions-proposals/actions-proposals.controller.ts#tally` |
| DELETE `/actions-proposals/:id/poll/votes` | 13 | `actions-proposals/actions-proposals.controller.ts#withdrawVote` |
| POST `/actions-proposals/:id/poll/votes` | 13 | `actions-proposals/actions-proposals.controller.ts#createVote` |
| PUT `/actions-proposals/:id/poll/votes` | 13 | `actions-proposals/actions-proposals.controller.ts#changeVote` |
| GET `/actions-proposals/:id/polls` | — | `actions-proposals/actions-proposals.controller.ts#findPoll` |
| GET `/actions-proposals/download` | — | `actions-proposals/actions-proposals.controller.ts#download` |
| GET `/actions-proposals/freshness` | — | `actions-proposals/actions-proposals.controller.ts#getFreshness` |
| GET `/actions-proposals/records/:id` | 3, 22, 27, 34, 37 | `actions-proposals/actions-proposals.controller.ts#findSourceRecord` |
| GET `/analytics/delegation` | 27, 39, 40 | `analytics/analytics.controller.ts#delegation` |
| GET `/analytics/dreps` | 27, 39, 40 | `analytics/analytics.controller.ts#dreps` |
| GET `/analytics/dreps/:credential/voting-power` | 4 | `analytics/drep-voting-power-history.controller.ts#votingPower` |
| GET `/analytics/dreps/treasury-turnout` | 6 | `analytics/drep-voting-power-history.controller.ts#treasuryTurnout` |
| GET `/analytics/dreps/voting-power-history` | 5 | `analytics/drep-voting-power-history.controller.ts#networkVotingPower` |
| GET `/analytics/governance-actions` | 3, 27, 34, 42 | `analytics/analytics.controller.ts#governanceActions` |
| GET `/analytics/treasury` | 3, 22, 27, 34, 42 | `analytics/analytics.controller.ts#treasury` |
| GET `/analytics/voting-bodies` | 3, 24, 26, 27, 34, 35, 36, 38, 41 | `analytics/analytics.controller.ts#votingBodies` |
| GET `/attachments/:attachmentName` | — | `attachment/attachment.controller.ts#getAttachment` |
| POST `/attachments/add` | — | `attachment/attachment.controller.ts#addAttachment` |
| GET `/attachments/files/:attachmentName` | — | `attachment/attachment.controller.ts#getFile` |
| GET `/attachments/ipfs/:ipfsHash` | — | `attachment/attachment.controller.ts#getAttachmentByIpfsHash` |
| POST `/attachments/ipfs/add` | — | `attachment/attachment.controller.ts#uploadAttachmentToIpfs` |
| POST `/attachments/responses/:noteId` | — | `attachment/attachment.controller.ts#addResponseImage` |
| POST `/auth/browser-wallet/challenge` | — | `auth/auth.controller.ts#browserWalletChallenge` |
| POST `/auth/cardano-signer/challenge` | — | `auth/auth.controller.ts#cardanoSignerChallenge` |
| POST `/auth/governance/challenge` | — | `auth/governance-session.controller.ts#challenge` |
| POST `/auth/governance/login` | 13 | `auth/governance-session.controller.ts#login` |
| DELETE `/auth/governance/session` | — | `auth/governance-session.controller.ts#logout` |
| GET `/auth/governance/session` | 13 | `auth/governance-session.controller.ts#session` |
| DELETE `/auth/govtool` | — | `auth/govtool.controller.ts#discard` |
| POST `/auth/govtool/challenge` | — | `auth/govtool.controller.ts#challenge` |
| POST `/auth/govtool/consent` | — | `auth/govtool.controller.ts#consent` |
| POST `/auth/govtool/login` | — | `auth/govtool.controller.ts#login` |
| POST `/auth/govtool/refresh` | — | `auth/govtool.controller.ts#refresh` |
| GET `/auth/govtool/status` | — | `auth/govtool.controller.ts#status` |
| PUT `/auth/govtool/username` | — | `auth/govtool.controller.ts#username` |
| POST `/auth/login` | — | `auth/auth.controller.ts#login` |
| POST `/auth/login/link-sigs-to-drep` | — | `auth/auth.controller.ts#linkSignaturesToDRep` |
| POST `/auth/login/verify-sigs` | — | `auth/auth.controller.ts#verifySignatureFromLoginFile` |
| POST `/auth/logout` | — | `auth/auth.controller.ts#logout` |
| POST `/auth/oauth/add` | — | `auth/auth.controller.ts#addOAuthProvider` |
| DELETE `/auth/oauth/delete` | — | `auth/auth.controller.ts#deleteOAuthProvider` |
| GET `/auth/oauth/provider` | — | `auth/auth.controller.ts#getOAuthProvider` |
| GET `/auth/oauth/provider/check` | — | `auth/auth.controller.ts#getOAuthProviderCheck` |
| GET `/auth/oauth/providers` | — | `auth/auth.controller.ts#getOAuthProviders` |
| POST `/auth/oauth/refresh` | — | `auth/auth.controller.ts#initiateRefreshOAuth` |
| POST `/auth/oauth/update` | — | `auth/auth.controller.ts#updateOAuthProvider` |
| GET `/auth/session` | — | `auth/auth.controller.ts#session` |
| POST `/auth/signatures/verify` | — | `auth/auth.controller.ts#verifySignature` |
| POST `/auth/witnesses/verify` | — | `auth/auth.controller.ts#verifyWitness` |
| GET `/cip1694/history` | — | `cip-history/history.controller.ts#getPage` |
| GET `/comments/:parentId/:parentEntity` | — | `comments/comments.controller.ts#getComments` |
| POST `/comments/:parentId/:parentEntity/add` | — | `comments/comments.controller.ts#insertComment` |
| POST `/comments/:parentId/:parentEntity/remove` | — | `comments/comments.controller.ts#removeComment` |
| GET `/constitution` | 3, 34 | `constitution/constitution.controller.ts#read` |
| GET `/constitution/compare` | 3, 34 | `constitution/constitution.controller.ts#compare` |
| GET `/constitution/versions/:id` | 3, 34 | `constitution/constitution.controller.ts#readVersion` |
| POST `/donor-names` | — | `donor-names/donor-names.controller.ts#name` |
| DELETE `/donor-names/:reference` | — | `donor-names/donor-names.controller.ts#remove` |
| POST `/donor-names/challenge` | — | `donor-names/donor-names.controller.ts#challenge` |
| GET `/donor-names/mine` | — | `donor-names/donor-names.controller.ts#mine` |
| GET `/donor-names/names` | — | `donor-names/donor-names.controller.ts#names` |
| GET `/dreps` | 12, 13, 14, 27, 28, 32, 33, 36 | `drep/drep.controller.ts#getAll` |
| GET `/dreps/:id/drep` | — | `drep/drep.controller.ts#getSingle` |
| POST `/dreps/:id/update` | — | `drep/drep.controller.ts#updateDetails` |
| GET `/dreps/:stakeKey/profile-data` | — | `drep/drep.controller.ts#getVoterProfileData` |
| GET `/dreps/:voterId/activity` | 3, 27, 34, 35, 37, 47 | `drep/drep.controller.ts#getDrepActivity` |
| GET `/dreps/:voterId/activity/figures` | 7, 27 | `drep/drep.controller.ts#getDrepActivityFigures` |
| GET `/dreps/:voterId/claimed-profiles` | — | `drep/drep.controller.ts#getClaimedProfiles` |
| GET `/dreps/:voterId/delegators` | 27 | `drep/drep.controller.ts#getDrepDelegators` |
| GET `/dreps/:voterId/gov-actions-votes` | 7 | `drep/drep.controller.ts#getDRepGovActionsVotes` |
| GET `/dreps/:voterId/gov-actions-votes/locate` | 7 | `drep/drep.controller.ts#locateDRepGovAction` |
| GET `/dreps/:voterId/governance-participation` | 7 | `drep/drep.controller.ts#getGovernanceParticipation` |
| GET `/dreps/:voterId/is-registered` | — | `drep/drep.controller.ts#isRegistered` |
| GET `/dreps/:voterId/metadata` | 13, 14 | `drep/drep.controller.ts#getMetadata` |
| GET `/dreps/:voterId/rationale-rate` | 7 | `drep/drep.controller.ts#getRationaleRate` |
| GET `/dreps/:voterId/stats` | — | `drep/drep.controller.ts#getStats` |
| GET `/dreps/:voterId/voter` | 13, 14, 27 | `drep/drep.controller.ts#getSingleViaVoterId` |
| GET `/dreps/media` | — | `drep/drep.controller.ts#getMedia` |
| POST `/dreps/claim-challenge` | — | `drep/drep.controller.ts#challenge` |
| GET `/dreps/epochs/latest/parameters` | 24, 26 | `drep/drep.controller.ts#getEpochParams` |
| GET `/dreps/metadata/limits` | — | `drep/drep.controller.ts#getProfileLimits` |
| POST `/dreps/metadata/save` | — | `drep/drep.controller.ts#saveMetadata` |
| POST `/dreps/metadata/validate` | — | `drep/drep.controller.ts#validateMetadata` |
| POST `/dreps/new` | — | `drep/drep.controller.ts#create` |
| GET `/dreps/verify-ownership` | — | `drep/drep.controller.ts#verifyDrepOwnership` |
| GET `/dreps/vote-rationale` | 8 | `drep/drep.controller.ts#getVoteRationale` |
| GET `/entities` | 3, 22, 27, 34, 37 | `entity-registry/entities.controller.ts#list` |
| GET `/entities/:slug` | 3, 22, 27, 34, 37 | `entity-registry/entity-profile.controller.ts#read` |
| POST `/entities/:slug/claims` | — | `entity-claims/entity-claims.controller.ts#submit` |
| POST `/entities/:slug/claims/code` | — | `entity-claims/entity-claims.controller.ts#code` |
| GET `/entities/:slug/details` | — | `entity-details/entity-details.controller.ts#own` |
| PATCH `/entities/:slug/details` | — | `entity-details/entity-details.controller.ts#save` |
| POST `/entities/:slug/disputes` | — | `entity-disputes/entity-disputes.controller.ts#submit` |
| GET `/entities/:slug/governance-actions` | 3, 27, 34, 37 | `entity-registry/entity-profile.controller.ts#actions` |
| POST `/entities/:slug/managers/me/leave` | — | `entity-claims/entity-managers.controller.ts#leave` |
| GET `/entities/:slug/me` | — | `entity-claims/entity-claims.controller.ts#me` |
| GET `/entities/:slug/proposals` | — | `entity-registry/entity-profile.controller.ts#proposals` |
| GET `/entities/:slug/record` | — | `entity-registry/entity-profile.controller.ts#record` |
| GET `/entities/:slug/tie-requests` | 3, 34, 37 | `entity-review/action-ties.controller.ts#list` |
| POST `/entities/:slug/tie-requests` | 3, 34, 37 | `entity-review/action-ties.controller.ts#submit` |
| GET `/entities/:slug/wallet-links` | 3, 34, 37 | `entity-wallet-links/entity-wallet-links.controller.ts#list` |
| POST `/entities/:slug/wallet-links` | 3, 34, 37 | `entity-wallet-links/entity-wallet-links.controller.ts#prove` |
| POST `/entities/:slug/wallet-links/:id/withdraw` | 3, 34, 37 | `entity-wallet-links/entity-wallet-links.controller.ts#withdraw` |
| GET `/entities/:slug/wallet-links/actions` | 3, 34, 37 | `entity-wallet-links/entity-wallet-links.controller.ts#actions` |
| POST `/entities/:slug/wallet-links/challenge` | 3, 34, 37 | `entity-wallet-links/entity-wallet-links.controller.ts#challenge` |
| POST `/entities/:slug/wallet-links/transaction/challenge` | 3, 34, 37 | `entity-wallet-links/entity-wallet-links.controller.ts#transactionChallenge` |
| POST `/entities/:slug/wallet-links/transaction/cost` | 3, 34, 37 | `entity-wallet-links/entity-wallet-links.controller.ts#transactionCost` |
| GET `/entity-claims/:id` | — | `entity-claims/entity-claims.controller.ts#read` |
| POST `/entity-claims/:id/confirm` | — | `entity-claims/entity-claims.controller.ts#confirm` |
| POST `/entity-claims/:id/resend` | — | `entity-claims/entity-claims.controller.ts#resend` |
| GET `/entity-logos/:id` | — | `entity-details/entity-details.controller.ts#read` |
| POST `/entity-review/action-surveys/pin` | 3, 34, 37 | `action-surveys/action-surveys.controller.ts#pin` |
| GET `/entity-review/claims` | — | `entity-claims/entity-claim-review.controller.ts#list` |
| GET `/entity-review/claims/:id` | — | `entity-claims/entity-claim-review.controller.ts#read` |
| POST `/entity-review/claims/:id/decide` | — | `entity-claims/entity-claim-review.controller.ts#decide` |
| GET `/entity-review/details` | — | `entity-details/entity-details.controller.ts#queue` |
| POST `/entity-review/details/entities/:entityId/decisions` | — | `entity-details/entity-details.controller.ts#decideAll` |
| GET `/entity-review/disputes` | — | `entity-disputes/entity-disputes.controller.ts#list` |
| GET `/entity-review/disputes/:reference` | — | `entity-disputes/entity-disputes.controller.ts#open` |
| POST `/entity-review/disputes/:reference/close` | — | `entity-disputes/entity-disputes.controller.ts#close` |
| GET `/entity-review/entities` | — | `entity-review/entity-lookup.controller.ts#search` |
| POST `/entity-review/entities/:entityId/actions/:actionRef/untie` | 3, 34, 37 | `entity-review/action-ties.controller.ts#untie` |
| POST `/entity-review/entities/:entityId/managers/:claimId/remove` | — | `entity-claims/entity-managers.controller.ts#remove` |
| DELETE `/entity-review/entities/:entityId/ties` | — | `entity-review/entity-review.controller.ts#remove` |
| GET `/entity-review/entities/:entityId/ties` | — | `entity-review/entity-review.controller.ts#list` |
| POST `/entity-review/entities/:entityId/ties` | — | `entity-review/entity-review.controller.ts#add` |
| POST `/entity-review/entities/:entityId/wallet-links/:id/revoke` | — | `entity-wallet-links/entity-wallet-links.controller.ts#revoke` |
| GET `/entity-review/entities/:slug` | 3, 34, 37 | `entity-review/entity-lookup.controller.ts#read` |
| GET `/entity-review/entities/:slug/merge` | 3, 34, 37 | `entity-review/entity-merge.controller.ts#compare` |
| POST `/entity-review/entities/:slug/merge` | — | `entity-review/entity-merge.controller.ts#merge` |
| GET `/entity-review/plutus` | 3, 34, 37 | `entity-wallet-links/entity-wallet-links.controller.ts#list` |
| GET `/entity-review/plutus/:id` | 3, 34, 37 | `entity-wallet-links/entity-wallet-links.controller.ts#read` |
| POST `/entity-review/plutus/:id/decision` | 3, 34, 37 | `entity-wallet-links/entity-wallet-links.controller.ts#decide` |
| GET `/entity-review/queues` | — | `entity-review/review-queues.controller.ts#counts` |
| GET `/entity-review/ties` | 3, 34, 37 | `entity-review/action-ties.controller.ts#list` |
| GET `/entity-review/ties/:id` | 3, 34, 37 | `entity-review/action-ties.controller.ts#detail` |
| POST `/entity-review/ties/:id/decision` | 3, 34, 37 | `entity-review/action-ties.controller.ts#decide` |
| GET `/funding-groups` | — | `funding-groups/funding-directory.controller.ts#findAll` |
| GET `/funding-groups/:group/cycles/:cycle` | 3, 22, 27, 34, 37 | `funding-groups/funding-groups.controller.ts#findCycle` |
| GET `/funding-groups/:group/cycles/:cycle/summary` | — | `funding-groups/cycle-summary.controller.ts#getSummary` |
| GET `/funding-groups/:slug` | — | `funding-groups/group-detail.controller.ts#read` |
| GET `/governance-actions` | 3, 22, 27, 28, 34, 37 | `governance-actions/governance-actions.controller.ts#list` |
| GET `/governance-actions/:id` | 3, 22, 24, 26, 27, 34, 35, 36, 37, 38, 41 | `governance-actions/governance-actions.controller.ts#read` |
| GET `/healthz/live` | — | `healthz/healthz.controller.ts#getLiveliness` |
| GET `/healthz/ready` | — | `healthz/healthz.controller.ts#getReadiness` |
| GET `/healthz/memory` | — | `healthz/healthz.controller.ts#getMemoryUsage` |
| GET `/metrics` | — | `proposal-metrics/metrics-controller.ts#getMetrics` |
| GET `/metrics/catalyst-proposals/:username` | — | `proposal-metrics/metrics-controller.ts#getCatalystParticipation` |
| GET `/misc/metrics` | 27, 33 | `miscellaneous/miscellaneous.controller.ts#getMetrics` |
| GET `/misc/activity` | 3, 14, 27, 30, 31, 34, 37 | `activity/activity.controller.ts#getActivity` |
| GET `/misc/activity/figures` | 31 | `activity/activity.controller.ts#getFigures` |
| GET `/misc/activity/groups/:day` | 14 | `activity/activity.controller.ts#getGroupMembers` |
| GET `/misc/activity/head` | 3, 14, 27, 30, 31, 34, 37 | `activity/activity.controller.ts#getHead` |
| GET `/misc/address/:address/utxos` | — | `miscellaneous/miscellaneous.controller.ts#getAddressUtxos` |
| GET `/misc/epochs/first` | 23 | `miscellaneous/miscellaneous.controller.ts#getFirstEpoch` |
| GET `/misc/metadata` | — | `miscellaneous/miscellaneous.controller.ts#getMetadata` |
| GET `/misc/stake-addr/:address/payment` | — | `miscellaneous/miscellaneous.controller.ts#getRelatedPaymentAddrFromStakeAddr` |
| POST `/misc/submit-tx` | — | `miscellaneous/miscellaneous.controller.ts#submitTx` |
| GET `/misc/tx/:hash/exists` | — | `miscellaneous/miscellaneous.controller.ts#getTx` |
| DELETE `/notes/:id` | — | `note/note.controller.ts#deleteNote` |
| GET `/notes/:id/single` | — | `note/note.controller.ts#getSingleNote` |
| POST `/notes/:id/update` | — | `note/note.controller.ts#updateNote` |
| GET `/notes/all` | — | `note/note.controller.ts#getAllNotes` |
| GET `/notes/drep/:id` | — | `note/note.controller.ts#getProfileNotes` |
| POST `/notes/new` | — | `note/note.controller.ts#addNote` |
| POST `/notifications/:notificationId/read` | — | `notifications/notifications.controller.ts#markNotificationAsRead` |
| POST `/notifications/:notificationId/unread` | — | `notifications/notifications.controller.ts#markNotificationAsUnread` |
| GET `/notifications/:recipientId/all` | — | `notifications/notifications.controller.ts#getNotifications` |
| POST `/notifications/:recipientId/new` | — | `notifications/notifications.controller.ts#createNotification` |
| GET `/proposals` | 3, 28, 34 | `proposals/proposals.controller.ts#getProposalByQuery` |
| GET `/proposals/:id` | 3, 22, 27, 34, 37 | `proposals/proposals.controller.ts#getProposalById` |
| GET `/proposals/:id/votes` | 3, 27, 34, 38, voters (#632) | `proposals/proposals.controller.ts#getVotes` |
| GET `/reactions/:parentId/:parentEntity` | — | `reactions/reactions.controller.ts#getReactions` |
| POST `/reactions/add` | — | `reactions/reactions.controller.ts#createReaction` |
| POST `/reactions/remove` | — | `reactions/reactions.controller.ts#removeReaction` |
| GET `/voters/:stakeKey/delegation` | — | `voter/voter.controller.ts#getAdaHolderCurrentDelegation` |
| GET `/voters/:voterIdentity` | 13, 14, 50 | `voter/voter.controller.ts#getVoter` |
| GET `/voters/:voterIdentity/governance-actions` | 3, 14, 22, 34, 36, 37, 50 | `voter/voter.controller.ts#getGovActions` |
| POST `/voting-center/actions/:action/rationale` | 3, 13, 22, 27, 34, 37 | `voting-center/rationale.controller.ts#publish` |
| GET `/voting-center/actions/:action/reply` | 13 | `voting-center/drep-reply.controller.ts#read` |
| POST `/voting-center/actions/:action/reply` | 13 | `voting-center/drep-reply.controller.ts#post` |
| DELETE `/voting-center/actions/:action/reply/:id` | 13 | `voting-center/drep-reply.controller.ts#remove` |
| PATCH `/voting-center/actions/:action/reply/:id` | 13 | `voting-center/drep-reply.controller.ts#edit` |
| GET `/voting-center/actions/:action/review` | 3, 13, 22, 27, 34, 37 | `voting-center/drep-queue.controller.ts#review` |
| GET `/voting-center/actions/:action/survey` | 3, 34, 37 | `action-surveys/action-surveys.controller.ts#read` |
| GET `/voting-center/actions/:action/vote` | 3, 13, 34, 37 | `voting-center/drep-vote.controller.ts#review` |
| POST `/voting-center/actions/:action/vote` | 3, 13, 24, 26, 34, 37 | `voting-center/drep-vote.controller.ts#build` |
| POST `/voting-center/drep-batch/build` | 3, 13, 24, 26, 34, 37 | `voting-center/drep-batch.controller.ts#build` |
| POST `/voting-center/drep-batch/build-ballot` | 3, 13, 24, 26, 34, 37 | `voting-center/drep-batch.controller.ts#buildBallot` |
| POST `/voting-center/drep-batch/plan` | 3, 13, 24, 26, 34, 37 | `voting-center/drep-batch.controller.ts#plan` |
| GET `/voting-center/fees/:txHash` | 13 | `voting-center-fees/voting-center-fees.controller.ts#status` |
| POST `/voting-center/fees/submit` | 13 | `voting-center-fees/voting-center-fees.controller.ts#submit` |
| POST `/voting-center/note-key/build` | 13, 24, 26, 45 | `voting-center/note-key-announcement.controller.ts#build` |
| GET `/voting-center/notifications` | 13 | `notifications/voting-center-notices.controller.ts#list` |
| POST `/voting-center/notifications/:id/read` | 13 | `notifications/voting-center-notices.controller.ts#markRead` |
| POST `/voting-center/notifications/:id/unread` | 13 | `notifications/voting-center-notices.controller.ts#markUnread` |
| GET `/voting-center/queue` | 3, 13, 22, 27, 34, 37 | `voting-center/drep-queue.controller.ts#read` |
| GET `/voting-center/record` | 3, 13, 22, 27, 34, 36, 37, 50 | `voting-center/delegator-record.controller.ts#read` |
| GET `/voting-center/record/replies` | 13 | `voting-center/drep-reply.controller.ts#record` |
