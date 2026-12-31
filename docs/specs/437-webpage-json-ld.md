# Public webpage JSON-LD (#437, #821, #822, #823, #824, #825, #826, #827, #828, #829, #830, #831, #832, #833, #834, #835, #836, #837, #839, #840, #841, #842)

Target: `release/2.0.0` for #437, `dev` for the structured data series.
Sources: work item #437, related #265/#266, 28 November release SEO audit, the
#436 regression gate, and work item #821.

This is the only spec for schema.org markup. Every ticket of the structured data
series (#821 to #842) adds its page to the table below and follows the rules here.

## Page graph (#821)

`pageGraph()` in `frontend/src/lib/webpageStructuredData.ts` builds the markup of
a page. `WebpageJsonLd` embeds it. A page has one script with one `@graph`.

- G1: the graph starts with a `WebPage`, or a more specific page type passed as
  `type`. Its `@id` and `url` are the page's `publicCanonical()` address, and its
  `name` is the title the visitor sees. Pass null when that title is only a
  placeholder such as "No name provided". Editorial pages may add the lead text below
  the title as `description`.
- G2: the publisher, the site (`isPartOf`), the breadcrumb and the main subject
  (`mainEntity`) are nodes of their own in the same graph. The `WebPage` refers to them by `@id`.
- G3: an `@id` never changes with the interface state or the data. A node about
  the page uses the canonical address with a fragment (`#breadcrumbs`). The site
  is `<origin>/#website`. A document published elsewhere uses its source address.
  A DRep is `<origin>/dreps/<CIP-105 ID>#drep` in every language: use
  `drepNodeId()` wherever a page refers to one. The term "DRep" itself, defined by
  About DReps, is `<origin>/dreps#drep` in every language. A treasury-funded entity is
  `<origin>/cardano-treasury-funded-entities/<slug>#entity`: use `entityNodeId()`.
  A group without a linked entity is `<origin>/cardano-mbos-groups/<slug>#group`.
  Linking it to an entity is the one change that moves an `@id`: the group then
  takes the entity's, so a page that refers to a group must read the group's own
  record and use `mboGroupNodeId()`. A budget proposal is
  `<origin>/cardano-governance-proposals/<ID>#proposal`: use `proposalNodeId()`.
  A survey is `<origin>/cardano-governance-surveys/<tx hash>/<index>#survey`: use
  `surveyNodeId()`. Its dataset is the same address with `#dataset`.
  A public note is `<origin>/dreps/<CIP-105 ID>/notes/<ID>#note`: use
  `noteNodeId()`.
  A DRep's vote is `<origin>/dreps/<CIP-105 ID>/votes#vote-<action ID>`: a new vote
  on the same action replaces the old one and keeps its `@id`.
  A type of governance action is
  `<origin>/learn/cardano-governance-action-types#<type>`: use `actionTypeNodeId()`.
  A constitution version is
  `<origin>/learn/cardano-governance-constitution?version=<ID>#constitution`: use
  `constitutionNodeId()`. Its source address is not used, because the same document
  can be proposed again after it expired.
- G4: emit nothing on a noindex page, after a failed read, for a missing record
  or for an unverified identity. Pass the route's own index decision as
  `indexable`, and pass `mainEntity: null` for the other three. An undefined
  subject counts as unreadable, so a record that was not found never publishes a
  page without it. Pass `'none'` when the page has no main subject, or when it has
  been read but a later ticket of the series still has to describe it.
- G5: emit only facts the visitor can see on the page. Leave an unknown field
  out: the builder drops top-level fields of a node that are undefined, null, an
  empty string or an empty list. Nested values are the caller's responsibility.
- G6: `inLanguage` is the language of the content, not of the interface. Pass null
  when it is not known, for example for text written by a user.
- G7: an indexed variant of a page, such as page 2 of a list, is described at its
  own canonical address. Pass the route's `query` beside its index decision.

Publisher (#823): 1694.io is published by Lido Nation, one `Organization` node
with the fixed `@id` `https://www.lidonation.com/#organization`. The project owner
confirmed the name, address and logo on 24 December 2026. The footer shows the name
and the link; the logo is not on the page and is the one exception to G5. There is
no `sameAs` until an official social profile is supplied.

- P1: the `WebSite` and the 1694.io editorial pages pass it as `publisher`. Home,
  About DReps, the roadmap, the governance action types and the AI agents page are
  the only ones today.
- P2: never name it as author or publisher on a page about a DRep, note, proposal,
  governance action, the CIP or the constitution. Those pages leave `publisher` out,
  on the `WebPage` as well as on its subject.
- P3: the `WebSite` node refers to the publisher by `@id` only, so a page that
  includes it also passes `publisher`. The pages in P2 therefore do not include it.

| Page | Graph | `inLanguage` |
| --- | --- | --- |
| Home, default locale only | `WebPage`, `Organization`, `WebSite` | page locale |
| About DReps | `WebPage`, `Organization`, `BreadcrumbList`, `DefinedTerm` | page locale |
| Governance action types, English only | `WebPage`, `Organization`, `BreadcrumbList`, `CategoryCodeSet` with a `CategoryCode` for each type | `en` |
| Roadmap, English only | `AboutPage`, `Organization` | `en` |
| AI agents (#860), English only | `WebPage`, `Organization`, `BreadcrumbList` | `en` |
| Treasury payments before governance (#927), English only | `WebPage`, `Organization`, `BreadcrumbList` | `en` |
| CIP-1694 reader, ready | `WebPage`, `BreadcrumbList`, `TechArticle` with a `Comment` for each archived comment in the server HTML | `en`, the document's language |
| Constitution, text read and verified | `WebPage`, `BreadcrumbList`, `Legislation` | `en`, the document's language |
| Lists of DReps, public notes, governance actions, budget proposals, surveys, entities and groups | `CollectionPage`, `BreadcrumbList`, `ItemList` | page locale |
| Sitemap, English only | `CollectionPage`, `ItemList` | page locale |
| DRep profile, Profile tab | `ProfilePage`, `BreadcrumbList`, `Person` or `Organization` | none, written by the DRep |
| DRep profile, Votes tab | `WebPage`, `BreadcrumbList`, a `VoteAction` for each vote on the default first page | not stated |
| DRep profile, other tabs | `WebPage`, `BreadcrumbList` | not stated |
| Public DRep note | `WebPage`, `BreadcrumbList`, `Article` | the note's language, when known |
| Governance action | `WebPage`, `BreadcrumbList`, `Legislation` | none, written by the submitter |
| Funded entity, Profile tab | `WebPage`, `BreadcrumbList`, `Organization`, `Project` or `Person` | not stated |
| Budget proposal | `WebPage`, `BreadcrumbList`, `CreativeWork` with a `MonetaryGrant` once awarded | none, written by the proposer |
| Survey | `WebPage`, `BreadcrumbList`, `CreativeWork` with a `Question` for each prompt, `Dataset` of its CSV files | none, written by the author |
| Entity record | `WebPage`, `BreadcrumbList` | not stated |
| Group | `WebPage`, `BreadcrumbList`, `Organization` | `en`, the language of the record |

## Breadcrumbs (#822)

Every indexable page that shows a trail publishes it as a `BreadcrumbList`.

- B1: a trail is built once, in `frontend/src/lib/pageTrails.ts` (`mboPageFrame()`
  for groups). The visible breadcrumb and `pageGraph({ trail })` both use its
  items, so they cannot differ. Do not write a second list of levels.
- B2: a level without a page of its own ("Learn", "Proposals") is left out and the
  remaining positions are numbered without a gap. It never gets an address.
- B3: the last level is the page itself and carries the canonical address. Fewer
  than two published levels, or a last level without a label, publish no
  `BreadcrumbList`. The address uses the record's own ID, so a note opened under
  another form of its author's DRep ID still has one address.
- B4: names stay in the page language, or in the author's own words.
- B5: the markup describes the page, not the visit. A profile's link back to the
  filtered directory and a note's link back to page 3 of the list are visible
  only; the markup always gives the plain address. An ADA Handle that the browser
  finds for a DRep without a name replaces the visible placeholder only.
- B6: two pages with a trail publish nothing. The proxy sends an action's votes
  page with a `noindex` header, whatever its metadata says. The constitution
  comparison shares the reader's canonical address but shows another trail.

## DRep profiles (#825)

`drepSubject()` in `frontend/src/lib/drepStructuredData.ts` builds the DRep.

- The type is `Person`. DRep metadata has no field that says otherwise, so only a
  linked entity record of any kind except `person` makes it an `Organization`.
  The public DRep record carries that link as `entity` (`slug`, `name`, `kind`)
  (#838). Never guess the type from the name.
- `identifier` is the ID shown under the name, `image` is the proxied picture the
  page shows, and `sameAs` lists the published links that are `http` or `https`.
- A DRep without a name gets its ID as `alternateName`.
  [Google](https://developers.google.com/search/docs/appearance/structured-data/profile-page)
  requires one of the two. The "No name provided" text is never the name of the
  page or the DRep. Only the breadcrumb repeats it, because visitors see it there.
- Publish nothing when the metadata does not match its on-chain hash or could not
  be read, and nothing for Always Abstain and Always No Confidence. The public
  record's `metadata_status` tells a failed read (`invalid`, `unavailable`) from a
  DRep that published none (`missing`).
- The same rule covers every tab, because each one shows the DRep's name.
- `ProfileTabJsonLd` renders the markup inside `Suspense`, so opening a tab from
  another one never waits for the lookup. The markup is still in the raw HTML.
- Only the Profile tab describes the DRep. Another page refers to it by `@id`.

### Votes (#842)

`drepVoteActions()` in `frontend/src/lib/drepVoteStructuredData.ts` builds a
`VoteAction` for each vote in the server HTML.

- `agent` is the DRep and `object` the governance action, both by `@id` only.
- `actionOption` is the choice as the ledger records it: `Yes`, `No` or `Abstain`
  in every language, like the `@id`. `endTime` is left out when it is not known.
- A "Did not vote" row is the absence of a vote and publishes nothing. Off-chain
  poll votes are not described.
- Every page and filter of the tab shares one canonical address, so only the
  default first page publishes votes. Another view, or a failed read of the votes,
  still publishes the page and its breadcrumb. The page renders the markup, because
  a layout cannot see the query.
- Never publish a tally or voting power as a rating or review.

## Treasury-funded entities (#826)

`entitySubject()` in `frontend/src/lib/entityStructuredData.ts` builds the entity.

- The type follows the recorded kind: `Person` for a person, `Project` for an open
  source project and `Organization` for every other kind.
- The logo comes from `entityLogo()` only, as an `ImageObject` with the address of
  the light theme logo. It is `logo`, or `image` for a person, because schema.org
  has no logo for one.
- `url` is the website. `sameAs` lists the X, GitHub and forum links.
- Never publish wallet addresses, claim status or fund figures.
- Only the Profile tab describes the entity. The Record tab describes itself. The
  owner, claim and dispute pages are not indexed and publish nothing.

## MBOs, DAOs and groups (#827)

`mboGroupSubject()` in `frontend/src/lib/mboStructuredData.ts` builds the group.

- Every group is an `Organization`.
- A standalone group publishes its name, description, light theme logo and official
  site, under an `@id` of its own.
- A group linked to a treasury-funded entity is that entity. It reuses
  `entityNodeId()` and adds only its name, because its page shows no logo,
  description or site and links to the entity profile for them. An entity recorded
  as an open source project is a `Project` there, which schema.org defines as a kind
  of `Organization`, so both pages agree.
- Funding roles, figures and related groups are not published.
- The markup needs both the directory and the detail read, and an English page.

## List search (#824)

The page node of a list with its own search carries a `SearchAction` as
`potentialAction`. The header search has no results page of its own, so the site
does not advertise one search address.

- S1: `frontend/src/lib/listSearch.ts` names each searchable list and the
  parameter it reads. The header search, the DRep "not found" search and
  `pageGraph()` all use it, so never write such an address by hand. A new list
  also needs its own entry in `searchers` to appear in the header search.
- S2: the template keeps the page language and starts on the first page.
- S3: a filtered list stays noindex, so by G4 it publishes no markup.
- S4: Google no longer shows a sitelinks search box. This describes the search to
  other readers of schema.org; claim no search appearance from it.

## Lists (#834)

`listGraph()` in `frontend/src/lib/webpageStructuredData.ts` builds the markup of
every list. Its `ItemList` has the `@id` `<canonical>#list`.

- L1: list the rows in the server HTML and no others, in the order shown. Position
  starts at 1 on every page of a list, because each page has a list of its own.
- L2: a row has a `position`, a `name` and a `url`, and nothing else. Its record is
  described on its own page.
- L3: `url` is the canonical address of the record, which can differ from the link in
  the row. The DRep and notes lists link to the CIP-129 form of an ID, and a DRep row
  opens the Timeline tab. The markup gives the Profile address with the CIP-105 form:
  use `profileCanonicalPath()`. A proposal's address leaves out the group and cycle.
- L4: a row without a name keeps its place and has no `name`. "No name provided",
  "Untitled survey" and "Title unavailable" are never names. Nor is a DRep name that
  could not be read or does not match its on-chain hash. The API gives an action's title
  only when it matches its hash.
- L5: a page publishes nothing when it is not indexed, when its read failed and when it
  has no rows. That includes the page itself and its breadcrumb. An operating group's
  proposal page follows the same rule: its grants are listed, and without any it
  publishes nothing.
- L6: rows that the browser loads are not described: more notes, more surveys and the
  GovTool polls below the surveys.
- L7: the sitemap lists its links to pages of 1694.io. Links to other sites are left
  out, because they are not records of ours. A page with two links, such as the DRep
  directory, is listed once, under the name of the first. It shows no breadcrumb, so it
  has none.

## Governance actions (#828, #839, #840)

`governanceActionPageGraph()` in `frontend/src/lib/governanceActionStructuredData.ts`
describes the action on its own page.

- The type is `Legislation`, which schema.org defines as a legal document,
  "enforceable or not". The project owner decided on 24 December 2026 that an
  action is a legal document of Cardano: the constitution defines the process and
  the ledger enforces the result. This replaces the `CreativeWork` of #828.
- `legislationJurisdiction` is always "Cardano", so the markup never suggests a
  law made by a state. Never use `GovernmentOrganization`, and never publish vote
  tallies as ratings or reviews. `legislationPassedBy` is left out, because it takes
  an organization or person and the voting bodies are neither.
- An action is `<origin>/cardano-governance-actions/<CIP-129 ID>#action` in every
  language: use `governanceActionNodeId()` wherever a page refers to one.
- `identifier` and `legislationIdentifier` are the CIP-129 ID. `datePublished` is
  when the action was submitted on chain, `legislationDate` the day it was ratified
  and `legislationDateOfApplicability` the day it was enacted. An expected
  enactment is never published.
- `legislationLegalForce` is `NotInForce` for an action that is in voting, ratified
  but not enacted, expired or dropped. For an enacted action it is the answer the
  page shows, from [`force`](governance-action-force.md) in the record: `InForce`,
  `PartiallyInForce` or `NotInForce`. An enacted action without that answer leaves it
  out, as does a treasury withdrawal, which is completed once paid. An Info action
  always leaves it out: the constitution says it is not enacted on chain. So does a
  stale record or one without a type.
- `legislationRepeals` and `legislationAmends` refer to the earlier actions that this
  one replaced wholly or in part, by the `@id` of their own pages. The page links to
  the same actions.
- `name` and `abstract` come from the action's metadata and are published only when
  it matches its on-chain hash. The other fields come from the chain, so an action
  with unreadable or changed metadata is still described by them. "Title
  unavailable" is never published. A title that does not match, or was not
  checked, still names the `WebPage` and the breadcrumb, because the visitor sees
  it there (G1, B4), but never the action itself.
- `legislationType` is a `CategoryCode` with the words of the type badge and the
  `@id` of its definition (#841). A record without a type leaves it out.
- `creativeWorkStatus` is the words of the status badge. A stale record leaves it
  out, because the page warns that it may have changed.
- Only English action pages are indexed, so by G4 only they carry the markup. The
  votes page carries none.

## Governance action types (#841)

`/learn/cardano-governance-action-types` defines each type once, and the type badge
of an action links to it. `actionTypesData()` in
`frontend/src/lib/webpageStructuredData.ts` builds the markup.

- T1: the anchor of a type is its key in `actionTypes`, such as
  `#treasury-withdrawal`. It is part of a published `@id`, so it never changes.
- T2: the name is the word of the badge, from `governanceReference.type`. Never
  write a second one. The description is the text of the section.
- T3: who votes and whether the type takes effect are in `actionTypeRules`
  (`frontend/src/lib/governanceActionTypes.ts`). They follow the requirements table
  of CIP-1694 and Articles II.5 and III.1 of the constitution. A test compares them
  with the CIP. A new type does not compile until it has an entry.
- T4: the page is indexed in English only until its translations are reviewed. The
  `@id` has no language, so it stays the same when more languages are indexed.

## Budget proposals and grants (#829)

`proposalSubject()` in `frontend/src/lib/proposalStructuredData.ts` builds the
proposal.

- The type is `CreativeWork` and `name` is the title the page shows. The `@id` uses
  the record's own ID, so a page opened under an older ID describes the same
  proposal.
- `creator` is the entity after "Submitted by". A proposal without one leaves it
  out. The proposer's GovTool username is not published, because we do not know
  who is behind it.
- `mentions` is the funding group. A group can run the round, administer it or
  receive the money, and schema.org has no property that covers all three. The
  group's own record says which `@id` it has; when that read fails, the proposal is
  published without its group.
- `funding` is a `MonetaryGrant`, only on a record of kind `grant` whose state is
  `awarded`, `in-progress`, `complete` or `closed`. A grant closes only after it was
  awarded. `unknown` publishes no grant.
- The grant's `name` is the programme and its `funder` the committee after "Awarded
  by", as an `Organization`. `fundedItem` is the grantee's name as text, because
  the record does not say whether it is a person or an organisation. schema.org
  [expects such text](https://schema.org/docs/datamodel.html) in practice, although
  the property formally asks for a type. A source that names no grantee writes
  `N/A` or `(not published)`; `fundedItem` is then left out.
- `amount` is the record's `awarded` figure, which the grant page shows. A grant
  without one leaves it out. The requested amount is never published.
- `currency` is `ADA`. ADA has no ISO 4217 code, and
  [schema.org](https://schema.org/currency) asks for the ticker symbol of a
  cryptocurrency. `value` is in ADA, not lovelace.

## Surveys (#830)

`surveySubject()` in `frontend/src/lib/surveyStructuredData.ts` builds the survey.

- schema.org has no survey type, so the type is `CreativeWork`. `hasPart` lists each
  prompt as a `Question` with the number shown before it.
- Never use `QAPage` or `FAQPage`, and never publish the options, answers, counts or
  reveal details of a survey, sealed or not. A poll has no correct answer.
- The name, description and prompts are the ones the page shows, from the same
  helpers in `surveyPresentation.ts`. With an off-chain document, a prompt comes only
  from its verified text. Until then the page shows "Question 1" and the markup
  has no question, even if the chain holds a prompt.
- The heading names the page, so a poll about a governance action goes by that
  action's title. "Untitled survey" is never published.
- `expires` is the time after "Closes", when the survey stops taking answers. A
  survey with no known closing time leaves it out. So does a cancelled one, because
  it ended earlier.
- A closed or cancelled survey is still described. An invalid survey, or one of a
  version we do not support, publishes nothing, not even its breadcrumb.

### Survey results as a dataset (#836)

`surveyDataset()` in the same file describes the CSV files the page offers. The
page passes it to `pageGraph()` as `related`: it is not the subject of the page, and
it points at the survey with `isBasedOn`.

- There is one `DataDownload` for each file, at an address the page links to. Both
  come from `surveyCsvHref()`. The tally link appears once the browser has read the
  result.
- The tally is the plain `tally.csv`, one count per credential. The page links to it
  when that count is chosen, and by itself when stake cannot be read. Never publish
  `tally.csv?count=stake`: the API answers 503 when it cannot read the stake behind an
  answer, and a published address must always download.
- A cancelled survey has no tally on its page, so its dataset has the responses only:
  use `surveyCancelled()` for the page and the markup. A survey without answers still
  offers both files and keeps its dataset.
- Publish no dataset while the answers are sealed, also after a reveal that failed:
  use `answersSealed()`. A survey we cannot interpret has none either. Nor does one
  without a title, because Google requires a name and "Untitled survey" is never
  published.
- The name and description are ours, in the page language, and name the survey. Google
  requires a description of at least 50 characters, in every language.
- `license` is [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), approved
  by the project owner on 24 December 2026. It covers the rights Lido Nation holds in
  the compiled file, not question or answer text written by others. The page says so
  beside each download, from the same address. The Apache 2.0 licence is for code.
- The dataset names no `creator` or `publisher`, like every page about a record (P2).
- The proposals CSV has no public address of its own, and analytics pages are not
  indexed. Neither is described.

## Public DRep notes (#831)

`noteSubject()` in `frontend/src/lib/noteStructuredData.ts` builds the note.

- The type is `Article`: `headline` is the title and `keywords` are the tags the
  page shows: both use `displayTags()`. The text of the note is not repeated in
  the markup.
- `author` refers to the DRep with `drepNodeId()`. The DRep is described on its
  Profile tab only.
- `datePublished` is when the note was first shared, or when it was written if that
  was not recorded. `notePublishedAt()` gives it to the page and to the markup, so
  they agree.
- `dateModified` is the date after "Edited". A note not edited since it was shared
  has none: the API also records the sharing of a saved draft as an edit, so
  `editedAfter()` drops an edit date that is not later than the publication date.
- Only a note that everyone may read is described. `noteSubject()` checks the
  sharing itself, as well as the page, so a note for delegators or only its author
  never puts its title or dates in the page source.

## Comments (#832)

Only comments in the server HTML are described. Never load a thread to add markup.

| Source | In the server HTML | Markup |
| --- | --- | --- |
| Archived CIP-1694 conversation | the first 20 of 753 | a `Comment` for each |
| Responses to a note | none, the browser loads them | none |
| Comments on a budget proposal, live or archived | none, the browser loads them | none |

`cipReaderData()` lists the comments in the `comment` field of the CIP's
`TechArticle`.

- `@id` and `url` are the comment's own address on GitHub. `datePublished` is the
  date the page shows.
- `author` is a `Person` with the account name and GitHub address the page shows;
  `historyAuthor()` gives both to the page and to the markup. GitHub organizations
  cannot comment. A deleted account is no author.
- The text is not repeated, as for notes. It is Markdown, not the words the visitor
  reads, and can hold an email address or a wallet address.
- The archive does not record which comment answers which, so neither does the
  markup. It holds public comments only.
- The script waits for the archive behind its own `Suspense` boundary, so it lists
  exactly the comments the page received and the reader still shows first. When the
  archive cannot be read, the CIP is described without comments. Comments that the
  visitor loads later are not added.
- If the server starts to send note responses or proposal comments, describe them
  in the same change: a `Comment` in the `comment` field of `noteNodeId()` or
  `proposalNodeId()`, a reply in the `comment` field of the comment it answers, and
  an author only as the page names them, never as an address or account ID.
  `publicResponses.cy.ts` checks that the server sends none today, so it fails first.

## Constitution (#833)

`constitutionSubject()` in `frontend/src/lib/constitutionStructuredData.ts` builds
the version of the constitution that the page shows.

- The type is `Legislation` and `legislationJurisdiction` is "Cardano", for the
  reason given for governance actions. 1694.io is never its author or publisher.
- `legislationLegalForce` comes only from the ledger. When it confirms a version,
  that one is `InForce` and every other is `NotInForce`. When it is unavailable or
  unmatched, the field is left out for all of them, whatever the index says.
- `name` is the name on the version card and `version` is the ID in our address. A
  version that goes by its governance action has no number, so it has no `version`.
- `url` is the "Open the original" link and `identifier` the document hash, which
  together are the source anchor. An address we cannot link to has no `url`.
- `hasPart` lists the headed parts of the text, as the contents list does: the
  preamble, the articles and the appendices. Their text is not repeated.
- An older version shares the canonical address of the page but has an `@id` of its
  own, so it is never taken for the version in force.
- The comparison, an unread text and a text that does not match its on-chain hash
  publish nothing.

## About DReps and the roadmap (#835)

`aboutDrepsData()` and `roadmapData()` in
`frontend/src/lib/webpageStructuredData.ts` build both pages. `description` is the
lead text below the title.

- About DReps is a plain `WebPage`: `AboutPage` is for a page about the site itself.
  Its main subject is a `DefinedTerm` for "DRep" at `<origin>/dreps#drep` in every
  language, defined by the lead. A DRep's own node is `<origin>/dreps/<ID>#drep`.
- The roadmap is an `AboutPage` with its title and lead only. The browser loads the
  project activity, so releases, changes and tasks are never described. It shows no
  breadcrumb and publishes none.
- The roadmap is indexed in English only, because its translations are unreviewed.
  The route's metadata and markup use the same decision, so other languages publish
  nothing.

## Preview and tests

Preview sends a blanket `X-Robots-Tag: noindex` outside the application
([preview indexing](preview-indexing.md)). G4 follows the page's own index
decision, so Preview shows the same markup as production and can be checked there.

Tests, under `frontend/`: the builder in
`src/tests/lib/webpageStructuredData.test.ts`, DRep profiles in
`src/tests/lib/drepStructuredData.test.ts`, their votes in
`src/tests/lib/drepVoteStructuredData.test.ts`, entities in
`src/tests/lib/entityStructuredData.test.ts` and `entityPages.test.ts`, groups in
`src/tests/lib/mboStructuredData.test.ts` and `src/tests/app/mboPages.test.tsx`,
budget proposals in `src/tests/lib/proposalStructuredData.test.ts`, surveys in
`src/tests/lib/surveyStructuredData.test.ts`, notes in
`src/tests/lib/noteStructuredData.test.ts`, the CIP's comments against the streamed
HTML in `src/tests/app/cip1694Page.test.tsx`, the constitution in
`src/tests/lib/constitutionStructuredData.test.ts`, governance
actions in `src/tests/lib/governanceActionStructuredData.test.ts` and
`src/tests/app/governanceActionRoutes.test.tsx`, the script escaping in
`src/tests/components/WebpageJsonLd.test.tsx`, and the raw HTML against the
visible page and canonical in `cypress/e2e/SEO/publicResponses.cy.ts`, which also
compares every list with its visible rows. Every page
with a trail is rendered in `src/tests/app/breadcrumbMarkup.test.tsx`, which
compares each published level with the visible one, and checks the rows of each list.
The same file compares the description of About DReps and the roadmap with the visible
lead, and checks that the roadmap publishes nothing in the other languages.
The tally link of a survey is not in the server HTML, so
`src/tests/components/surveys/SurveyResults.test.tsx` compares it with the dataset.

## Requirements and contracts (#437)

- R1: one server-rendered `application/ld+json` serializer; escape `<` before
  embedding. Parsing the script must recover the original text.
- R2: emit semantic `WebSite` identity on the default localized home and
  `BreadcrumbList` on About DReps and the ready CIP reader. Use the existing
  canonical URL policy. Include the visible Home and current labels, not the
  unlinked Learn category; do not make up a destination for it.
- R3: on the ready reader, identify the English CIP as the reader's main entity
  using the visible source link, title, source creation and modification dates.
  A cached document describes the same visible snapshot. Loading/error states
  render no CIP schema. No author, publisher, ratings or search feature claims.
- R4: parse the payloads with the public SEO response fixture and compare with
  DOM labels, links, canonical and source dates; assert absence on unrelated
  pages. Record the consumer guidance and deployment baseline separately.

`WebpageJsonLd` embeds the page graph. The editorial builders accept
validated locale plus translated labels (and the reader snapshot for CIP).
They do not crawl, fetch additional data, or alter metadata, indexing or routes.

## First-party guidance and deployment baseline

- [Next.js JSON-LD](https://nextjs.org/docs/app/guides/json-ld): embed a JSON-LD
  script and escape `<` at serialization.
- [Google breadcrumb documentation](https://developers.google.com/search/docs/appearance/structured-data/breadcrumb):
  at least two items and a typical user path. Breadcrumbs here describe the
  localized navigation; their presence does not guarantee a search appearance.
- [Google site names](https://developers.google.com/search/docs/appearance/site-names):
  site names are domain/subdomain-level, not per locale. The site's root directs
  to the localized home; the markup describes one site, not a separate `/en`
  site. No claim is made about Google's handling of the localized landing URL.
- [Schema.org TechArticle](https://schema.org/TechArticle) and
  [WebPage](https://schema.org/WebPage): model the visibly attributed document
  as the reader's main entity, not as an article published by 1694.io.
- Read-only spot check on 10 December 2026: Preview returned 200 and canonicals
  for the three English routes, with no webpage JSON-LD. Production returned 200
  for home and About DReps, 404 for the reader, and no webpage JSON-LD on those
  samples. These are pre-change observations, not rollout validation.

## Live validation (#837)

Checked on 27 December 2026 against production and Preview, just after 2.53.0 was
deployed to production.

### How

- Production: each address below went through the
  [Schema Markup Validator](https://validator.schema.org/), and all but those marked
  "not run" through Google's
  [Rich Results Test](https://search.google.com/test/rich-results).
- Preview is kept out of search, so its markup was pasted into the Schema Markup
  Validator. The validator refuses the full source of our larger pages, so only the
  JSON-LD script of each page was pasted.
- A script also read 515 production pages: all 169 governance actions, all 149
  entities and groups and every page in `pages-1.xml` of the sitemap, every survey
  and note on the public lists, and a sample of DReps and budget proposals. It
  checked that there is one script, that its address is the canonical one, that no
  value is empty and that schema.org knows each property.

### Production, one address of each type

The Schema Markup Validator reported 0 errors and 0 warnings on every address it
read. "None" in the last column means Google has no feature for the type, which is
not a failure.

| Page | Address under `https://www.1694.io/en` | Schema Markup Validator | Rich Results Test |
| --- | --- | --- | --- |
| Home | `/` | pass | none |
| About DReps | `/dreps` | pass | Breadcrumbs |
| Governance action types | `/learn/cardano-governance-action-types` | pass | Breadcrumbs |
| Roadmap | `/roadmap` | pass | none |
| AI agents | `/learn/ai-agents` | pass | Breadcrumbs |
| CIP-1694 reader | `/learn/cip-1694` | pass | Breadcrumbs, Articles with 2 warnings |
| Constitution | `/learn/cardano-governance-constitution` | pass | Breadcrumbs |
| List of DReps | `/dreps/list` | pass | Breadcrumbs |
| Lists of notes, actions, surveys, entities and groups | `/dreps/notes`, `/cardano-governance-actions`, `/cardano-governance-surveys`, `/cardano-treasury-funded-entities`, `/cardano-mbos-groups` | pass | not run, same markup as the list of DReps |
| List of budget proposals | `/cardano-governance-proposals?group=intersect&cycle=2025-cardano-budget` | pass | not run, same markup as the list of DReps |
| Sitemap | `/sitemap` | pass | none |
| DRep profile, `Person` | `/dreps/drep1zxy6uhnrwzhuvnarn7gfa0fpcysn6vcuxwsle6xxrf2vq3xvf38` | pass | Breadcrumbs, Profile page |
| DRep profile, `Organization` | `/dreps/drep185yt5r9avk7m9zfyx4cuycak9eeksj0w6rfua6t9c4q6k23mz02` | pass | Breadcrumbs, Profile page |
| DRep votes | `/dreps/drep1ztnap45v9hyhpxlnpmn6avxv0vvevx7zfhztdprux875vntmd0r/votes` | pass | Breadcrumbs |
| DRep, other tab | `/dreps/drep1qfs3q0p95un4rkehd6h6qzjawjzz5hs7pn5mv8akhx547gt9mad/delegators` | pass on the second run, the first read no markup | Breadcrumbs |
| Public DRep note | `/dreps/drep185yt5r9avk7m9zfyx4cuycak9eeksj0w6rfua6t9c4q6k23mz02/notes/1` | pass | Breadcrumbs, Articles with 3 warnings |
| Governance action in force | `/cardano-governance-actions/gov_action1w2w64uhelz0cg2np7m37hal905tdd7jpzm3fcyc3g7qvkwgfppgqqfsggt5` | pass | Breadcrumbs |
| Funded entity, `Organization` | `/cardano-treasury-funded-entities/wachsman` | pass | Breadcrumbs |
| Funded entity, `Project` | `/cardano-treasury-funded-entities/opshin` | pass | not run |
| Entity record | `/cardano-treasury-funded-entities/opshin/record` | pass | Breadcrumbs |
| Budget proposal with a grant | `/cardano-governance-proposals/intersect-grants-2024-lidonation` | pass | Breadcrumbs |
| Survey with its dataset | `/cardano-governance-surveys/0a8e0f0d9aab3ba80e29a7c67940331e0c3f93ea6c832feb1431db48f09c9d28/0` | pass | Breadcrumbs, Datasets with 1 warning |
| Group with its own `@id` | `/cardano-mbos-groups/pragma` | pass | Breadcrumbs |

Production has no funded entity recorded as a person, so that type has only its unit
test.

### Preview

One example of each type passed the Schema Markup Validator with 0 errors and 0
warnings. Preview has no public note, so its list of notes rightly publishes nothing
and the note type was checked on production only. Pages that must publish nothing:

| Case | Example | Result |
| --- | --- | --- |
| Not indexed | `/en/analytics`, `/de/roadmap`, `/en/dreps/list?s=ada` | `noindex`, no markup |
| Missing | `/en/dreps/not-a-credential`, `/en/cardano-treasury-funded-entities/no-such-entity-837` | 404, no markup |
| Failed read | `/en/dreps/drep1x7u9723rvnvuhtfsmvrepmle6avp2tuw89kmpx6x6997vyeh6lm`, metadata `unavailable` | no markup |
| Unverified identity | `/en/dreps/drep186p32chrwc8klgnzs92dr37uy9ucakepq9ft65n9ncsp7p6gszc`, metadata `invalid` | no markup on the Profile, Votes and Timeline tabs |

### Warnings we accept

All are optional fields that Google suggests:

- Note: no `image`, and no name or address on `author`. The author is a reference to
  the DRep's own node, and a note has no picture.
- CIP-1694 reader: no `image` and no `author`. The document is not ours (R3).
- Survey dataset: no `creator` (P2).

### What stays private

Across the 515 pages, no markup held a note for delegators, a survey answer, a
rating or a review. DReps with unverified or unreadable metadata published nothing.
"No name provided" appears only in breadcrumbs, as specified above. No survey on
either network was sealed that day, so sealed answers are covered by
`publicResponses.cy.ts` only.

### Defects

- #879: the page of a survey that does not exist answered 200 without `noindex`. It
  published no markup. It now answers 404, and a survey that could not be read has
  `noindex`.
- #880: AlphaGrowth's proposal list hides its 26 grants and publishes no markup,
  although the address is indexable and in the sitemap. !1725 fixed this on `dev` the
  same day, after 2.53.0; check the address again after the next production release.

### Search Console

| | 24 December 2026 (baseline) | 27 December 2026, data up to 26 December |
| --- | --- | --- |
| Breadcrumbs | 1 valid, 0 invalid | 39 valid, 0 invalid |
| Profile page | not reported | 1 valid, 0 invalid |
| Sitemap | read, 7,526 pages | read on 26 December, 7,528 pages |

Google had not yet crawled 2.53.0 at that point. Check the reports again once it has:
Articles and Datasets should appear beside these two.
