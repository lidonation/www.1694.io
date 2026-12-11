/** @vitest-environment node */
import { expect, test, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import QueryProvider from '@/context/queryClientProvider';
import { useGetDRepsQuery } from '@/hooks/useGetDRepsQuery';
vi.mock('@/services', () => ({ getDReps: vi.fn() }));
function Probe({ initialData }: { initialData?: unknown }) {
  const { DReps } = useGetDRepsQuery(
    '',
    1,
    'voting_power',
    'desc',
    undefined,
    undefined,
    undefined,
    undefined,
    initialData,
  );
  return <p>{DReps?.data?.[0]?.given_name ?? 'unavailable'}</p>;
}
test('server requests cannot inherit an earlier request list when their own data source fails', () => {
  expect(
    renderToString(
      <QueryProvider>
        <Probe initialData={{ data: [{ given_name: 'First request name' }] }} />
      </QueryProvider>,
    ),
  ).toContain('First request name');
  expect(
    renderToString(
      <QueryProvider>
        <Probe />
      </QueryProvider>,
    ),
  ).toContain('unavailable');
});
