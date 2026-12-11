/** @vitest-environment node */
import { PassThrough } from 'node:stream';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToPipeableStream } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Layout from '@/app/[locale]/voters/[voterId]/layout';
import { normalizeStakeAddress } from '@/components/voters/voterPresentation';
import { useVoterDataByIdentityQuery } from '@/hooks/useGetVoterDataByIdentityQuery';

vi.mock('next/server', () => ({ connection: vi.fn(async () => {}) }));
vi.mock('@/constants/urls', () => ({
  urls: { baseServerUrl: 'https://api.example/base/' },
}));
vi.mock('@/app/[locale]/voters/[voterId]/loading', () => ({
  default: () => <p>Loading profile</p>,
}));
vi.mock('@/components/voters/VoterFrame', () => ({
  VoterFrame: ({ voterId }: { voterId: string }) => {
    const { voterData } = useVoterDataByIdentityQuery(
      normalizeStakeAddress(voterId) ?? '',
    );
    return <p>{voterData?.delegationHistory[0]?.drep_name ?? 'No seed'}</p>;
  },
}));
const stake =
  'stake_test1uqvlffzcth2mws9zjkn7v089s4rlf4nujaqcmfhe9mvmtsqp49ytr';
const voter = {
  address: stake,
  stake_address: stake,
  total_stake: 42,
  drep_id: 'drep1example',
  current_delegation: {
    kind: 'drep',
    drep_id: 'drep1example',
    source: 'blockfrost',
  },
  delegationHistory: [
    { drep_name: 'Preview representative', is_current: true },
  ],
  isDelegated: true,
};
const fetcher = vi.fn();
beforeEach(() => {
  fetcher.mockReset();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => vi.unstubAllGlobals());

async function render(voterId: string) {
  const route = await Layout({
    children: null,
    params: Promise.resolve({ voterId }),
  });
  return new Promise<string>((resolve, reject) => {
    const stream = new PassThrough();
    const chunks: Buffer[] = [];
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks).toString()));
    stream.on('error', reject);
    const { pipe } = renderToPipeableStream(
      <QueryClientProvider client={new QueryClient()}>
        {route}
      </QueryClientProvider>,
      { onAllReady: () => pipe(stream), onError: reject },
    );
  });
}

test.each([stake, stake.toUpperCase()])(
  'renders the public profile for %s using the normalized cache key',
  async (address) => {
    fetcher.mockResolvedValue(Response.json(voter));
    expect(await render(address)).toContain('Preview representative');
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, options] = fetcher.mock.calls[0];
    expect(String(url)).toBe(`https://api.example/base/voters/${stake}`);
    expect(options).toMatchObject({
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      headers: { Accept: 'application/json' },
      signal: expect.any(AbortSignal),
    });
  },
);

test('invalid address does not make a server request', async () => {
  expect(await render('not-an-address')).toContain('No seed');
  expect(fetcher).not.toHaveBeenCalled();
});

test.each([
  () => new Response(null, { status: 404 }),
  () => new Response(null, { status: 503 }),
  () => Response.json({ ...voter, delegationHistory: null }),
  () => Response.json({ ...voter, stake_address: 'another-voter' }),
])(
  'an unavailable or invalid response leaves the browser query unseeded',
  async (response) => {
    fetcher.mockResolvedValue(response());
    expect(await render(stake)).toContain('No seed');
    expect(fetcher).toHaveBeenCalledOnce();
  },
);
