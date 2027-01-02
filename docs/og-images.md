# Open Graph images

Shared links to public pages show a 1200×630 image rendered from the page's own
figures (milestone *Rich Open Graph previews*, #792 to #802). This page is the
operator's reference: when each image refreshes, how to backfill, what is
monitored and how to check previews on the platforms people share to.

## How it works

1. A watcher in the queue-backend notices a change, or a request to the backend
   makes one, and a render is queued on the `og-images` BullMQ queue. Every
   enqueue for one object shares a deduplication key, so a burst of changes
   renders once (`packages/og-queue`).
2. The queue-backend worker (`queue-backend/src/og-images`) loads the object
   from the backend's public API at `OG_SOURCE_API_URL`, hashes exactly what the
   image shows, and renders only when that hash moved. The PNG goes to RustFS
   under `og/<type>/<id>/<hash>.png`; `og_images` points the object at it.
3. The backend serves `GET /og/<type>/<id>/<hash>.png`, and page metadata links
   the current hash. A new hash is a new URL, so platforms that cache by URL
   fetch the new image.

Funded entity cards draw the entity's logo: uploaded logos come from the backend,
catalogue logos from the frontend at `OG_SITE_URL`. A logo that is missing or is
not a PNG, JPEG, WebP or catalogue SVG draws initials instead. satori cannot draw
WebP, so a WebP logo or DRep photo is first converted to a PNG of at most 512 px.

A render that cannot read its source fails and retries (three attempts); the page
keeps its last image, or the branded fallback card when there is none.

## Languages

Every image is drawn once per site language (`OG_LOCALES` in `packages/og-queue`),
in the same job and from the same read of the object. Page metadata asks for its
own language with `GET /og/<type>/<id>?locale=ja` and links
`/og/<type>/<id>/<hash>.ja.png`; English links have no suffix. English hashes stay
in `og_images`, the others in `og_image_translations`. Until a language is
rendered, its links lead to the English image.

The worker draws the other languages only where `OG_TRANSLATIONS_ENABLED` is
`true` (chart value `queue.ogTranslationsEnabled`): on for Mainnet
(`values.prod.yaml`), off elsewhere, so Preview draws English alone and its
translated pages show the English image. After turning it on, run a backfill.

- The words are in `queue-backend/src/og-images/messages/<locale>.json`, one key
  per phrase in every file. Object titles and names stay as their authors wrote
  them. Correcting a translation changes that language's hashes, so the next
  render or backfill replaces its images.
- Labels have a fixed width; `og-locales.spec.ts` fails when a phrase is cut.
- Japanese and Chinese use subsets of Noto Sans JP and SC (JIS X 0208 and 0212,
  GB 2312) in `queue-backend/assets/og-fonts`. A character outside them draws as
  an empty box. English images with Chinese, Japanese or Korean text are redrawn
  once by the next backfill, also for finished objects, because they were drawn
  before these fonts shipped.
- Objects in a final state are not swept, so a new language reaches them only
  through a backfill.

## Refresh cadence

| Type | Pages | Renders on change | Hold | Recurring refresh | Stops refreshing |
| --- | --- | --- | --- | --- | --- |
| `governance-action` | `/cardano-governance-actions/<id>` | Watcher (every 5 min) sees a tally or status change | 15 min | Hourly (`0 * * * *`): voting, pending and ratified actions | Enacted, expired or dropped, once rendered |
| `governance-action-work` | `/cardano-governance-actions/<id>/work` | The same watcher sees a treasury withdrawal become enacted | 5 min | Daily 05:40 UTC, after GitHub was read: every enacted treasury withdrawal | Never |
| `budget-proposal` | `/cardano-governance-proposals/<id>` | Ballot or status change on the linked treasury action | 60 min | Daily 03:20 UTC: proposals of live treasury actions, and the MIR withdrawals, whose purpose can be confirmed later | Linked action enacted, expired or dropped. MIR withdrawals: never |
| `drep` | `/dreps/<drep id>` | Watcher (every 15 min) sees a name, photo, metadata or retirement change | 1 min | Once per epoch (checked hourly at :20): active DReps | Retired: only a change event or a backfill redraws it |
| `survey` | `/cardano-governance-surveys/<tx>/<index>` | Watcher (every 5 min) sees a new or counted response, status or final tally | 15 min | Daily 03:40 UTC: open, sealed, and closed awaiting the final tally | Cancelled, or closed with a final tally |
| `funded-entity` | `/cardano-treasury-funded-entities/<slug>`, `/cardano-mbos-groups/<slug>` | Watcher (every 15 min) sees a profile edit or newly enacted payout | 5 min | Daily 03:40 UTC: every published entity | Never |
| `voter` | `/voters/<stake address>` | The voter page is served with a new or changed delegation | 1 min | Once per epoch (checked hourly at :35): voters with a stored image | Never |
| `note` | `/dreps/<drep id>/notes/<note id>` | Publish, edit, visibility change or deletion | 1 min (none when it stops being public) | None | Image removed when the note is no longer public |
| `section` | `/`, `/analytics` | – | – | Daily 00:10 UTC, with that day's figures | Never |

A `drep` image never prints a bare dash for participation. While the gateway has
not attested vote history (`history_unverified`) the tile reads "Checking
history", as the profile page does. The tile is part of the content hash, so the
next epoch sweep redraws active DReps once rates flow. The sweep does not list
retired DReps: run `node src/backfill-og-images.js drep` to redraw those, and to
refresh the active ones sooner.

The learn pages use a fixed branded image per language (`ogLearnImage`) and are not
rendered. A sweep never re-renders an unchanged image: the hash check skips it.

A restart does not repeat the once-per-epoch sweeps of `drep` and `voter`. After a
release that changes how either image is drawn, run the backfill for that type;
otherwise the new design waits for the next epoch.

## Watchers

The watchers run on the `og-watch` queue ("Share image watchers" on the
[queue dashboard](queue-dashboard.md)). Each compares its objects with what it
last saw and queues a render per change. A job's result gives how many objects
it watches and how many changed; zero is normal.

What they last saw is in Redis (`og-watch:seen`), so any queue pod continues
where the last run stopped, also after a restart. A run that cannot read its
source or queue a render fails and keeps that view, so the next run finds the
same changes. When only some objects cannot be read, the others are still queued
and the failed job names the first one it missed. If Redis is emptied, the next run only records what it sees; run a
backfill to cover the gap sooner than the sweeps do.

See the [spec](specs/813-share-image-watchers.md).

## Backfill

Objects that existed before their type shipped, or that only change rarely
(terminal actions, retired DReps), have no image until something triggers one.
`backfill-og-images` queues one render for every public object of every type
(any status), plus every object that already has a stored image. Voters are
rendered when their page is first served, so for them it only refreshes the
stored ones.

Run it in a queue-backend pod, which has the database, Redis and
`OG_SOURCE_API_URL`; preview first, then mainnet:

```sh
kubectl -n <namespace> exec deploy/www-1694-queue-backend -- \
  node src/backfill-og-images.js --dry-run > og-backfill-plan.json
kubectl -n <namespace> exec deploy/www-1694-queue-backend -- \
  node src/backfill-og-images.js > og-backfill.json
```

- `--dry-run` lists the objects per type and queues nothing.
- `--spacing-ms=<ms>` sets the gap between renders (default 2000, about 30 a
  minute). The worker renders two at a time, so this leaves room for change
  events; `lastDelayMs` in the report is when the last render is due.
- Name types to limit the run, for example `node src/backfill-og-images.js drep note`.

The report lists `objects` per type. A type whose list could not be read carries
an `error` and is skipped; the command then exits `2`. Run it again for that type
once the backend answers. Renders behave like sweep jobs: a terminal object that
already has an image and any object whose figures did not change are skipped, so a
repeat run costs only the reads. They queue under their own `og-backfill:` key, so
a render held for hours never drops the scheduled sweeps of the same object.

Note `queue_failed_total{queue="og-images"}` before the run. The backfill is done once
`lastDelayMs` from the report has passed and `queue_lag_seconds{queue="og-images"}` is back
near 0. It passed when `queue_failed_total{queue="og-images"}` did not move (the queue
dashboard's failed tab shows no new `og-render` jobs); otherwise read the failed
jobs' errors, fix the cause and run the command again for those types.

## Cleanup of replaced images

Every change to an object's figures stores a new file named after its content
hash. The old address redirects to the current image, so the old file is never
served again. The `og-cleanup` job runs daily at 04:50 UTC and looks for files
that no `og_images` or `og_image_translations` row names and that are more than
24 hours old.

It deletes them only when `OG_CLEANUP_DELETES_ENABLED` is `true` (chart value
`queue.ogCleanupDeletesEnabled`, off by default). Otherwise it only counts them.
Each run logs one `og_cleanup` line, also kept as the job's result in the queue
dashboard:

| Field | Meaning |
| --- | --- |
| `deletes` | Whether deletion was on |
| `scanned` | Files found under `og/` |
| `unused`, `unusedBytes` | Files that can go, and their size |
| `deleted` | Files deleted; at most 20,000 a run, the rest follow on later days |

A Postgres advisory lock keeps a render from saving while a batch is deleted, so
a file that becomes current again is never removed.

## Monitoring

Renders, sweeps and the cleanup run on the `og-images` queue. Its metrics and
alerts are the ones every queue has: see
[Queue dashboard and alerts](queue-dashboard.md). An epoch sweep's burst stays
below the lag alert; a backfill with too small a `--spacing-ms` may not.

## Platform preview check

After a release that changes an image, and once after the first backfill, check
one link of every type in each platform's preview tool. Every platform must show
the large image card (`summary_large_image` on X) with the rendered image, not
the branded fallback.

| Platform | Tool |
| --- | --- |
| X | Post composer preview (the Card Validator is retired) |
| Telegram | [@WebpageBot](https://t.me/WebpageBot): send the link to refresh its cache |
| Discord | Paste the link in a private channel or DM |
| Slack | Paste the link in a DM to yourself |
| LinkedIn | [Post Inspector](https://www.linkedin.com/post-inspector/) |

Use one object per type: an open governance action, a budget proposal, an active
DRep, a survey, a funded entity and an MBO group, a voter, a public note, the
home page and `/analytics`. Record the date, network, link and a screenshot per
platform on the release ticket.

## Adding a type

Define it in `queue-backend/src/og-images/types/<type>.ts`, list it in that
folder's index and in `OG_TYPE_NAMES` (`packages/og-queue/src/og-types.ts`), add
its row to the cadence table above, and give it `backfillIds` unless its images
are rendered on demand; `og-backfill.spec.ts` lists the types allowed without.
