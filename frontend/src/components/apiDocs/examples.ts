import { PUBLIC_API_LIMITS } from '../../../../packages/public-api/src/limits';

const path = '/v1/governance-actions?status=voting&pageSize=1';

export const firstRequest = (base: string) => ({
  curl: `curl "${base}${path}"`,
  javascript: `const answer = await fetch(
  "${base}${path}",
);
const { data } = await answer.json();`,
  python: `import requests

answer = requests.get(
    "${base}${path}",
    headers={"User-Agent": "my-app/1.0"},
)
data = answer.json()["data"]`,
});

/** One record of the list, checked against the API's own document in the tests. */
export const firstAnswer = {
  data: [
    {
      id: 'gov_action1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq2803ez',
      type: 'treasury-withdrawal',
      title: 'Fund open source tooling',
      status: 'voting',
      withdrawalLovelace: '250000000000',
    },
  ],
  page: { number: 1, size: 1, totalItems: 1, totalPages: 1 },
  freshness: {
    updatedAt: '2025-06-24T09:30:00.000Z',
    epoch: 567,
    stale: false,
  },
};

const etag = 'W/"5f1c0a…"';

export const unchanged = (base: string) => `curl -i "${base}${path}" \\
  -H 'If-None-Match: ${etag}'

HTTP/2 304
ETag: ${etag}
Cache-Control: public, max-age=60`;

const [burst] = PUBLIC_API_LIMITS;

export const overLimit = `HTTP/2 429
Retry-After: 7
RateLimit: "${burst.name}";r=0;t=7`;
