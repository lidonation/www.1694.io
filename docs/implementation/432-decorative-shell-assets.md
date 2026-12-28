# Decorative shell transfers (#432)

Superseded on 28 December 2026: the artwork, its encoder and the measurement
runner are removed. See the [spec](../specs/432-decorative-shell-assets.md). The
record below describes the shell as it was on 1 December 2026.

## Result

The shared shell uses the existing artwork in responsive AVIF, with WebP fallback.
The original PNGs remain regeneration sources only. The locale proxy now passes
AVIF asset requests through rather than returning a language-selection document.
Props, offsets, themes, tokens and wallet/font behavior are unchanged.

## Local evidence (1 December 2026)

Cold production Chromium 159.0.8154.6, signed out, 390x844/DPR 1, 150ms latency,
500,000 bytes/s download/upload, 4x CPU, fresh contexts and disabled cache. Local
API unavailable; external browser requests blocked. Three navigations per route
per build. These are shared-host lab observations, not field CWV or a promise of
production latency. The deployed original PNG response sizes were rechecked.

| Route | LCP before median (range), ms | LCP after median (range), ms | LCP element |
| --- | --- | --- | --- |
| Home | 2204 (1924–2252) | 1700 (1688–2108) | h1 |
| Directory | 2096 (1908–2420) | 1620 (1616–1660) | Introduction paragraph |
| CIP | 7932 (6500–8236) | 6724 (6452–6744) | Orange decoration in both builds |

Every cold route requested 2,088,103 image bytes before and 38,557 after (98.15%
less). DPR 3 selects the native-size AVIF pair (146,341 bytes, 92.99% less).
WebP fallback is 120,676 bytes for the 600px pair, 601,786 at native size. Unsupported
AVIF source-type selection was checked in a native picture test. No PNG request
occurs in the measured changed pages.

Initial script response bodies increased by 144 bytes per measured route; all
120 production JS chunks total 9,752,285 bytes before and 9,752,910 after. This is
not a wallet or font optimization. FCP medians were home 2204→1700ms, directory
1908→1620ms, CIP 2432→2680ms. Do not call every timing an improvement.

A separate three-sample fresh-Blob `image.decode()` benchmark at 4x CPU measures
readiness wall time, not codec CPU. PNG medians: orange 54.0ms, blue 39.7ms; mobile
AVIF: 20.7ms, 14.0ms; native AVIF: 58.1ms, 26.9ms. Native orange WebP was slower
than PNG (121.8ms). Trace Decode Image events were unavailable, not zero cost.

Twelve paired screenshots (three routes, 390/1280px, both themes) are pixel-identical.
Mobile intrinsic-ratio raster rounding changes image boxes by at most 0.3125px;
positions/attributes retain the existing contract. All pages have no horizontal
overflow. Fifty-two visible heading/plain-paragraph foreground/background samples
reach at least 6.476:1 before and after. Background pixels were sampled after
hiding glyph paint without changing layout. This is targeted automated evidence,
not full manual assistive-technology, zoom or cross-browser acceptance.

## Verification

- Frontend: format, lint (0 errors, 85 existing warnings), application/Cypress
  types, production build and all 2,434 Vitest tests pass after target refresh. Final full suite uses
  two workers after unrelated 5s timeouts in the initial six-worker shared run.
- Backend: format, lint (0 errors, existing warnings), types, build and 1,047 tests
  pass. Queue: same checks and 223 tests pass. SQL tests use separate databases
  in an owned disposable PostgreSQL cluster, one worker per package.
- Production Cypress: all 12 new background cases and 40 existing shell cases
  pass with retries disabled. The Theme suite passes two cases; its existing
  profile-tab case expects action blue but receives text-primary. It first hit
  the expected 503 with the deliberately unavailable lab API, then reproduces
  the color assertion using the repository's standard browser fixture API. No
  profile/tab/theme source or test was changed to conceal this unrelated failure.
- Python encoder and measurement runner pass Ruff and compile checks. The
  encoding method and repeatable browser commands are in the [contract](../specs/432-decorative-shell-assets.md).
- Remote CI not checked. No manual jobs, deployments or remote retries run.

## Delivery limits

The installed GitNexus connector indexes another checkout and rejects local
change detection for this isolated clone. Its Background impact result is critical
(shared site-wide shell); actual current code has one AppShell caller. Local diff
and runtime coverage replace unavailable change detection, not a claimed graph pass.
The proxy symbol is absent in that index. OCR and direct full-diff review are used.

The work item exposes no native Status widget. Its labels and other metadata must
remain unchanged rather than substituting a status label edit. Native non-closing
association must be verified by read-back or reported unverified. No closing
keywords, merge, deployment, dependency, wallet or font changes are authorized.

Manual release jobs remain with maintainers: `app-preview` when enabled,
`production` after promotion to main, and optional release `weblate_screenshots`
(allow-failure). None is a new feature-specific job. No new environment variables.

Time logged: none. This corrects existing transfer behavior and uses `fix/**`.

## Target refresh

The before/after lab pair above is pinned to base `6fffdb9d` and patch `256de9b8`.
Before first push the target advanced to `5de57c5c` (metadata, bare-route and
Preview-indexing work). The same patch was rebased cleanly. The lab comparison
remains a controlled patch-only comparison; do not relabel its chunk or timing
figures as a measurement of the newer integrated target. Frontend format, lint,
types, full unit suite, build and the 52-case shell browser set are rerun after
integration. Backend and queue sources are unchanged by this target refresh.
