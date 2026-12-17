# MBOs & Groups route foundation (#528)

## Boundary

The public `/cardano-mbos-groups` directory and `/<slug>` detail read the
anonymous `funding-groups` catalogue. Unlike the budget-proposal parser, the
reader retains identities with no funding process, including PRAGMA. The
catalogue remains the sole identity inventory; no frontend list of known slugs
or inferred recipient roles is introduced.

This is the routing foundation, not the complete S15 page implementation.
The two-column cards, full recovery-state treatment, sourced identity,
relationships and funding-history designs belong to #529, #530 and #531.
The route frames reuse the shell's DirectoryFrame, Breadcrumbs, SearchField,
SelectButton, Alert and StatePanel rather than introducing a design system.

## Address contract shared with Entities (#501)

`frontend/src/lib/mboRoutes.ts` owns parsing and serialization for directory
`q`, `kind`, `role` and detail `cycle`. The pure location/navigation functions
follow `entityDirectoryLocation` / `entityDirectoryNavigation`: normalize at
the boundary, report dropped keys, replace invalid parameters, replace search
edits, push explicit filter choices. `useMboUrl` follows
`useEntityDirectoryUrl`'s optimistic queue so rapid changes compose while
Next acknowledges intermediate URLs. A history URL discards pending edits.
The directory filters the loaded catalogue locally, so results follow the
search draft at once while the address is written after a 300 ms pause; each
address change is a server render with a catalogue read. A filter chosen with
an unwritten search draft commits both in one push.
Neither hook reads storage. The existing shell language switch preserves the
entire pathname, query and fragment.

Filters combine with AND; name/alias search is case-insensitive. Only confirmed
roles match role filters; unresolved is never treated as confirmed. Without an
explicit cycle the API's default applies. An unknown explicit cycle is reported,
not silently substituted with another cycle's content.

## HTTP and indexing

The detail page calls `notFound()` for unknown slugs during client navigation.
Document requests also use `mboRouteResponse`, following the existing entity
and governance-action loopback pattern, because a streaming `notFound()` can
otherwise return HTTP 200. Only a fixed loopback status-page path is fetched;
no credentials, incoming origin or query parameters are forwarded. Catalogue
failure is 503, not an empty success or a false 404. HEAD retains status without
a body. Public API reads are schema-validated and bounded by getPublicJson.

The sitemap includes the English directory and every validated catalogue slug,
never cycle/filter variants or the internal status route. Inventory failure
fails closed. Other locales remain navigable, without claiming their English
editorial descriptions are translated. Existing footer/mobile links are retained;
no header destination is added.

## Verification

From `frontend`, run format, lint, typecheck, and the complete Vitest suite.
On constrained computers the suite can be split into `--shard=1/2` and
`--shard=2/2`, with three workers each (six total). `pnpm build` then
`pnpm test:mbo-directory` exercises the production standalone server against a
local catalogue fixture (the separate route-foundation browser spec was retired). No live chain, account or remote deployment is needed.
The fixture includes real catalogue identity/cycle shapes; it is not evidence
of funding amounts. Component tests include axe and a ui-sdk agent-driven search.

## Guidance consulted

Ticket #528; related #529–531 and #501; parent design #362; AGENTS.md,
CLAUDE.md, CONTRIBUTING.md, README.md, frontend/README.md; S15 sections 1–3,
S07 release-stack decisions; existing entity routes, sitemap, public fetch,
locale switch, shell route matrix and their tests; installed ui-sdk skill,
component index and testing/agent guidance; modern-web-guidance JavaScript
URLSearchParams guidance. The referenced `.claude` constitution/spec directory
is absent in this checkout; current tracked `docs/specs` provides the spec.
The shared GitNexus index could not resolve touched symbols or inspect this
credential-isolated checkout; direct caller searches, full tests and diff review
are the fallback, not a claimed graph-based clearance.
