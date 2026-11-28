import { expect, test, vi } from 'vitest';
import { getDRepTimeline } from '@/services/requests/getDRepTimeline';
const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));
test('sends only timeline options, translates URL chips, and never serializes missing cursors or reader keys', async () => {
  get.mockResolvedValue({ data: { epochs: [] } });
  const controller = new AbortController();
  await getDRepTimeline('drep', {
    filterValues: ['va,d', 'n'],
    signal: controller.signal,
  });
  const [, config] = get.mock.calls[0];
  const params = new URLSearchParams(config.params);
  expect(params.getAll('filterValues')).toEqual([
    'voting_activity',
    'delegation',
    'note',
  ]);
  expect([...params.keys()]).toEqual([
    'minItems',
    'loadDirection',
    'filterValues',
    'filterValues',
    'filterValues',
  ]);
  expect(config.signal).toBe(controller.signal);
  expect(params.toString()).not.toMatch(/stakeKey|undefined|null/);
});
test('drops unknown URL chips instead of failing the whole timeline with a 400', async () => {
  get.mockClear();
  get.mockResolvedValue({ data: { epochs: [] } });
  await getDRepTimeline('drep', { filterValues: ['va,stale', 'delegation'] });
  const [, config] = get.mock.calls[0];
  expect(new URLSearchParams(config.params).getAll('filterValues')).toEqual([
    'voting_activity',
    'delegation',
  ]);
});
