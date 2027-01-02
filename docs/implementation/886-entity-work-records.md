# An entity's code, apps and the awards behind them (#886)

The record of which code and apps belong to an entity, and which award paid for each. The rest of the Body of work tab reads from it. This change stores and loads the records; nothing is shown yet.

## Tables

Migration `1798452000000-EntityWorkRecords` adds:

- **`entity_work_items`**: one row per entity and piece of work. `kind` and `ref` name it:

  | `kind`                | `ref`                                                                    | Example            |
  | --------------------- | ------------------------------------------------------------------------ | ------------------ |
  | `github_organisation` | The name in the GitHub address                                           | `txpipe`           |
  | `github_repository`   | `owner/name`                                                             | `pragma-org/amaru` |
  | `leaderboard_app`     | The app's `label` in cardano.org's `tx-stats.json`, not its display name | `sundaeswap`       |

  GitHub ignores case, so GitHub names are stored in lower case.

- **`entity_work_left_out`**: repositories an organisation holds that do not count as its work, each with a reason. One file cannot both list and leave out a repository. Across files, a repository listed on its own counts.
- **`entity_work_not_found`** (#893, migration `1798583000000-EntityWorkNotFound`): we looked and found nothing. One row per entity and `work_type`, `code` or `leaderboard_app`, with the date and where we looked. No row and no work means that nobody has looked.
- **`entity_work_links`**: one work item joined to one award, `suggested` or `confirmed`. The database refuses a confirmed link without `reviewer` and `reviewed_on`, and a suggested link with either.

A link may also carry `progress_name` and `progress_url` (#980, migration `1798848000000-GithubRepositoryWork`): the page where the team reports its own progress on that award. The [Work done tab](../specs/980-work-done-tab.md) links to it and never copies its figures. A migration adds one, after a person has checked that the team runs the page. A merge keeps it.

Items and links carry `basis`, `recorded_on` and `evidence`, as a proposal tie does.

## Naming an award

`network`, `award_source` and `award_id`:

| `award_source`                                         | `award_id`                                   | The entity holds it when                                                     |
| ------------------------------------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------- |
| `cardano_treasury`                                     | The governance action, `hash#index`          | It is tied to the action as recipient. An administrator did not receive it.  |
| A funding group's slug, such as `intersect` or `amaru` | The proposal ID in the entity's proposal tie | It has that proposal tie                                                     |
| `project_catalyst`                                     | The Catalyst Explorer proposal ID            | The ID is listed for the entity in `packages/catalyst`                              |

An import runs during a deploy, before the saved copy of Catalyst Explorer may exist, so it does not read that copy. To link a proposal that an entity holds only through its Catalyst Explorer group, list its ID for the entity in the Catalyst file as well. A proposal reached both ways is counted once. Keep an ID in the Catalyst file while a catalogue links to it: a new database imports every catalogue again and stops when the ID is gone.

A tie that a reviewer made on the live site is not in Preview or in a new database. A catalogue that links work to such an award must list the tie too, or its import stops there.

Holding a proposal does not mean it was funded. The reader of awards decides that.

## Shared work

Work held by two entities is accepted only when it is marked `shared` on both. A repository also counts as held by an entity that holds its organisation, unless that entity leaves the repository out.

A reader must treat a repository as shared when any entity's record of it is shared, including when it reaches the repository through an organisation. Its commits are never credited to one entity.

The repositories each entity holds, without forks and those it leaves out, are worked out every day in `entity_work_repositories` ([GitHub activity](../specs/888-github-activity.md)).

The figures of a leaderboard app are read every day into `app_leaderboard_figures` ([App transactions and rank](../specs/889-app-leaderboard.md)).

## In a catalogue file

Each entity may have a `work` list. It may also have a `nothingFound` list, described below. Catalogues without them load as before, with the same checksum.

```json
"work": [
  {
    "kind": "github_organisation",
    "ref": "example",
    "basis": "public_record",
    "recordedOn": "2026-12-29",
    "evidence": "https://example.com links to github.com/example",
    "leftOut": [{ "repository": "a-fork", "reason": "Fork", "recordedOn": "2026-12-29" }]
  },
  {
    "kind": "github_repository",
    "ref": "pragma-org/amaru",
    "shared": true,
    "basis": "public_record",
    "recordedOn": "2026-12-29",
    "evidence": "https://example.com/team names it",
    "awards": [
      {
        "network": "mainnet",
        "awardSource": "amaru",
        "awardId": "the-proposal-id",
        "status": "confirmed",
        "reviewer": "Who checked it",
        "reviewedOn": "2026-12-30",
        "basis": "public_record",
        "recordedOn": "2026-12-29",
        "evidence": "https://example.com/report names the repository"
      }
    ]
  }
]
```

An entity can also say that nothing was found, separately for code and for leaderboard apps:

```json
"nothingFound": [
  {
    "type": "leaderboard_app",
    "recordedOn": "2026-12-30",
    "lookedIn": "cardano.org's lists of apps by transactions"
  }
]
```

- One file cannot give an entity both work and "nothing found" of the same type.
- Work in a later file replaces "nothing found" of its type. Once there is work, "nothing found" in a later file is ignored.
- A later search that still finds nothing updates the date and where we looked. An earlier one changes nothing.

To link an award to one repository of a listed organisation, list that repository as an item too.

This repository is public, so a reviewer's name in a catalogue file is public.

A new file goes live through a migration that calls `seedEntityCatalogueWith`, like every catalogue. A later file can add records, mark an item shared and confirm a suggested link, which then takes the new file's evidence. It never unmarks, unconfirms or deletes. Removing a wrong record needs a migration, and a migration that deletes ties must delete the links to those awards too.

An import stops, and changes nothing, when work held by two entities is not marked shared or a link names an award the entity does not hold.

## Suggested links of 30 December 2026 (#894)

[`entity-work-awards-2026-12-30.json`](../../backend/src/entity-registry/data/entity-work-awards-2026-12-30.json) suggests 51 links for 15 entities, for treasury withdrawals and Amaru only. A link is there when the award's title or document names the repository or its product. Nobody has confirmed any of them. The file also lists four treasury ties that a reviewer made on the live site, so that a new database accepts the links. To confirm one, list it in a new file as `confirmed`, with the reviewer and the date.

## Suggested links of 31 December 2026 (#894)

[`entity-work-awards-2026-12-31.json`](../../backend/src/entity-registry/data/entity-work-awards-2026-12-31.json) suggests 52 more links for 32 entities, loaded by migration `1798704000000-EntityGrantAwards`. It covers the awards of Intersect, AlphaGrowth and the Cardano Builder DAO, and the treasury withdrawals and Amaru awards that had no link. Nobody has confirmed any of them.

- It adds six repositories that were not on record: `scalus3/scalus`, `intersectmbo/plutus`, `blockfrost/blockfrost-platform`, `jeluard/amaru-doctor`, `plutonomicon/cardano-transaction-lib` and `flux-point-labs/orynq-sdk`.
- An app is linked when the award pays for the app itself and no repository on record clearly holds that work.
- Eryx, NFTCDN and Vacuumlabs hold their withdrawal through an Intersect proposal tie, so the link names `intersect` and the proposal ID.
- Awards for marketing, liquidity, salaries, events and audits are not linked.
- Project Catalyst is still to do. Catalyst Explorer did not answer on 31 December 2026, so we could not check which proposals were funded.

The 56 links to treasury withdrawals in these two files were confirmed on 2 January 2027 by [`entity-work-awards-2027-01-02.json`](../../backend/src/entity-registry/data/entity-work-awards-2027-01-02.json) (#940). The links to other awards are still suggestions, except two of Intersect's.

### Treasury withdrawals and Amaru awards without a link

For tracked treasury projects, [the record of #940](940-project-vendors.md#projects-without-linked-work) is newer and complete.

A person still has to agree with this list. "None expected" means that the award pays for something other than public code.

| Entity                           | Award                                                                  | Public work                                                                |
| -------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Antithesis                       | Automated testing with Antithesis                                      | None expected: use of a testing service, under a confidential agreement    |
| Crypto Accounting Group          | Accounting                                                             | None expected                                                              |
| CZ Ventures                      | Project and product management, both halves of 2026                    | None expected                                                              |
| Open the Lead                    | Node Diversity Workshop #2 and Cardano Summit 2025; workshop in Porto  | None expected: events                                                      |
| Cardano Foundation               | TOKEN2049 Singapore 2026; Cardano Summit 2025; Global Events Marketing | None expected: events                                                      |
| Draper Dragon                    | Orion Fund                                                             | None expected: an investment fund                                          |
| Flowdesk                         | Exchange listing and market making                                     | None expected                                                              |
| Cyber Castellum                  | Security research and testing                                          | Not found                                                                  |
| Wolf PXL                         | Stake pool relations and DevOps                                        | Not found. It includes work on Amaru's documentation                       |
| Sundae Labs                      | Haskell and Pallas CBOR decoding; hourly work                          | Unclear which repository was paid for                                      |
| Anzens                           | Expanding Stablecoin / Cardano Native Asset Support                    | Not found                                                                  |
| Cardano Foundation, Input Output | Cardano Critical Integrations Budget                                   | Unclear: the document names no repository of either                        |
| Eternl                           | Eternl Maintenance; Path to Sustainability v2                          | Unclear: the wallet's interface is closed, and its libraries are not named |
| Input Output                     | Cardano Upgrades; Cardano Maintenance Initiative                       | Unclear: the documents do not say which of the shared node repositories    |
| Input Output                     | Beyond Minimum Viable Governance; Input Output Research                | Not found                                                                  |
| Input Output                     | Catalyst 2025                                                          | It pays for Hermes, whose repository the Cardano Foundation now holds      |
| Maestro                          | Complete Web3 developer stack                                          | Unclear: the document names no repository                                  |
| Vacuumlabs                       | Ledger App Rewrite                                                     | Unclear: the app is published by Ledger                                    |

### Grants without a link

62 awards of the three grant programmes got no link: 20 of Intersect, 21 of AlphaGrowth and 21 of the Cardano Builder DAO, read from the live site on 31 December 2026. No reason is recorded for each one, so a missing link here does not mean that there is no public work. A person still has to go through them for #894.

| Programme           | Entity              | Award                                                                                                                  |
| ------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Intersect           | Anvil               | Support for and expansion of the Anvil SDK                                                                             |
| Intersect           | Appold              | Research paper on bringing USDT and USDC natively to Cardano                                                           |
| Intersect           | Bloxico             | Establish the first version of the Constitutional Committee Portal                                                     |
| Intersect           | Clarity             | Facilitate a poll (voting on chain) to approve the Constitution                                                        |
| Intersect           | ELK                 | ELK Consortium                                                                                                         |
| Intersect           | Eternl              | Implement CIP-149 optional DRep donation in wallet, with anonymised usage reporting; Update Eternl to implement CIP-95 |
| Intersect           | Gimbalabs           | Update Dandelion for the Conway Ledger Era                                                                             |
| Intersect           | Hosky               | Hosky                                                                                                                  |
| Intersect           | Lido Nation         | Governance action outcomes section in GovTool                                                                          |
| Intersect           | Rare Network        | Consensus 2024 Cardano side event                                                                                      |
| Intersect           | selfdriven          | Engaging young people into Cardano Governance                                                                          |
| Intersect           | Strica              | CIP-95 in Typhon Wallet, and Conway information in Cardanoscan                                                         |
| Intersect           | Sundae Labs         | Establish a Cardano governance metadata standard                                                                       |
| Intersect           | SWARM               | To run Intersect TownHalls & After TownHalls until the end of 2024                                                     |
| Intersect           | VESPR               | Upgrade the Vespr wallet to support standard functionalities within the Conway ledger era                              |
| Intersect           | WADA                | WADA / Josh Fielding & Mercy Fordwoo; RFP 04 — Brand Awareness & Perception                                            |
| Intersect           | WeDeliver           | First version of the proposal discussion forum                                                                         |
| Intersect           | Xerberus            | Deliver Cardano Ballot Voting Analysis                                                                                 |
| AlphaGrowth         | Ankr                | Monte: Curated money market                                                                                            |
| AlphaGrowth         | Awen                | Concredo: DRep-vault lending                                                                                           |
| AlphaGrowth         | Cardanians          | Cardanians: Community campaigns                                                                                        |
| AlphaGrowth         | Clarity             | Clarity: Shareholder governance for WayUp                                                                              |
| AlphaGrowth         | Crypto Crow         | Crypto Crow: Content partnership                                                                                       |
| AlphaGrowth         | Deploi              | Deploi: Private-credit issuance                                                                                        |
| AlphaGrowth         | Dial                | Dial: Programmable invoicing                                                                                           |
| AlphaGrowth         | Gatewayz            | Gatewayz: AI inference vault                                                                                           |
| AlphaGrowth         | Hivault             | Outbid: Token launchpad                                                                                                |
| AlphaGrowth         | Lava                | Lava: L-ADA liquid staking                                                                                             |
| AlphaGrowth         | Liqwid Labs         | Liqwid V3: Isolated money markets                                                                                      |
| AlphaGrowth         | Merkl               | Merkl: Incentive campaigns on Cardano                                                                                  |
| AlphaGrowth         | Midgard Labs        | Midgard Labs: Bulk smart-contract audits                                                                               |
| AlphaGrowth         | RealFi              | RealFi: iUSD minting and ReBond vault support                                                                          |
| AlphaGrowth         | ReBond              | ReBond: Tokenised reinsurance bonds                                                                                    |
| AlphaGrowth         | SIPO                | AIRA: Municipal points wallet for Japan                                                                                |
| AlphaGrowth         | Steer Protocol      | Steer Protocol: Automated liquidity manager; Steer Protocol: Rehypothecation framework                                 |
| AlphaGrowth         | Sundae Labs         | Sundae Labs: Concentrated-liquidity exchange                                                                           |
| AlphaGrowth         | TxPipe              | TxPipe: Smart-contract audits                                                                                          |
| AlphaGrowth         | VIA Labs            | VIA Labs: AnyToAny bridge and aggregator                                                                               |
| Cardano Builder DAO | Anvil               | Anvil: enterprise integrations and hackathon; Anvil: developer API and Rosetta support                                 |
| Cardano Builder DAO | BankFi              | BankFi: asset-backed platform and company raises                                                                       |
| Cardano Builder DAO | Bodega Labs         | Bodega Market: prediction market roadmap                                                                               |
| Cardano Builder DAO | Clarity             | Clarity: treasury tools and government pilots; Clarity: governance and treasury tools                                  |
| Cardano Builder DAO | FluidTokens         | FluidTokens: lending app launch                                                                                        |
| Cardano Builder DAO | Flux Point Studios  | Flux Point Studios: apps, games and AI services                                                                        |
| Cardano Builder DAO | GeroWallet          | Gero: wallet and crypto card launch                                                                                    |
| Cardano Builder DAO | Iagon               | Iagon: operating costs with repayment pledge                                                                           |
| Cardano Builder DAO | Ikigai Technologies | Ascent: Rivals onboarding and growth; Ascent: Rivals game user growth                                                  |
| Cardano Builder DAO | L4VA                | L4VA: protocol operating costs                                                                                         |
| Cardano Builder DAO | Metera Protocol     | Metera: one-step index investing                                                                                       |
| Cardano Builder DAO | Tapdano             | TapDano: Seed Vault card and app                                                                                       |
| Cardano Builder DAO | TapTools            | TapTools: analytics platform operations, rounds 1 and 2                                                                |
| Cardano Builder DAO | utxo AG             | Masumi: payments network for AI agents                                                                                 |
| Cardano Builder DAO | VESPR               | VESPR: mobile wallet growth                                                                                            |
| Cardano Builder DAO | Walkers             | Walkers: fitness app and desktop dApp                                                                                  |
| Cardano Builder DAO | Xerberus            | Xerberus: risk ratings for Cardano assets                                                                              |

## With the reviewer tools

- Removing an entity's action or proposal tie also removes the links to that award. A later import does not bring them back while the tie is gone. If a reviewer makes the tie again, list the links in a new file.
- Merging two entities moves their work, links and left-out repositories. "Nothing found" stays only when neither has work of that type, with the later of two dates. The work, or "nothing found", that an import has for an entry that was merged goes to the entry that stays. An action, proposal, group or DRep tie for a merged entry still stops the import, so list it under the entry that stays. If both had the same link, a confirmed one is kept over a suggested one. If both were tied to the same action, a recipient tie is kept over an administrator tie.
- Approving a manager's request ([#892](../specs/892-suggest-work.md)) adds the work and a confirmed link, with basis `lido_nation` and the reviewer's stake address. When another entity holds the same work, both are marked shared.
- Approving a report about a wrong link removes it, and keeps the work. A later import does not bring that link back. Only an approved request can.

## The records of 30 December 2026 (#893)

[`entity-work-2026-12-30.json`](../../backend/src/entity-registry/data/entity-work-2026-12-30.json) answers for all 173 entities, loaded by migration `1798585200000-EntityWorkCatalogue`. It links no work to an award; that is #894.

- **What counts as proof.** The company points to the GitHub organisation, or the organisation points back to the company. A matching name alone is not enough. For an app, cardano.org or the registries behind its leaderboard give the company's address.
- **Nothing found** also covers an organisation that holds no public repository of its own, only forks or none. `lookedIn` names it.
- **Forks are not listed.** The daily job leaves them out by itself. Only repositories made to test something are in `leftOut`.
- **Companies that mostly do other work.** For Ledger, Obsidian Systems, Protofire, Tweag and Vacuumlabs only the Cardano repositories are listed, one by one. Their organisations hold about 1,000 other repositories, which would hide the Cardano work and take the daily job over GitHub's limit of 5,000 requests an hour. Eternl's code is in the organisation of its maker, Tastenkunst, so it is listed the same way. A new Cardano repository of these companies needs a new file.
- **Request limit.** The listed organisations hold about 3,000 repositories. On 30 December 2026 reading them once took an estimated 4,300 to 4,500 requests, so there is little room for more large organisations.
- **Ledger's `app-cardano`** is a fork on GitHub, so the daily job does not read its activity.
