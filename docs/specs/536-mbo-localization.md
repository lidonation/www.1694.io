# MBOs & Groups localization (#536)

Target: `release/2.0.0`.

## Locked requirements

- R1: The six catalogs carry the same nonempty MBOs & Groups keys
  (`mboRoutes`, `mboDirectory`, `mboDetail`, `mboProcess`, plus the group page's
  `proposalGroups` and `cycleFigures`), with no English debt or baseline exemption.
- R2: A group's name, its cycle and step names (Round 1, Round 2, Phase 3),
  action and proposal titles stay untranslated.
- R3: "Group", "project", "programme" and "administrator" are four different
  words in every language, used consistently, and listed in the Weblate glossary.
- R4: Dates and amounts follow the locale; the design's German and Vietnamese
  amounts keep their values.
- R5: The longest German and Japanese labels fit the cards and the selects at 375 px.
- R6: Reviewers get English screenshots of every MBOs & Groups surface in Weblate.
- R7: A native-speaker review is recorded in Weblate for each language. Only
  people can do this; this record says what is pending and why.

## Provenance and decisions

Read #536, its linked #529–#534 and #537, spec 15 (§§6, 7, 10), its design
catalogue (`evidence/362/completion/design-catalogs.json`, 304 entries per
locale, r2244) and numeric checks, [Translating 1694.io](../translating.md),
spec 03 §11.5, the #552 and #299 localization precedents, AGENTS.md, CLAUDE.md,
the catalog guards, glossary CSVs and the Weblate capture tooling. The
`.claude/docs` constitution and spec paths named in CLAUDE.md do not exist;
`docs/specs` and the ticket govern. The code index could not see this worktree,
so the scope check is the actual diff and the guard tests.

The page tickets (#529–#533) had already added every key with machine drafts.
This ticket reviews those drafts; it does not regenerate them. Where the design
catalogue and the runtime draft differed, the glossary wins, then the site's
established wording, then the design draft. Design wording was taken only
where the runtime draft was wrong or inconsistent.

#534 (group-page recovery) merged while this work was in progress; its three
new strings are reviewed here too (Chinese 群组 became 团体, and the German retry
sentence became formal). Strings from #535 (entity links) were not on
`release/2.0.0`; that MR brings its own drafts, and reviewers check them in the
same Weblate pass.

Changes, by reason:

- **Four distinct words.** Chinese used 组织 (organisation) for "group" in the
  directory lead and summary and rendered "A project of" as 所属组织 / 隶属于;
  now 团体 and 项目 throughout. Vietnamese used tổ chức for "group" in the lead;
  now nhóm. Glossary rows: Group, Project, Programme, Administrator in all six
  CSVs, with explanations that separate each from the other three.
- **One word per concept.** Chinese "recipient" had three words (接收方,
  受资助方 and 受资助方兼…); now 接收方 everywhere, as in the design. German and
  Chinese "funding role" had two words each; now Finanzierungsrolle and 资金角色.
  Swahili "Not applicable" had two forms; now Haitumiki. Swahili "Awarded" and
  "Withdrawn" were both Zilizotolewa; Awarded is now Zilizoidhinishwa. Japanese
  open/ongoing meanings now match their badges (受付中, 進行中) and use 情報源 for
  sources. The Vietnamese filter summary now repeats the select options exactly.
- **German register.** The MBO pages are formal (Sie) except two informal
  sentences; both are now formal. (#299 chose informal for the DRep directory,
  whose copy was already informal; the MBO copy was mostly formal.)
- **Untranslated names.** Round 1 and Round 2 were translated in
  `cycleFigures` and `proposalOnchain`; both now stay as published, on the group
  page and the proposal page alike, so one round never has two names. Phase 3
  stays in Vietnamese and Chinese as in the other languages. The catalog guard
  treats `Round 1`, `Round 2` and `DAOs` as invariant, like `DAO` and `DReps`.
- **Length.** German "DAOs" replaces "Dezentralisierte autonome Organisationen"
  in the Kind select, matching the other five languages and the design.
- **Smaller corrections.** German "An die Treasury zurückgezahlt", lower-case
  "ada", "On-Chain-Daten" instead of "die Chain"; Japanese and Chinese "A project
  of {name}" word order; Chinese 周期数据 instead of 周期数字 for cycle figures;
  "bên nhận" and 接收方 in the lump-sum explanation.

"Operating Group" (AlphaGrowth's named body) keeps its existing per-language
treatment: German keeps the English name, the others translate it. Reviewers
should decide whether it is a name.

## Community review record

Follow [Translating 1694.io](../translating.md). After merge, a Lido Nation
human runs the manual `weblate_screenshots` job on `release/2.0.0`; it now also
captures the MBOs & Groups directory, its filter and recovery states, and the
Intersect, Amaru and PRAGMA pages at 375 and 1280 px, and refuses to upload if
any of the four MBO namespaces is missing at either width. The same human
coordinates reviewers; no external invitations or messages are sent here.
Weblate corrections come back through a merge request.

Record identities and actual approval dates here only when approval happens.

| Language           | Reviewer     | Approval date | Status                |
| ------------------ | ------------ | ------------- | --------------------- |
| German             | Not assigned | —             | Native review pending |
| Japanese           | Not assigned | —             | Native review pending |
| Swahili            | Not assigned | —             | Native review pending |
| Simplified Chinese | Not assigned | —             | Native review pending |
| Vietnamese         | Not assigned | —             | Native review pending |

Review focus:

- The four glossary terms Group, Project, Programme and Administrator, and that
  "team" (in the directory lead) does not collide with "group" — in Vietnamese
  both read nhóm.
- Funding words that must stay apart: awarded, paid, distributed, released to
  the programme, returned to the treasury, withdrawn.
- "Not applicable", "Not published", "Not imported" and "Not verified" are four
  different states; none may read as zero.
- Whether "Operating Group" is a name; Swahili noun-class agreement in the
  role and state labels; German formal address.

## Delivery boundary

No new environment variables, migrations, secrets or deployment steps. Manual
jobs stay with people: `app-preview`, `production` and the optional
allow-failure `weblate_screenshots`.

## Local verification

Node 24.22.1, pnpm 12.21.0, frozen lockfile, rebased on `release/2.0.0`
`75219d73` (after #534 merged). The branch was then rebased onto `61278b02`,
whose only new commit changes backend activity code; no frontend file differs.

- `src/tests/i18n/mboMessages.test.ts` (73 tests) failed on the previous drafts
  for the right reasons (register, four words, glossary, round names, repeated
  labels) and passes now. All 778 i18n tests pass.
- Full frontend suite with six workers: 4,652 of 4,652 tests in 483 files.
- Both TypeScript projects, Prettier, and lint (0 errors, 71 inherited warnings)
  pass. `ci/tests/weblate-screenshots.test.py` passes.
- `pnpm test:mbo-directory` on a production build: 30 of 30 (directory 9, group
  page 13, the new six-language 375 px spec 8). German and Japanese choose every
  Kind and Funding role option; triggers, popups and option rows do not clip.
  That the old 43-character German DAO label overflowed is not separately proven.
- `WEBLATE_CAPTURE=1 node scripts/test-mbo-directory.mjs` (run on `e0ccd19a`,
  before #534 merged): 10 of 10, 18
  screenshots (nine states at 375 and 1280 px) covering all four MBO namespaces
  at both widths (76 of 143 page keys; the rest are financial and recovery
  states the fixture does not produce, and `cycleFigures` comes from the
  proposals capture). A normal build afterwards passes
  `pnpm test:capture-production` (410 chunks, no capture runtime).
- The full `capture:weblate` run and the upload were not run; they belong to the
  manual job. Remote CI is not checked. No native-language, spoken
  screen-reader, Safari or Firefox claim.
