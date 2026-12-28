import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { surveyRouteResponse } from '@/lib/surveyRouteResponse';

const TX = 'ab'.repeat(32);
const at = (path: string) => new URL(`https://untrusted.invalid${path}?q=1`);
const survey = (index: string | number, tx = TX) =>
  `/cardano-governance-surveys/${tx}/${index}`;
const upstream = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>();
/** Answers the survey API with `status` and the site shell with a page. */
const answer = (status: number) =>
  upstream.mockImplementation(async (url) =>
    url.pathname.endsWith('/survey-route-status')
      ? new Response('<main>Survey shell</main>')
      : new Response('{}', { status }),
  );
const requested = () => upstream.mock.calls.map(([url]) => url.pathname);

beforeEach(() => {
  vi.stubEnv('PORT', '19461');
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://api.example');
  vi.stubGlobal('fetch', upstream);
});
afterEach(() => {
  upstream.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('a survey that does not exist is a 404 in the site shell, kept out of search', async () => {
  answer(404);
  const missing = await surveyRouteResponse(at(`/de${survey(4)}`));
  expect(missing?.status).toBe(404);
  expect(missing?.headers.get('x-robots-tag')).toBe('noindex, follow');
  expect(missing?.headers.get('cache-control')).toBe('private, no-store');
  expect(await missing?.text()).toContain('Survey shell');
  const [url, init] = upstream.mock.calls[1];
  expect(String(url)).toBe('http://127.0.0.1:19461/de/survey-route-status');
  expect(init.credentials).toBe('omit');
});

test.each([
  survey(0, 'not-a-hash'),
  survey(65536),
  survey('-1'),
  survey('0.json'),
  survey('%E0%A4%A'),
])('%s cannot name a survey: a 404 without a survey read', async (path) => {
  answer(200);
  expect((await surveyRouteResponse(at(`/en${path}`)))?.status).toBe(404);
  expect(requested()).toEqual(['/en/survey-route-status']);
});

test('an existing survey, or one that could not be read, is left to the page', async () => {
  for (const status of [200, 429, 500, 503]) {
    answer(status);
    expect(await surveyRouteResponse(at(`/en${survey(0)}`))).toBeNull();
  }
  upstream.mockRejectedValue(new Error('down'));
  expect(await surveyRouteResponse(at(`/en${survey(0)}`))).toBeNull();
});

test('a slow read is given up after a second, so the page can show its placeholder', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  answer(200);
  await surveyRouteResponse(at(`/en${survey(0)}`));
  expect(timeout.mock.calls).toEqual([[1000]]);
});

test('other spellings of an address are looked up as the survey they redirect to', async () => {
  answer(200);
  const path = survey('007', TX.toUpperCase());
  expect(await surveyRouteResponse(at(`/en${path}`))).toBeNull();
  expect(requested()[0]).toMatch(new RegExp(`/surveys/${TX}/7$`));
});

test('the bare address and a failed shell get a minimal page, HEAD gets no body', async () => {
  upstream.mockImplementation(async () => new Response('{}', { status: 404 }));
  for (const path of [survey(4), `/en${survey(4)}`]) {
    const minimal = await surveyRouteResponse(at(path));
    expect(minimal?.status).toBe(404);
    const html = await minimal?.text();
    expect(html).toContain('<h1>Survey not found</h1>');
    expect(html).toContain('href="/en/cardano-governance-surveys"');
  }
  const head = await surveyRouteResponse(at(`/en${survey(4)}`), { head: true });
  expect(head?.status).toBe(404);
  expect(await head?.text()).toBe('');
});

test('other survey pages, other sections and in-app navigation are not looked up', async () => {
  for (const path of [
    '/en/cardano-governance-surveys',
    '/en/cardano-governance-surveys/new',
    '/en/cardano-governance-surveys/link',
    '/en/dreps',
  ])
    expect(await surveyRouteResponse(at(path))).toBeNull();
  expect(
    await surveyRouteResponse(at(`/en${survey(4)}`), { document: false }),
  ).toBeNull();
  expect(upstream).not.toHaveBeenCalled();
});
