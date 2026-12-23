# og-kit

The Rich OG component kit (#803): the pieces every object preview image is built
from, drawn to the Penpot boards under *Rich OG kit* in
[1694.io — 43 Rich OG templates](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=8321984b-5427-800d-8009-209a9c75b8a1&page-id=8321984b-5427-800d-8009-209a9c75b8a2).

- `kit.ts`: `ogFrame`, `brandHeader`, `title`, `statusChip`, `figureSlot`,
  `thresholdBar`, `turnoutBar`, `splitBar`, `avatar`, `logoTile`, `footer`, plus `row`, `column` and
  `spacer`.
  satori elements built with `h()`; flexbox and inline styles only.
- `tokens.ts`: dark-theme colours, spacing, radii and font names read from
  `docs/specs/ui-ux/assets/tokens.json`, the same source as the site's CSS.
- `format.ts`: ADA, percentage, count, epoch and threshold formatting. The
  frontend imports this file directly (`lib/valueFormatters`, `lib/votingPowerShare`,
  `lib/governanceThreshold` re-export it), so a figure reads the same on the page
  and in its image. Keep it dependency-free.

Rules:

- Object images use kit pieces only. A new visual piece goes in `kit.ts` with a
  fixture in `queue-backend/src/og-images/og-kit.spec.ts` first, then a type uses it.
- satori cannot render the site's React/MUI components; share data, formatters
  and tokens, never page components.

`scripts/sync-shared-packages.mjs` copies `src/` into
`queue-backend/src/og-images/kit/` and generates `generated/design-tokens.ts` and
`generated/wordmark-dark.ts` from the docs assets; edit the sources, not the copies.

## Adding an OG type

1. Write `queue-backend/src/og-images/types/<type>.ts` with `defineOgType({ type,
   load, hashInput, cadence, render })`, composing `render` from the kit.
2. Add it to `OG_TYPE_DEFINITIONS` in `queue-backend/src/og-images/types/index.ts`
   and its name to `OG_TYPE_NAMES` in `packages/og-queue/src/og-types.ts`.

Registered types: `governance-action` (#794: Penpot boards *OG — Governance
action*; figures read from the backend's `GET /governance-actions/:id` at
`OG_SOURCE_API_URL`; a queue watcher queues a render on tally or status change,
held 15 minutes; live actions swept hourly; enacted, expired and dropped
actions frozen after their final render), `budget-proposal` (#796: Penpot
boards *OG — Budget proposal — open* and *— enacted*; figures read from
`GET /actions-proposals/records/:id` and its linked treasury action; only a
proposal tied to an on-chain action gets an image; a change on that action
queues a render held one hour; open ballots swept daily; enacted, expired and
dropped proposals frozen), `drep` (#795: Penpot boards *OG — DRep
profile*; figures read from the backend's `GET /dreps/:id/voter`,
`/activity/figures` and `/governance-participation`, the photo through
`/dreps/media`; a queue watcher of the DRep directory queues a render on a
metadata or retirement change, held one minute; active DReps swept once per
epoch, checked hourly; retired DReps frozen after their final render), `funded-entity` (#798:
Penpot board *OG — Funded entity*; keyed by entity slug, and shared by an
MBO group page linked to that entity; figures read from `GET /entities/:slug`,
its `/governance-actions` ties and each enacted withdrawal's
`GET /governance-actions/:id`, counting only actions the entity receives
and no other entity receives too (shared ones are counted beside the total, as
on the profile's funds figures);
a queue watcher of the registry queues a render when the name, kind, funding groups
or received ties change, and the governance action watcher queues the entities
a withdrawal pays once enacted, both held five minutes; every entity swept
daily; none frozen),
`note`
(#800: Penpot board *OG — Public note*; title, author DRep and date read
signed out from `GET /notes/:id/single` and the author's `/dreps/:id/voter`;
the backend queues a render on every publish, edit and delete, held one minute;
no sweep; only notes visible to everyone get an image, and `removeWhenMissing`
deletes the stored image once a note is narrowed or deleted),
`section` (#801: Penpot
boards *OG — Section — Home* and *— Analytics*; ids `home` and `analytics`;
headline figures read from `GET /misc/metrics?scope=home`; swept daily just
after midnight UTC, with the day in the hash so each page gets a fresh card).
The learn pages (CIP-1694, the Constitution, about DReps) use fixed artwork,
`frontend/public/og/section-learn.png` (board *OG — Section — Learn*), drawn
by `renderLearn` in `types/section.ts` and never queued; regenerate it with
`OG_WRITE_LEARN=1 pnpm vitest run src/og-images/types/section.spec.ts`.

The render queue, the `/og` endpoint allow-list and the frontend metadata helper
all read the registry; nothing else branches on type. The worker refuses to boot
if the definitions and the names disagree.
