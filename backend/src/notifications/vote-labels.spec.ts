import { describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GatewayActions } from '../governance/gateway-actions';
import { VoteLabels } from './vote-labels';

const mocks = vi.hoisted(() => ({
  names: vi.fn<() => Promise<Map<string, string | null>>>(),
  summaries: vi.fn<() => Promise<Map<string, { title: string | null }>>>(),
}));
vi.mock('../drep/gateway-drep-names', () => ({
  gatewayDrepNames: mocks.names,
}));
vi.mock('../governance-actions/action-summaries', () => ({
  readActionSummaries: mocks.summaries,
}));

const labels = new VoteLabels({} as BlockfrostService, {} as GatewayActions);

describe('vote labels', () => {
  it('reads DRep names and action titles by ID', async () => {
    mocks.names.mockResolvedValue(new Map([['drep1a', 'Ada']]));
    mocks.summaries.mockResolvedValue(new Map([['ab#0', { title: 'Budget' }]]));
    const read = await labels.read(['drep1a'], ['AB#0']);
    expect(read.names.get('drep1a')).toBe('Ada');
    expect(read.titles.get('ab#0')).toBe('Budget');
  });

  it('leaves out what a failed read could not name', async () => {
    mocks.names.mockRejectedValue(new Error('down'));
    mocks.summaries.mockResolvedValue(new Map([['ab#0', { title: 'Budget' }]]));
    const read = await labels.read(['drep1a'], ['ab#0']);
    expect(read.names.size).toBe(0);
    expect(read.titles.get('ab#0')).toBe('Budget');
    mocks.summaries.mockRejectedValue(new Error('down'));
    expect((await labels.read(['drep1a'], ['ab#0'])).titles.size).toBe(0);
  });
});
