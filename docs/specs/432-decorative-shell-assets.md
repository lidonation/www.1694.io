# Decorative shell transfers (#432)

Target: `release/2.0.0`. Source: issue #432 and its approved release SEO audit
(28 November 2026), rechecked against release commit `6fffdb9d`.

## Contract

- R1: Home, directory and CIP cold navigations must not request `bgorange.png`
  or `bgblue.png`. Deliver compressed versions of the existing artwork, not a
  new gradient design. Supply 600-pixel and original-width variants selected
  by CSS viewport width and pixel density, independently of hydration.
- R2: Preserve `Background` children, `isReverted`, `opacity`, mobile square
  dimensions and all existing fixed offsets. Keep decorative alternatives empty.
  Preserve both themes' appearance, text contrast and horizontal overflow behavior.
- R3: Compare three equivalent cold mobile production-build navigations per route
  before/after, recording median/range, LCP element, paint/content and image/decode
  timing and JS payload. Compare mobile/desktop in both themes. Lab evidence is
  not field CWV, and does not establish wallet/font bundle improvements.

## Decisions and boundaries

Use native `picture` with AVIF first and WebP fallback, explicit dimensions,
responsive `srcSet`/`sizes`, asynchronous decoding and low fetch priority. Existing
PNGs remain as regeneration sources; no delivered markup references them.
No dependencies, design tokens, wallet behavior, fonts or deployment changes.
Add AVIF to the existing proxy static-extension bypass so image URLs return
actual image bytes, not language-selection HTML.
Keep the existing client boundary and screen-dimension hook; moving them is not
necessary for this transfer fix. No new interactive UI needs ui-sdk behavior.

The repository refers to `.claude/docs` constitution/spec templates, but those
paths are absent in the supplied repository and relevant parent workspace. This
spec plus the current `docs/specs` and shell guides are the available contract.

## Tests

Extend `Background.test.tsx` for responsive alternatives, sizes, retained props,
empty alternatives and an encoded-byte ceiling below the original PNG total.
Production browser checks cover actual selected URLs, image responses, overflow,
alt text and theme/viewport geometry. Retain the lab runner and instructions so
before/after measurements can be reproduced without contacting live APIs.

## Reproduction

Generate assets with Python Pillow 11.3.0, libavif 1.3.0 and libwebp 1.5.0:
`python3 frontend/scripts/encode-shell-backgrounds.py`. Quality is 60; the alpha
channel and artwork remain, with Lanczos downsampling for the 600-pixel variants.
The checked-in assets are sufficient for application builds; Python is not a
runtime or CI dependency.

From `frontend`, install the pinned Node/pnpm dependencies and run `pnpm build`
with `NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:8432`,
`NEXT_PUBLIC_NETWORK_MODE=testnet`, `NEXT_PUBLIC_NETWORK_ID=0`. Leave that local
API port unused to reproduce the unavailable-data state, then serve on port
8433. With Python Playwright and its Chromium installed, run
`python3 scripts/measure-shell.py --output /tmp/shell-before`; repeat against
the changed production build with `--expect-modern --output /tmp/shell-after`.
Compare `measurements.json` and paired PNGs. The navigation loop uses fresh cold
contexts, cache disabled, 390x844/DPR 1, 150ms latency, 500,000 bytes/s and 4x CPU.
Browser traffic outside the local origin is blocked. Run the two builds under
equivalent load; shared-host scheduling introduces noise.

The standalone fresh-Blob `image.decode()` benchmark compares all encodings under
4x CPU, three samples each. It measures decode readiness wall time, not codec CPU
time. Trace event totals are diagnostic only: a missing Decode Image event does
not imply zero decoding cost. JS resources are recorded separately from images.
No field CWV data or post-deployment measurements are claimed.

`cypress/e2e/Shell/background.cy.ts` joins the normal production browser suite:
home/directory/CIP at 390/1280px in both themes, selected modern URLs, no original
PNG resources, empty alternatives, dimensions and no horizontal overflow.

## Pixel and contrast method

Compare paired screenshots with per-channel mean/RMS RGB difference. The checked
390/1280px images match exactly. For visible leaf headings/plain paragraphs,
record computed text RGB, hide glyph paint without changing boxes/backgrounds,
then sample the painted background on a 4px grid where normal/hidden screenshots
agree. Compute WCAG luminance ratios for both image sets. This yields 52 targeted
samples, minimum 6.476:1, not a full accessibility audit. Image box differences
up to 0.3125px come from rounding the blue source to 600x434 before CSS scaling;
there is no screenshot pixel difference and no horizontal overflow.
