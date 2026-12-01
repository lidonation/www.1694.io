#!/bin/sh
# Same fixture-backed browser job as CI, focused on public SEO responses.
set -eu
cd "$(dirname "$0")/.."
python3 ci/tests/chart-search-indexing.test.py
python3 ci/tests/search-indexing-smoke.test.py
pnpm --dir frontend test src/tests/lib/publicSeoResponse.test.ts --maxWorkers=6
CYPRESS_SPEC=SEO/publicResponses.cy.ts node ci/run-browser-tests.mjs
