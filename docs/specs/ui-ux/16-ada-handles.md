# 16 — ADA Handles beside addresses and DRep IDs

Design specification for [#363](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/363) (UI/UX 16). This is a design document; the examples do not describe the current rollout.

| | |
| --- | --- |
| Status | Placement updated 18 December 2026 by Darlington in [#742](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/742) and [#746](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/746), including a reserved chip slot. The component and every kind of place it goes are drawn on 134 boards. The 14 choices of section 14.2 were **accepted by Darlington on 5 December 2026** ("defaults are good"). Still open: the Handle team's limits and terms, and the in-place pass over existing boards with the library component (section 13.2) |
| Target | Current implementation targets **`dev`** |
| Code baseline | 18 December DRep placement update: `dev` at `ca80d7ff1`. The original December 5 design baseline was `787b96ca`. |
| ADA Handle facts | Read from the public API description (version 1.14.8) and docs.handle.me, and by calling the public API, on **5 December 2026** (section 3) |
| Decided by Darlington | 19 and 20 November 2026, recorded in the ticket: section 14.1. 5 December 2026: the 14 choices of section 14.2 accepted |
| Design source | New Penpot file **`1694.io — 16 ADA Handles (optimized)`** (`a8717060-910c-81f7-8009-0c94340b80b4`), page **`16 ADA Handles`** (`91e87e49-4491-552b-8c88-b24dcff0d7fd`), revision 48, linked to `1694.io — Shared design library (optimized clean)`. Section 13 |
| Prototype | [`assets/handles-prototype.html`](assets/handles-prototype.html): one self-contained page, every place and state, six languages, both themes |

Every address, handle, person and figure on the boards is invented for the design except the DRep handle form `$name@drep`, which is the Handle protocol's own. `$hopper`, `$mary_jackson_99`, `$dorothy.vaughn@hidden_figure`, `$kj`, `$ada@drep`, `$adalovelace` and `$dao_treasury` are sample names; any real holder of these handles is unrelated to the sample addresses.

## 1. Scope and boundaries

- **In:** a handle shown beside every stake address, DRep ID and payment address the site shows, except the places listed in section 6.2; one shared component in two placements; the reader preference; search by handle and `/voters/$handle`; the data contract for the build; amendment notes for the specs this touches.
- **Out:** application code; HandleAuth sign-in; a handle's picture or background; any use of a handle for permissions, ownership, delegation, claims or evidence; naming a donor (spec 11, section 5.2, which already says no handle); editing the existing boards of `1694.io 2.0` (section 13.2 says why and what replaces it).

## 2. What exists today

Nothing. At `787b96ca` there is no handle lookup, field, package or configuration anywhere in `frontend/`, `backend/` or `queue-backend/`. Every stake address is shortened by `convertString()` or `shortenAddress()` in `frontend/src/lib/utils.ts`; the places are the ticket's list (header wallet card, `DRepDelegators`, `DrepDelegatorCard`, voter page head and breadcrumb, `Comment` response headers). The designed screens show many more (section 13.2).

## 3. ADA Handle, from its public sources (5 December 2026)

| Fact | Source and what it means here |
| --- | --- |
| No key, **5 requests per second** | API description: "Requests do not require authentication by default". docs.handle.me, Limits and Tiers: "Currently the API is free and the limit is 5 requests per second". Terms of use are linked from the API (`handle.me/#tou`); they were not reviewed for this pass (section 14.3) |
| A holder has one default | `GET /holders/{address}` returns `default_handle`, `manually_set` (true when the holder chose it), `total_handles`, `type` (`wallet`, `script`, `enterprise`, `other`) and `known_owner_name`. Sample call on 5 December 2026: Lido Nation's address holds 5 handles, default `lido`, `manually_set: false` |
| Names | Handles are 1 to 15 characters; the API lists `_______________` as a valid 15-character handle and filters by character class `letters`, `numbers` and `special` (dash, full stop, underscore). There is no upper case and no character outside a–z, 0–9, `-`, `_`, `.` |
| SubHandles | `name@root`. **28 characters at most including the `@`** (the API refuses `length` above 28 and `sub_length` "includes `@` and root"). Two kinds: `nft_subhandle` is an NFT held like a handle; `virtual_subhandle` is not an NFT, is controlled by the root handle's owner, points at an address and expires after a year unless renewed |
| DRep handles | `$name@drep` NFT SubHandles carry a `drep` object with the CIP-105 and CIP-129 IDs. **Only one exists on mainnet on 5 December 2026** (`GET /handles/drep/subhandles` returns `goose@drep`), and `GET /holders/{drep ID}` answers "Holder not found", so a DRep ID is matched through that list, not through `/holders` |
| Batches | `POST /handles/list?type=holder` with a list of addresses returns **every** handle those holders hold (each with `default_in_wallet`). One holder can hold thousands, so this is not used for lists (section 9) |
| Preview | `preview.api.handle.me` answers the same routes with Preview data (5 December 2026). The docs do not describe it |
| Resolution guidance | docs.handle.me, Resolution: show back the handle that was resolved; warn when a handle resolves to a script address; on review pages repeat the handle with the address |

## 4. The component: Address with ADA Handle

One branded chip, shared by the DRep and stake identity layouts. The **18 December placement decision** supersedes the older placement examples in the prototype and Penpot boards. A chip never replaces the underlying identifier and never proves identity.

| Context | Visual and reading order |
| --- | --- |
| Named DRep | `Ada Lovelace` → `$ada@drep` on the name line; `drep1y2x7w0qk…k9qf4` → Copy on the ID line |
| Unnamed DRep, usable handle | `$ada@drep` alone on the name line; the same DRep ID and Copy below |
| Unnamed DRep, no usable handle | `No name provided` (or the surface's existing fallback); the same DRep ID and Copy below |
| Delegator or other non-voting stake identity | `$hopper` → `stake1u9x2…k4m2` → Copy; omit the chip when no handle can be shown |

### 4.1 Anatomy

- Keep the existing identifier, link and Copy control. Copy always copies the whole address or DRep ID. The chip is outside those controls and is never a link or verification badge.
- Use the ADA Handle `$` mark in `text.secondary`, the name in `text.primary`, Source Code Pro, a 1 px `border.subtle` pill on `surface.sunken` and an 8 px gap. No verification icon or semantic status colour.
- **Inline (S):** 20 px high, `mono-small` 12/16, before the stake address in non-voting roles. **Label line (M):** 26 px high, `mono` 14/20, beside a DRep name or in place of its fallback.

### 4.2 Text fit

- A handle (15 characters at most, 16 with `$`) is never cut.
- A SubHandle can be 29 characters with `$`. Inline, cap it at 24 characters from 1024 px and normally 16 below. Allow up to 18 on narrow screens for a long root; cut the name before `@root` (for example `$dorothy.…@hidden_figure` at the wider cap). The label version has no character cap; if room runs out, cut the name before the root.
- The chip never wraps to a second line and never pushes a row taller. The full handle is in its tooltip and in its accessible name.
- Handles are never translated or transliterated (`translate="no"`), and always left to right (`dir="ltr"`).

### 4.3 States

| State | Drawn as |
| --- | --- |
| Has a handle | Role-specific order above; keep the identifier and Copy |
| Has none (most addresses) | Keep the current identity and fallback. Nothing says "no handle" |
| Lookup not answered yet, slow, or failed | Identical to "has none": no visible placeholder, spinner or error (decided: lazy loaded) |
| Handles hidden in Preferences | Identical to "has none" |
| Virtual SubHandle, handle on the other network, or the lookup found another holder | Not shown |

## 5. The fourteen questions of the ticket

| # | Question | Answer | Why |
| --- | --- | --- | --- |
| 1 | In place of, or beside | **Beside** (decided by Darlington, 19 November 2026). The 18 December role-specific order is in section 4. The chip can replace the missing-name label, never the ID or address | The address stays the canonical identity |
| 2 | The real address stays reachable | Copy copies the whole address or ID, as today; the explorer link opens the real address under the explorer preference (spec 04, section 15.5). **The handle is not copyable and not a link** | A handle can be sold or moved. A governance site should give a reader the address to check and keep, not a name that may point elsewhere tomorrow |
| 3 | Which handle | **The holder's default only**, whether the holder chose it (`manually_set: true`) or the Handle protocol picked it. **No count** of the others | One name per address. The picked default follows the order the Handle ecosystem documents, so the site does not invent its own. A count says how many assets an address holds, which says nothing about who it is |
| 4 | SubHandles | **NFT SubHandles: shown** (they are held like handles). **Virtual SubHandles: never shown**, even if an API ever reported one as a default. Long ones are cut in the name and keep `@root` (section 4.2) | A Virtual SubHandle belongs to the root handle's owner and only points at the address: it says nothing about the address's holder |
| 5 | Holders with none | Address and copy only. Nothing reserved, nothing added | Most addresses have none; an empty chip or a "no handle" label would make the normal case look lesser |
| 6 | Where resolution happens | **On the 1694.io backend**, from the public Handle API of the site's network, cached; the browser asks the 1694.io backend in one batch per page after the addresses are on screen (section 9) | One place to respect the 5 requests per second limit, to cache, and to drop a handle that moved; no reader's browser calls a third party |
| 7 | Lookalikes and impersonation | A handle is **never** used for authorisation, ownership, the DRep badge or a claim (specs 04, 08, 17 unchanged). Handles are drawn in the mono face, which tells `l` from `1`, `o` from `0` and `-` from `_`; the character set has no other look-alike risk (section 3). The address is always beside the handle. The "About ADA Handles" bubble on the voter page says a handle is not proof of identity and shows the whole address. **Names that copy a known DRep or group are not blocked or flagged** | The site cannot know which of two similar names is genuine; it can always show the address. Board `Responses`: `$adalovelace` on a stranger's address next to Ada Lovelace's own response, which carries the DRep badge from her claimed profile |
| 8 | Search by handle | The DReps search field accepts `$name` and `$name@drep`. A DRep handle opens a result for that DRep; any other handle shows the address that holds it with **Voter page**; no holder and script holders have their own states. `/voters/$name` resolves on the server and **redirects to `/voters/<stake address>`** with the notice "You opened `$name`" | Links that are shared and bookmarked stay on the address, so a handle changing hands cannot silently change what a saved link shows. The site keeps no per-reader record of earlier resolutions, so "a different address than last time" is told by the notice naming the address every time |
| 9 | Long handles and fit | Section 4.2: 15 characters never cut; SubHandles cut in the name to 24 or 16 characters; never wraps | Measured at 375, 768, 1280 and 1536 px on the boards |
| 10 | Mainnet and Preview | Shown on both. Each site asks only its own network's Handle API (`api.handle.me`, `preview.api.handle.me`), and the backend refuses an address of the other network by its prefix (`stake`/`stake_test`, `addr`/`addr_test`) | A mainnet handle can never be shown for a Preview address or the reverse |
| 11 | Loading and failure | Lazy loaded (decided). The address shows at once; the chip appears when the answer comes, without moving anything; slow and failed lookups show nothing. "Checked 2 hours ago" appears only in the About ADA Handles bubble, the one place where stale matters | A reader never needs to know a decoration failed |
| 12 | Accessibility and localisation | Reading order follows section 4; the screen reader gets "ADA Handle `$name`" with the full handle. The chip is not a tab stop. `$` and the handle are never translated, stay LTR. Text contrast: `text.primary` on `surface.sunken`, AA in both themes; the pill border is decorative and carries no meaning | Section 11 |
| 13 | A Preferences choice | **"ADA Handles: Show / Hide"**, Show by default (both decided), the eighth group of the account menu's Preferences, with an example line drawn with the component itself and "A handle is shown beside an address, never in its place." | Spec 04, section 15 pattern |
| 14 | A person's own handle | **Yes.** The account menu shows the signed-in person's own handle on the "Address" label line. The response box line becomes "Anyone who can read this note can read your response. It is shown with your stake address and your ADA Handle `$name`, and you can remove it later." when the writer has one | The writer sees what others will see before posting. The sentence keeps its current text when the writer has no handle or hides handles |

## 6. Where it goes

### 6.1 Shown

| Spec | Place | Identifier | Placement | Board family |
| --- | --- | --- | --- | --- |
| 03 | Home, Recent activity: delegation rows (drawn in the timeline presentation since 29 November 2026) | Stake address | Inline | Same row as the timeline: `Timeline` |
| 04 | Account menu head, all variants | Own stake address | Label line ("Address") | `Account menu` |
| 04 | Preferences | — | The new "ADA Handles" group | `Account menu: Preferences` |
| 05 | DReps list, name line in table and cards | DRep ID | Beside the published name or instead of the name fallback | `DReps` |
| 05 | DReps search | `$name`, `$name@drep` | Section 7 | `Search by handle` |
| 06 | DRep profile head | DRep ID | Label line (beside the published name or instead of the name fallback) | `DReps` (lower half) |
| 06 | Delegators tab, table from 768 px and cards below | Row’s stake address | Before the address; on the same line where space allows | `Delegators` |
| 06, 07 | Voter page head | Stake address | Label line ("Voter") with the About ADA Handles button | `Voter` |
| 06, 07 | Voter page, "Delegates to" card and delegation history | DRep ID | Inline | `Voter` |
| 06 | Profile metadata, Payment address | Payment address | Inline | `Payment addresses` |
| 07 | Timeline delegation entries, bundled delegations opened | Stake address | Inline | `Timeline` |
| 08 | Responses, writer line (when the writer is shown by address) | Stake address | Inline | `Responses` |
| 08 | Response box, the "who can read" line | Own handle in the sentence | Section 5, item 14 | `Responses` |
| 08 | Global Notes author line | DRep ID | Inline (spec 08 rule 11 already reserved it "beside, never instead of, the identifier") | Follows `DReps` |
| 09 | Poll responses and proposal comments, where a person is named by stake address or DRep ID | As shown | Inline | Follows `Responses` |
| 12 | Pulse, delegation rows | Stake address | Inline | Follows `Timeline` |
| 14 | Governance action: treasury withdrawal recipients, deposit return address | Stake or payment address | Inline | `Payment addresses` |
| 17 | Entity linked wallets, public and manager views | Payment or stake address | Inline | `Payment addresses` |

### 6.2 Not shown, on purpose

| Place | Why |
| --- | --- |
| Breadcrumbs | A breadcrumb is a short path. The address alone; the handle is on the page head right under it |
| Signing and transaction dialogs (sign-in "signature requested", delegate confirm, claim and wallet-link challenges, poll-response signing) | What is signed is the key and the address. No lookup can delay or change those steps |
| Naming a treasury donor (spec 11, section 5.2) | Decided by Darlington on 3 December 2026: "Nothing is inferred: no label list, no ADA Handle". A handle beside a donor's address would read as a name |
| Evidence for a claim or a wallet link (spec 17) | Already decided there: a handle is never evidence |
| Charts and figures (Analytics) | No addresses are drawn there |
| The URL | `/voters/<stake address>` stays the canonical address (section 7) |

## 7. Search by handle, and `/voters/$handle`

Boards `Search by handle: …` and `Voter: …`.

1. **What is accepted.** In the DReps search field, an entry that starts with `$` is looked up as a handle when the reader presses Enter or leaves the field, not on each keystroke (docs.handle.me, Resolution). The label becomes "Search DReps by name, ID or ADA Handle"; the placeholder "Name, DRep ID or $handle".
2. **`$name@drep`** found: one result card, "`$ada@drep` resolves to this DRep · Looked up just now", the DRep with name, ID and chip, **Open profile**.
3. **Any other handle** found: "`$hopper` is held by this address · Looked up just now", the address with copy and chip, **Voter page**, and "Not a DRep: this is a voter's stake address."
4. **Held by a script address:** the same card under a warning: "`$dao_treasury` is held by a script address. A script address is controlled by a program, not by one person's key. Check the address before you rely on this handle." (docs.handle.me asks for this warning.)
5. **No holder:** warning "No address holds `$nobody_here`" and what handles may contain.
6. **`/voters/$name`** is resolved on the server: found, it redirects (302) to `/voters/<stake address>` with the info notice "You opened `$hopper`. This address holds `$hopper` now. Handles can move, so links to this page use the address."; not found, the page `Voter: no address holds the handle` (HTTP 404) with **Search DReps**. A handle held by a script address opens the voter page with the warning of item 4.
7. A handle never resolves to a DRep's profile from a stake address, or the reverse: `$name` finds an address; only `$name@drep` finds a DRep.

## 8. The Preference

Boards `Account menu: Preferences` and `Account menu: Preferences, handles hidden`. The group "ADA Handles" with the toggle chips **Show** (default) and **Hide**, an example line drawn with the component ("Example: `stake1u8k4…q2m7` `$hopper`", or without the chip when hidden) and the line "A handle is shown beside an address, never in its place." Stored like the other preferences of spec 04, section 15. Hidden means no chip anywhere, no lookup request from the browser, the account menu head without the reader's own handle, and the response box sentence in its old wording. Search by `$name` and `/voters/$name` still work when hidden, since the reader typed the handle.

## 9. Data contract (for the build ticket)

**Endpoints on the 1694.io backend.**

| Route | Request | Answer |
| --- | --- | --- |
| `POST /handles/lookup` | `{ addresses: string[] }`, at most 100, all of the site's network; stake addresses, DRep IDs (CIP-129) and payment addresses | `200 { results: { [address]: { handle, kind: "handle" \| "nft_subhandle" \| "drep", checkedAt } \| null }, pending: string[] }`. `null` = checked, none. `pending` = not answered within **1.5 s**; the client asks once more for those after 5 s, then gives up. An address of the other network is a `400` |
| `GET /handles/resolve/:name` | A handle with or without `$`, lower-cased | `200 { handle, kind, holder, holderType, drepId?, checkedAt }` or `404`. Used by search and `/voters/$name` |

**Sources** (per network: `https://api.handle.me` or `https://preview.api.handle.me`, unless `ADA_HANDLE_API_URL` names the self-hosted Handle API; see **Limits**).

| Identifier | How | Then |
| --- | --- | --- |
| Stake address | `GET /holders/{stake address}` → `default_handle` | Confirm with `GET /handles/{default_handle}`: show it only if `holder` equals the address and `handle_type` is not `virtual_subhandle` |
| Payment address with a stake part | Its stake address, as above | — |
| Enterprise payment address | `GET /holders/{address}` | Confirm as above |
| DRep ID | A daily copy of `GET /handles/drep/subhandles`, keyed by `drep.cip_129` | One `$name@drep` per DRep; if two point at one DRep, the most recently updated |

**Cache.** One row per network and address: handle (or none), kind, `checkedAt`, `expiresAt`. Found: **12 hours**; none: **24 hours**; a failed call is not cached and is retried after 10 minutes. A refresh that finds another holder drops the handle at once.

**Limits.** Against the public Handle API: at most **4 requests per second** per network across all backend workers (under the published 5), queued; a `429` or `202` ("still catching up") backs off and is not cached.

**Self-hosted Handle API (#786).** The Handle API is open source (MPL-2.0), and infrastructure runs it inside the cluster beside the Koios gateway, reading the Mainnet Ogmios in `lidolovelace` ([infrastructure#132](https://gitlab.2lovelaces.io/2lovelaces/infrastructure/-/issues/132)). `ADA_HANDLE_API_URL` points the backend at it. The value is an origin only (no path, query, credentials or fragment): either `https://…`, or `http://` to a `*.svc.cluster.local` host. Anything else refuses to start. Unset or empty keeps the public origin. The same paths, response checks, cache lifetimes and `202`/`429` back-off apply to both sources.

With a self-hosted origin the shared rate may be **1 to 100** per second per network, default **50**. Against the public origin it stays **1 to 4**, default **4**, and a higher value refuses to start, so a rollback to the public API can never exceed its limit.

**Feed warm-up.** Only with a self-hosted origin, serving an activity page (Pulse, DRep and group feeds) warms the cache for every stake address and DRep ID on that page, at most **200** per page, without delaying the response. Already-cached identifiers cost one Redis read. An identifier the queue is too busy for goes to the existing background fill. Against the public origin nothing is warmed, so the public budget is spent only on what readers actually see.

**Privacy.** Only public addresses leave 1694.io, never a reader's session, IP or preference.

**Failure.** Every failure leaves the address alone on the page; the backend logs it; nothing reaches the reader.

## 10. States and coverage

134 boards on page `16 ADA Handles`, each named `ADA Handles / <place>[: <state>] — <width> — <theme>[ — <language>]`.

| Place | States | Widths × themes | Languages (light) |
| --- | --- | --- | --- |
| Delegators | handles shown; before handles arrive (identical layout) | 1536, 1280, 768, 375 × light, dark; the second state 1280, 375 × both | de, sw, vi, ja, zh at 1280 and 375; ja also 1280 dark |
| Voter | handle shown; About ADA Handles open; opened by a handle; held by a script address; no address holds the handle | 4 widths × 2 for the first; 1280, 375 × 2 for the others | five languages at 1280 and 375 |
| Timeline | four delegation entries, three with handles (short, 15 characters, SubHandle), one without | 4 widths × 2 | five languages at 375 |
| Responses | own handle in the box line; a stranger's `$adalovelace` beside Ada's own DRep response (the DRep badge comes from her claimed profile only); handles hidden; the date in each response's footer | 4 widths × 2; hidden at 1280 × 2 | five languages at 375 |
| Account menu | menu; Preferences; Preferences with handles hidden | 1280, 375 × 2 | Preferences in five languages at 375 |
| DReps | list with a DRep handle; profile head with the chip on the name line | 4 widths × 2 | — |
| Search by handle | resolves to a voter; to a DRep; no holder; script holder | 1280, 375 × 2 | — |
| Payment addresses | profile payment address; entity linked wallet; withdrawal recipient | 1280, 768, 375 × 2 | — |
| Address with ADA Handle | the variant sheet: none, short, 15 characters, SubHandle at 24 and at 16, DRep ID, payment address, before the answer, hidden, label line, look-alikes, not shown | 1536 × 2 | — |

## 11. Responsive behaviour, accessibility and localisation

- **Stable height.** Keep the DRep name line and delegator identity the same size whether the chip is shown or hidden. Reserve the chip’s footprint from the first render so resolving it does not move names, IDs, addresses, Copy buttons or following rows. The historical prototype check uses the older trailing-chip layout.
- **The writer's own handle** is looked up at sign-in and kept with the session, so the response box line is decided before the box is drawn and does not change under the writer's eyes.
- **768 px table.** The delegators table columns become `1fr · 120 · 112 · 96` so a 15-character handle fits uncut next to the address and copy (drawn).
- **Screen readers.** Read the chip in the role-specific DOM order in section 4, with the full text (e.g. "ADA Handle $hopper") even when visually shortened. The chip is not a live region or a tab stop.
- **Keyboard.** No new tab stops except the About ADA Handles button on the voter page (Lucide `info` 20 px in a 24 px button with a 44 px target; spec 03 info bubble rules).
- **Contrast.** Chip text `text.primary` on `surface.sunken`: light `#0b1430` on `#edf0f7`, dark `#eef1f8` on `#070b17`; `$` in `text.secondary` (`#4f5a70`, `#a3aec4`) on the same, all above 4.5:1.
- **Languages.** New strings in section 15 of the build ticket list are drafted in the five languages on the boards (unreviewed machine drafts, like every earlier pass). "ADA Handle" is kept as the product name in all six.

## 12. Amendments to other specs

Short notes; each is carried into the build tickets, and the specs are amended when this one is merged.

| Spec | Amendment |
| --- | --- |
| 03, section 5.4 / 6.3 (Home Recent activity) | Use the role-specific order in section 4 on each side |
| 04, section 10 (account menu) | The head shows the signed-in person's handle on the "Address" label line, in every variant |
| 04, section 15 (Preferences) | An eighth group, "ADA Handles": Show (default), Hide (section 8 here) |
| 04, sections 4, 5, 9 (signing) | Unchanged: no handle in any signing or transaction step (section 6.2) |
| 05, section 4 and search | The name line of a DRep row carries the handle beside the published name or instead of its fallback; the search accepts `$name` and `$name@drep` (section 7) |
| 06, sections 4 and 5 | Profile head: the DRep handle on the name line. Delegators: before the stake address, inline where the address column or card has room. Voter head: the handle on the "Voter" label line with About ADA Handles. Payment address field: inline. The rule "a valid receiving address (or an ADA Handle)" of the metadata table is untouched: what is stored is the address |
| 07, sections 3 and 4 | Voter page `h1` stays the shortened address. Delegation entries: inline. `/voters/$name` redirects (section 7) |
| 08, section 6.3 and rule 11 | The writer line: inline. The box line names the writer's handle (section 5, item 14). The DRep badge stays tied to a claimed profile |
| 09 | Wherever a poll response or comment names a person by stake address or DRep ID: inline |
| 11, section 5.2 | Unchanged: no handle beside a donor (section 6.2) |
| 12 | Pulse delegation rows: inline |
| 14 | Treasury withdrawal recipients and deposit return addresses: inline |
| 17 | Linked wallets: inline. A handle stays non-evidence (requirement 17 unchanged) |

## 13. Penpot

### 13.1 The new file

[`1694.io — 16 ADA Handles (optimized)`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=a8717060-910c-81f7-8009-0c94340b80b4&page-id=91e87e49-4491-552b-8c88-b24dcff0d7fd), page `16 ADA Handles`, **134 boards**, revision 48, every object read back (11,288 of 11,288 objects, none extra, boards in the planned order). The first write (revision 10) was replaced after the native renders showed the prototype's own icons missing and the copy icon touching the address; one replacement was interrupted by a server error (502). Each replacement rebuilt the page from empty under the same page and board IDs, then read it back. It follows the convention of 3 December 2026 (new design pages in their own optimized file, sharing the clean library), not page 11 of `1694.io 2.0`. Colours are bound to the library's colour styles (no unmatched colour); headers are copies of the library's Home headers. The board inventory with IDs is [`evidence/363-ada-handles.json`](evidence/363-ada-handles.json).

**Library component, proposed.** `Address with ADA Handle`, variants `placement = inline | label line`, `state = handle | none`, `identifier = stake | DRep ID | payment`, both themes, drawn on the sheet board. It is **not yet added** to `1694.io — Shared design library (optimized clean)`: adding it changes the shared library every file uses, so it waits for Darlington's approval of this spec.

### 13.2 The existing boards: not edited, listed

The ticket asked for every affected board to be updated in place. The inventory of 5 December 2026 found **2,198 boards** that draw a stake address, DRep ID or payment address: 2,095 in `1694.io 2.0` (26 of its 30 pages) and 103 in `1694.io — 30 Pulse (optimized)`; the Constitution file has none. Every board is listed with its ID and page in the evidence file. Editing them was not done in this pass, for three reasons: the main file already crashes Darlington's browser and most of its boards are generated; the edit is mechanical once the component is approved (place the chip after each copy button or on the label line, by the rules of section 4); and a wrong component would otherwise have to be undone on every board. **Proposed:** after approval, one generated pass inserts the component on every listed board, per page, in one revision each, with a read-back and a before/after render of a sample per page.

## 14. Decisions

### 14.1 Decided by Darlington (the ticket; nothing here reopens them)

1. A handle is display only (19 November 2026).
2. It is shown with the stake address or DRep ID, never replacing it (19 November 2026).
3. Scope: stake addresses, DRep IDs and payment addresses (19 November 2026).
4. Optional, a Preferences choice (19 November 2026); on by default (20 November 2026).
5. Lazy loaded (19 November 2026).
6. It runs last, after the other screens (19 November 2026).

### 14.2 Proposed by Q, accepted by Darlington on 5 December 2026

Asked to accept or change the fourteen choices below, Darlington answered on 5 December 2026: "defaults are good". They stand as written.

1. Original December 5 order: address first. Superseded by the role-specific 18 December order in section 4.
2. The handle is neither copyable nor a link.
3. The default handle only, chosen or picked alike; no count.
4. NFT SubHandles shown; Virtual SubHandles never.
5. Cut rules: 15 characters never cut; SubHandles to 24 / 16 characters keeping `@root`.
6. Resolved on the 1694.io backend from the public Handle API of the site's network; cached 12 h / 24 h; 4 requests per second.
7. Look-alikes: mono face and the address beside; no blocking or flagging of copied names.
8. Search by `$name` / `$name@drep` in the DReps search; `/voters/$name` redirects to the address.
9. Shown on Preview from the Preview API.
10. No visible loading placeholder, spinner or error for a lookup. DRep directory, profile and delegator identities reserve a silent chip-shaped slot before lookup so showing a chip does not move the row or its controls.
11. The About ADA Handles bubble on the voter page, with the whole address and "Checked …".
12. The writer's own handle in the account menu and in the response box line.
13. Not shown in breadcrumbs, signing steps and donor naming (section 6.2).
14. The existing boards are listed, not edited, until the component is approved (section 13.2). The choices are now accepted; the generated pass and the library component wait for Darlington's go-ahead to change the shared library and the main file.

### 14.3 Open

1. **Darlington: the Handle team's limits and terms** (ticket action of 19 November 2026). Section 9 assumes the published 5 requests per second and no key; the terms of use at `handle.me/#tou` were not reviewed.
2. Whether the site should ever show a handle's picture (the resolution guidance mentions it as a confirmation). Not designed: images from a third party on every row cost requests and a privacy review.
3. Native-speaker review of the drafted strings in five languages.

## 15. Build tickets proposed (not filed)

| # | Title | Covers |
| --- | --- | --- |
| UI Build 16.1 | Handle lookup on the backend | Section 9: sources, cache, limits, both routes, network check |
| UI Build 16.2 | Address with ADA Handle component | Section 4: two placements, cut rules, accessible names, tests at 375/768/1280/1536 |
| UI Build 16.3 | The "ADA Handles" preference | Section 8 |
| UI Build 16.4 | Handles on stake addresses | Delegators, timeline and Home delegation rows, Pulse rows, voter head with the bubble, responses and the box line, account menu head |
| UI Build 16.5 | Handles on DRep IDs and payment addresses | DReps list, profile head, Delegates to, Global Notes authors, profile payment address, entity wallets, governance action recipients |
| UI Build 16.6 | Search by handle and `/voters/$handle` | Section 7 |
| UI Build 16.7 | Strings in six languages and verification | All new strings; the checks of section 16 in real browsers |

16.2 blocks 16.3 to 16.6; 16.1 blocks 16.4 to 16.6.

## 16. Acceptance criteria for implementation

1. No row, card or head changes height when handles arrive, fail or are hidden (compare before/after screenshots at 375, 768, 1280, 1536 in both themes).
2. Copy copies the whole address or ID wherever a chip is shown; no handle is ever copied or linked.
3. A 15-character handle is never cut; a 28-character SubHandle is cut by the rules of section 4.2 and its full form is in the accessible name.
4. A handle held by another holder than the address, a Virtual SubHandle, or a handle of the other network is never shown.
5. No permission, badge, claim or delegation depends on a handle (tests on specs 04, 08 and 17 paths).
6. With handles hidden, the browser sends no lookup request and no chip is drawn.
7. The backend never exceeds 4 requests per second per network to the Handle API and never caches a failure.
8. `/voters/$name` redirects to the stake address URL with the notice; unknown handles give 404 with the page drawn.
9. Screen readers read the full "ADA Handle $name" in the order specified in section 4; the chip is not a tab stop.
10. `$` and handles are unchanged in all six languages and left to right.

## 17. Evidence and limits

- **Prototype:** `assets/handles-prototype.html`. `checks/handles_prototype.py` (Chromium): no horizontal overflow on 8 places at 4 widths; nothing moves when handles arrive; the cut rules hold. It passed on the committed prototype. Fixes found by it and by the renders in this pass: the inline chip limit below 1024 px, the DRep handle moved to the profile head's status line, the Delegates to card stacked on phones, the response date moved to the footer, the timeline's Voter page moved off the address line, the inline chip lowered from 22 to 20 px, the label line fixed at 32 px, the gaps around the copy button widened from 4 to 8 px (Penpot sets the shortened mono address a little wider than Chromium, and the icon touched it), and a shorter sample note title (the long one overflowed at 375 px in Penpot).
- **Penpot:** 134 boards written and read back; native renders through Penpot's own renderer at revision 48: **134 of 134**, no renderer error, no text overflowing its box. Penpot sets the shortened mono address a few pixels wider than Chromium, so where a place has no copy button the chip reads about 4 px from the ID on the boards instead of 8; the build follows the 8 px of section 4.1. Renders: QM Files `6dc32816922545d7b8bb0efe15488e02`; authoring source (prototype, capture, board builder, write and repair scripts): QM Files `5dd947d213094f1eb7c7ddb8ae9420fc`.
- **Type and colour:** every colour bound to a library style; text styles bound where the library has the size (the remaining unbound runs are CJK line heights and select labels, as in earlier passes).
- **Not done:** screen-reader and keyboard runs in real browsers; Safari and Firefox; native-speaker review; the Handle team's terms; the in-place edit of existing boards (section 13.2); adding the component to the shared library.
