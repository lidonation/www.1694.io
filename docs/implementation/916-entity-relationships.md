# Relationships between entities: the first records (#916)

82 relationships that a public source states, collected on 31 December 2026. They are in `backend/src/entity-registry/data/entity-relationships-2026-12-31.json`, and migration `1798724800000-EntityRelationshipsCatalogue` loads them. Nothing is shown yet (#918 serves them). How a relationship is stored: [#915](915-people-and-relationships.md).

| Kind | Records | Source |
| --- | --- | --- |
| Member | 40 of the Cardano Builder DAO, 16 of Intersect, 7 of the Cardano Tooling DAO | The list each organisation publishes on its website |
| Investor | 7 for Draper Dragon, 2 for EMURGO | The investor's own announcement or portfolio |
| Subcontractor | 9, all of Input Output | Enacted treasury proposals |
| Parent | 1: utxo AG of NMKR | Sokosumi, which utxo AG runs |

## How they were collected

We searched the home pages of the entities and the text of the 112 treasury withdrawal proposals on 1694.io for owners, investors, contractors and each other's names. We read the investors' portfolios and announcements and the three member lists, and searched the web. **This is not proof that an entity without a record has no relationship.** Off-chain proposals and Project Catalyst reports were not read one by one, and about 30 entities have no website, or one that did not open or has no text without a browser.

## Rules

- **A source must say it.** A shared founder, a similar name or a news report about a post is not enough.
- **Dates:** no source gives the day an investment or a membership began, so no start is recorded. The day of an announcement is in the evidence. The only date is the end of the contract of Se7en Labs, 31 August 2026.
- **Input Output's partners are recorded as subcontractors.** The proposals call eight of them partners in a consortium, a co-venture or a collaboration, while Input Output alone signs the contract. The requester chose this on 31 December 2026, and the evidence of each says what the proposal calls it. The ninth, Se7en Labs, had a direct contract.
- **The Orion Fund's investments are Draper Dragon's**, because it manages the fund. Companies from the fund's accelerators count, because the fund counts them.
- **A name on a list is matched to an entity** by its web address, by the application it made under that name, or by a product that the entity says is its own. Handle is Kora Labs, and Masumi is utxo AG. The portfolio of the Orion Fund names the game Ascent Rivals, not its maker: it is recorded for Ikigai Technologies, whose website says that its platform GENUN Games launches the game.

## To decide: companies without an entity

Each has a relationship that a source states. We did not check whether each has received treasury money, so none was added. Whether money from the Orion Fund, which the treasury pays into, counts is for Lido Nation to decide.

| Company | Relationship | Source |
| --- | --- | --- |
| Spout Finance | Draper Dragon invested. The claim in the request is **confirmed** | [Announcement](https://www.draperdragon.com/insights/spout-investment) |
| Skalor, Verdict Machine, Sundial Protocol, Xverse | Draper Dragon invested | [Announcements](https://www.draperdragon.com/insights) |
| Agentic Dynamics, BETTER Web3, ChatterPay, Kenomic, Mentioned Market, Moshi Concepts, Nomadz, Origami Tech, Ospree, riverArk, Tata iMali | Orion Fund accelerators | [Portfolio](https://orion.draperdragon.com/dashboard) |
| SAIB | Partner in Input Output's high assurance work | [Proposal](https://www.1694.io/en/cardano-governance-actions/gov_action1w0shrfxqwv95kk0v4cn34wylz25a2cmqkq5jpc0e2yrahhqava3q2yd5rxu) |
| Tokeo, JamonBread, W3i, UTxO Company, Cooperativa Local | Members of the Cardano Builder DAO | [Members](https://buildingoncardano.io/) |
| Cardano Cube, CardanoScan | Founding coalition of the Cardano Tooling DAO | [Coalition](https://www.cardanotooling.com/) |
| Chain App, Claymates, Coin Ceylon, Dora Hacks, Midnight Foundation, Moneta, Shielded, Tangem, The Grid, Vaka Consulting, Well-Typed, Women In Move Solution | Enterprise members of Intersect | [List](https://intersectmbo.org/news/intersect-update-special-edition) |
| Gattaca | Acquired Blink Labs | [Adviser's list of deals](https://areta.io/transactions) |

## Looked at and left out

| Claim | Why |
| --- | --- |
| Input Output holds a stake in Sundae Labs, and perhaps in Anastasia Labs | Only news reports of a post. Input Output has promised its own list |
| Input Output invested in Five Binaries | Its 2024 announcement names the product Blockfrost. Later reports name another owner |
| Input Output owns RealFi | It says that it incubates RealFi. No source states ownership or an investment |
| EMURGO owns Anzens, or invested in dcSpark | USDA has had a new owner since 2024. The investment was in Milkomeda, a project of dcSpark |
| Vacuumlabs owns WingRiders | A proposal says that it "incubated and launched" WingRiders, not that it owns it |
| Vellum Labs owns Cexplorer | It develops Cexplorer, and both entries have the same website. They may be one entity: **check for a merge** |
| Anastasia Labs and Midgard Labs | Midgard Labs looks like the new name of the same company: **check for a merge** |
| dcSpark and Paima Studios; SIDAN Lab and DeltaDeFi; Se7en Labs and DripDropz; Mesh and UTXOS | The same people or team, but no source names an owner |
| Minswap and FluidTokens | A merger is announced, and sources disagree on what it means |
| Techstars invested in Andamio | Andamio took part in a pre-accelerator. No investment is stated |
| No Witness Labs works for Tweag | It is the independent assessor of the work |
| Wada works for Input Output, and EMURGO, Rare Network and Wada for the Cardano Foundation | Named as partners of a project or event, without defined work under a contract |
| Members of the 5am.earth consortium (Andamio, ELK) | The recipient has no entity |
| Contractors of Amaru | Their payments are already recorded as awards |
| Indigo Foundation is a member of the Cardano Builder DAO | The list names Indigo Labs |
| Tweag is a member of Intersect | The list names Modus Create, its parent, which has no entity |
| Masumi is an investment of the Orion Fund | It is in the site's data, but not on the page |
| Big BLYMP, NEWM Foundation, Splash Labs and Wanchain are members of the Cardano Builder DAO | They applied in its first round and are not on today's list |

## Check by a second person

Open at least these 17 sources, one in five, and compare them with the record:

- **Investor:** Draper Dragon of Strike Finance, Lava, Ikigai Technologies and Ledger; EMURGO of NMKR
- **Parent:** utxo AG of NMKR
- **Subcontractor of Input Output:** Lantr, Vacuumlabs, Ensurable Systems, Eryx and Se7en Labs
- **Member:** Wada and SIDAN Lab of Intersect; Kora Labs, utxo AG and Dano Finance of the Cardano Builder DAO; Maestro of the Cardano Tooling DAO

To correct a record later, add a new dated file for a new relationship, and a migration to change or delete a stored one: an import never overwrites.
