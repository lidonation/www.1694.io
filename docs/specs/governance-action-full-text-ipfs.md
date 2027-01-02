# Governance action full text and IPFS reading links

Darlington approved this follow-up on 4 December 2026 after MR !839 merged.
Target: `release/2.0.0`. This amends spec 14's abstract-only reading card.

- R1: The action reading card displays the complete published CIP-108 abstract,
  motivation and rationale, in that order, without truncation or translation.
  Since [#957](957-capped-text.md) a long text starts capped on screen; all of
  it stays in the page.
  Missing additional sections remain absent; an older API payload remains valid.
- R2: The detail API extracts only these narrative strings (including JSON-LD
  `@value` strings) under the existing readable-anchor trust guard. Never expose
  errored or mismatched metadata, raw metadata or fetch errors. No index change.
- R3: Reuse UserMarkdown for safe formatting, heading hierarchy and literal
  unsupported syntax. No raw HTML execution or unsolicited remote image fetch.
- R4: Recognized IPFS anchor addresses (IPFS scheme, HTTP path and subdomain
  gateway forms) open through `https://ipfs.2lovelaces.com/cid/<CID>`, preserving
  the resource path. The English label is exactly “Read on ipfs”. Non-IPFS web
  anchors remain web links labelled “Open the anchor file”. Unsafe schemes and
  credentials are not linked. The original anchor address/hash stay unchanged.
- R5: Keep matching translated catalog keys in all six locales; drafts are not
  native-language approval. Test trust states, full-length text, Markdown safety,
  missing fields and gateway URL variants. Manual release jobs remain untouched.

Sources: this conversation; current AGENTS/CLAUDE, stack decisions, spec 14,
#425 localization contract, #414 record contract, IPFS Contabo rollout runbook.
Historical `.claude/docs` and `.spec` are absent. GitNexus cannot resolve these
recent symbols; direct import/caller tracing is the available impact evidence.
The gateway mapping is action-specific; shared vote rationale destinations do not
change. No new dependencies, configuration, migration, external fetching or live
infrastructure changes. Existing indexed metadata supplies the complete fields.
