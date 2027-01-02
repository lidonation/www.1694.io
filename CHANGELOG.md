# 1694.io Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [UNRELEASED]

### Added

- The API lists every project paid from a tracked treasury contract, and compares up to four of them: what was paid, scheduled, paused and cancelled in each currency, every milestone, the dated changes, and the governance action that approved it with its votes. A contract that does not add up gives a reason instead of figures. On the public API they are `GET /v1/treasury/projects` and `GET /v1/treasury/projects/compare` (#942)
- The public API and the tools for AI agents give the payments that left the treasury and the reserves before governance, with what each was for and its sources: `GET /v1/treasury/before-governance` and `get_early_treasury_payments`. The totals are those of the site, the two pots stay apart, and no address of a recipient is given. Both answer with an error until the Cardano gateway has these payments (#931)

## [v2.60.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.60.0) 2027-01-01

## [v2.59.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.59.0) 2026-12-31

### Added

- The Body of work tab suggests which repositories and apps the Intersect, AlphaGrowth and Cardano Builder DAO awards paid for, and more of the treasury withdrawals. This adds 52 links for 32 entities, each still waiting for a check
- The Body of work tab suggests which repositories the treasury withdrawals and Amaru awards of 15 entities paid for. Each one says that it still waits for a check
- An entity without an app on the cardano.org leaderboard gets links to cardano.org's guides on listing an app and having its transactions counted
- Proposals of the 2025 Cardano Budget show what their proposers wrote: the problem, the benefit, the deliverables, the people and time, the maintenance, their experience and their links
- Proposals of the 2025 Cardano Budget that were never funded show the ada they asked for, read from GovTool, and "No award on chain" instead of "Not imported yet"
- An entity's page shows how much of its awarded ada has been distributed, as a bar and a percentage. There is no bar when the two totals do not cover the same awards
- The footer links to every review screen for signed-in accounts on the reviewers' list, and to nobody else
- The public API answers with governance actions: `GET /v1/governance-actions` lists and searches them, and `GET /v1/governance-actions/{id}` gives one with its votes and the text its author wrote. `GET /v1/openapi.json` describes every route. It is not switched on yet (#901)
- The public API has a limit of 20 requests in 10 seconds and 5,000 in 24 hours for each client, and each answer says how much is left. Answers can be cached: for a minute while an action can still change, and for an hour once it is finished. A client that sends the `ETag` back gets a short "nothing changed" answer. Operators can turn the API on or off without a deploy, with the `public-api` setting, which is off. Requests are counted by route and result, without addresses or input (#902)
- The public API answers with DReps, votes, the constitution and analytics: `GET /v1/dreps` lists and searches DReps, `/v1/dreps/{id}` gives one and `/v1/dreps/{id}/votes` its votes. `/v1/governance-actions/{id}/votes` lists who voted on an action. `/v1/constitution` gives the text in force and `/v1/constitution/versions` every other version. `/v1/analytics/…` has the figures on governance actions, delegation, voting bodies and DReps. A name that does not match the chain is marked, and a missing figure is null with the reason. It is not switched on yet (#903)
- The public API also gives the entities with their awards and proposals, the funding groups and their cycles, budget proposals with the result of their poll, treasury totals by epoch, and surveys with their final result. Each amount keeps its own unit, and names its source and the day it was read. Wallets, email addresses, voters and single survey answers are not in it (#904)
- A page for developers at `/learn/api` explains the public API and lists every endpoint, with examples in cURL, JavaScript and Python, a filter, and a form that sends a real request. Over the limit it counts down until you can send again. It follows the site's theme, reads the endpoints from the API of its own deployment, and says so while the API is off. The introduction is in all six languages; the endpoints are in English (#905)
- Opening 1694.io without a connection shows a page in your language with a retry button instead of the browser's error, also in the installed app. A banner says when you are offline, and "A new version is available" lets you choose when to load a new release, after asking about unsaved work (#895)
- A daily job reads a year of commits and versions from GitHub for the code that belongs to an organisation in the entity catalogue. It covers public repositories and their default branch, leaves out forks, and keeps the last figures when GitHub cannot be read. Nothing shows on the site yet (#888)
- A daily job reads the transactions and rank of every app on the cardano.org leaderboard, over 30 and 365 days, and keeps each dated snapshot. The 30-day history since January 2026 is included. Nothing shows on the site yet (#889)
- Each milestone on a proposal or governance action page has a part that opens to show why it was paid or paused: its acceptance criteria, the evidence with links, who approved it and when, and the reason for a pause. The text comes from Sundae's treasury site and carries the date it was read. Evidence that is not required is told apart from evidence that is missing (#875)
- One request returns an entity's body of work: its repositories and apps with the awards linked to them, the awards without linked work, the totals of each funding source and the date each source was read. Nothing shows on the site yet (#890)
- Every entity has a Body of work tab. It shows how much its apps are used on Cardano, what each funding source gave it, and its code with the awards linked to it and a year of commits. Awards can be filtered by source, any one week can be read out, and each source has the date it was read (#891)
- People who manage an entity can suggest a missing repository or app from its Body of work tab, with the award that paid for it, or report a wrong link to an award. A reviewer at Lido Nation decides in the Ties queue. Nothing shows before that, an approved change is on the Record tab, and the manager is told either way (#892)
- Pulse and the home page show when a treasury contract pays milestones, pauses or resumes them, returns money to the Cardano treasury or sends it out directly. Each item has its amount, its project and its transaction, and links to the governance action when the match is confirmed. Test projects and very small sends are left out, and no notifications are sent (#876)
- Treasury analytics shows what the treasury contracts received, paid to vendors, sent out directly, returned and still hold, for each epoch, with ada, USDM and USDCx apart and a table of every figure. It says how much of the enacted money these contracts received, and names any contract whose figures are not available (#877)
- The entity catalogue records the public code and cardano.org leaderboard apps of all 173 entities, each with the page that proves it. Where we found none, it says when and where we looked, so that differs from an entity nobody has checked. The Body of work tab shows the code and apps; that nothing was found does not show yet (#893)

### Fixed

- The home page no longer falls back to a slower load when a treasury donation, survey or budget ballot is among the latest activity
- The voting center shows each action's title, type and requested ada when you cast votes, instead of its transaction hash
- An entity's page shows the ada each treasury withdrawal asks for
- An entity's page shows its awarded total once, and large amounts no longer break in the middle of a number
- The Orion Fund withdrawal of 50 million ada is shown as Draper Dragon's, which runs the fund and now has its own page and logo. The Cardano Foundation stays on it as administrator only

## [v2.58.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.58.0) 2026-12-29

## [v2.57.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.57.0) 2026-12-29

### Added

- The Cardano entities directory shows what each organisation was awarded by every program together: treasury withdrawals, off-chain funding programs and Project Catalyst. There is one amount per currency, such as ada, US dollars and USDM, and nothing is converted. The card says when an amount is not published or not included. "Most ada awarded first" orders by these totals, and dollars decide between entities with the same ada. An organisation's page shows the same totals above its other figures, in place of the separate "Paid in USDM" card
- The entity catalogue can record which GitHub organisations, repositories and cardano.org leaderboard apps belong to an organisation, and which award paid for each. A link is suggested until a named reviewer confirms it. Nothing shows on the site yet (#886)
- The API lists every award an organisation has received in one answer, `GET /entities/:slug/awards`: treasury withdrawals, Intersect grants, AlphaGrowth grants, Cardano Builder DAO rounds, Amaru agreements and Project Catalyst. Each source has its own total in each currency, and an amount that is not published says so (#887)
- The vendor on a budget proposal card shows its logo, or its initials where no logo may be shown, and links to the organisation's page. A vendor without a page here stays plain text
- Proposal pages, treasury withdrawal pages and the off-chain proposals of an organisation's page show what was requested, awarded and distributed. A missing amount says why instead of showing zero. `GET /entities/:slug` and `/entities/:slug/proposals` return the three amounts as `funding`

### Changed

- A link to a place on the same page, such as a table of contents, scrolls there smoothly on every page with the motion the site uses elsewhere, instead of jumping. Links from an error to its field, the arrows between changes in the constitution comparison and the button back to the top of a list move the same way. Scrolling, tapping or pressing a key stops it, and with reduced motion links still jump
- Every amount of money is drawn by one component, bold and in the site's typeface, with two looks: a headline figure, and an inline amount that keeps the size of the text around it. Donation choices and network fees read ₳ 5 instead of 5 ADA
- Spacing, corner radius, colours, text sizes and breakpoints come from the design tokens, and a test keeps it that way

### Fixed

- Pages no longer throw away and redraw a part when the sign-in check answers before that part is ready. It affected the DRep list, surveys, the Voting Center and other pages that show sign-in state since 2.56.0 (#907)
- The Cardano entities directory opens faster. The server read the whole list of a funding round again for every proposal in it, which also held up other requests; it now reads each round once. Treasury and Project Catalyst amounts are answered from the last read while a newer one loads
- When two entity entries are merged and only the one that goes received a withdrawal the other administers, the merged entry keeps it as received (#886)
- The sections of an organisation's page no longer touch each other
- Text whose style name did not exist, such as headings of the delegator record, has its size and weight back

## [v2.56.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.56.0) 2026-12-28

### Added

- An organisation's page shows what it was paid in USDM under its agreements, such as 791,390.75 USDM for Sundae Labs, beside its ada totals and never converted to ada. These agreements no longer turn the ada totals into "Not published". An organisation paid only in USDM shows that one figure, also on its card in the directory. AI agents get the amount with its currency (#884)
- 110 entities show their Project Catalyst proposals, up from 33. Teams without a group on Catalyst Explorer, such as zkFold, are linked proposal by proposal, and Snek Foundation shows what both Snek Labs and Snek Foundation proposed. Entities that already had a group also show their proposals that the group misses
- The page of a treasury withdrawal and of its proposal list every milestone of the funded project: its name, amount, state, date and transaction, with the time the figures were last read from the chain. A withdrawal tracked only as a whole contract shows what the contract received, sent out, returned and holds. One paid to an ordinary wallet says that no milestones are published (#871)
- The page of a funding group has a row for each of its treasury contracts, with what it received, paid to vendors, sent out, returned and still holds, in ada and in each token. A total over all of them counts money that moved between two of the contracts once. Rows link to the budget on Sundae where Sundae lists it, and otherwise to the contract's address in a block explorer (#872)
- An organisation's page shows what its projects were paid in ada and in each stablecoin as separate amounts, and the treasury contract of an organisation that has its own. A project that covers several of its actions is counted once, where the total used to read "Not published". A project shared with others is listed whole, labelled as shared, and is in no total (#872)
- The budget proposals CSV has five new columns at the end: the currency, full price and paid sum of an Amaru contributor agreement, and the dollars a Cardano Builder DAO member asked for with the dollar price of ada at payout (#885)

### Changed

- The roadmap page counts new features and fixes in one card, with the split below the total, and shows the hours logged in the chosen period next to it
- Budget proposal cards stand two to a row on wide screens instead of three, so payment lines and recipient addresses have room
- The Git log on the page on how 1694.io is built lists every commit of the chosen day in a box that scrolls, so a busy day no longer makes the page long

### Fixed

- The Constitutional Committee tab on an action's votes page lists every seated member and their vote on the live site, from the same committee the action's tally uses. It said the committee could not be read (#882)

## [v2.55.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.55.0) 2026-12-28

### Added

- The page on how 1694.io is built has a Git log: a calendar with a square for every day, darker with more commits, that follows the page's period buttons. Choosing a day lists its commits with links to GitLab
- The bottom of every page names the release and build that is running, across from the independence line
- The treasury tracking job checks that each contract's money in equals its money out plus what the chain says it holds, in ada and in every token. Slack gets one message when a contract stops balancing and one when it balances again (#869)
- What a treasury withdrawal paid, what is scheduled, paused or cancelled, and what came back are read from the chain every 15 minutes, in place of figures typed in on 19 November 2026. Governance actions, budget proposals, entities and funding rounds give the same amounts. A figure that cannot be read says why, and is never shown as zero (#870)
- The Cardano Builder DAO page lists every funding request its members made in rounds 1 and 2, paid or not, with the dollars asked for, the member vote, the outcome and the organisation behind it. Round 2 shows the ₳355,810 the DAO returned to the treasury. AI agents that read a budget proposal get the same vote and outcome

### Fixed

- A selected period or filter button stays readable while the pointer is over it
- The address of a survey that does not exist answers 404 instead of a normal page, and so does an address that cannot be a survey. A survey that could not be read is kept out of search results for that response only (#879)

## [v2.54.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.54.0) 2026-12-27

### Fixed

- The page of an enacted treasury withdrawal says that 1694.io matched it to its vendor projects, and names a vendor by its current entry after two entries are merged. On Preview, where no treasury contract is tracked, it no longer says that a match is missing (#866)

## [v2.53.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.53.0) 2026-12-27

### Added

- A page says how to connect Claude, ChatGPT, Claude Code, Codex, VS Code and other apps to the 1694.io tools, with what they can look up, what they cannot do, the limits and what is kept. It is at `/learn/ai-agents`, linked from the footer and the Sitemap page. While the server is off, the page says so. A new `/llms.txt` points AI agents to it (#860)
- The page of an enacted treasury withdrawal names the vendor projects it paid, or says that it is tracked at contract level, went to an ordinary wallet, or is not matched yet. A person reviewed every match, and an unmatched withdrawal is never shown as unpaid (#866)
- The page of an enacted governance action says whether it is still in force, partly in force or replaced, with links to the actions that replaced it and that it replaced. Search engines get the same answer. Parameter changes are followed parameter by parameter, and a committee update by the members who still serve (#840)
- A page says what each of the seven types of governance action does, who votes on it and whether it takes effect on chain, following CIP-1694 and the constitution. It is at `/learn/cardano-governance-action-types`. The type on an action's page links to its definition, and tells search engines which definition it means (#841)
- The About DReps page tells search engines that it explains what a DRep is, and the English roadmap page that it is about 1694.io itself. The project activity on the roadmap is not included, because it loads after the page (#835)
- The page of a survey tells search engines, including Google Dataset Search, that its responses and tally can be downloaded as CSV files. Sealed answers are left out until they are opened (#836)
- The licence of the survey CSV files, CC0 1.0, is stated beside each download. It covers the compiled file, not question or answer text written by others (#836)

### Changed

- The lists of DReps, public notes, governance actions, budget proposals, surveys, entities and groups, and the sitemap, tell search engines which pages they list, in the order shown. A filtered or empty list, or one that could not be read, publishes nothing (#834)
- Production runs two copies of the API instead of one, so the API keeps answering when one copy crashes. Preview runs one copy instead of two

## [v2.52.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.52.0) 2026-12-26

### Added

- The tools at `api.1694.io/mcp` have a limit of 20 requests in 10 seconds for each client, with the time to wait in the answer, and a call ends after 20 seconds. Operators can turn them on or off without a deploy, with the `mcp-server` setting: on in Preview, off in production. Calls, errors and time are counted for each tool, and nothing a client sends is kept (#859)
- An AI agent in the browser can take the person to the page of a DRep, governance action, budget proposal, survey, entity, MBO, note or voter, in the language they are reading. It cannot open any other address, and with unsaved changes the usual warning comes first (#856)
- AI agents outside a browser, such as Claude or a code editor, can use the 1694.io tools at `api.1694.io/mcp`, without signing in. They read public data only and get the same answers as in the browser (#858)
- AI agents can quote the constitution in force word for word, read the CIP-1694 discussion, follow recent governance activity, and get the headline figures of each analytics page and of the 1694.io project. Delegators are never named, and a figure that is not available is never given as zero (#855)
- AI agents can look up one voter by stake address: which DRep it delegates to now and its latest four choices. Voters cannot be listed or searched, and the balance is not shown (#854)
- AI agents can list governance actions, read one with its epochs and votes, and see who voted on it and why (#849)
- AI agents can list the funded entities, read one with its awards, proposals, Catalyst funding and public record, and read a funding group with the figures of a round. Claims, managers and wallets are not shown (#852)
- AI agents can list surveys and read one, with what each role answered and whether the results are final, partial or still sealed. They can also read the notes that DReps share with everyone; private and delegator-only notes are never given (#853)
- AI agents can list the budget proposals and grants of a funding round and read one, with the DRep poll or ballot result, the number of comments and the age of the data. Voters are not listed (#851)
- Operators can turn the browser agent tools on or off without a deploy, with the `agent-tools` setting. It is on in Preview and off in production. While it is on, pages send the token that enables WebMCP in Chrome (#847)

### Changed

- The CIP-1694 page tells search engines who wrote the comments it opens with, when, and where the original is on GitHub. Note responses and budget proposal comments are not included, because they load after the page (#832)
- The constitution page tells search engines which version it shows, where the original is and whether the ledger confirms that it is in force. A comparison, or a text that could not be read or does not match its hash, publishes nothing (#833)
- The page of a public DRep note tells search engines it is an article by that DRep, with its title, publication and edit dates, language and tags. A note for delegators or only its author publishes nothing (#831)
- A note's own page shows the date it was published, as the public notes list does. It showed the date it was first saved, which is earlier for a note that began as "Only me" (#831)
- A note that began as "Only me" no longer says "Edited" on its own page or in the public notes list just because it was shared. AI agents are not told that it was edited either (#831)
- A note's own page shows each tag once and no empty tags, as the lists of notes do (#831)
- The page of a survey tells search engines what it asks, with its title, description, questions and closing time. Options and answers are never included, and a survey that is invalid or could not be read publishes nothing (#830)

### Fixed

- A program on Cloudflare Workers can no longer get around the limits for each visitor by inventing an address, and is no longer refused because of its own. This covers `/mcp` and, where the proxies are configured, feedback, entity disputes, translation sign-up and handle lookups (#859)
- The constitution page shows the text of a version that has no number yet, such as the one in force on Preview. It said that the text could not be loaded (#833)
- The API answers 400 for a mistyped voter ID or a stake address of another network, and 503 when the chain data cannot be read, in place of 500 or "not found". The voter page then says "Voter not found" and no longer offers a retry that cannot help (#854)
- Vote rationales in the CIP-136 format show their text on the site, instead of saying that the file could not be loaded (#849)
- Opening many pages of treasury-funded entities at the same time no longer uses up the API's database connections, which could stop the API from answering
- A request that waits more than 10 seconds for a database connection now fails, so the API can recover by itself when all connections are in use

## [v2.51.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.51.0) 2026-12-26

### Added

- Email is a notification channel: connect an address in notification settings, confirm it from a link, and choose one email per alert or a daily summary. Every email has a one-click unsubscribe, and an address that bounces or complains is disconnected. It stays off until an operator adds its two secrets; see [the runbook](docs/runbooks/email-notifications.md) (#768)
- The rules every 1694.io tool for AI agents will follow: anonymous read-only requests, a fixed list of result fields, short results with a page link, and an error when a read fails. No tool is offered yet (#845)
- A browser with WebMCP, the way a browser's AI agent finds a site's tools, is offered the 1694.io tools on every page, in either version of WebMCP. Other browsers download nothing extra. There are no tools to offer yet (#846)

### Changed

- The page of a budget proposal tells search engines what was proposed, who submitted it and which funding group it belongs to. The page of a committee grant also says which committee awarded it, to whom and, when published, how much. A requested amount is never described as an award (#829)
- The page of a committee grant shows the requested, awarded and paid amounts in place of the dollar amount and contract type, which grants do not have (#829)
- The English page of an MBO, DAO or group tells search engines which organisation it is about, with its name, description, logo and official site. A group that is also a treasury-funded entity points to that entity, so it is one organisation and not two (#827)
- The profile page of a treasury-funded entity tells search engines which organisation, project or person it is about, with its name, description, logo and official links. Wallet addresses, claim status and fund figures are never included (#826)
- The home page and About DReps tell search engines that Lido Nation publishes 1694.io, with its name, address and logo. Pages about DReps, proposals, governance actions, the CIP and the constitution never name it as their publisher (#823)
- The home page, About DReps and the CIP-1694 reader describe themselves to search engines through one shared page graph, with the page title, its address and the language of its content. Pages that are not indexed or could not be read publish nothing (#821)
- The backend only answers requests: DRep names the chain search is missing are recovered by the queue pods, and a CI check fails when a timer or start-up job is added to the backend. Backend pods that start together apply each migration once, and Preview runs two of them. Until the first run after deploying, search does not find the recovered names (#815)
- Constitution texts, upload clean-up, budget comment images, interaction limits, DRep handles and the treasury cache are refreshed by the queue pods. A run that could not do its work shows as a failed job on the queue dashboard (#814)
- Action surveys are published on chain by the queue pods wherever `VOTING_CENTER_WALLET_SECRET` is set, and every run and transaction shows on the queue dashboard. `VOTING_CENTER_SURVEY_PUBLISH_ENABLED` is gone. After deploying, check that no old backend pod is left within 5 minutes. See [the runbook](docs/runbooks/survey-publishing.md) (#809)
- Share images are checked for changes by the queue pods that draw them. A change is drawn once whichever pod sees it, changes made during a restart are picked up, and a check that could not run shows as failed on the queue dashboard (#813)
- Entity decision emails and community feedback emails are sent by the queue pods, so mail that fails or is held back shows on the queue dashboard. Expired feedback contacts are deleted by a job of their own (#812)

### Fixed

- Governance Pulse finds a DRep's notes by either form of its ID. Notes signed with the older form were missing when the feed was filtered by the current one (#855)
- Pages open faster: Chinese and Japanese font styles load only on Chinese and Japanese pages instead of holding up every language, and page start-up no longer forces extra layouts
- Addresses without a language, such as `www.1694.io`, name their English page as canonical instead of telling search engines not to index them. Private, voter and filtered pages stay out of search results
- The backfill of DRep share images covers the whole directory; it stopped after 10,000 DReps (#813)

## [v2.50.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.50.0) 2026-12-23

### Added

- Every transaction sent from the site ends on its own confirmation page: poll answers, votes, vote batches, delegation, DRep registration and retirement, surveys, profile updates and rationales. It shows the block, the confirmations up to 20, an explorer link and what to do next (#820)
- A small tracker follows a sent transaction on every page until it settles, and survives a reload (#820)

### Changed

- Transaction links in the Voting Center open the block explorer chosen in Preferences (#820)
- A survey the network refused comes back filled in, ready to sign again (#820)
- A survey page opens on its result: one sentence saying which answer leads and among whom, then a table with a row per role
- Voting Center polls are titled by the name of their governance action and link to it
- Who answered shows each answer in its row when a survey has one question, and marks your own; how answers are counted and the on-chain record fold away

## [v2.49.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.49.0) 2026-12-23

## [v2.48.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.48.0) 2026-12-23

## [v2.47.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.47.0) 2026-12-23

## [v2.46.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.46.1) 2026-12-22

## [v2.46.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.46.0) 2026-12-22

### Added

- A searchable Sitemap page at `/sitemap`, linked from the footer (#817).
- `sitemap.xml` is now built hourly by the queue and served from a saved copy. It lists every public DRep, governance action, budget proposal, group and entity page, and governance action pages can be indexed (#818).
- Each survey is on one page: results under every question, who answered and the on-chain record, with the closing date and answer button in view on desktop
- Survey results open by stake when it can be read, with the plain count beside every weighted figure
- An Explore menu in the header that leads with live Pulse activity and links every public page, with a matching phone menu you can swipe away
- Preferences opens full width, with search, a filter for what you changed and Expand all
- New preferences: text size, reduce motion, open the AI drafting panel and remember pages you visit
- Site settings are also kept in one browser database, so they survive cleared local storage
- Views open the way you left them: charts or tables, constitution comparison, DRep group, editor mode and Voting Center order
- The site notice, footer links, notification settings and network parameters show from the browser's settings database while they refresh

### Fixed

- Transactions no longer use network parameters saved by an earlier visit and never refreshed
- Turning off "Remember pages you visit" also covers a page opened before preferences have loaded, or while they are being restored from the settings database
- A switch reached by keyboard in Preferences no longer sits under the sticky search
- Reduce motion also applies to the link that jumps to a proposal's comments
- Searching preferences works on devices set to Turkish

## [v2.45.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.45.0) 2026-12-22

## [v2.44.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.44.0) 2026-12-22

## [v2.43.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.43.1) 2026-12-22

## [v2.43.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.43.0) 2026-12-21

## [v2.42.2](https://github.com/lidonation/www.1694.io/releases/tag/v2.42.2) 2026-12-21

## [v2.42.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.42.1) 2026-12-21

## [v2.42.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.42.0) 2026-12-21

## [v2.41.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.41.0) 2026-12-21

## [v2.40.4](https://github.com/lidonation/www.1694.io/releases/tag/v2.40.4) 2026-12-21

## [v2.40.3](https://github.com/lidonation/www.1694.io/releases/tag/v2.40.3) 2026-12-21

## [v2.40.2](https://github.com/lidonation/www.1694.io/releases/tag/v2.40.2) 2026-12-21

## [v2.40.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.40.1) 2026-12-21

## [v2.40.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.40.0) 2026-12-20

## [v2.39.2](https://github.com/lidonation/www.1694.io/releases/tag/v2.39.2) 2026-12-20

## [v2.39.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.39.1) 2026-12-20

## [v2.39.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.39.0) 2026-12-20

## [v2.38.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.38.0) 2026-12-20

## [v2.37.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.37.0) 2026-12-20

## [v2.36.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.36.0) 2026-12-19

## [v2.35.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.35.0) 2026-12-19

## [v2.34.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.34.1) 2026-12-19

## [v2.34.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.34.0) 2026-12-19

## [v2.33.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.33.0) 2026-12-19

## [v2.32.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.32.0) 2026-12-19

## [v2.31.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.31.0) 2026-12-19

## [v2.30.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.30.0) 2026-12-19

## [v2.29.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.29.0) 2026-12-18

## [v2.28.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.28.1) 2026-12-18

## [v2.28.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.28.0) 2026-12-18

## [v2.27.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.27.0) 2026-12-18

## [v2.26.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.26.0) 2026-12-18

### Added

- Show ADA Handles in the account menu, on the voter page with About ADA Handles, and beside delegation targets.

## [v2.25.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.25.0) 2026-12-18

## [v2.24.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.24.0) 2026-12-18

### Added

- Add a Show or Hide preference for automatic ADA Handle display and lookups.

## [v2.23.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.23.1) 2026-12-18

## [v2.23.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.23.0) 2026-12-18

### Added

- Add opt-in Turbopack development, bundle analysis, and production parity checks while retaining Webpack as the default.
- Add backend verification of the default ADA Handle for stake and payment addresses without changing what the site displays.

## [v2.22.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.22.0) 2026-12-18

### Fixed

- Accept Adder vote events from script DReps. Adder 0.47 writes their IDs with CIP-129 header `0x33`; the backend refused the event with a 400, and Adder stopped, replaying it on every restart.

## [v2.21.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.21.0) 2026-12-18

## [v2.20.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.20.0) 2026-12-18

## [v2.19.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.19.0) 2026-12-18

## [v2.18.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.18.1) 2026-12-18

## [v2.18.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.18.0) 2026-12-18

## [v2.17.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.17.1) 2026-12-17

## [v2.17.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.17.0) 2026-12-17

## [v2.16.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.16.0) 2026-12-17

## [v2.15.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.15.0) 2026-12-17

## [v2.14.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.14.0) 2026-12-17

### Added

- Add an optional private Payload CMS release with isolated storage, editorial and operator roles, and recovery checks.
- Serve versioned runtime settings from the private CMS to the backend and frontend, with validated last-known-good snapshots, freshness reporting and fail-safe pauses. Off until an environment configures a source.

## [v2.13.4](https://github.com/lidonation/www.1694.io/releases/tag/v2.13.4) 2026-12-17

## [v2.13.3](https://github.com/lidonation/www.1694.io/releases/tag/v2.13.3) 2026-12-17

### Added

- Constitutional Committee members can draft and publish a rationale for their own Voting Center ballot.
- Add an opt-in deployed frontend smoke check and asset-cache incident runbook.

### Changed

- Load notification Markdown only when the inbox displays a message, so anonymous public pages download less JavaScript.

## [v2.13.2](https://github.com/lidonation/www.1694.io/releases/tag/v2.13.2) 2026-12-17

## [v2.13.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.13.1) 2026-12-17

## [v2.13.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.13.0) 2026-12-17

## [v2.12.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.12.0) 2026-12-17

## [v2.11.2](https://github.com/lidonation/www.1694.io/releases/tag/v2.11.2) 2026-12-17

## [v2.11.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.11.1) 2026-12-16

### Fixed

- Preserve script DRep IDs when loading profiles, Timeline activity, votes and delegators.

## [v2.11.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.11.0) 2026-12-16

### Added

- Show CIP-0179 poll activity in Pulse and verified delegator responses in DRep Timeline when enabled.

### Fixed

- DRep analytics shows dated indexed counts when the full snapshot is unavailable during sync.

## [v2.10.4](https://github.com/lidonation/www.1694.io/releases/tag/v2.10.4) 2026-12-16

## [v2.10.3](https://github.com/lidonation/www.1694.io/releases/tag/v2.10.3) 2026-12-16

## [v2.10.2](https://github.com/lidonation/www.1694.io/releases/tag/v2.10.2) 2026-12-15

## [v2.10.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.10.1) 2026-12-15

## [v2.10.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.10.0) 2026-12-15

## [v2.9.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.9.0) 2026-12-15

### Added

- Discover off-chain GovTool budget polls in Surveys and open their proposal page to answer.

- Signed-in creators can build, review and publish CIP-179 surveys with public or sealed answers and optional governance-action linking.
- Survey owners can cancel before the survey closes. Cancelled surveys and their responses remain visible, but no responses count.

### Fixed

- Survey detail validation keeps the bounded reveal-state contract without a duplicate key, and browser CI serves the same detail, hash-mismatch and unavailable fixtures as the focused survey runner.

- Browser CI shard contracts include the measured survey recovery-spec runtime and report shard loads without masking failures with an invalid assertion message.

## [v2.8.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.8.0) 2026-12-15

### Added

- Surveys page (`/cardano-governance-surveys`), listed third in the Proposals menu, the phone menu and the footer: every CIP-179 survey with its source, roles, questions, status and close, answers and linked actions; filters by status, who may answer, source, linked to an action and Created by me, a title search and three orders, all kept in the URL.

- On open CIP-179 surveys, eligible signed-in roles can fill in and validate an answer draft, explicitly skip optional questions, and add an optional public rationale. Review and signing are not yet available.

### Fixed

- Wallet role-picker browser checks follow the shared heading copy for voting and survey roles while verifying exact text and focus.
- Profile browser checks follow cursor-paginated delegators, including page boundaries and cached navigation.

## [v2.7.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.7.0) 2026-12-14

### Added

- Public CIP-179 survey reads for filtered lists, definitions, responses, tallies, cancellations, unreadable payloads, and hash-checked presentation documents.

## [v2.6.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.6.1) 2026-12-14

## [v2.6.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.6.0) 2026-12-14

### Fixed

- The constitution page shows the text of every version again: `ipfs://` anchors (constitution texts, DRep metadata, vote rationales, surveys and rationale links in notices) are read under the gateway's `/ipfs` path when `IPFS_GATEWAY_URL` is a bare host, and unreachable IPFS constitution texts are scheduled for the next retry run.

## [v2.5.5](https://github.com/lidonation/www.1694.io/releases/tag/v2.5.5) 2026-12-14

## [v2.5.4](https://github.com/lidonation/www.1694.io/releases/tag/v2.5.4) 2026-12-14

## [v2.5.3](https://github.com/lidonation/www.1694.io/releases/tag/v2.5.3) 2026-12-13

## [v2.5.2](https://github.com/lidonation/www.1694.io/releases/tag/v2.5.2) 2026-12-13

### Fixed

- Keep group cycle summaries and charts within the page’s h2/h3 heading outline.

## [v2.5.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.5.1) 2026-12-13

### Fixed

- Reuse Pulse event colors for the homepage activity rails and markers.

## [v2.5.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.5.0) 2026-12-13

### Changed

- Propose a budget proposals spec exception for unattributed Intersect 2026 treasury donations, pending spec-owner approval.

## [v2.4.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.4.0) 2026-12-13

### Fixed

- Show a tally unavailable message and a retryable Who voted card when an action’s votes cannot be read.

## [v2.3.2](https://github.com/lidonation/www.1694.io/releases/tag/v2.3.2) 2026-12-12

## [v2.3.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.3.1) 2026-12-12

## [v2.3.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.3.0) 2026-12-12

### Added

- Add DRep profile settings with metadata editing and wallet-signed retirement.

## [v2.2.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.2.1) 2026-12-12

### Fixed

- Allow Preview Delegation Analytics to show verified epoch-opening staked ADA from the gateway once the Preview pilot is enabled. Other delegation figures remain unavailable where the gateway has no equivalent.
- Keep Voting bodies analytics usable when gateway tallies are unavailable: show the known closed-action count and any available committee history without treating missing votes as zero.
- Clarify that the DRep Votes tab summary counts votes on closed actions only.

## [v2.2.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.2.0) 2026-12-12

### Fixed

- Keep the observed network live-stake figure inside the directory's mobile figures toggle, and clarify the supported browse sorts (infrastructure #109).

## [v2.1.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.1.0) 2026-12-12

### Changed

- Pages that read Cardano chain data load while the gateway's db-sync is catching up, instead of failing. The gateway now labels a tip more than 15 minutes old as stale rather than refusing it, and the home and analytics source line turns into a warning bar when the figures are stale. Committee sign-in, committee team actions and note-key publication still wait for a current tip.

## [v2.0.1](https://github.com/lidonation/www.1694.io/releases/tag/v2.0.1) 2026-12-12

## [v2.0.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.0.0) 2026-12-12

### Added

- Register a wallet-backed DRep on 1694.io with the live refundable deposit, optional IPFS profile, and wallet-paid network fee (#655).

- The delegator's Voting Center session names their DRep and the stake pool the wallet is staked with, and the Live tab says who sees the signal: "Your signal is shown to your DRep, … and your pool, …", or the DRep only when there is no pool (#652). The pool line for the DRep-only note option is ready for the signal screen. Who may signal is unchanged.

- Add backend rules for team draft review, script DRep survey proof, and native vote witness collection (#598). The team workflow is not yet exposed.

- Add a private Match column and agreement sorting to the DRep directory for eligible delegators (#592).

- Define the Voting Center CSV formats and note-privacy rules (#594). The downloads are not exposed until their data sources are ready.

- Show a Voting Center bell notice after the tenth sponsored transaction is confirmed. Chain and moderation notices have replay-safe rules but still need live event sources (#587).

- Add the private DRep match directory API and stable agreement sorting (#590); live use is gated on the maintained CIP-179 signal reader.

- Draft DRep profile scorecard (#589): since-registration participation and hash-verified rationale counts; historical delegator alignment is not yet available.
- Add the PostgreSQL rate-limit foundation for Voting Center notes and reports (#586). The signal and reporting routes are not yet wired to it.
- Voting Center DRep sentiment panel and notes views (#580): participation, confidence label, the three flags, headcount and stake by choice, other respondents and the per-epoch trend, plus browser-only note search, choice filter and ordering. The copy is in all six catalogs (non-English drafts await native review). Not mounted on any route until a maintained CIP-179 source is wired; see `docs/specs/580-sentiment-panel.md`.
- Voting Center **Your record** for delegators: compare counted answers with DRep votes and IPFS rationales by delegation period, with an alignment percentage and its count (#585).
- DReps can post, edit or remove a private 500-character reply after voting. The Voting Center prompts when their vote differs from a clear headcount lead and shows replies in Your record only to current delegators (#588; notifications tracked in #587).
- Define and test the browser envelope for DRep-only notes (#579): two-recipient, key-committed sealing and exact-byte anchor verification. Not yet wired to publishing or reading.
- Voting Center: review and sign saved DRep votes in deadline-ordered transactions packed against the live chain size limit; confirmed groups remain final if a later signature is declined.
- Read-only Entities Preview smoke checks for German and Japanese directory reflow and text contrast, plus signed-out access checks. The [acceptance record](docs/implementation/524-entities-preview-verification.md) lists the evidence still needed before claiming can be enabled (#524).
- Voting Center note-key foundations (#578): browser-only versioned DRep and stake key derivation; a disabled-by-default sponsored DRep announcement builder for metadata label 16941. Not enabled pending Preview wallet certification and private-note integration.
- Build the private “Ask us to tie an action” dialog and Ties review queue, with chain evidence, reasoned decisions and live Record/message previews (#619).
- Reviewers can find duplicate entity entries, compare them, choose which stays, and confirm the permanent merge (#622). The merge writes through the reviewer API from #621.
- DReps can vote from an action’s review and answer its survey in the same signed transaction, with a sponsored or self-paid fee, and change the vote until the action closes (#583).
- Merging two entries of the same organisation (#621): `GET /entity-review/entities/:slug/merge?with=` shows both side by side with the entry to keep (claimed, else older) and what blocks the merge; `POST /entity-review/entities/:slug/merge` `{into}` redirects the address that goes, moves its ties, managers, claims, links, changes waiting, disputes, figures and donor names, joins both Records with "Merged with …", tells every manager and audits the reviewer, in one transaction. New `entity_merges` table and merge-aware slug look-ups (migrations). See `docs/implementation/621-merge-entries.md`.
- Constitution reader and comparison in six languages (#609): the page chrome, metadata, link names and hidden change cues come from the shared locale catalogs under `constitution.reader`, while the constitution text, version names, headings, hashes and IDs stay in English and are marked `lang="en"`. The German, Swahili, Vietnamese, Japanese and Chinese strings are drafts awaiting native review ([checklist](docs/specs/609-constitution-localization.md)).
- Compare two Cardano Constitution versions with keyboard change navigation, folded unchanged text, and a shareable side-by-side layout (#607).
- CIP-179 survey index (#574): a queue job reads every label 17 survey, response and cancellation from db-sync's raw CBOR, the action links in verified CIP-108 anchors (`body.cip179`) and 1694.io note-key announcements (label 16941). Each response keeps its proof (required signer, native script or a vote on a linked action), the role check at inclusion and again after the end epoch, counted or excluded with the reason, and whether it is the newest for its role and credential. Rollbacks remove their rows and recompute the surveys they touched. Off until `CIP179_INDEX_ENABLED=true`; new `cip179_*` and `note_key_announcements` tables (migration). See `docs/specs/574-cip179-survey-index.md`.
- Linking a script address with a transaction, and the Plutus scripts queue (#521): every script return address on Linked wallets gets the cost first (fee, the refundable deposit where it applies, 1694.io charges nothing), then Issue the challenge, what to include with the exact label 1694 metadata to copy and the 7-day expiry, transaction found with its three steps and depth, linked by transaction, refused with why and what to do, and review by a person for a Plutus script. A Proof pending row reopens the same challenge without a new request; the page never asks a wallet for a transaction. Reviewers get Plutus scripts in its eight states with the script's CBOR, What to check and What this writes. See `docs/implementation/521-script-wallet-link-ui.md`.
- Wallet links by transaction for script return addresses (#520): the cost first (181,385 lovelace and the refundable ₳ 2 deposit where it applies), a seven-day challenge of exactly the spec 17 §8.4 metadata, and a queue job that finds the answer under label 1694 and checks it against the full transaction: in the window, one of the four kinds #519 proved on the return credential with a native script's own witness, and 432 successor blocks on Preview before anything is public. Refusals carry their own code; a rollback returns the link to Proof pending. A Plutus script waits in the new `GET /entity-review/plutus` queue for a person to publish or refuse it. Mainnet offers the route only once its depth is set.
- Reviewer screens to spec 18 (#615): Review with the number waiting in the account menus for allow-listed accounts; one `/review` area behind the counts call (not-found for everyone else) with the queue column, phone queue picker, breadcrumbs and titles; the decision panel with What this writes, the exact Record entry and words each person is told; Claims, Disputes and Changes waiting in their eight states, Changes waiting as one item per entity saved together; Plutus scripts, Ties and Entities in the column until their screens exist. English only. `/entity-review/changes` redirects to `/review/changes`, and the one-change review route is removed. See `docs/implementation/615-review-screens.md`.
- **MBOs & Groups verification (#537, incomplete acceptance)**: read-only Preview check (`pnpm --dir frontend test:mbo-groups-preview`) of spec 15's five journeys by mouse, keyboard and at 375 px, 320 px and 200% reflow, headings, the live result count, menu states, axe, group figures against budget records and Koios, and no reachable sample record. Preview `f0b2a5c2`, signed out: 31 of 35 checks pass; the cycle summary's h4 headings (#623) and the missing reported figures (#624) fail. The seven uncaptured r2244 Penpot boards are rendered with 0 text nodes outside their box. VoiceOver and NVDA not run. See [verification record](docs/implementation/537-mbo-groups-verification.md).
- Entities translation review (#523): one provisional directory term per language in the heading, breadcrumb and footer (a Weblate glossary term), translated Funded / Not funded labels on the sample profile while group-defined steps stay as written, a test that keeps verified/owner/submitter/author wording off linked-wallet statements in all six languages, Entities screenshots in the Weblate capture job and a 375 px German/Japanese fit check. The claim confirmation email is drafted in all six languages and uses a locale only once `CLAIM_MAIL_TEXT_APPROVED` lists it (for example `v1,de:v1`); otherwise it sends the approved English. Native review is pending.
- MBOs & Groups translation review (#536): one vocabulary per language for group, project, programme and administrator (now Weblate glossary terms), formal German, untranslated round and phase names, MBO screenshots in the Weblate capture job, a 375 px German/Japanese fit check in all six languages, and a pending native-review record.
- Paired group and entity pages link to each other (#535): minimal group identity without repeated biography, logo or website; every curated group pairing is reachable from the entity profile while funding figures and proposal lists stay on the group page.
- Entity review decision mail outbox (#613): claim, detail, wallet-link revoke, action tie/untie and dispute-close decisions queue a message in the recipient's language inside the same transaction as the decision. Delivery is off by default and reuses the claim Mailtrap STARTTLS settings; every locale and template needs its own wording approval, retries back off to one hour and stop after 24 attempts, and dispute outcomes are queued but not sent until address ownership is verified. See `docs/claim-mail.md`.
- Constitution texts (#603): `GET /constitution/versions/:id` returns a version with its text as parts, sections and blocks (headings, paragraphs, list items with their markers, table rows) and the result of its hash check (`match`, `mismatch`, `unreachable`) and source host. A background job fetches each anchor once through our IPFS gateway, checks it against the anchor hash and keeps it; failures and mismatches are retried with backoff and a mismatched text is still served. New `constitution_texts` table (migration).
- Constitution page fallback when the ledger cannot confirm the version in force (#611): spec 13 §7.1 (proposed) with prototype journeys and 32 Penpot boards, the `GET /constitution` view and request (no In force claim, history order and `?version=` kept through Try again, no other network's answer), and six-locale draft copy. The page itself is #605/#606.
- Constitution version history API (#602): `GET /constitution` lists every indexed new-constitution action newest first, plus the network's Conway genesis Interim, with friendly mainnet IDs, CIP-129 action IDs, document anchors, guardrails scripts and inclusive force ranges. The ledger's document and guardrails script together decide which version is in force; an unavailable or unmatched ledger answer marks none. Preview keeps its own history.

- Preview governance can read the current epoch directly from the db-sync gateway tip (`GOVERNANCE_TIP_GATEWAY`, off by default).

- Wallet linking by signed message (#518): exact challenge preview, wallet and offline signing, and clear results; no transaction.

- Manager-only Linked wallets tab (#517): seven states, method-safe action chooser, private attribution-review handoff, and withdrawal with a required public Record reason. Shared wallet rows, session-isolated private reads and six-locale draft copy; signing flows remain #518/#521.

- Naming a donation (#542): "Is this yours?", "Add your name" and "Manage your name" on the Donations table open the seventeen naming dialogs — sign in first, wallet did not pay, no name yet, choose name and donations with the live donor-line preview, replace a name, the signed message, waiting, named, cancelled, another address signed, expired, could not save, script and no-stake addresses, offline signing, and signature-free removal. Shared signed-message pieces for #518. English only; translations follow in #545.
- Entity Edit details tab (#515): the manager's form in two groups (checked before it shows; shows at once), waiting-since and public-value notes, words for what a save published and what waits, an announced 280-character count that refuses the 281st, a logo that needs its rights statement, unsaved-changes protection, and the reviewer's address-only changes-waiting queue (old beside new, approve or refuse with a reason).
- Donations table donor lines (#541): wallet-scoped names with proof context, stale confirmations, signed-in wallet badges, accessible copy and explicit unnameable deposits; responsive transaction/Paid from/whole-ada rows. Its naming entry points are #542's; translations follow in #545.

- Tallies read the Constitutional Committee directly from the gateway (#440): opt-in `COMMITTEE_GATEWAY` replaces the synced committee tables with the gateway's db-sync committee route per evaluation epoch, resolving rotated hot keys in every spelling, cached for closed epochs and unavailable rather than guessed when the gateway cannot answer.
- `COMMITTEE_GATEWAY` also moves an action's committee vote list and the voting-bodies committee series to the gateway, so no page mixes committee sources; an unanswered vote epoch leaves the committee unavailable instead of dropping rotated-key votes, and failed gateway reads are logged and retried after 15 seconds instead of on every request (#440).
- Entity dispute form (#513): anonymous private submission, five subjects, accessible validation, retained failure state, rate-limit retry timing and reference receipt. No profile mark is added; the declined-claim ownership entry selects the reconsideration subject.

- Group page funding process (#532): the model, the cycle menu writing `?cycle=`, state, sourced exact dates, ordered steps and how proposals are decided; "Cycle dates are not yet confirmed" without a selector or totals; PRAGMA's no-process panel with "Explore Amaru"; View budget records for the exact group and cycle (group only while dates are unresolved); a participation link only for an open cycle; unknown cycles removed with a notice. The detail API adds the participation link and each cycle's stale flag and poll threshold.
- Group pages (#531): identity in its entity-linked or full form, sourced relationships (Amaru ↔ PRAGMA), funding for own work with separate award, payment and delivery labels and evidence, and a "Where this comes from" aside that shares the grid from 1024 px and follows the content below it. The page heading takes focus on arrival.
- Build the MBOs & Groups directory with independent labelled filters, settled result announcements, two-column sourced group cards, historical-cycle qualifiers and PRAGMA’s not-applicable state (#529).
- Treasury donor lines (#540): wallet grouping, live current profile/entity names and links, proof dates and script/no-stake explanations in the public analytics response; retain flat paying addresses for one compatibility release.

- Entity wallet-link API (#516): the governance actions offered to a manager with each return address's kind, single route and reward account; the exact English stake-address challenge for an approved claimant's session; the full CIP-8 check through the shared bound store, kept apart from sign-in; offline signing on the same path; the seven link states and Last confirmed after 12 months; public links with the shared-address count; withdrawal and staff revocation with the reason in the Record. The script route remains #520.
- Entity detail edits (#514): manager-only immediate description/social publication, reviewer-controlled identity changes, immutable Records and private consented PNG logos.
- Entity profile ownership band (#511): private server-checked management and claimant states, owner-only navigation, safe owner-route fallbacks, and session/account rechecks.

- Add the MBOs & Groups directory API with name/alias search, independent kind and funding-role filters, entry counts, sourced model-specific funding cards, explicit historical/current scopes and PRAGMA’s no-process state (#526).

- Add the sourced group detail API, date-gated cycle selection, independent funding states and canonical recipient history (#527).

- Donor naming API (#539): private eligible names and donation cards, purpose/session-bound stake proofs, atomic batch naming/replacement, holder-only removal and safe audit logs. The shared challenge extension is available for entity wallet links (#516); no UI or public donor-line activation.

- Private entity claims API (#508): session-bound claim codes, expiring email confirmation, confirmed-only reviewer queue, atomic approval/decline audits and multiple-manager ownership. Email remains disabled pending wording, sender and confirmation-page release gates.
- MBOs & Groups route foundation (#528): catalogue-backed directory and group addresses, URL-only search/filter/cycle state, real unknown-group 404s and public sitemap entries.

- Entity reviewer foundation (#507): deployment-owned per-network allow-lists, hidden cookie-session review routes, action/proposal ties and atomic public Records with private append-only decision audits.

- Donor-name storage (#538): wallet-scoped source pointers, proof provenance, atomic replacement/removal and claim-ending cleanup. No public naming API or UI is enabled.

- Entity route infrastructure (#501): treasury-funded addresses, permanent legacy redirects, footer/mobile destinations, URL-state normalization, page-frame contracts and publication-gated sitemap support. Unbuilt entity pages return the site not-found response.
- Entity profile (#504): the public page of an entity at `/cardano-treasury-funded-entities/<slug>`: head with the status in words and mark, Profile and Record tabs, and Identity (every detail with its source and date), Governance actions, Off-chain proposals, Funds, Linked wallets, Also on 1694.io and Raise a dispute, with the side column from 1024 px. A group-entity shows one block in place of its proposals and figures. Loading, could not load (503), stale and unknown address (404) states; retired aliases redirect with 308. Published profiles join the sitemap.
- Shared Entities parts (#502): entity status (Not claimed / Claimed / Claimed · wallet linked, told apart by word and mark), initials tile, entity card, entity line, link block and the public linked-wallet row. The figure stub gains the entity's claim and link-a-wallet calls to action, a badge-only form for cards, and Not attributable beside it; an on-chain zero can say "The chain shows none."

### Changed

- Read governance action browse order and totals from numbered gateway proposal pages, rather than downloading and sorting the catalogue (#633). Treasury amounts and anchor titles are still fetched only for visible rows.

- The governance action list shows "Result pending" for an action whose voting has closed but whose outcome is not on chain yet, instead of calling it expired a whole epoch early. The status filter gains a matching option (#633).

- DRep analytics take voting-power concentration (top 10, 25, 50 and 100) from the gateway's per-epoch DRep distribution summary instead of reading every DRep's power for each epoch: one gateway request per uncached epoch instead of up to 51. An epoch whose summary has no valid concentration shows a gap in that chart and is retried within a minute (#636).

- Read counted DRep votes for up to 25 answered actions at once when building personalized match scores (#638).

- Proposal searches on `/governance-actions` and `/proposals?query=` read one numbered gateway search page when the window fits the gateway's 50-row limit, and use its total instead of walking a cursor chain (#633). Gateway search replies marked `history: unverified`, as the search contract specifies, are accepted for search only; every other native gateway read still requires verified history.

- An action's public votes list (`GET /proposals/:id/votes`) reads one numbered page of the gateway's `proposals/{tx_hash}/{cert_index}/voters` route per request, with its role, choice and search filters, power/newest/oldest order and filtered total, instead of collecting every vote of every role first (#632). Tab counts come from the same route, so they match the listed rows. DRep and pool names now come from the gateway only. The committee tab is built from one committee voters page. Votes searches are capped at 128 characters without control characters (was 200), as the gateway accepts. Voters replies are `history: unverified` by contract and are accepted for this route too. Needs `proposalVoters` on the network's gateway: it is off on Mainnet, where the list answers 503 until it is switched on.
- Voting Center **Your record** reads an action's DRep votes newest first, one gateway page at a time, and stops at the first vote in a delegation period, for closed actions as well as open ones (#632).

- Read DRep rationale counts from one gateway voting-record request instead of walking votes and fetching anchors (#637).

- Stake-address Voter Impact reads the gateway’s paged delegation-scoped cast votes instead of downloading each DRep’s full vote history, reading any pages after the first together and starting over once if a block lands mid-read. Direct DRep Impact reads only the requested page from the DRep’s voting record, one cast-only list per choice, and no longer holds vote histories in memory (#630).

- The activity feed on Home and Pulse reads DRep votes one filtered page at a time from the gateway's `activity/events` route, and epoch vote counts and the Pulse vote total from `activity/epochs/{epoch}`, instead of loading every DRep vote into memory at boot (#631). Votes are listed as cast, so a DRep who changes a vote appears twice. Pulse shows the vote total without yes/no/abstain bars, which the route does not count. Mainnet feed votes need the gateway's live-cursor contract there.

- Governance actions, `/proposals/:id`, `/proposals?query=` and cycle mandate cards read from the Cardano gateway instead of the synced proposal tables (remove-chain-sync R4 slice 1). The action list is held in memory per backend process (open actions every 60 s, everything every 15 min); anchors, withdrawals and descriptions are cached in Redis under `chain:<network>:`. Searches match only titles already cached, so a search never fans out to one gateway request per action. A gateway failure marks only that mandate or linked action unavailable, and an action without a tally row reports `tallyState: 'unknown'`. See `docs/specs/remove-chain-sync.md`.

- Action tallies take SPO default votes (silent pools whose reward account delegates to always-abstain or always-no-confidence) from the gateway tally's `spo.lovelace.always_abstain` and `always_no_confidence`, instead of reading every SPO vote on the action and the whole `spo-distribution/{epoch}` (#635). A tally without those fields shows SPO percentages as unavailable (unless no pool stake is silent), and a closed one is not kept in the shared cache, so it is read again once the gateway reports them. Closed-action tallies move to the `tally:v2:` cache key, so each is read again once. Needs the gateway from [infrastructure !548](https://gitlab.2lovelaces.io/2lovelaces/infrastructure/-/merge_requests/548).

- Entity pages, wallet links, entity review, action surveys, the constitution history and the Voting Center DRep queue read governance actions from the Cardano gateway instead of the synced `proposals`, `proposal_metadata`, `governance_epochs` and `cardano_sync_completion` tables (remove-chain-sync R4 slice 2). Checks that need the action (wallet-link challenges and proofs, tie requests and decisions, Plutus publishing, survey reads and pins, the DRep queue, constitution history, entity funding and the entity action list) answer 503 when the gateway cannot; display-only lists still load with titles unknown. `sharedWithActions` is now `number | null`, and the wallet card says the count could not be checked. The survey grace window counts from the action's on-chain submission, and the survey publisher defers its paid batch when it cannot read an action's anchor. Migration `SurveyActionsOffChainTables` drops the survey pin and definition foreign keys to `proposals`.

### Fixed

- The Voting Center reuses the normal account login and connected browser wallet. Role verification still requires a separate signature, which Cardano Signer users can provide offline.
- Signing in no longer claims a DRep profile. The old login path linked a profile from a stake-key signature alone, which does not prove control of the DRep key; a profile is now claimed only with a DRep-key proof. Existing claims are unchanged.
- DRep directory and Home figures read faster from the db-sync gateway: the default voting-power order (optionally active, inactive or script only) reads one numbered gateway page and joins only that page's local claims and live stake, and Directory and Home figures read the standalone figures route instead of walking the whole list. Search, claim filters and other sorts keep the existing path, and every failed or inconsistent gateway read falls back to the indexed directory. Uses the existing `DREP_DIRECTORY_SNAPSHOT_GATEWAY` flag; needs the gateway from [infrastructure !469](https://gitlab.2lovelaces.io/2lovelaces/infrastructure/-/merge_requests/469).
- The Treasury DRep turnout switch reaches the API and frontend pods from a chart-owned ConfigMap via `envFrom`, ignores stale copies in env files and preserved Secrets, never reaches the queue, and rolls both pods when only the switch changes (#601).
- DRep profile Delegate button now recognises the wallet's own delegation: the current-delegation lookup accepts the CIP-30 hex reward address and reads the chain first, falling back to the index. DReps the index has not reached show live stake and delegators from a complete chain delegator list instead of "Not available".
- Remove the unused legacy POST session request while preserving cookie-session lookup (#404).
- Render Home figures and Recent activity with the runtime API configuration instead of saving a build-time unavailable page (#435).
- Show budget cycle summary figures when the API provides source read dates without timestamps.
- Preserve browser Back/Forward for deliberate proposal Group and Cycle selections while keeping URL normalization and discovery edits as replacements (#376).
- Include the shared proposal catalogue in the frontend Docker builder so proposal contract tests pass the production TypeScript check.
- Include the v2 proposal catalogue in the frontend Docker builder so its contract tests pass the production TypeScript check.

### Removed

- Remove the unused `GET /misc/proposal/:hash/metadata` route, which read only the first 100 governance actions and returned null for any later one, with its backend helpers (including the now-unused `getProposalMetadata` gateway adapter) and the unused frontend hook (#628). Action metadata comes from the gateway action anchor.

### Added

- Show an opt-in Preview DRep profile chart and table of voting power over the last 30 completed epochs, read through the authenticated Cardano gateway. Answers are cached per API instance and gateway reads are capped hourly (`DREP_VOTING_POWER_HISTORY_HOURLY_LIMIT`) so anonymous profile views cannot exhaust the shared Cardano request budget.
- Keep entity profile funds on the same database snapshot and include identity/index provenance in freshness (#498).

- Add public entity profile, governance/proposal pagination and privacy-safe Record reads with per-detail provenance and the source-dated funds contract from #499 (#498).
- Add Analytics drafts for German, Swahili, Vietnamese, Japanese and Simplified Chinese across all five tabs; consolidate chart copy, preserve ICU parameters and record pending community review (#483).

- Add the public entities list API with fixed 24-row paging, name search, combined kind/profile filters, card facts, historical read provenance and the shared entity Awarded figures (#497).

- Name an explicitly tied entity in governance action and proposal record APIs, with status, logo permission and dated provenance; wallet links never choose the attribution (#500).

- Extend funding directory records with per-entry identity provenance, independent recipient/administrator evidence, sourced relationships and aliases; add PRAGMA with no funding process, and keep Amaru roles unresolved (#525).

- Verify budget proposals on Preview and keep the checks (#390). The proposals list and proposal page browser specs now run on the production browser job: the list frame is served to the one spec that needs it, comments are tested on the built page, and the detail specs stub the signed-out reads. axe now runs on every Phase 10 component. `pnpm --dir frontend test:proposals-preview` checks a deployed build read-only. Tested on Preview (`3210f3f5`), signed out, with no wallet: routes, redirects, groups, headings, layout from 320 to 1536 px, contrast in both themes and requests. Not tested: the poll, comments, the withdrawn-response rule and GovTool, because Preview's proposal service answers 503 (#565) and no test wallets were available; VoiceOver, NVDA, 200% zoom and mainnet. Defects found are #563 to #568. This is not release acceptance. See [verification record](docs/implementation/390-budget-proposals-verification.md).

- Return an entity's Awarded, Distributed and Returned totals as an amount with its source and date, a chain-verified zero, not published or not attributable, built from its tied proposals and treasury actions; stablecoin contracts give milestones completed, and a figure the entity supplies keeps the entity as its source (#499).

- Store source-dated entity identities, stable slugs, public Records and network-qualified ties; load the four canonical public-record organisations transactionally (#496).

- Add Pulse drafts in German, Japanese, Swahili, Simplified Chinese and Vietnamese, with ICU counts, contextual note-author links, Latin/CJK typography checks and a pending community-review record (#552).

- Add shared six-locale proposal interface catalogs, localized metadata and source dates, and running-site Weblate contexts; native review remains pending (#389).

- Show unfiltered current-epoch Pulse figures above Reading Pulse, with sticky desktop cards, compact mobile totals, head updates, Pause/Resume and independent loading/error states (#555).

- Expand Pulse small-delegation days through the shared Timeline bundle, with DRep totals, paged members and stable live summary updates (#550).

- Add Pulse activity filters with shared Timeline Show chips, action-type and DRep/action matching, shareable URLs, accessible reset behavior and mobile disclosure (#549).
- Build the Governance actions Analytics tab with seven shared-axis type rows, historical outcomes, timing medians, voting counts and exact deposit history (#491).

- Add server-authoritative DRep poll eligibility, response review and recoverable publication dialogs (#386).
- Serve Delegation analytics with an address-based staked-ada split stored once per settled epoch, distinct delegation changes, shared delegator history and five reconciled epoch size bands (#487).

- Build the Governance Pulse reader with server-restored cursor positions, shared endless paging, sticky epoch feeds, held arrivals, pause/retry/skip controls and measured content release (#451). Partial-epoch absolute ARIA positions await an API ordinal.

- Serve unfiltered Pulse current-epoch figures, with latest DRep vote choices, individual delegations and exact lovelace, published notes, source freshness and head-response reuse (#554).

- Extend the site-wide activity API with Pulse filters, scoped cursors, whole-epoch counts/dates, attributed delegation groups and bounded group members; reuse DRep search and add action-title suggestions (#548).

- Serve governance action Analytics totals, epoch/type series, historical outcomes, voting, timing medians and exact deposit pots with independent source freshness (#485).

- Complete governance action treasury, provenance, anchor verification/recovery and full identity cards with source-aware figures and explorer preferences (#420).
- Add recoverable proposal list states, retained paging with new-card focus, open-only source freshness and closed snapshot-pending notices; keep summary and list failures independent (#382).

- Activate 1694.io governance action links, choice-specific Preferences wording and selected external action-head buttons (#424).

- Build the governance action votes page with public server-rendered rows, shareable filters, body tabs, responsive cards, safe rationale links and recovery states (#423).

- Add source-dated whole-cycle charts, exact HTML tables, narrow-card monthly rows, mobile disclosure and DAO round comparisons, reusing summary bars and source figures (#380). Live design/source acceptance remains separate.

- Provision backend-only claim confirmation SMTP settings from Mailtrap Sandbox on protected Preview deploys and the shared transactional relay on Mainnet (#495). Claim delivery follows in #508.
- Add four whole-cycle proposal summary cards for open, closed and lump-sum funding, source comparisons and honest missing/error states, independent of list filters (#379). Verified locally with Preview-configured public fixtures and no wallet; live source, native-reader and real-wallet acceptance remain #390.
- Rebuild the budget proposals frame with data-driven group/cycle cards, URL-only scope, and anonymous server-rendered archive metadata (#376).
- Build the On chain governance action list with server-rendered facts, shareable discovery controls, 1024px table/tablet cards, full-ID copy and ten-row crawlable paging (#417).
- Replace the Analytics placeholder with the Treasury frame, shareable epoch and view controls, and explicit data states. Historical tab content follows separately (#479).
- Add governance action list, record and votes route frames, canonical CIP-129 redirects, shared validated URL state, typed public API reads and distinct HTTP 404/503 responses; keep unfinished content noindex (#416).
- Add reusable SVG Analytics chart cards, full-value tables and keyboard/touch readings, five semantic series colours, honest states and phone six-epoch bar scaling on a fixed-data development page (#480).
- Add a read-only Notes Preview verifier and retain bounded local API/browser evidence (#355). The live real-wallet matrix, native screen-reader/browser acceptance and deployed upload/storage checks remain unverified; this is not release acceptance.
- Serve DRep voting power, concentration, counts, delegating addresses and action turnout by epoch, with source freshness and gaps before observations begin (#478).
- Serve network-scoped Treasury analytics with exact epoch series, donation evidence, withdrawal lifecycle totals, curated Net Change Limit and reconciled group amounts, with independent source availability and freshness (#477).
- Move budget proposal pages to `/cardano-governance-proposals`, retain old bookmarks through permanent locale/query-preserving redirects, and add honest noindex placeholders for on-chain actions, MBOs/groups and Cardano entities (#374).
- Serve a single governance action record with canonical identity, dated lifecycle, voting-body tallies, treasury evidence, curated off-chain origin, anchor status, and sync freshness (#414).
- Store Cardano treasury pots and flows by closed epoch, with transaction input addresses, forfeited deposits, and explicit completeness and freshness from a read-only db-sync source (#476).
- Add six-language Notes catalogs, localized recovery/dialog/metadata paths, locale-aware response plurals and running-site Weblate capture contexts (#354). Community language approval remains pending.
- Apply the shared 1536px tier across Phases 2 to 8, including power-share table columns, bounded readers/forms/dialogs, shortest-column profile cards, consistent five-tab profile chrome and split activity cards (#356). Notes body layouts remain #353.
- Restore the global Notes reader's ten-at-a-time URL paging with retryable Show older notes, contextual detail/author return, Back focus and scroll, and session-scoped audience checks through an opaque `readerScope` marker; deploy the backend before the frontend (#409). Footer activation and final design/linguistic approval remain #410.
- Add immutable budget-poll close capture, referenced final/pending reads and idempotent queue publication (#373). Production finalization remains gated on a verified coordinated close source; historical cycles stay pending.
- Add images to note responses and replies by picker, paste or drop, with accessible upload feedback, retry and Markdown Preview (#365).
- Add owner-only note deletion from cards, Manage and Edit, with explicit permanent confirmation, retry, reduced list counts, device-draft cleanup and on-chain rationale protection (#352).
- Rebuild owner-only note editing with version checks, explicit audience-widening confirmation, publication/save feedback and responsive owner controls (#351).
- Keep scoped note device drafts through reload, interrupted sessions and failed requests, with restored/discard controls, browser-only status and storage-aware leave warnings (#350).
- Add isolated Notes loading, neutral empty and retry states, delegation-check recovery, owner sharing chips persisted in the URL, unfiltered owner figures and reusable owner actions (#346). Local fixture verification only; live wallet acceptance remains #355.
- Add four note reaction toggles and a wallet-scoped response conversation with paged one-level replies, secure Markdown Preview, server-proven author badges and own-response removal (#348). Existing whole-app e2e prerequisites still block acceptance.
- Add the standalone note reading route, author-bound guarded reads, safe metadata and session transitions, responsive audience cards, attachments and link destinations (#347). Live acceptance remains open.

- Add the public whole-cycle funding summary endpoint with dated source provenance, distinct unpublished, unimported and failed figures, and supported chart series (#371). Live vendor contracts, deferred cycle dates and Intersect 2026 returns remain source gates.

- Add local-only budget refusal checks, serialized poll registry storage and crash-safe mutation intents (#474); production synchronization, cycle and final-snapshot producers remain required.

- Add session-based proposal discussion contracts, response-time weight receipts and server-derived poll tallies (#359). Verified sign-in, cycle/snapshot authorities and comment uploads remain integration blockers.

- Store governance action withdrawals, submission epochs, provider epoch dates, anchor hash checks and successful-sync freshness, with an explicit quota-safe terminal-action backfill (#412).

- Add the DRep profile Notes tab with public server-rendered excerpts, session-aware visibility, URL paging, and a responsive About notes and figures sidebar (#345).

- Add an owner-only single-note hard-delete API with explicit recursive cleanup, transactional bytea removal, notification provenance and child-write concurrency guards (#341). Historical unlinked notifications remain an acceptance blocker.

- Server-seed dated public Home figures alongside the existing activity links, retain honest unavailable/stale states and keep the last successful figures during refresh failures (#435).

- Add the fixture-backed public SEO response gate to the production browser inventory, with raw HTML/HTTP metadata, canonical/query, record source, status, localized navigation and environment-policy regression coverage (#436). Strict navigation checks currently expose four absent advertised route families.

- Retain partial Preview Phase 8 verification evidence and explicit release blockers for voting records, tallies, Impact and handoff destinations (#466). No application behavior change or release-acceptance claim.

- Share trusted-origin canonicals, localized Home/About/CIP metadata and verified route-language alternates; preserve directory pagination and noindex filter variants (#430).
- Copy an owner’s note into a vote rationale with private-source acknowledgement, owner-only reads, paged choices and independent metadata publishing (#335).

- Rebuild voter Impact with independent action-type and treasury totals, cast and automatic vote attribution, URL DRep filtering, explicit recovery states and six-language drafts (#333).

- Exclude Preview responses from search indexing at the public routing boundary, preserve production page policies and provide a bounded deployment-evidence smoke check (#428).

- Add guarded voter Impact boundary totals, retained DRep vote revisions and exact enacted treasury sums (#456).

- Reconcile the native Votes design family and retained prototype for closed-action summaries, honest recovery states, stable action targets and wrapping mobile language drafts; retain revision-2700 source and rendered evidence (#453). No application behaviour changes.

- Reuse Timeline entries on Home with sticky epoch groups, accessible DRep links, seven public server-rendered events, query hydration and responsive state/browser verification (#450).

- Locate a canonical governance action within a DRep voting record and return its five-row page atomically, with validated input and retryable lookup failures (#452).

- Add governance action loading, error/not-found, stale-data recovery, copied-ID and Preview-network states, preserving visible server HTML and last-read cards during failed refreshes (#421).

### Fixed

- Hold the GovTool sign-in on the server, encrypted per browser session: the backend runs the challenge, proof exchange, refresh and username calls and attaches credentials to comment and poll relays, so the browser no longer stores or sends GovTool tokens. Needs the new `GOVTOOL_SESSION_ENCRYPTION_KEY` secret and migration `1796161000000-GovtoolSessions` (#360).

- Render note, response and budget proposal comment Markdown through one sanitised allow-list, including editor Preview. Unsupported markup and unverified image addresses stay as text (#344).

- Recheck the CIP-1694 workstream summaries for Leios public testing, constitutional guardrails and year-two critical integrations; clarify where attribution remains unknown (#434).

- Guard note responses and reactions with session identity and live note visibility; add author-only id removal, flat reply paging, technical abuse limits and one-time ties of the writer's own guarded response uploads (#342).

- Guard note and response uploads with session ownership, content and size limits, one-time ties, shared quotas, private RustFS storage and note-scoped API streaming; preserve legacy API addresses and retry object cleanup (#343).

- Require a server-checked claim proof before a DRep profile is claimed: a one-time challenge bound to the session stake key and DRep, signed by the DRep key, recorded through the site-claim writer. Profile edits and note writes now require the verified profile owner (#469).

- Serve responsive AVIF/WebP shell artwork without the 2.09 MB decorative PNG transfer; preserve themes, empty alternatives and layout, with production waterfall and visual regression coverage (#432).

- Allow Weblate catalog-only corrections to tracked translation debt; retain shrinking-baseline guards and add an explicit stale-key prune command (#470).
- Make bare locale choosers explicitly non-indexable and return real missing-route/profile errors without changing cookie-free stored language precedence (#429).

- Load Timeline figures independently through a bounded revision-aware public cache, keep list paging and private sessions responsive, and refresh figures when later page requests observe source changes (#448). Production-like performance acceptance and agreed budgets remain pending.

- Redraw the Penpot Timeline boards for event-based epoch counts, note visibility marks, retirement and API data gaps; update spec 07 and retain native-board acceptance checks (#443). No application behaviour changes.

- Commit profile claims and durable site-origin events atomically in API and queue writers; add evidence-only historical recovery and blocked both-network coverage runbook (#446).

- Render API-driven governance tally rows on Votes, Impact and submitted-action cards, including seated committee counts, unavailable values, bootstrap and info states; remove browser-calculated thresholds and legacy tally fields (#328).

- Extend profile verification with joined visitor and owner-to-hosting journeys, real theme preferences, five-width reflow checks, and rich-text localization coverage (#318). Breadcrumb trails now wrap on narrow screens instead of overflowing, which fixes the 320 px self-hosting overflow. Acceptance is incomplete: real Preview publishing, current-release live reconciliation, VoiceOver/NVDA, zoom and mainnet draft checks are not verified. See [verification record](docs/implementation/318-profile-verification.md).

- Keep profile-update receipts and drafts through signing and confirmation, resume the original transaction after reload, and distinguish submitted, not-yet-confirmed, confirmed and published outcomes without blind resubmission (#316).

- Restore the frontend image build and browser shard check: frontend tests read profile limits from a checked test copy instead of importing the backend tree (absent from the frontend image), and the voter overview and edit-profile specs have shard timings.

- Guard direct claim entry against invalid, automatic, script-based and unregistered targets, and wait for the selected DRep context before mounting the existing form (#313). Full claim-proof and unified Create-profile integration remain blocked; Draft only.

- Derive global notes and single-note read access from the signed session, check current delegation on the server, retain visibility on every page and count, and make private/deleted/missing notes indistinguishable (#338).

- Load DRep activity by whole epochs to the requested event minimum, validate epoch cursors, and use session-derived note previews with session-isolated client paging (#321).

- Directory acceptance now checks 24-row pages, whole-page accessibility, browser-composited text contrast and discovery-to-profile journeys. Shortened-ID controls retain their visible ID in the accessible name, with the DRep name as descriptive context. Live Preview and human assistive-technology/zoom gates remain open (#300).

- Suppress duplicate feature-branch push pipelines when an MR is open; superseded feature image builds are interruptible and publish only pipeline-specific tags, while canonical shared-tag publishing and active deployments stay protected.

### Added

- Rebuild the DRep Timeline as a responsive, reusable epoch feed with bidirectional automatic loading, shareable server-rendered positions, session-isolated note visibility, URL-only filters, exact delegation bundles and independent activity figures (#329). Merge the independent-figures dependency before this UI; translation and live acceptance remain separate.

- Retain a fixture-driven endless Timeline design prototype with two-way epoch loading, stable prepending, shared positions, retry and reachable-footer checks (#454). Design only; no production paging is enabled. The three position rules (nearest later epoch, Show resets position, Back to latest) were approved on 30 November 2026.

- Add disabled complete DRep epoch ingestion with independent count/total controls, historical activity and automatic options, provenance and cached tally reads (#441). Approved historical source, actual backfill and live governance acceptance remain blocked.

- Add guarded pool voting-stake history storage and a shared cached epoch-distribution reader (#442). Historical reward-account defaults remain unverified, so ingested epochs remain incomplete and live pool percentages stay unavailable. Activation is off by default; Draft only.

- Add complete committee epoch storage, an atomic internal ingestion boundary and batched tally reads with prior hot-key identity (#440). Historical producer/backfill and live acceptance remain blocked; reads are disabled by default.

- Return seated committee Yes, No (including non-voters) and Abstain counts alongside the matching percentages, separately from votes cast (#438). Live counts remain unavailable until historical membership is supplied.

- Shared locale-aware ada, date/epoch and named-zone time displays follow device preferences across public and owner screens. Headline figures remain compact, signing stays exact, and relative dates refresh silently (#326).

- Add a session-scoped DRep Notes API with ten-card cursor pages, owner sharing filters and counts, and privacy-safe aggregate figures (#339).

- Device-only Preferences dialog with seven controls, immediate saved/error feedback, retry, reset/Undo, language-navigation recovery and signed-in, signed-out and mobile menu entries (#325).

- Advanced profile metadata and a secondary JSON-LD editor preserve untouched JSON values, literals, extensions and context across scoped drafts, Review and export. Parse-line/schema-field errors and whole-file limits block invalid edits; editing never signs or uploads (#312).
- Centralized network-safe explorer and governance handoffs, live explorer preference updates, ordered governance-view selection and accessible safe new-tab links (#324). Nine explorer route checks remain blocked by bot verification.

- Profile ownership uses the shared six-state band, scoped unpublished-draft notices and confirmed local-only discard. Editing leaves the public page; the old inline editor and owner sidebar are no longer rendered (#307).

- Unified owner Edit profile: details and links on one page, shared-limit validation, optional payment without a wallet default, scoped save/restore/discard, two-step progress, fresh owner access, active-locale redirects and unsaved-work protection. Draft translations in all six locales; live wallet and community acceptance remain open (#311).

- Public DRep profiles show ordered authored details, all safe reference addresses, metadata provenance, locale-aware figures and unavailable history, treasury summaries and server-rendered biographies. Design parity, historical data and community acceptance remain pending (#305).

- Responsive Delegators table/cards, URL heading sorting and history-aware pagination, full-address copy, localized durations and distinct loading/empty/retry states (#308). Authoritative delegation dates/epochs, server epoch ordering and amount semantics remain blocked; Draft only.

- DRep timeline record bounds, reader-visible counts, chain origins and anchors, exact daily bundles and unfiltered activity figures (#321). Historical stake changes and whole-timeline freshness remain unavailable; this work is not rollout-ready.

- Seven browser-only site preferences share one validated sparse versioned entry, blocked-storage memory/retry/reset and cross-tab updates; header theme and language use the same store (#323).
- Draft directory recovery translations in German, Swahili, Vietnamese, Japanese and Simplified Chinese; ICU result plurals, consistent German voting-power terminology, localized automatic options and unchanged source-language DRep names. Community review is still pending (#299).
- Shared governance tally contract, action/security eligibility, exact-epoch thresholds and batch vote facts across Votes, timelines, voter impact and proposal detail (#320). Historical ledger distributions and committee state remain unavailable; this work is not rollout-ready.
- Public voter Overview now has a shared mono-address frame, locale-preserving navigation, explicit delegation kinds, safe history links, copy feedback and distinct loading, retry, not-found and unavailable states. Voter routes are explicitly nonindexed; verified lifetime summary totals remain unavailable (#309).

- Public profile state surfaces distinguish absent, failed and malformed details, retain chain information, restrict script/automatic owner controls, wrap long content and fall back to initials; profile HTTP preflight distinguishes missing identities from upstream failure (#306). Full profile/frame design integration remains pending.

- DRep voting records now include eligible missed actions, registration-scoped closed totals, combined vote/type/status filters, five-row default pagination, chain freshness, and the latest vote's transaction anchor and time. Both sync paths verify vote CBOR and guard against older replay; rationale content uses bounded public fetches with hash verification (#319).

- DRep profile frame: every profile tab shares one server-resolved frame with the DRep's name as the page's `h1`, a Home / DReps / name breadcrumb, Back to DReps, and Profile, Timeline, Votes, Delegators and Notes as links with `aria-current` (three for an automatic option), with a labelled section selector below 768 px. The address alone decides the tab: the remembered tab (`DREP_LAST_TAB_<id>`) is removed and old keys are cleared. Each tab has its own title and canonical, an unknown DRep answers HTTP 404, a failed lookup shows "could not load" with Try again inside the frame, the Votes and Notes addresses of an automatic option redirect to its Profile, and Notes opens a "Coming soon" page until the tab is built (#304).

- Row-local, announced DRep ID copy confirmation and a selectable, keyboard-dismissible full-ID panel, including clipboard-refusal recovery without a directory toast (#295).

- DRep directory recovery states: shaped loading/paging placeholders, query-aware empty results, retryable errors, shared home/directory freshness checks and per-row metadata availability with a half-page warning (#296).
- Mark the signed-in delegator’s DRep in the directory, retain automatic-option accents, and link to off-page delegations (#297).

- Responsive DRep directory: six-column desktop and three-column tablet tables, phone cards, automatic-option identity/theme, stable locale profile links, exact-figure tooltips, URL heading sort and list-focused pagination (#294).
- DRep directory return: opening a profile and coming back, by the browser's Back button, the profile's Back to DReps link or its DReps breadcrumb, restores the same search, filters, sort, page and scroll position with focus on the opened row; a new tab or a typed address starts clean (#298).

- Draft German, Swahili, Vietnamese, Japanese and Simplified Chinese wallet/account translations, with six-language catalog, rendered-screen and mobile text-fit checks; native-speaker community review remains pending (#286).
- Profile API provides a since-registration participation window, explicit current delegation and source, nullable unknown balances, share totals, previous-epoch voting power and the current epoch with delegators (#303). Unavailable historical treasury and live-stake/delegator figures remain explicitly unavailable.

- Shared profile publication policy with authenticated, content-checked JPG/PNG uploads up to 5 MB, field-level metadata limits, and one server policy read by New Profile and Edit Profile (#302).

- Shared unsaved-work protection for new and edited notes and the existing profile wizard, with a keyboard-operable leave confirmation, editor focus restoration, dirty-only reload warnings and successful-save/draft baseline handling (#285).
- Shared account-menu variants with verified ownership, session-scoped profile selection, selected edit/note targets, provider-aware sign-out labels and accessible keyboard controls across desktop and mobile (#281).

- Remembered sign-in now selects a server-controlled 14-day HttpOnly cookie session for browser wallets and CardanoSigner; unchecked sign-in remains 24 hours and the session endpoint reports the actual expiry (#277; requires #288).

- Directory metrics API adds alias-deduplicated top-10/25/50/100 voting-power concentration, six-epoch stake-weighted DRep turnout with historical/current denominator provenance and missing-power coverage, and a five-minute coalescing cache. The existing address count is documented as addresses delegating to DReps (#290).

- Authenticated, rate-limited self-hosted metadata checks with bounded HTTPS/IPFS retrieval and exact hosted-byte hashes; the downloaded metadata file is now the compact JSON its anchor hash covers (#301).
- Server-rendered DRep directory frame with localized title, lead, overview link, shared breadcrumbs, response-based live result count and named integration slots; directory filters and sorting are URL-only (#291).

- Rebuilt GovTool username and sign-in dialogs with the shared 2.0 components, catalog-backed English copy, inline saving and retryable errors, preserved username validation/input and explicit sign-in consent. Server-held integration remains dependent on #360 (#284).
- Delegation review before signing, including current DRep, protocol-derived stake deposit, retired-DRep warning, CardanoSigner transaction signing choices and guarded offline upload (#282).
- Browser-wallet account/network change sign-out, guarded signatures and submissions, an accessible recovery notice, and stake/network-isolated device drafts (#279; real Preview-wallet acceptance remains outstanding).
- Localized system pages inside the shared shell: true-404 recovery, unknown DRep lookup with directory search, section skeletons and safe retryable route errors (#269).
- Closed CIP-1694 conversation archive: all 753 original conversation and review comments, served from a committed backend file in chronological pages of 20, with safe markdown, review locations, six-language chrome and load-more recovery (#267).

- About DReps reading page with responsive contents and action-type table, wallet-aware delegation and verified-owner actions, mainnet GovTool registration, and six-language draft copy (#265).

- CIP-1694 reader at `/learn/cip-1694`, legacy home-section bookmark redirects, and localized noindex placeholders for Analytics, Pulse and Learn Constitution (#260).

- Additive Governance Outlook metrics with alias-deduplicated voting power, lifecycle-aware live actions, enacted treasury withdrawals, optional network-explicit Koios treasury balance and stored snapshot freshness. Existing metrics remain compatible (#261).

- Responsive shared header with localized Home/DReps/Proposals/Analytics/Pulse/Learn navigation, keyboard menus and persistent language/theme switches. Existing wallet and notification contents remain behind named icon triggers (#256).

- Shared locale shell, skip-to-content link and responsive content grid, including the 1536 px tier; page, loading and locale not-found content share one header, main and footer (#255).

- Shared Tabs, Breadcrumbs, Menu, Pagination, Table (with a label/value list below 768 px) and the Modal frame under `frontend/src/components/ui/`, on UI SDK and the token utilities, with keyboard, focus, axe and heading tests, shown on `/en/dev/components` (#254).
- Themed accessible Ledger wordmark, stacked and size-aware symbol components, updated header/footer marks, approved favicon and 180/192/512 px app icons with Next metadata and a web manifest (#249).
- Shared status badges, network pills, alerts, recovery panels, labelled static loading and accessible info bubbles, with both-theme development gallery examples (#253).
- Shared 2.0 controls under `frontend/src/components/ui/` — Button (primary, secondary, text, with pending), Icon button, Link, Field, Search field, Select button and Filter chip — on UI SDK and the token utilities, with axe-checked tests and a development-only `/en/dev/components` page that production builds leave out (#252).
- Frontend formatting, lint, application/Cypress type checks and Vitest run in the isolated `test_frontend` CI job for release/2.0.0 merge requests and pushes (#368); rules also cover dev after its separate rollout.
- Six locale routes (English, German, Japanese, Swahili, Simplified Chinese and Vietnamese), cookie-free browser language selection for bare addresses, English-first message namespaces and shared next-intl number/date/ada formats (#251). Existing screen copy is unchanged.
- Restore production Chrome browser CI for release/2.0.0 and dev events, with deterministic API fixtures, explicit ticket-linked wallet quarantines, failure artifacts and offline CI guards (#366). The dev branch still needs its separate port.

- Release 2.0 stack decisions (spec 07, #398): Tailwind with the design tokens is the only styling system, and a lint rule stops new Emotion styling, MUI Lab and MUI X.
- Self-hosted Source typography replaces Poppins, with nineteen generated responsive type roles, locale-selected Japanese/Chinese faces, tabular figures and a known ada-sign fallback (#247).

- UI SDK (`@ui-sdk/react`, `@ui-sdk/core` 0.1.0-beta.10) for accessible UI behaviours in the 2.0 redesign, with its agent skill referenced from AGENTS.md and CLAUDE.md and the test setup following that skill.
- Semantic light/dark design tokens are generated from one source; existing colour utilities remain available as aliases, with namespaced spacing and a 1200 px content utility (#246).
- Budget Proposals identifies its 2025 archive, shows the newest record date, and warns when the upstream dataset is stale (issue #226).
- Preview, production and governance indexer deploys give the backend and queue pods the four
  IPFS cluster settings (`IPFS_CLUSTER_API_URL`, `IPFS_CLUSTER_API_USER`,
  `IPFS_CLUSTER_API_PASSWORD`, `IPFS_GATEWAY_URL`) from CI/CD variables, and
  stop before `helm` when one is missing or also set in an env file
  (lidonation/lidonation#791).
- `test_deploy_config` CI job runs the deploy check, chart and CI config tests on every
  branch and merge request pipeline.

### Fixed

- Signed-in requests use a Secure, HttpOnly session cookie instead of a token in browser storage, with session/logout endpoints and configured origin checks (#288).

- `GET /notes/all` reads the stake keys the frontend sends again (Express 5's query parser had flattened them), so connected users see their `delegators`/`myself` notes. `GET /auth/oauth/providers` requires `stakeKeyBech32`.
- IPFS uploads, pins, status and unpins use authenticated Contabo cluster REST instead of retired Kubo RPC; gateway reads use the canonical deployment setting and retain Blockfrost fallbacks (#244). Deployment checks reject obsolete Kubo settings and preserved Secrets discard them.
- GitHub mirroring starts correctly on Docker runners and fetches full Git history
  before syncing the public `main` and `dev` branches.
- Frontend image builds skip the unused Cypress desktop binary download without
  disabling dependency lifecycle scripts or normal end-to-end test installs.
- Offline preserved-Secret regressions use an explicit Helm namespace, independent
  of the runner environment, while still rejecting mismatched ownership.
- Backend and queue image builds no longer require environment-scoped runtime
  files; runtime credentials remain in the manual deployment workflow.
- Gateway-mode API and queue failures no longer fall back to direct providers;
  deployment inputs and preserved Secrets discard obsolete fallback settings (#234).
- Deployments reject missing or malformed Cardano gateway client credentials before
  Helm changes the release. Internal cluster routing continues to require authentication.
- Frontend preview and production deployments no longer override the generated
  frontend Secret with an empty, unused public Google API value.

### Changed

- Profile drafts belong to one account, one DRep and one network, and stay on the device. Save draft no longer uploads a picture to IPFS or asks the wallet for a signature, and says saved only after the draft is written; if it cannot be written the page says so and offers the values as a file. A new picture is uploaded only from the publish dialog, by its own button. Unpublished drafts from before 2.0 are discarded on first load. Published profile metadata carries an empty `authors` list (#310).
- Backend validates request input with Zod 4. Every controller body, query and route parameter is checked, and bad input gets a `400` with `message` and `issues`. Undeclared body keys are stripped. Environment values are checked at boot. `joi`, `class-validator` and `class-transformer` are removed ([spec](docs/specs/backend-request-validation.md)).
- Prepare the release 2 dependency baseline across frontend, API and queue, using current registry versions and Node 26.13.1 LTS. TypeScript stays at the newest parser-supported 6.0.3; existing state/ref code is updated so the strict React Compiler lint rules pass without being relaxed. Disabled queries no longer report loading.
- Migrate Next/next-intl/MUI/query APIs, native scroll pagination and BullMQ job schedulers. Remove unused editor, monitoring, cookie, scroll, seeding and build-tool packages; preserve the live Markdown editor and Cardano witness encoding. Existing BullMQ 5 repeat schedules require the guarded pre-upgrade conversion in the [upgrade notes](docs/dependency-upgrades-2.0.md).
- Frontend, API and queue install with pnpm 12.21.0 instead of Yarn 1, each from its own `pnpm-lock.yaml`; images, CI and local commands use the same pinned version. Packages the code imported only through hoisting are now declared (`express`, `body-parser`, `dotenv`, `katex`), and dependency build scripts run only where `pnpm-workspace.yaml` approves them.
- Tests run on Vitest 5 instead of Jest in all three packages, including the Nest e2e configurations; every existing test and snapshot is kept. The frontend setup follows the ui-sdk agent skill (jsdom, strict mode, jsdom stubs). `ts-jest`, `jest-environment-jsdom`, `identity-obj-proxy` and the Jest type packages are removed.
- Backend and queue on-chain calls use the internal Cardano API gateway's
  Blockfrost-compatible interface, with separate preview/mainnet routing and
  gateway credentials. Legacy local configuration, fallback, freshness guards
  and independent IPFS credentials remain supported. Malformed gateway base URLs
  fail at startup rather than silently selecting fallback traffic.

### Removed

- Chain sync in `queue-backend` and the governance indexer ([remove-chain-sync](docs/specs/remove-chain-sync.md) R1, R7): the stake, governance, proposals, DRep votes, timeline, committee, epoch stake, pool and CIP-179 index workers, their entities, migrations, `/sync-trigger` and `job:trigger*` scripts, the indexer deployment and deploy jobs, and the queue's node socket sidecar. `queue-backend` keeps `budget-snapshots` and `wallet-link-proof` and removes the retired schedulers from Redis on boot. The chain tables they wrote stop updating until their readers move to the gateway.

- Remove the unused MUI Lab dependency after the responsive Timeline rebuild; guard against reintroducing its package or imports (#402).

- Frontend `@emurgo/cardano-serialization-lib-asmjs`, its test double and module mapping. MeshSDK 1.9.1 (`@meshsdk/transaction`, `@meshsdk/core-cst`, `@meshsdk/common`) now builds DRep delegation, stake registration, DRep update/retirement and vote transactions and assembles wallet witnesses; address, reward-address and key-hash helpers use `bech32`/`blakejs`. Mesh's transaction code loads only when a transaction is prepared, so the home page's first-load JavaScript drops from 13.1 MB (3.2 MB gzip) to 1.5 MB (0.48 MB gzip). The Webpack WebAssembly/Node-fallback configuration is removed; builds are identical without it. Unit tests pin the certificate, vote, witness and address encodings to fixtures generated from the CSL code. Intentional differences: stake registration uses the `stake_registration` certificate (implicit key deposit) instead of Conway `reg_cert`, the fee is no longer padded by 4 bytes, `drep_script1…` delegation targets now work, backend-sourced UTxOs keep their native assets so token-carrying outputs are not spent, and the transaction modal shows the transaction id instead of the start of its CBOR. The backend keeps `@emurgo/cardano-serialization-lib-nodejs`.

- `react-copy-to-clipboard`, `lodash` and the unused Sass setup; `framer-motion` is replaced by its renamed package `motion` (#398).

## [v1.0.0](https://github.com/lidonation/www.1694.io/releases/tag/v1.0.0) 2026-08-14

First tagged release. The platform has been in production use ahead of this tag;
1.0.0 marks the point at which the repository, its licensing and its release
process are formalised, and establishes the baseline that subsequent semantic
versions are measured against.

### Added

- **DRep profiles.** Registration, claiming and verification of a DRep profile
  by wallet signature, CIP-119 metadata authoring and on-chain metadata anchor
  submission, and profile pages for both technical and non-technical DReps.
- **Delegator engagement.** Notes and comments with reactions and notifications,
  so DReps can publish rationale and delegators can respond.
- **Governance explorer.** Governance action and proposal browsing with search,
  filtering and sorting; per-proposal vote breakdowns including stake-weighted
  totals; and Constitutional Committee vote tracking alongside DRep votes.
- **DRep activity timeline.** Epoch-paginated timeline of a DRep's votes,
  delegations, undelegations and metadata updates, with delegation events
  bundled per epoch.
- **Voting power and stake tracking.** Per-epoch DRep stake tracking, total
  active DRep stake, a voting power calculator, and governance threshold
  resolution against current protocol parameters.
- **Backend API.** NestJS service exposing the DRep, proposal, note, comment,
  reaction, notification and metrics endpoints, with JWT sessions established by
  Cardano wallet signature verification.
- **Queue backend.** NestJS + BullMQ service running the governance, proposal,
  DRep-vote, stake and DRep-claim sync workers, with a Bull Board dashboard and
  manual sync triggers.
- **Governance indexer.** Rust indexer populating the governance schema that the
  API and queue services read.
- **Frontend.** Next.js application with internationalisation, wallet
  connection, Markdown authoring and the governance and DRep interfaces.
- **IPFS attachments.** Attachment pinning with a Kubo-first chain that falls
  back to primary and secondary Blockfrost IPFS gateways.
- **Deployment.** Helm chart covering all services, CloudNativePG Postgres and
  Redis, plus a Docker Compose stack for local development.
- **Project governance documentation.** `GOVERNANCE.md` describing roles,
  decision making, maintainer nomination and the release process; a real
  `SECURITY.md` with a private reporting channel and response targets; and a
  `SUPPORT.md` pointing at live channels.
- **Continuous integration.** GitHub Actions workflow running lint, tests with
  coverage and build for all three Node applications, a CycloneDX SBOM job, and
  CodeQL code scanning. Dependabot configured for all three applications and for
  the workflow actions themselves.

### Fixed

- **Empty DRep timeline on first load.** The timeline cursor was parsed with
  `Number('')`, which evaluates to `0` rather than `NaN`, so a request with no
  cursor was treated as a request anchored on epoch 0 and returned nothing. The
  first page is now anchored on the current epoch. Regression tests cover an
  absent cursor, an empty cursor and a legacy millisecond-timestamp cursor.
- **Fuzzy DRep search** is now typo tolerant, and a broken link on the DRep list
  has been corrected.
- **Sync worker robustness.** Sync logic now preserves existing block times and
  skips only records in terminal states; BullMQ lock durations were increased to
  stop long-running sync jobs from expiring prematurely.
- **Unhandled promise rejections.** Application bootstrap in both NestJS
  services, and TypeORM datasource initialisation, now handle rejection instead
  of discarding it; deliberate fire-and-forget calls are explicitly voided with
  a rejection handler.
- **Frontend test suite could not run.** A test targeted modules that no longer
  exist and has been removed, and the large asm.js Cardano serialization
  library is mapped to a test double.

### Changed

- **Licence.** The repository now ships the full Apache License 2.0 text with
  the copyright line completed; the `LICENSE` file was previously empty. All
  three `package.json` files declare `Apache-2.0` where they previously declared
  `UNLICENSED` or nothing at all.
- **`CODE-OF-CONDUCT.md` renamed to `CODE_OF_CONDUCT.md`**, the conventional
  name, and its placeholder enforcement contact replaced with a working private
  channel.
- **Lint is now a gate.** The `lint` script no longer runs ESLint with `--fix`,
  which mutated the working tree and made the check pass unconditionally; the
  mutating form is available as `lint:fix`. `no-floating-promises` is enforced
  as an error.
- **ESLint dependency alignment.** `@eslint/js` moved from a v10 requirement to
  `^9.18.0` to match ESLint 9, so a clean install no longer depends on lockfile
  resolution luck.
- **Timeline page size** is exposed as the exported `TIMELINE_EPOCHS_PER_PAGE`
  constant, and the specs assert against it rather than a hard-coded literal.
- **CI workflow hardening.** Least-privilege `permissions` at workflow and job
  level, a concurrency group, and every third-party action pinned to a commit
  SHA rather than a floating tag.
- Voting stake calculation was unified across proposal components, DRep voting
  power is calculated in ada units and excludes always-abstain delegated stake,
  and governance lifecycle epochs are normalised against the current epoch.
- Deployment moved from an in-application image pull secret to a node-level one.

### Removed

- **Plaintext database credentials.** `config/secrets/postgres_db`,
  `config/secrets/postgres_password` and `config/secrets/postgres_user` are no
  longer tracked; `.example` templates replace them and the directory is
  ignored. **The historical values remain in git history and must be treated as
  disclosed.**
- **Insecure JWT fallback.** `JwtStrategy` no longer falls back to a hard-coded
  `default-secret` signing key when `JWT_SECRET` is unset; it now fails at
  startup.
- The unused top-level `secrets:` block in `docker-compose.yaml`, which no
  service referenced.
- A duplicate `package-lock.json` in `queue-backend`, which carried both npm and
  Yarn lockfiles.
