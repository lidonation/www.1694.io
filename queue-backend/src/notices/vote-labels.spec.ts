import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GatewayActions } from '../governance-core/governance/gateway-actions';
import { LABEL_WAIT_MS, VoteLabels } from './vote-labels';

const mocks = vi.hoisted(() => ({
  summaries: vi.fn<() => Promise<Map<string, { title: string | null }>>>(),
}));
vi.mock('../governance-core/governance-actions/action-summaries', () => ({
  readActionSummaries: mocks.summaries,
}));

const names = vi.fn<(ids: string[]) => Promise<Map<string, string | null>>>();
const labels = new VoteLabels({ names }, {} as GatewayActions);

afterEach(() => {
  vi.useRealTimers();
});

describe('vote labels', () => {
  it('reads DRep names and action titles by ID', async () => {
    names.mockResolvedValue(new Map([['drep1a', 'Ada']]));
    mocks.summaries.mockResolvedValue(new Map([['ab#0', { title: 'Budget' }]]));
    const read = await labels.read(['drep1a'], ['AB#0']);
    expect(names).toHaveBeenCalledWith(['drep1a']);
    expect(read.names.get('drep1a')).toBe('Ada');
    expect(read.titles.get('ab#0')).toBe('Budget');
  });

  it('leaves out what a failed read could not name', async () => {
    names.mockRejectedValue(new Error('down'));
    mocks.summaries.mockResolvedValue(new Map([['ab#0', { title: 'Budget' }]]));
    const read = await labels.read(['drep1a'], ['ab#0']);
    expect(read.names.size).toBe(0);
    expect(read.titles.get('ab#0')).toBe('Budget');
    mocks.summaries.mockRejectedValue(new Error('down'));
    expect((await labels.read(['drep1a'], ['ab#0'])).titles.size).toBe(0);
  });

  it('stops waiting for a slow read and uses IDs', async () => {
    vi.useFakeTimers();
    names.mockReturnValue(new Promise(() => undefined));
    mocks.summaries.mockResolvedValue(new Map([['ab#0', { title: 'Budget' }]]));
    const read = labels.read(['drep1a'], ['ab#0']);
    await vi.advanceTimersByTimeAsync(LABEL_WAIT_MS);
    const result = await read;
    expect(result.names.size).toBe(0);
    expect(result.titles.get('ab#0')).toBe('Budget');
  });
});
