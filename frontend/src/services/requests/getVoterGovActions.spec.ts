import type { ImpactAggregates } from '../../../types/voter-impact';
import { describe, expect, it, vi } from 'vitest';
import axiosInstance from '../axiosInstance';
import { getVoterGovActions } from './getVoterGovActions';
vi.mock('../axiosInstance', () => ({ default: { get: vi.fn() } }));
describe('voter impact request', () => {
  it('preserves independent availability and exact lovelace strings from the API', async () => {
    const aggregates: ImpactAggregates = {
      byType: [
        {
          type: 'info_action',
          yes: 1,
          no: 2,
          abstain: 3,
          noVote: 4,
          total: 10,
        },
      ],
      treasury: {
        yes: { lovelace: '900719925474099300001', count: 1 },
        no: { lovelace: '0', count: 0 },
        abstainedOrNoVote: { lovelace: '0', count: 0 },
        total: { lovelace: '900719925474099300001', count: 1 },
      },
      reason: null,
      byTypeReason: null,
      treasuryReason: null,
    };
    vi.mocked(axiosInstance.get).mockResolvedValue({ data: { aggregates } });
    expect((await getVoterGovActions('stake1')).aggregates).toEqual(aggregates);
    aggregates.treasury = null;
    aggregates.reason = 'treasury_amounts_unavailable';
    aggregates.treasuryReason = 'treasury_amounts_unavailable';
    expect(
      (await getVoterGovActions('stake1')).aggregates.byType,
    ).not.toBeNull();
  });

  it('encodes identity and optional filter/page size without serializing missing or blank values', async () => {
    const body = { data: [], history: { coverage: 'observed' } };
    vi.mocked(axiosInstance.get).mockResolvedValue({ data: body });
    const signal = new AbortController().signal;
    expect(
      await getVoterGovActions('stake/test', 2, 'drep+filter', 5, signal),
    ).toBe(body);
    const [url, options] = vi.mocked(axiosInstance.get).mock.calls.at(-1);
    expect(url).toBe('/voters/stake%2Ftest/governance-actions');
    expect(options.params.toString()).toBe(
      'page=2&perPage=5&drep=drep%2Bfilter',
    );
    expect(options.signal).toBe(signal);
    await getVoterGovActions('stake1', undefined, '');
    expect(
      vi.mocked(axiosInstance.get).mock.calls.at(-1)[1].params.toString(),
    ).toBe('');
    await getVoterGovActions('stake1');
    expect(
      vi.mocked(axiosInstance.get).mock.calls.at(-1)[1].params.toString(),
    ).toBe('');
  });
});
