// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { workstreams } from '@/lib/workstreams/content';
import { loadPublishedWorkstreams } from '@/lib/workstreams/published.server';

const origin = 'http://cms.test:3000';
const fetchCms = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchCms);
  vi.stubEnv('WORKSTREAMS_CMS_ORIGIN', origin);
});

afterEach(() => {
  fetchCms.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('renders the bundled copy without contacting an unconfigured CMS', async () => {
  vi.stubEnv('WORKSTREAMS_CMS_ORIGIN', undefined);
  expect(await loadPublishedWorkstreams()).toEqual(workstreams);
  expect(fetchCms).not.toHaveBeenCalled();
});

it('revalidates only the published projection and renders a new revision or a restored one', async () => {
  const revised = structuredClone(workstreams);
  revised.sections[0].items[0].detail = 'Updated editorial summary.';
  fetchCms.mockResolvedValueOnce(
    Response.json(revised, { headers: { ETag: '"revised"' } }),
  );
  expect(await loadPublishedWorkstreams()).toEqual(revised);
  expect(fetchCms).toHaveBeenLastCalledWith(
    `${origin}/workstreams/published`,
    expect.objectContaining({ cache: 'no-store', redirect: 'error' }),
  );
  fetchCms.mockResolvedValueOnce(new Response(null, { status: 304 }));
  expect(await loadPublishedWorkstreams()).toEqual(revised);
  expect(fetchCms).toHaveBeenLastCalledWith(
    `${origin}/workstreams/published`,
    expect.objectContaining({ headers: { 'If-None-Match': '"revised"' } }),
  );
  fetchCms.mockResolvedValueOnce(
    Response.json(workstreams, { headers: { ETag: '"bootstrap"' } }),
  );
  expect(await loadPublishedWorkstreams()).toEqual(workstreams);
});

it('rejects inline carrier identities outside the bundled catalogue', async () => {
  const changed = structuredClone(workstreams);
  changed.sections[0].items[0].group = {
    name: 'Unrecognized carrier',
    address: 'https://example.test/',
  };
  fetchCms.mockResolvedValueOnce(Response.json(changed));
  expect(await loadPublishedWorkstreams()).toEqual(workstreams);
});

it('falls back on failure, a missing publication, or invalid rendered links', async () => {
  fetchCms.mockRejectedValueOnce(new Error('CMS unreachable'));
  expect(await loadPublishedWorkstreams()).toEqual(workstreams);
  fetchCms.mockResolvedValueOnce(new Response(null, { status: 503 }));
  expect(await loadPublishedWorkstreams()).toEqual(workstreams);
  fetchCms.mockResolvedValueOnce(new Response(null, { status: 404 }));
  expect(await loadPublishedWorkstreams()).toEqual(workstreams);
  const malformed = structuredClone(workstreams);
  malformed.sections[0].items[0].source[0].url = 'http://example.test/';
  fetchCms.mockResolvedValueOnce(Response.json(malformed));
  expect(await loadPublishedWorkstreams()).toEqual(workstreams);
});
