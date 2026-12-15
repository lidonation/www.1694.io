import { bech32 } from 'bech32';
import { vi } from 'vitest';
import { isVotingOption } from '../../src/governance/drep-stake.util';

/** A DRep credential in its CIP-129 form, or the legacy bare-hash form. */
export function drepCredential(
  raw: string,
  form: 'key' | 'script' | 'legacy' = 'key',
) {
  const header = { key: '22', script: '23', legacy: '' }[form];
  return bech32.encode(
    'drep',
    bech32.toWords(Buffer.from(`${header}${raw}`, 'hex')),
  );
}

export type PinnedRowInput = {
  /** Canonical CIP-129 ID or predefined voting option. */
  drep_id: string;
  amount: string;
  retired?: boolean;
  registered?: boolean;
  active?: boolean;
  voted_actions?: number;
  delegating_addresses?: number;
  metadata?: unknown;
};

function pinnedRow(input: PinnedRowInput) {
  const option = isVotingOption(input.drep_id);
  const hex = option
    ? ''
    : Buffer.from(
        bech32.fromWords(bech32.decode(input.drep_id).words),
      ).toString('hex');
  const retired = input.retired ?? false;
  const registered = input.registered ?? (!option && !retired);
  return {
    drep_id: input.drep_id,
    hex,
    has_script: hex.startsWith('23'),
    amount: input.amount,
    retired,
    registered,
    active: input.active ?? registered,
    voted_actions: input.voted_actions ?? 0,
    delegating_addresses: input.delegating_addresses ?? 0,
    metadata: input.metadata ?? null,
  };
}

/**
 * A gateway double that serves `rows` as one verified `drep-directory` capture:
 * numbered pages in the gateway's order and matching figures. A list read
 * without a page number fails, so no test can lean on the removed cursor walk.
 * Other routes go to `fallback`.
 */
export function pinnedDirectoryGateway(
  input: PinnedRowInput[],
  {
    epoch = 600,
    votingPowerEpoch = 599,
    updatedAt = '2026-11-20T10:00:00Z',
    fallback = (route: string): Promise<unknown> =>
      Promise.reject(new Error(`Unexpected gateway route ${route}`)),
  }: {
    epoch?: number;
    votingPowerEpoch?: number | null;
    updatedAt?: string;
    fallback?: (route: string, ...args: unknown[]) => Promise<unknown>;
  } = {},
) {
  const rows = input.map(pinnedRow);
  const capture = {
    source: 'dbsync',
    network: 'preview',
    snapshot: 'test-capture',
    epoch,
    voting_power_epoch: votingPowerEpoch,
    slot: 100,
    block_height: null,
    updated_at: updatedAt,
  };
  const sum = (list: typeof rows) =>
    list.reduce((total, row) => total + BigInt(row.amount), 0n);
  const optionAmount = (id: string) =>
    sum(rows.filter((row) => row.drep_id === id));
  const dreps = rows.filter((row) => !isVotingOption(row.drep_id));
  const abstain = optionAmount('drep_always_abstain');
  const noConfidence = optionAmount('drep_always_no_confidence');
  const figures = {
    ...capture,
    data: {
      registered_dreps: dreps.filter((row) => row.registered).length,
      active_dreps: dreps.filter((row) => row.active).length,
      delegating_addresses: rows.reduce(
        (total, row) => total + row.delegating_addresses,
        0,
      ),
      voting_power: {
        delegated_to_dreps: String(sum(dreps)),
        always_abstain: String(abstain),
        always_no_confidence: String(noConfidence),
        total: String(sum(rows)),
      },
      voting_power_concentration: {
        top10: 100,
        top25: 100,
        top50: 100,
        top100: 100,
      },
      drep_turnout: {
        percentage: null,
        action_count: 0,
        window_epochs: 6,
        denominator: 'unavailable',
        historical_action_count: 0,
        vote_count: 0,
        stored_power_vote_count: 0,
        missing_power_vote_count: 0,
      },
    },
  };
  const read = vi.fn(
    (
      route: string,
      params: Record<string, string | number> = {},
      ...rest: unknown[]
    ): Promise<unknown> => {
      if (route === 'drep-directory/figures') return Promise.resolve(figures);
      if (route !== 'drep-directory') return fallback(route, params, ...rest);
      if (!params.page)
        return Promise.reject(new Error('Directory read without a page'));
      const page = Number(params.page);
      const limit = Number(params.limit);
      const matching = rows
        .filter(
          (row) =>
            (!params.status || row.active === (params.status === 'active')) &&
            (params.credential !== 'script' || row.has_script) &&
            (!params.registration ||
              (!isVotingOption(row.drep_id) &&
                (row.registered ||
                  (params.registration === 'registered_or_retired' &&
                    row.retired)))),
        )
        .sort((a, b) => {
          const left = BigInt(a.amount);
          const right = BigInt(b.amount);
          if (left !== right) return left > right ? -1 : 1;
          if (a.drep_id === b.drep_id) return 0;
          return a.drep_id < b.drep_id ? -1 : 1;
        });
      return Promise.resolve({
        ...capture,
        data: matching.slice((page - 1) * limit, page * limit),
        pagination: {
          page,
          limit,
          total: matching.length,
          total_pages: Math.ceil(matching.length / limit),
        },
      });
    },
  );
  return {
    gatewayDrepDirectorySnapshotNetwork: 'preview' as
      'preview' | 'mainnet' | null,
    readGatewayGovernance: read,
  };
}
