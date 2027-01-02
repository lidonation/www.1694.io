# Project Roadmap

- **Submitting a governance action, and crowdfunding its deposit ([spec](specs/958-submission-and-crowdfunding.md), #958 to #979)**: a person writes an info action or a treasury withdrawal, hosts its document and submits it with their own deposit. Later a proposer can raise the deposit from backers, which stays off on mainnet until the contract is audited. The spec and its boards are ready for review, with six decisions to confirm. Nothing is built yet.
- **The vendor and the work of each tracked project ([spec](specs/940-project-vendors.md), [record](implementation/940-project-vendors.md), #940, in review)**: 66 of the 68 treasury projects have a reviewed vendor and two a suggested one. Each has linked public work or the reason why not. Reviewers decide vendors at `/review/treasury`.
- **The Work done tab ([spec](specs/980-work-done-tab.md), #980, in review)**: an enacted treasury withdrawal has a tab with its milestones and with the public work in the code linked to it since enactment. It has its own address and share image. The daily GitHub job now also reads issues, pull requests and releases for that code. Native review of the translations is still open. Not deployed.
- **Capped text on governance action pages ([spec](specs/957-capped-text.md), #957, in review)**: the rationales and "What it asks for" start at a set height with a faded edge, and a button eases them open. Not deployed.
- **Who is asking, on the voting screen ([spec](specs/956-who-is-asking.md), #956)**: the voting card shows the entity behind an action and its earlier treasury awards, with what was paid of them. Implemented for review on `dev`, not deployed. "Funded before" stays empty until reviewers link open actions to work.
- **Comparing funded projects ([spec](specs/939-compare-projects.md), #939 to #954)**: two to four treasury projects side by side, a table of every tracked project, and the earlier treasury funding of the team behind an open request. There is no score, and paid never means delivered. The spec and its boards are ready for review, with three decisions to confirm. Built so far: the [kind of work](specs/941-kinds-of-work.md) of each project and open request, with a review queue at `/review/kinds` (#941, in review), and the [API](specs/942-project-comparisons.md) that lists every tracked project and compares up to four, on the site and on `/v1` (#942, in review). A second reader still has to check 15 of the kinds.
- **A saved copy of Project Catalyst awards ([spec](specs/914-saved-catalyst-awards.md), #914, in review)**: a daily queue job saves the Catalyst proposals of every entity, and the API reads that copy, so an outage of Catalyst Explorer no longer hides them. The profile and the directory table show the date they were read. The first run needs Catalyst Explorer to answer. Not deployed.
- **Load test and launch of the public API ([spec](specs/906-public-api-load-test.md), #906, in review)**: a test that overloads `/v1` on Preview and measures the site, an alert on unusual traffic to the app's own API routes, and a [runbook](runbooks/public-api.md). Each public pod now makes one gateway call at a time instead of four. The test has not run yet. The chart now has `/v1` on by default.
- **Treasury payments before governance ([spec](specs/922-treasury-before-governance.md), #922 to #932 and #934 to #937)**: a page, a chart series and a group of off-chain records for the 302 million ada that left the treasury before DReps could vote. The spec and its boards are ready for review, with five decisions to confirm. The group and its 22 records are [stored](specs/922-treasury-before-governance.md#how-the-group-is-stored) and served by the API (#935). Off-chain proposals show the group, with a card for each withdrawal, and its page lists the cycles (#936, in review). Each withdrawal has its own page with its approval, balance, recipients and every transaction (#937, in review). The page is built at `/analytics/treasury-before-governance` (#927, in review). The "Out" chart shows these payments as their own series (#926, in review), and its card links to the page. What each payment was for is [recorded with its sources](implementation/923-early-treasury-purposes.md) (#923), is stored as [labels](specs/922-treasury-before-governance.md#the-label-table) (#924), and waits for a second reader. No label is confirmed yet. `GET /analytics/treasury-before-governance` joins the payments to the labels (#925, in review), and answers 503 until the gateway has its route (infrastructure #135). Until then the page shows its error state. The public API and a tool for AI agents give the same payments, without any address (#931, in review). The page of a stake address lists the payments to that address (#929, in review) and needs the same gateway release. The large transfers are in the Pulse feed, which needs that release too, Learn explains how treasury payments were approved, and search finds the page (#930, in review). Catalyst awards and the transfers that paid for their funds [link to each other](specs/922-treasury-before-governance.md#transfers-and-catalyst-funds) (#928, in review), once a label is confirmed. The dates, amounts, balances, notes and signers of every payment are [collected from the chain](implementation/934-mir-withdrawal-details.md) with a script that repeats the work (#934). No source says which founding entity held which key.
- **Table and network views of the entity directory ([spec](specs/911-entity-directory-views.md), #911 to #921)**: a dense table, and a 2D network of funders, entities, awards and people, beside the cards. The spec and its boards are ready for review, with two decisions to confirm. The API returns the table's columns and sorts by them (#912). The table is built (#913, in review). The API returns the whole network in [one reply](implementation/918-entity-network-api.md) (#918, in review), and the page draws it as a picture and a list ([how](implementation/919-entity-network-view.md), #919, in review). Selecting a node opens its details, and the network has a search that moves to a match, more filters and a year ([how](implementation/920-entity-network-details.md), #920, in review). People and the relationships between entities can be stored (#915, in review). The first 82 relationships are recorded ([how](implementation/916-entity-relationships.md), #916, in review). The people of 86 entities are [recorded in a private project](implementation/917-entity-people-records.md) (#917) and wait for a second reader, so none are imported yet.
- **Public API docs page ([spec](specs/905-api-docs-page.md), #905, in review)**: `/learn/api` shows an introduction, the terms and every endpoint in the site's own theme, with a form that sends real requests. Built on Scalar, which only this page loads. It says that the API is off until #906. Not deployed.
- **Public API limits, caching and off switch ([spec](specs/902-public-api-limits.md), #902)**: a limit for each client, answers that browsers and Cloudflare can cache, a live off switch, and counts by route. Two Cloudflare rules are [set by hand](runbooks/public-api-cloudflare.md). Not deployed.
- **Entities, funding, treasury and surveys on the public API ([spec](specs/904-public-api-entities-funding.md), #904)**: `/v1` gives the entities with their awards and proposals, the funding groups, budget proposals with their poll result, treasury totals by epoch and surveys with their final result. Project Catalyst awards are not included. Not deployed.
- **Public API contract ([spec](specs/901-public-api-contract.md), #901)**: every `/v1` route is defined once, and that definition serves it and generates `/v1/openapi.json`. CI refuses an outdated spec and a breaking change. It has governance actions and their votes, DReps, the constitution and analytics (#903). Not deployed.
- **Suggest missing work or report a wrong link ([spec](specs/892-suggest-work.md), #892, in review)**: people who manage an entity send a repository, an app or a wrong link to an award from the Body of work tab, and a reviewer decides in the Ties queue. The six languages need a native review, and the emails an approval of their text. Not deployed.
- **The Body of work tab ([spec](specs/891-body-of-work-tab.md), #891, in review)**: every entity page has a tab with its apps, its awards from each funding source, and its code with a year of activity. It needs the API of #890. Native review of the translations is still open. Not deployed.
- **An entity's body of work from the API ([spec](specs/890-body-of-work-api.md), #890, in review)**: `GET /entities/:slug/body-of-work` returns an entity's repositories and apps with the awards linked to them, the awards without work, and the date each source was read. The Body of work tab (#891) will show it. Not deployed.
- **Contributors, forks and "Used by" for entities' code ([spec](specs/955-repository-reach.md), #955, in review)**: the Body of work tab shows how many people build each repository, how many copies others made, and which projects use its packages.
- **App transactions and rank ([spec](specs/889-app-leaderboard.md), #889, in review)**: a daily queue job reads the figures of the cardano.org leaderboard and keeps each snapshot, so the Body of work tab can show how much an app is used and its trend. Nothing is shown yet. Not deployed.
- **GitHub activity for entities' code ([spec](specs/888-github-activity.md), #888, in review)**: a daily queue job reads a year of commits and versions for the public repositories in the entity catalogue, so the Body of work tab never waits for GitHub. Nothing is shown yet. Not deployed.
- **Offline page and updates ([spec](specs/895-offline-page-and-updates.md), #895, in review)**: the push worker now also answers unreachable pages with an offline page, keeps static files for use without a connection, and waits for the reader before a new release takes over. Reopening visited pages offline is #897.
- **Public API on its own pods (#900)**: `/v1` runs from the backend image on separate pods, with a read-only database role and pooler, an in-memory cache, capped gateway calls and a time limit per request. Off on Preview and in production until #906. Not deployed.
- **Home performance on slow phones ([spec](specs/home-mobile-performance.md), in review)**: the page hydrates in short tasks instead of one long one and no longer ships the English message catalogue. Lighthouse blocking time falls from 798 to 316 ms at PageSpeed-like CPU speed. Not deployed.
- **On-chain treasury tracking ([spec](specs/864-treasury-tracking.md), #864 to #877)**: 1694.io reads the treasury contracts itself, so readers see what was received, paid by milestone, sent out directly, returned and still held, with transactions and dates. Replaces the figures typed in on 19 November 2026. Built so far: finding the contracts (#867), recording every transaction and what it did (#868), checking that every contract balances (#869, in review), a daily read of Sundae's site with a comparison of its payouts (#874), the criteria, evidence and approvals behind each milestone (#875, in review), payments, pauses and returns in Pulse (#876, in review), payouts and returns over time on Treasury analytics (#877, in review), and the matches between withdrawals and projects (#866), which reviewers [confirm on the site](specs/878-treasury-match-review.md) (#878, in review).
- **Agent tools: WebMCP first, MCP server later ([spec](specs/agent-tools-webmcp-mcp.md), #843 to #861)**: AI agents read all public 1694.io data through typed tools that only read, apart from `open_page`, in the browser and at `api.1694.io/mcp`. Both use one catalogue. The shared catalogue (`packages/agent-tools`, #845), its registration with the browser (#846), a live off switch with the Chrome trial token (#847), `search` and the three DRep tools (#848), the governance action and vote tools (#849), the two budget proposal tools (#851), the tools for funded entities and funding groups (#852), the survey and note tools (#853), `get_voter` (#854), the constitution, CIP-1694 history, activity, statistics and project status tools (#855), `open_page`, which takes the person to a record in the browser (#856), the MCP server (#858), its limits, usage counts and off switch (#859), and the page that says how to connect, with `llms.txt` (#860), are built. Both switches are on in Preview only. Signed-in tools and drafts that the person signs have a [spec](specs/861-signed-in-agent-tools.md) (#861) and are not built.
- **One page graph for schema.org markup ([spec](specs/437-webpage-json-ld.md), #821, in review)**: the home page, About DReps and the CIP-1694 reader publish their markup through one builder, with one rule for every later page: nothing on a noindex page, a failed read, a missing record or an unverified identity. Lido Nation is named as the publisher of the site and its editorial pages only (#823, in review). The rest of the series (#822 to #835) adds its pages to the same spec.
- **Email notifications ([spec](specs/768-email-notifications.md), #768, in review)**: email is a personal channel with a confirmed address, one message per notice or a daily summary, one-click unsubscribe, and automatic disconnection after a bounce or complaint. Off until an operator adds its two secrets ([runbook](runbooks/email-notifications.md)). Not deployed.
- **DRep reply notices ([spec](specs/773-drep-reply-notices.md), #773, in review)**: when a DRep replies on an action, their current delegators with a counted answer are told, in the inbox and on their chats. Removing the reply takes back its notices and unsent messages. Not deployed.
- **What makes up an entity's awarded totals ([spec](specs/908-funding-breakdown.md), #908, in review)**: each awarded total on an entity page opens a list of the actions and proposals it adds up, with links, and names what is left out and why. Not deployed.
- **No recurring work in the backend ([spec](specs/815-backend-without-scheduler.md), #815, in review)**: the API pods only answer requests, a CI check keeps it that way, and DRep name recovery moved to the queue. Production runs two backend pods and two queue pods; Preview runs one of each.
- **DRep epoch report ([spec](specs/785-drep-epoch-report.md), #785, in review)**: after each epoch every signed-in DRep gets one report, in the inbox and on their chats, with their delegators, voting power, rank, votes and the actions still waiting. It is sent once the figures are final, about 30 hours after a Mainnet boundary. Not deployed.
- **Transaction confirmation ([spec](specs/820-transaction-confirmation.md))**: one public page per transaction and a site-wide tracker replace the confirmation UI of every flow. The status read is uncached and a gateway outage is never shown as a missing transaction. What was signed stays in the browser that signed it. Not deployed.
- **Outgoing email in the queue ([spec](specs/812-mail-queue.md), #812, in review)**: the queue pods send entity messages and community feedback mail, so failed or unsent mail shows on the queue dashboard, with every approval check unchanged. Expired feedback contacts are deleted by their own job, also while mail is off. A sandbox check on Preview remains.
- **Refresh and clean-up jobs in the queue ([spec](specs/814-queue-upkeep-jobs.md), #814, in review)**: constitution texts, upload clean-up, budget comment images, interaction limits, DRep handles and the treasury cache run in the queue pods. A text that cannot be fetched or a file that cannot be deleted is a failed job on the dashboard.
- **Share image watchers in the queue ([spec](specs/813-share-image-watchers.md), #813)**: the jobs that notice an outdated share image run beside the worker that draws it and share what they last saw through Redis, so a change is drawn once and a restart loses nothing. A run that could not do its work fails on the dashboard. Not deployed.
- **Every queue on the dashboard, with alerts ([spec](specs/queue-dashboard-alerts.md), #807)**: the queue dashboard lists every queue under a plain name, and Prometheus alerts when a job fails, waits too long or stops succeeding, on any of them.
- **1694.io development, in the open ([spec](specs/819-building-page-and-reports.md), #819)**: a public `/roadmap` page with figures by period, finished and open work, milestones, release checks and releases, refreshed by the queue from public GitLab data. One private report drawer serves the page and the footer card; reports are confidential until the team makes them public. Reports stay paused until the Turnstile keys are set.
- **Recovered DRep names ([spec](specs/recovered-drep-names.md))**: The directory recovers IPFS metadata the gateway could not download, checks its hash and shows it as verified. Recovered and unverified names can be searched, and the page-wide names warning needs at least three unnamed rows. Implemented for review.
- **Uncounted answers in partial sentiment ([spec](specs/partial-sentiment-uncounted.md))**: The Mainnet partial sentiment panel says how many answers its totals leave out, once the gateway serves them. Survey detail no longer fails when the epoch read behind its close estimate does. Not deployed.
- **Markdown editor ([spec](specs/markdown-editor.md))**: Notes, responses, budget proposal comments, vote rationales and DRep profile statements are written in a formatted editor with a toolbar. Markdown stays the stored format, and text the formatted view cannot hold opens as Markdown. Unsent proposal comments are kept in the tab. Not deployed.
- **CMS external model views ([spec](specs/cms-external-models.md))**: Operators browse chain models live from the gateway and the off-chain `budget_upstream_*` sync through a read-only login, in a read-only admin view. Off-chain views work once deployed; chain views also need infrastructure MR !657 deployed and the CMS gateway keys added to the vault. Not deployed.
- **CMS app models ([spec](specs/cms-app-models.md))**: Operators browse every app-owned table as a read-only Payload collection, grouped by area, with secrets, contact details and unpublished text withheld. The collections need the printed column grants applied to each app database. Not deployed.
- **Vote readiness ([spec](specs/vote-readiness.md))**: Voting Center tiles show whether a DRep has chosen a vote and written a rationale, read from the ballot on the server. A DRep vote enters the ballot only with a rationale (draft text, an included and marked constitution checklist, or a published anchor); votes already in a ballot keep their place. The checklist draft is saved with the ballot entry. Not deployed.
- **Ballot rationale drafts ([spec](specs/ballot-rationale-drafts.md))**: each Voting Center queue row with a ballot entry has a rationale box. The draft text is kept on the server with the ballot entry (`PUT /voting-center/ballot/:action/rationale-draft`), so it survives reloads and follows the voter between devices. Changing the text clears a published anchor that no longer matches it. The rationale page reads and writes the same text. Not deployed.
- **Action surveys from the gateway ([spec](specs/gateway-action-surveys.md))**: CIP-179 surveys, links and answers are read from the gateway's `surveys` routes; platform surveys are recognised on chain by owner key and presentation hash. The app's survey index, batch, definition and pin tables are dropped, the reviewer pin is removed, and the publisher stores its in-flight batch with the other platform wallet reservations, so any pod sees it (#808). Deploys take `VOTING_CENTER_WALLET_SECRET`. Not deployed.
- **Remove chain sync, writers and ops ([spec](specs/remove-chain-sync.md) R1, R7)**: `queue-backend` runs only `budget-snapshots` and `wallet-link-proof` and removes the retired chain-sync schedulers from Redis on boot; the governance indexer, its deploy jobs, the queue's node socket sidecar and the sync Makefile targets are gone. Chain tables stop updating until R4/R5 move their readers to the gateway; R3 and R6 follow. Not deployed.
- **Action tie requests and Ties (#619)**: manager dialog, private pending requests and reviewer queue/decisions built against #617; browser and contract checks recorded in [the UI contract](specs/619-action-ties-ui.md). No deployment.
- **More than one manager, the public side (#620)**: Ask to manage a profile that already has a manager (the claim form under its own title, with the warning alert), each manager's someone-asked and second-manager alerts, Who manages this profile and Stop managing on Edit details with the last manager warned first, the removed manager's alert with the reviewer's reason, and "Not claimed since" with the links still listed once the last manager goes. Owner tabs follow the server's next `/me` answer, without a reload. Machine-draft translations await #523; the untied-action alert waits for #617's data.
- **Reviewer Entities look-up (#618)**: search and entity detail with revoke, manager removal (including last-manager warning), permanent-untie previews, Ended/Untied history and recoverable reason dialogs implemented for release review, following spec 18's approved decisions 14 and 15; no deployment. See [implementation note](implementation/618-review-entities.md).
- **Script wallet links and Plutus review (#521)**: cost first, what to include, transaction found, linked, refused and review by a person on Linked wallets for every script address, and the Plutus scripts queue in its eight states, implemented for review on `release/2.0.0` after !947 and !948. A real script transaction on Preview remains #524. No deployment. See [implementation note](implementation/521-script-wallet-link-ui.md).
- **Reviewer screens (#615)**: Review in the account menus, the `/review` area with the queue column and counts, the decision panel with What this writes, and the eight states of Claims, Disputes and Changes waiting implemented for review on `release/2.0.0`. Plutus scripts, Ties and Entities are in the column with plain panels until #521, #619 and #618. Real allow-listed sessions on Preview remain #524. No deployment. See [implementation note](implementation/615-review-screens.md).

- **MBOs & Groups verification (#537, incomplete acceptance)**: The five spec 15 journeys pass on Preview by mouse, keyboard and at 375 px except the DAO/AlphaGrowth discrepancy step (#624); reflow at 320 px and 200%, one h1 per state, one live count and menu states pass; the cycle summary's h4 headings fail (#623). Intersect's figures match its budget records and Koios; no sample record is reachable. The seven r2244 boards are rendered with nothing outside its box. VoiceOver/NVDA and Retry on a failing API remain for a person. See [verification record](implementation/537-mbo-groups-verification.md).

- **MBOs & Groups localization (#536)**: Five-language drafts reviewed for one vocabulary (group, project, programme, administrator as glossary terms), formal German and untranslated step names; MBO pages added to the Weblate screenshot job; 375 px German/Japanese fit and six-language layout checks. Native-speaker approval in Weblate is pending and needs people. No deployment. See [the localization record](specs/536-mbo-localization.md).

- **Wallet linking by signed message (#518)**: Key addresses sign the server's challenge with the session wallet (`signData`) or offline with cardano-signer; the dialog shows the public statement and exact message first, and every outcome says what was linked. No transaction path. Stacked on #517; responding-address display waits on an API change, native language review #523 and real-wallet acceptance #524. No deployment.

- **Linked wallets tab (#517)**: Manager-only seven-state list, action chooser and reasoned withdrawal implemented for review; shared wallet cards and session-safe private reads. Unlisted actions use the private attribution-review form. Signing remains #518/#521, native language review #523 and live/native acceptance #524. No deployment. See [consumer contract](specs/517-linked-wallets-contract.md).

- **Naming a donation (#542)**: The seventeen naming dialogs from the Donations table, signature-free removal and shared signed-message pieces implemented for review; English only. "Manage your name" opens removal until My donations (#543); translations remain #545. No deployment. See [dialog contract](implementation/542-name-a-donation.md).
- **Donations donor lines (#541)**: Implemented wallet-level named/unnamed/script/no-stake/deposit states and responsive three-column table, English catalog and copy accessibility. Merged to release/2.0.0 through [MR !901](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/901). Naming dialogs shipped separately in #542; translations remain #545. See [implementation contract](implementation/541-donation-donor-lines.md).

- **Entity dispute form (#513)**: Anonymous form and reference receipt, validation/recovery, rate-limit retry timing and unchanged public profile. The declined-claim ownership entry from #511 opens the form with its subject preselected. No claim attachment is assumed or submitted. No deployment. See [consumer contract](implementation/513-entity-dispute.md).

- **MBOs & Groups directory (#529)**: Counted API consumer, independent labelled URL-backed filters, settled announcements, shared sourced group cards and one/two-column layout implemented for review. PRAGMA has no financial figure; current and historical cycles remain distinct. Recovery expansion (#530), detail pages, translation/community review (#536) and complete native acceptance (#537) remain separate. No deployment. See [directory contract](plans/529-groups-directory.md).

- **Treasury donor-line API (#540)**: Server-grouped wallets, current live names, proof dates and eligibility explanations implemented for review; reader-independent public response. The table and CSV keep `payingAddresses` for one release; donor-line UI remains #541. No deployment. See [response contract](implementation/540-treasury-donor-wallets.md).

- **Donor naming API (#539)**: Cookie-authenticated choices and My donations, exact English challenges, shared purpose/session-bound CIP-8 checks, atomic multi-donation naming/replacement and holder-only removal implemented for review. The common challenge extension needed by #516 is built here. Public donor lines and UI remain #540–#545; no deployment. See [API contract](implementation/539-donor-naming-api.md).

- **Entity reviewer foundation (#507)**: Deployment-owned reviewer lists, canonical cookie-session guard, action/proposal tie routes and atomic public Record/private audit writes implemented for review. Preview/preprod remain denied until test reviewers are configured. Queue-specific decisions remain with their producer tickets. No deployment. See [review contract](implementation/507-entity-review.md).

- **Donor-name storage (#538)**: Wallet-scoped name pointers and proof history, atomic replace/remove helpers and same-transaction claim-ending triggers implemented for review. Public naming and donor-line APIs remain #539/#540. No deployment. See [storage contract](implementation/538-donation-donor-names.md).

- **Entity directory API (#497)**: Public 24-row pages, names-only search, kind/profile filters, stable ordering, sourced read dates, permissioned logos and card counts verified locally. Uses #499's shared Awarded figures unchanged, including group-page references. Historical record age remains unknown without an observed epoch. No deployment. See [API contract](implementation/497-entities-list-api.md).

- **Record entity attribution (#500)**: Explicit, dated and network/source-qualified entity summaries on governance and proposal records, permission-bearing logos and nullable ambiguity handling. Client contracts retain the data; entity-line UI remains #506. No deployment. See [consumer contract](implementation/500-record-entity.md).

- **Budget proposals verification (#390, incomplete acceptance)**: Proposals and ProposalDetail browser specs repaired for the production browser job, axe on every Phase 10 component, and a read-only deployed-build check. Preview `3210f3f5`, signed out: 13 of 15 checks pass; the on-chain proposal page (#563) and returned to treasury (#567) fail. Poll, comments, withdrawn responses, GovTool, screen readers, zoom and mainnet not tested; Preview's proposal service is down (#565). See [verification record](implementation/390-budget-proposals-verification.md).
- **Delegation Analytics (#493)**: Five cards and four key figures, one validated history read, three-part staked ada, paired change charts/tables, response-ordered size bands and the shared delegator chart implemented for review. Local fixture checks only; native Penpot parity, translations and live-chain/native screen-reader acceptance remain explicit limits. No deployment. See [consumer contract](implementation/493-delegation-analytics.md).

- **Entity public-record storage (#496)**: Constrained identities, immutable canonical/redirect slug namespace, sourced details, action/proposal/group/DRep pairs and append-only Records implemented for review; four canonical identities and 84 researched action ties loaded transactionally. Claim/link writers will maintain the status projections in their own tickets. No public API or deployment. See [storage contract](implementation/496-entities.md).

- **Dingo API coverage (#559, incomplete experiment)**: Isolated provider inventory, synthetic contract fixtures and exact same-point stake comparison CLI prepared. Live Dingo API parity, epoch-boundary balances, known-action lifecycle/metadata and authoritative historical semantics remain unverified. Existing providers unchanged; no deployment or real submission. See [coverage contract](specs/559-dingo-api-coverage.md).

- **Preview governance reads (#558, retired 2026-12-19)**: Lab comparison of indexed PostgreSQL, PostgreSQL summaries and ClickHouse facts. ClickHouse ran out of memory at 10× load and neither store was recommended. Retired with lidonation#922; see [experiment contract](specs/558-governance-projection.md) and lidonation ADR 0002.

- **Pulse filters (#549)**: Shared Timeline Show controls, URL-restored action type and DRep/action matching, votes-only restrictions, removable chips, reset/focus/announcements and responsive disclosure implemented for review. English only; localization #552 and native acceptance #553 remain separate. No deployment. See [filter contract](implementation/549-pulse-filters.md).
- **DRep poll response changes and withdrawal (#387)**: API-gated change/review and withdrawal/confirmation, truthful failure and closed states, cache cleanup and fresh-response flow implemented for draft review. Deployed GovTool capabilities, source timestamps/history and native design acceptance remain gates. No deployment. See [implementation contract](implementation/387-poll-response-changes.md).
- **Governance action full-text follow-up**: Complete CIP-108 abstract, motivation and rationale through the existing metadata trust guard; safe Markdown and action-specific public IPFS gateway links. Local fixture acceptance only; no deployment. See [follow-up contract](specs/governance-action-full-text-ipfs.md).

- **DRep poll response review (#386)**: Server-authoritative eligibility and response metadata, review-before-publication, recoverable signing/publishing states, read-only closed responses and server-backed list participation implemented for review. Change/Withdraw remains #387, translations #389 and live wallet/service acceptance #390. No deployment. See [implementation contract](implementation/386-poll-response.md).
- **Governance action localization (#425)**: Six-locale list/action/votes catalogs, shared financial source labels, canonical vote choices and English Weblate screenshot contexts at 375/1280 px. Draft translations only; native-speaker review in Weblate and names/dates on #425 remain pending (#462). No deployment. See [localization contract](specs/425-governance-action-localization.md).

- **Governance Pulse feed (#451)**: Server-restored cursor paging in both directions, sticky epoch feeds, held arrivals, pause/retry/skip and bounded entry bodies implemented for review. Partial-epoch absolute ARIA positions remain blocked on API ordinals. Filters #549, group expansion #550, localization #552, native acceptance #553 and figure cards #555 remain separate. No deployment. See [reader contract](implementation/451-governance-pulse.md).

- **Action votes page (#423)**: Implemented locally for review: URL-backed body/search/vote/sort/page, shared voter identity and badges, ten-row public paging, full vote details and responsive states. Translation remains #425; no deployment or live design-parity claim.
- **Governance action page states (#421)**: Loading feedback without hiding public HTML, distinct 404/503 recovery, safe typed IDs, retained stale cards through failed refreshes, precise ID-copy feedback and Preview-safe handoffs. Uses the merged #419 page and #422 voter card; translation remains #425. No deployment.

- **Who voted card (#422)**: The action page's card with one tab per voting body that votes (a select button below 768 px), the five largest DReps and pools by voting power and every committee member, copyable IDs, vote badges and "View all" to the votes page on the chosen body, implemented for review with local unit and production-fixture browser checks. The vote badge, voter table and body switch are shared with the votes page (#423); placing the card under Votes in the two-column frame follows #419; other languages remain #425. No deployment.
- **Cycle figures (#380)**: Data-driven charts, raw-HTML tables, narrow-card month rows, mobile disclosure and DAO round source comparisons implemented for release review. Missing Intersect enacted-step evidence and live/native/design acceptance remain explicit limits; no deployment. See [consumer contract](implementation/380-cycle-figures.md).
- **Cycle mandate cards (#381)**: Opt-in governance-reference presentation, compact list mandate and full proposal aside; canonical tallies, lifecycle/withdrawal facts and shared handoffs. Fixture verification complete; Preview/native screen-reader acceptance remains #390 and the merged #383 page supplies the decision/source-stack layout. Not deployed. See [integration record](implementation/381-mandate-action.md).

- **On chain action list (#417)**: Server-rendered facts, URL-backed search/type/status/sort, shared table/cards and full-ID copy, and crawlable ten-row paging implemented for release review. Detailed recovery/stale states remain #418 and other languages #425; no deployment. See [delivery record](implementation/417-on-chain-list.md).
- **Governance action routes (#416)**: List, action and votes frames, canonical ID redirects, shared URL parameters and typed public reads implemented with local HTTP/browser acceptance. Detail/votes frames remain noindex; #417 supplies the list content and bounded indexability, while the other content tickets and language review remain separate. See [delivery record](implementation/416-governance-action-routes.md).
- **Shared Analytics charts (#480)**: Card, SVG lines/bands/bars/marks, exact-value tables, reading strip, five data roles and all local fixture states implemented for review. Tab/API wiring remains with the corresponding Analytics tickets; native/linguistic acceptance remains #483/#484. No deployment. See [consumer contract](implementation/480-analytics-charts.md).
- **Proposal route migration (#374)**: Current budget list/detail moved to the canonical governance-proposals addresses, permanent locale/query-preserving bookmark redirects and three shared noindex placeholders implemented for review. Local production route/browser coverage passes; no redesign or deployment. See [delivery contract](implementation/374-proposal-routes.md).
- **Notes localization (#354, blocked community acceptance)**: Canonical six-language Notes drafts, locale-preserving runtime paths and running-site screenshot capture prepared. Human reviewers and approval dates remain pending in Weblate; no deployment. See [delivery contract](implementation/354-notes-localization.md).

- **Large-desktop layouts (#356)**: Phase 2 to 8 layouts, percentage columns, shared five-tab profile frame and reading-order checks implemented for review. Local fixture checks only; live Penpot parity, native-screen-reader acceptance and language approval remain unverified. No deployment. See [delivery contract](implementation/356-large-desktop-layouts.md).

- **Proposal record API (#372)**: Source-aware cycle steps, canonical indexed action details/tallies, matched contract distribution, scoped returns, mandate composition and legacy-source compatibility implemented for review. Actual stablecoin milestone import and deferred group cycles remain blocked on source data/#371/#369; no deployment. See [delivery contract](implementation/372-proposal-record.md).

- **Global Notes lifecycle (#409)**: URL-restored ten-note prefixes, retryable continuation, contextual detail/author navigation, Back focus/scroll and session-aware audience isolation implemented for release review. Public HTML remains cookie-free; final activation and native/linguistic approval stay in #410. No deployment. See [delivery record](implementation/409-notes-reader-state.md).
- **Global Notes reader (#408)**: Public-only server-rendered first ten summaries, shared cards with linked author identities, six-language copy and metadata, owner-gated writing and responsive global layout implemented for release review. #409 implements paging/return/session lifecycle; #410 retains activation and final design/linguistic approval. No deployment. See [delivery record](implementation/408-global-notes.md).

- **Governance actions list API (#413)**: Ten-row server pages, title/id/hash search, type/status filters, four sorts, stored dates, exact withdrawal totals, curated group/cycle/mandate and retained full-sync freshness implemented. Full local backend and whole-app checks pass on the current release base; ready for review, not deployed. See [delivery record](implementation/413-governance-actions-list.md).

- **Global Notes summaries (#407)**: Session-filtered typed cards, readable totals, ten-note numbered/cursor pages and bounded child counts implemented for release review. Page restoration uses bounded requests; #408/#409 own the new reader UI/lifecycle and #410 retains native/visual/locale checks. No deployment. See [delivery record](implementation/407-global-notes-api.md).

- **Profile localization preparation (#317)**: Six draft Phase 7 catalogs, ICU/error coverage, source-language boundaries and localized profile/voter metadata. Includes merged #315 hosting; native-speaker review, final #316 submission inventory and full running-state acceptance remain pending. Not deployed. See [localization contract](implementation/317-profile-localization.md).

This document tracks the iterative loops of Spec-Driven Development for the 1694.io platform.

## Current Milestones

### In Progress

- **Frontend overload protection ([spec](specs/frontend-overload-protection.md), in review)**: Traefik refuses the crawler that took the site down on 2026-12-28, the frontend has more CPU and scales from 2 to 5 pods in production, and slow health checks no longer take every pod out of rotation at once.
- **Chat messages sent by the queue ([spec](specs/810-chat-delivery-queue.md), #810, in review)**: the queue pods send Telegram, Discord and Signal messages and read Signal replies, so failed and delayed sends show on the queue dashboard. Rate-limit pauses hold in every pod. Linking, status and test messages stay in the backend. A live message on each channel and one Signal link on Preview remain.
- **Notice jobs in the queue ([spec](specs/notice-jobs-queue.md), #811, in review)**: the timers that decide who is told about a vote, action, poll or delegation change run as queue jobs that fail when they could not do their work. The hourly vote notifications no longer repeat after a crash.
- **Survey publishing in the queue ([runbook](runbooks/survey-publishing.md), #809, in review)**: the queue publishes action surveys on chain, one run at a time, and shows each run and transaction hash on the dashboard. It publishes wherever the platform wallet Secret is set; there is no separate switch.
- **Queue backend ready for recurring jobs (#806, in review)**: the scheduler takes intervals as well as cron patterns, runs each scheduled queue one job at a time across pods and clears dropped schedules. Queue pods read live settings from the shared `packages/runtime-config`, and the CMS and signal-cli network policies admit them. Survey publishing (#809) and the notice jobs (#811) have moved; the rest of #810 to #814 follow. See [the queue backend README](../queue-backend/README.md#recurring-jobs).
- **OG backfill and monitoring (#802, in review)**: `backfill-og-images` queues a spaced render of every public object of every OG type; queue-backend `/metrics` and a PodMonitor feed alerts on failed renders, queue lag and missing metrics. Running the backfill per network and the X, Telegram, Discord, Slack and LinkedIn preview checks remain operator steps. See [OG images](og-images.md).
- **OG images per language (#802 follow-up, in review)**: every OG type and the learn artwork is drawn in all six site languages, and each page links its own. Draft translations wait on native review; existing objects need a backfill after release. See [OG images](og-images.md#languages).

- **Signal notification delivery (#772, in review)**: Connect, test and unlink Signal from the Channels card by sending a one-time code to the 1694 number; every grid event can go to Signal through the shared chat queue (retries, parking, owner retry, rate-limit pauses, cancellation). An opt-in signal-cli StatefulSet runs per network behind `PREVIEW_SIGNAL_ENABLED` / `MAINNET_SIGNAL_ENABLED`. Numbers are not registered yet. See [spec](specs/adder-notification-poc.md#signal-delivery-772) and [runbook](runbooks/signal-notifications.md).
- **Browser push notifications (#769, in review)**: Connect, test and disconnect each browser from the Channels card, with no third-party account; every grid event can go to the connected browsers through the shared chat queue (retries, parking, owner retry, cancellation), and expired subscriptions are removed. Subscriptions are stored encrypted. Off until `NOTIFICATION_VAPID_PRIVATE_KEY` is set on each network. See [spec](specs/769-web-push-notifications.md) and [runbook](runbooks/web-push-notifications.md).

- **Treasury analytics API (#477)**: `/analytics/treasury` serves exact lovelace series, donation evidence, withdrawal lifecycle and running totals, the curated mainnet limit and reconciled funding-group amounts. Local PostgreSQL/HTTP coverage is included; UI work remains in #479–#481 and live db-sync verification remains a rollout prerequisite. See [API contract](specs/477-treasury-analytics.md).

- **Note hard delete (#341, blocked Draft)**: Owner-only DELETE, recursive transactional cleanup, bytea removal and new notification provenance implemented. Historical reply/reaction notifications cannot be safely attributed; existing claim-proof and integration baseline failures remain. No rollout or acceptance claim. See [contract](specs/note-hard-delete.md).

- **Public SEO response gate (#436)**: Fixture-backed Vitest/Cypress checks cover raw metadata and HTTP alternates, canonical/query rules, source records, statuses and localized navigation using the existing production browser runner. Strict global-link assertions expose four missing advertised route families; delivery remains blocked, not release SEO acceptance. No deployment evidence is claimed. See [gate contract](specs/436-public-seo-gate.md).

- **Preview governance reconciliation (#466, blocked evidence)**: Five cast-record sets match GovTool, but eligibility totals, numeric tallies, changed-delegation Impact, the 24-hour reread and ledger sign-off remain unverified. The 24-cell handoff table retains failed/blocked destinations. No runtime fix or deployment; keep acceptance open. See [verification record](implementation/466-preview-reconciliation.md).

- **Phase 8 accessibility verification (#465, failed/blocked evidence)**: Firefox evidence on Preview records A11Y-1 blocked (no VoiceOver/NVDA transcript), A11Y-4 failed (Preferences clips focus at 400%, #472) and TL-2 failed (Timeline rationale count disagrees with the chain, #471). Remaining manual checks are #473. No runtime fix or deployment; no release pass. See [verification record](implementation/465-accessibility-verification.md).

- **Independent CIP archive (#433)**: The document now streams without awaiting optional archive page one. Existing source cache, provenance, sanitation and archive pagination remain unchanged. Six stream tests and five production HTTP fixture combinations pass locally; release review only, not deployed. See [delivery contract](implementation/433-cip-archive-streaming.md).

- **Bare locale outcomes (#429)**: Non-indexable cookie-free chooser for known paths, real missing-route/profile statuses and production response/browser regressions implemented for release review. Not deployed. See [localization contract](localization.md#missing-routes-and-maintenance-429).

- **Weblate running-site screenshots (#463)**: Capture-only formatter recording, paired English fixture screenshots, rerun-safe API synchronization and a protected manual release job implemented for review. Live upload awaits the #461 component and masked/protected CI token. Not deployed. See [capture contract](implementation/463-weblate-screenshots.md).
- **Production sitemap (#431)**: Every public page, built hourly by the queue and served from a saved copy (#818), production-only serving, origin robots reference and read-only edge/destination checker. #430 canonical policy is on the release branch; production/Cloudflare rollout acceptance remains pending. Not deployed. See [operation contract](implementation/431-production-sitemap.md).

- **Weblate language reviewers (#462)**: Reviewer register in `frontend/scripts/weblate/reviewers.json` and `pnpm weblate:reviewers`, which keeps one single-language Review team per language in Weblate and checks each reviewer can approve only their own language. The six teams exist in Weblate, empty; every language awaits Darlington naming its reviewer. See [reviewers](localization.md#community-translation).

- **Preview indexing (#428)**: Environment-scoped public response headers for Gateway and legacy ingress are implemented for release review. Production retains per-page exclusions; live deployment SHA and HTTP smoke evidence remain rollout gates. See [policy contract](specs/preview-indexing.md).

- **Automatic Impact actions (#457)**: Read-only counted-action rows, shared cast/count pagination, separate option summary and null vote provenance implemented for release review. UI adoption/strings remain #333 and governance/live checks remain #466/#455. Not deployed. See [integration record](implementation/457-automatic-impact-actions.md).

- **Phase 8 translation drafts (#336)**: Machine-drafted German, Japanese, Swahili, Vietnamese and Simplified Chinese for every remaining Timeline string, so no Phase 8 namespace carries English-copy exceptions. Drafts await native-speaker approval in Weblate (#461–#463); reviewers and dates are recorded on #336.

- **Home recent activity (#450)**: Shared Timeline entries, seven-item public SSR/hydration, sticky epoch headings, accessible DRep identity and 17 responsive browser journeys implemented for release review. No paging, deployment or merge. See [integration record](implementation/450-home-timeline.md).

- **Committee epoch state (#440, blocked Draft)**: Network-keyed complete snapshot storage, atomic internal ingestion and two-query tally reads with hot-key lineage are implemented. No approved historical producer or live backfill; mainnet semantics and six explorer comparisons remain blocked. Not deployed. See [committee integration](implementation/320-governance-tallies.md#committee-epoch-integration-440-blocked-draft).
- **Tally rows (#328)**: API-listed voting bodies now supply sentences and decorative bars on full Votes and Impact cards, with the same rows on submitted-action cards. Historical completeness remains in #440–#442; not deployed. See [implementation](implementation/328-tally-rows.md).
- **Seated committee counts (#438)**: Nullable Yes, No (including non-voters) and Abstain counts now use the percentage denominator’s membership. API/type extension only; production membership stays unavailable until #440, and the row adoption is recorded under #328. Not deployed. See [tally contract](implementation/320-governance-tallies.md).

- **Shared value formatters (#326)**: Context-aware ada, date/epoch and named-zone times, reactive browser preferences, hydration-safe defaults and existing-screen adoption implemented for release review. No deployment. See [contract and legacy inventory](implementation/326-shared-formatters.md).

- **Profile signing/submission (#316)**: Scoped persisted receipts, guarded wallet/offline signing, quiet reconciliation, separate confirmation/publication states and exact draft retirement implemented for release review. Timeout is provisional; live rejection/expiry evidence is unavailable and never guessed. Real-wallet/AT acceptance #318, language approval #317 and Penpot parity remain open. See [operation contract](implementation/316-profile-submission.md).

- **DRep Notes API (#339)**: Ten-card cursor list, session-only visibility, owner filters/counts and database-aggregated Notes in numbers implemented for release review. UI integration stays #345/#335 and live Preview/wallet acceptance #355. Not deployed. See [API contract](implementation/339-profile-notes-api.md).

- **Preferences dialog (#325)**: Seven immediate-save controls, reset/Undo, storage recovery, account/mobile entries and locale-remount recovery implemented for release review. Link destinations #324/#424 and translations #336 remain separate. See [dialog contract](implementation/325-preferences-dialog.md).

- **External handoffs (#324)**: One network-aware URL builder, reactive explorer links, independent governance-view selection and safe external-link semantics. Internal governance-page availability stays off until #424. Nine explorer routes require human browser verification before merge. See [handoff contract](specs/external-handoffs.md).

- **Claim proof on 2.0 (#469)**: `POST /dreps/new` claims only for the session stake key after a one-time challenge signed by the DRep key and checked on the server; profile edits and note writes require the verified owner. This is the shared claim proof #313 waits on. Preview acceptance (owner claims the #464 test DRep, a second wallet is refused) remains open.

- **Profile ownership (#307)**: Six-state band, scoped draft notice, confirmed local-only discard, and workflow links implemented. The inline editor and sidebar are no longer rendered. Edit opens the linked DRep in #311's rechecked editor; #313 owns Claim completion. Penpot parity, community copy and live wallet acceptance remain open. See [integration contract](implementation/307-profile-ownership.md).

- **Delegators (#308, blocked Draft)**: Shared table/cards, stake-address copy and voter links, URL paging/sorting and recovery implemented. Authoritative epoch/date and server epoch sorting, amount semantics sign-off and live-chain acceptance remain blocked. No deployment. See [contract](implementation/308-delegators.md).

- **Note read access (#338)**: Session-only global feed and single-note permissions, current chain delegation, claimed-profile ownership, readable totals and ten-note cursor pages implemented for release review. Provider failures withhold restricted notes explicitly. Global UI/summary and other note routes remain separate tickets; not deployed. See [read contract](implementation/338-note-read-access.md).

- **DRep timeline API (#321)**: Whole-epoch event paging, strict epoch cursors, session-derived note previews, record boundaries, origins, exact daily bundles and unfiltered figures implemented for release review. Historical per-wallet stake changes, complete timeline freshness/history and live acceptance remain blocked; not deployed. See [contract and limitations](implementation/321-timeline-api.md).

- **Directory acceptance (#300, in review)**: 24-row production fixtures, desktop/phone discovery journeys, whole-page axe, browser-composited contrast and a separate public Preview audit. Native zoom/text-only, VoiceOver/NVDA, #298 restoration and stable live Preview verification remain release gates; merged to `release/2.0.0`, not deployed. See [acceptance evidence boundaries](implementation/300-directory-acceptance.md).

- **Site preferences (#323)**: One sparse versioned seven-field browser store, memory-only recovery/retry/reset, tab synchronization and shared theme/language writers implemented for release review. Dialog #325, links #324 and formatters #326 remain separate. Not deployed. See [store contract](implementation/323-site-preferences.md).

- **Directory localization (#299, in review)**: Complete draft directory catalogs, ICU plural/placeholder coverage, consistent German voting-power terminology and original-language DRep names. Native-speaker names/dates and wallet/GovTool terminology verification remain pending; merged to `release/2.0.0`, not deployed. See [localization contract](implementation/299-directory-localization.md).

- **Governance tallies (#320, blocked draft)**: Shared action/body rules, historical parameter reads and vote-fact enrichment implemented. Complete historical evaluation distributions, committee state, governance sign-off and Preview/mainnet comparison remain blocked; no deployment. See [implementation contract](implementation/320-governance-tallies.md).

- **Edit profile (#311)**: Details and links share one Field/RHF/Zod form, with shared-limit validation, local image selection, scoped draft recovery, owner/access states, locale-preserving legacy redirects and shared leave protection. Implemented for release review, not deployed. Review/Advanced/hosting remain #314/#312/#315; native-speaker, real-wallet and screen-reader acceptance remains #317/#318. See [implementation and local checks](implementation/311-profile-edit.md).
- **Profile drafts (#310)**: One draft store keyed by account, DRep, network and schema version; Save draft uploads and signs nothing and reports saved only after the write; drafts from before 2.0 are discarded once. The Edit and Review pages stay #311 and #314, the hosting step #315. Not deployed. See [draft store](implementation/310-profile-drafts.md).
- **Voter overview (#309)**: Shared public frame, locale navigation, honest current delegation/history states, two header figures, copy and privacy semantics implemented for release review. Verified lifetime totals and shared DRep-navigation adoption remain blocked on #303/#304; Impact content remains #333. No deployment. See [contract](implementation/309-voter-overview.md).

- **Public profile (#305)**: Reusable identity/details/figures/treasury components and server-rendered published biography implemented for release review. Historical treasury/live-stake/delegator metrics remain upstream-unavailable; Penpot parity, translations and live Preview acceptance remain open. See [implementation notes](implementation/305-public-profile.md).

- **Profile states (#306)**: Independent chain/detail loading, absent/failure/malformed metadata, retry, initials, retired/script/automatic variants and pre-stream HTTP status handling implemented on the current release baseline. Draft pending #304/#305 frame/profile integration, #329 automatic Timeline and Penpot parity. See [implementation notes](implementation/306-profile-states.md).

- **DRep voting record API (#319)**: Registration-scoped missed actions and closed totals, combined filters, five-row paging, chain rationale/time provenance, replay-safe replacement and typed compatibility consumers implemented for release review. !654 supplies profile parity; Preview gateway/GovTool acceptance remains. Not deployed. See [API contract](implementation/319-drep-votes-api.md).

- **Profile API (#303)**: Since-registration closed-action participation, explicit current delegation provenance, nullable balances, share totals and previous-epoch voting power merged for release review. Historical vote-at-ratification totals and previous live-stake/delegator snapshots remain blocked; not deployed. See [contract and limitations](implementation/303-profile-api.md).

- **Directory ID controls (#295)**: Row-local two-second copy confirmation, accessible full-ID panel, clipboard-failure recovery and draft six-language strings. Integrated with #294; community translations stay #299 and Penpot parity remains unverified. Not deployed. See [ID contract](implementation/295-inline-drep-id.md).
- **Your DRep in the directory (#297)**: Credential-based row/card marker and off-page profile note implemented for release review; existing account isolation and confirmation refresh regression-tested. Preview wallet and community translation checks remain. See [notes](implementation/297-directory-your-drep.md).

- **Directory recovery states (#296)**: Loading, page transitions, query-aware empty results, retryable errors, stale provenance and unavailable-name warnings implemented for release review. Translation/community review remains #299; Penpot parity and human screen-reader acceptance remain open. Not deployed. See [state contract](implementation/296-directory-states.md).

- **Responsive directory list (#294)**: Table/card layouts, identity and status badges, automatic-option theme, exact figures, stable profile anchors, URL heading sorting and list-focused pagination implemented for release review. Penpot comparison, community translations and real screen-reader acceptance remain; not deployed. See [implementation notes](implementation/294-responsive-directory.md).

- **Directory governance figures (#292)**: Five figures above the DRep list (active / registered DReps and voting power shared with the home Governance Outlook; voting power concentration, addresses delegating to DReps and DRep turnout from #290), folded to two on a phone, with the source and update line. Stale variant stays #296; community translation review stays #299. Not deployed. See [figures contract](specs/directory-figures.md).

- **Directory frame (#291)**: Public server-seeded list, localized metadata/frame, live count and URL-only state implemented locally. Existing metrics, toolbar and rows remain for #292–294; community translation review stays #299. Not deployed. See [directory frame contract](implementation/291-directory-frame.md).
- **Directory search, filters and sort (#293)**: Shared 2.0 controls in place of the MUI toolbar: search with a clear button, a filter row from 1024 px, a Filters sheet with a pending total and removable chips below, and one sort select. Canonical/robots policy per list variant. See [notes](implementation/293-directory-toolbar.md). Penpot parity, column-heading sort (#294) and translation review (#299) remain.

- **DRep list provenance (#289)**: Shared cached public sync completion/snapshot epoch, raw chain epoch and metadata availability implemented for release review. No migration. First successful DRep sync and Preview stop-sync smoke check remain rollout verification; not deployed. See [provenance contract](specs/drep-list-provenance.md).

- **Remembered sign-in (#277)**: Boolean consent, 14-day/24-hour JWT and cookie lifetimes, expiry metadata and both sign-in paths implemented for release review. Depends on the cookie transport in #288; real Preview-wallet acceptance remains outstanding. See [lifetime contract](implementation/277-session-lifetime.md).

- **Cookie sessions (#288)**: HttpOnly cookie transport, session/logout endpoints, credentialed CORS, origin checks and frontend restoration implemented for release review. Configure allowed origins before deployment; real Preview wallet acceptance remains outstanding. See [session contract](implementation/288-session-cookie.md).

- **Browser-wallet sign-in (#275)**: Single-modal wallet choice, typed connection/signature/verification outcomes, recovery states and cancellation protection implemented for release review. Mocked wallet browser specs are active; real-wallet/screen-reader acceptance remains #287. Login-file redesign, persistence and translations remain separate. See [sign-in contract](implementation/275-wallet-sign-in.md).

- **CIP-1694 conversation archive (#267)**: All 753 original comments imported into a committed backend archive, paged in the reader with safe markdown and recovery, submitted for release review in [!610](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/610). Live Penpot parity and broader backend e2e infrastructure remain verification limits; not merged or deployed. See [archive contract](implementation/267-conversation-archive.md).

- **System pages (#269)**: Localized not-found, unknown DRep, section skeleton and retryable error states implemented inside the shared shell for release review. Community translation review remains #270; not yet merged.

- **Site-wide activity API (#262)**: Mixed public feed, bidirectional microsecond cursors, anchored opening, uncached polling head and opt-in UTC-day delegation groups implemented locally. Publication and concurrent operator index setup are pending; existing full-backend e2e failures remain. See [API contract](specs/site-wide-activity.md).

- **Reader and placeholder routes (#260)**: CIP reader relocated without redesign, known home fragments forwarded, and three localized coming-later routes implemented for release review. Home remains minimal until its redesign lands; reader redesign stays #266. See [route contract](reader-routes.md).

- **Governance Outlook API (#261)**: Additive metrics, stored stake provenance, lifecycle counts and optional Koios treasury source submitted in [!599](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/599) and verified locally. Indexer-owner source confirmation and deployed same-epoch/lag checks remain. Not yet merged. See [API contract](specs/governance-outlook-metrics.md).

- **Shared footer (#259)**: Dark, localized Explore/Elsewhere/Project footer submitted in [!595](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/595), with responsive and contrast coverage. Notes remains disabled pending #338 and #410. Not yet merged. See [footer contract](footer.md).

- **Header navigation (#256)**: Responsive desktop navigation, Home icon, Proposals/Learn menus and six-language language/theme switches implemented locally. Mobile drawer contents (#258), notification/wallet redesign (#257) and new destination pages (#260) remain separate. See [header contract](header-navigation.md).

- **Shared locale shell (#255)**: Header/footer/main ownership, skip link, responsive grid and shell route checks merged in !591. Later-ticket heading dependencies remain outstanding; not complete. See [shell contract](shared-shell.md).

- **Frontend CI checks (#368)**: `test_frontend` runs formatting, lint, application/Cypress type checks and Vitest on release/2.0.0 merge requests and pushes after merge. The dev rollout needs a separate MR adapted to its older toolchain; no project merge setting is changed. See [CI contract](specs/frontend-ci-checks.md).
- **Shared Lucide icons (#250)**: A typed `Icon` component with 16/20/24 px sizes, accessible labels and inherited colour is implemented for new UI. Existing screens migrate in their redesign tickets; pending merge into `release/2.0.0`.
- **Navigation and data components (#254)**: Tabs, Breadcrumbs, Menu, Pagination, Table and the Modal frame built on UI SDK with the token utilities, keyboard/focus/axe tests and both themes on `/en/dev/components`. Awaiting merge and a visual check against the Components boards. See [shared UI controls](ui-components.md).
- **Actions and form controls (#252)**: Button, Icon button, Link, Field, Search field, Select button and Filter chip built on UI SDK with the token utilities, keyboard/disabled/pending/error and axe tests, and a development-only `/en/dev/components` page in both themes. Awaiting merge and a visual check against the Components boards. See [shared UI controls](ui-components.md).
- **Localization foundation (#251)**: Six locale routes, cookie-free URL/stored/browser language precedence, English message fallback and shared next-intl formats implemented. Awaiting merge and release smoke checks; screen translations and the complete preferences store remain in their own tickets. See [localization contract](localization.md).
- **Browser CI (#366)**: Production Chrome job, fixture-only API traffic, three ticket-linked quarantines and offline lifecycle/configuration guards implemented for `release/2.0.0`. Separate `dev` port and runner-side timing/failure-artifact verification remain. See [browser CI contract](specs/browser-ci.md).

- **Release 2 dependency refresh (Draft)**: Current direct dependencies, Node 26 LTS, modern framework/query APIs and scheduler conversion are prepared. TypeScript 7 awaits parser support. Strict React Compiler lint passes; wallet signing and queue preview QA remain. See [upgrade notes](dependency-upgrades-2.0.md).
- **Design token bootstrap (#246)**: Semantic CSS roles, legacy colour aliases and non-breaking spacing/radius/layout utilities implemented with reproducibility and Tailwind compilation tests. Awaiting merge and manual visual rollout checks.
- **Contabo IPFS migration (#244)**: Authenticated cluster REST transport, gateway reads and obsolete-setting deploy guards implemented. Dedicated credentials, Blockfrost rotation and preview/production rollout with three-peer verification remain operator prerequisites. See `docs/specs/05-contabo-ipfs.md` and `docs/ipfs-contabo-rollout.md`.
- **Internal Cardano API routing**: Backend and queue clients and Helm network selection implemented; gateway credential setup and in-cluster compatibility smoke checks remain operator rollout prerequisites. See `docs/specs/03-internal-cardano-api.md` and `docs/cardano-api.md`.
- **Budget Proposals freshness (issue #226)**: The page now identifies the 2025 archive and warns when data is older than 90 days. MR !478 targets `dev`; Catalyst Explorer refresh remains tracked in its own work item.
- **CNPG Database Migration**: Migrating from deprecated Bitnami postgresql-ha to CloudNativePG. Helm templates done, CI wired. Pending: operator cutover (retrieve voltaire password → update GLOBAL_ENV_FILE → run migration Job → remove Bitnami release). See `docs/specs/02-cnpg-database-migration.md`.

### Backlog (Pending Specs)

- Add testing framework integration (Jest configuration) across all monorepo apps to support TDD workflow.
- [Add upcoming features here]

### Completed

- **Governance Indexer Stabilization**: Fixed rollback loops and corrected Preview epoch anchors.
- **Apex Domain Routing**: Implemented Traefik Middleware redirect from `1694.io` to `www.1694.io`.

- #253: shared status/feedback primitives and the info bubble implemented with UI SDK; gallery, accessibility, focus and responsive browser checks added. Awaiting MR review and release integration.

## Ledger brand foundation (#249)

Implemented for release 2.0 review: shared logo components, header/footer logo
slots and browser/app metadata. See [brand usage and checks](brand-logo.md).
Full shell redesign and wallet network labels remain in their own tickets.

## Directory metrics (#290)

Implemented for release 2.0 review: concentration and six-epoch DRep turnout with coverage/provenance, unchanged distinct-delegator address count and a five-minute cache. See [contract](specs/directory-metrics.md). Deployed Preview data/comparison checks remain; no deployment performed.

### DRep tally distributions (#441)

Partial implementation: strict internal complete-epoch ingestion, provenance and
cached tally reads. Disabled and not accepted live. Approved historical activity
source, both-network backfill, voter-ID evidence, epoch sign-off and six explorer
comparisons remain blocked. See [implementation record](implementation/320-governance-tallies.md#complete-drep-snapshot-boundary-441-29-november-2026).

### Site-wide Timeline fields (#449)

Implemented for release 2.0 review: shared vote status/rationale references, bounded note previews, nullable chain epoch and enriched bidirectional paging regression coverage. No UI or deployment. Full backend app/claim E2E baseline failures remain recorded in the [implementation record](implementation/449-activity-timeline-fields.md).

- **Voter Impact totals (#456)**: Optional complete-source vote revision storage,
  authoritative lifecycle repair, seven-type boundary totals and exact enacted
  treasury sums implemented for release review. Disabled until both-network source
  retention/schema and Preview comparisons are verified. No live data or deployment.
  See [contract](specs/456-impact-totals.md) and [source](cardano-api.md#impact-totals-source-456).

### MUI Lab cleanup (#402)

The rebuilt Timeline no longer uses Lab. Remove its unused dependency and locked
package, retaining Material/Emotion for remaining legacy screens and the Lab
import ban. Regression guards cover dependencies and source imports, including
legacy-exempt files. Submitted for release/2.0.0 review; no deployment.
See [implementation contract](implementation/402-remove-mui-lab.md).

### Public Home snapshot (#435)

Implemented for release review: bounded concurrent public metrics/activity reads,
shared query hydration, dated figures or explicit unavailable text, retained
refresh data and production fixture/browser timing evidence. Directory/profile
SSR and private/account data remain out of scope. See the [contract](specs/435-public-home-snapshot.md)
and [verification](implementation/435-public-home-snapshot.md). No deployment.

### Note device drafts (#350)

Implemented for release review: exact account/DRep/network/note-scoped device
drafts, restore/discard, privacy status, storage-aware leave warnings and session
recovery. Reuses profile persistence and the shared navigation guard. Local
verification and remaining acceptance are recorded in
[the implementation record](implementation/350-note-device-drafts.md). No deployment.

### Wide Notes layouts (#353)

Implemented the shared wide-tier card grid, note/conversation columns, safe live Write/Edit preview and scoped note-dialog widths in [MR !779](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/779), targeting `release/2.0.0`. The review integrates the now-merged #352 deletion UI from !776 and adds wide deletion acceptance. See the MR for final local check results and readiness. No merge or deployment of !779. See [implementation and verification](implementation/353-wide-notes.md).

### Budget close snapshots (#373)

- Draft implementation: immutable close capture and poll result storage, final/pending readers and durable queue publication.
- Production blocked on a verified coordinated upstream close producer, complete poll membership and close-time power provenance. Historical Intersect 2025 stays pending.
- [Implementation and recovery rules](implementation/373-budget-snapshots.md).

### Notes acceptance checkpoint (#355)

Read-only Preview verification support and local regression evidence, not release
acceptance. The controlled real-wallet matrix, native screen-reader/mobile-browser
checks and deployed storage observations remain pending. The global Notes footer
stays disabled under #410. See the [verification record](implementation/355-notes-preview-verification.md).

### Budget proposals list frame (#376)

- Data-driven group/cycle frame, official logos, participation/related links, URL-only state and anonymous server-rendered archive snapshot implemented; MR review pending. Later toolbar/cards/summary/figures/mandate/translations/Preview acceptance remain with their own tickets.

### Budget cycle summary cards (#379)

- Preview follow-up: accept calendar-date source provenance as well as timestamps; replay the captured Intersect response through validation, the list page and browser filter checks. Verified locally; follow-up MR delivery approved, not deployed.

- Four API-selected cycle summary cards now occupy the #376 frame slot, with
  group/cycle-only reads, source comparisons, exact ADA and honest missing states.
  Local fixture and accessibility checks are recorded in the
  [implementation notes](implementation/379-cycle-summary.md). Live returns for
  unimported cycles remain gated by #371; translations and human Preview/wallet
  acceptance remain #389 and #390. MR review pending.

### Governance action analytics API (#485)

- Period-bounded submitted/type counts, outcomes, voting, timing medians and key
  figures, plus exact treasury proposal-deposit pots with independent freshness.
- Backend-only; the tab remains #491. No migration or new runtime setting.
- [Contract](specs/485-governance-action-analytics.md) and
  [verification/rollout](implementation/485-governance-action-analytics.md).

## Pulse epoch figures (#554)

Implemented for release 2.0 review: unfiltered current-epoch figures and the same
block on filtered head responses, with bounded epoch reads, exact lovelace,
source freshness and shared cache expiry. See the [API contract](specs/pulse-epoch-figures.md).
Cards remain #555; no deployment performed.

### Proposal comments (#388)

- Inline list/composer, one-level replies, server-derived publishing disclosure,
  GovTool re-entry, shared image control and per-text safe preview implemented
  on #475's reviewed upload branch. Draft delivery pending complete comment
  reads, immutable closed-cycle comments, shared Markdown spec reconciliation,
  and #475/#390 release evidence. No purpose enabled or deployment performed.
  See [integration notes](implementation/388-proposal-comments.md).

### Pulse small-delegation bundles (#550)

Implemented for review on `release/2.0.0`: the shared Timeline bundle has a site-wide summary, lazy paged members, DRep-scoped retry, and live summary replacement without moving an open list. See [the implementation and verification notes](implementation/550-pulse-small-delegations.md). Native-language, screen-reader and Safari acceptance remain in #552/#553; no release is implied.

### Shared Pulse design library (#551)

Implemented in Penpot for review: 635 native compatibility-variant mains, two `surface.note` colours and 2,718 linked parts across Pulse, Home and Timeline. [Draft MR !851](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/851) records remaining full-file validation and exact cross-variant propagation gates. No application code or deployment. See [the design contract](specs/ui-ux/551-pulse-library-contract.md).

### Pulse localization (#552)

Pulse five-language drafts and local locale checks implemented for review on `release/2.0.0`. See [the localization record](specs/552-pulse-localization.md). Native-speaker approval and Japanese/German screen-reader acceptance are pending.

### Voting bodies Analytics UI (#492)

- Four cards, all action types, action-level turnout and committee seats/terms consume #486 through the shared Analytics frame. English strings use the feature fallback; translation review and live-chain/native screen-reader checks remain #483/#484. No deployment.

### Analytics Penpot library (#488)

Native assets and relinking are implemented in [Draft MR !855](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/855): 26 shared variants plus mirror, 125 headers, 15,733 series references, six pixel-identical native comparisons. 665 of those references are translucent band/area fills bound to opaque data styles, which Penpot's colour sync would make solid; they must be unbound in Penpot before merge. Full-file native validation remains blocked; no application code or deployment. See [the authoring contract](specs/ui-ux/488-analytics-library-contract.md).

### Pulse build acceptance (#553)

Verification in progress, not accepted. [The acceptance ledger](implementation/553-pulse-acceptance.md) separates 11 passing fixture journeys from read-only live results: Preview epoch identity and no-script shared positions fail; paused polling also continues in a foreground browser. Mainnet Pulse returns 404. Safari, real assistive technology, db-sync, epoch-boundary/arrival timing, exact-board comparison and physical-phone performance remain open. No deployment or behavior change.
