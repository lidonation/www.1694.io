import { afterEach, describe, expect, it, vi } from 'vitest';
import { bech32 } from 'bech32';
import type { DataSource } from 'typeorm';
import { loadStakeEpochs } from './stake-epoch-source';
import { resetProfileMetricsCache } from './profile-metrics';
const modern = bech32.encode(
  'drep',
  bech32.toWords(Buffer.concat([Buffer.from([0x22]), Buffer.alloc(28, 1)])),
);
const other = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 2)));
const inactive = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 3)));
const rows = (epoch = 12) =>
  [
    { voter: modern, amount_lovelace: '60', active: true },
    { voter: other, amount_lovelace: '20', active: true },
    { voter: inactive, amount_lovelace: '999', active: false },
    { voter: 'drep_always_abstain', amount_lovelace: '1000', active: true },
    { voter: 'drep_always_no_confidence', amount_lovelace: '20', active: true },
  ].map((m) => ({
    ...m,
    body: 'drep',
    epoch_no: epoch,
    expected_members: 5,
    default_vote: 'none',
    network: 'preview',
    expected_total_lovelace: '2099',
    source: 'fixture',
  }));
afterEach(() => {
  resetProfileMetricsCache();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
function enable() {
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  vi.stubEnv('GOVERNANCE_STAKE_TALLIES_ENABLED', 'true');
  vi.stubEnv('DREP_SNAPSHOT_NETWORK', 'preview');
}
describe('strict DRep snapshot reader', () => {
  it.each([
    'missing provenance',
    'wrong total',
    'missing option',
    'invalid activity',
    'wrong network',
    'empty',
  ])('refuses %s instead of publishing plausible percentages', async (kind) => {
    enable();
    let r = rows();
    if (kind === 'missing provenance') Reflect.set(r[0], 'network', null);
    if (kind === 'wrong total')
      r = r.map((m) => ({ ...m, expected_total_lovelace: '1' }));
    if (kind === 'missing option')
      r = r.slice(0, -1).map((m) => ({
        ...m,
        expected_members: 4,
        expected_total_lovelace: '2079',
      }));
    if (kind === 'invalid activity') Reflect.set(r[0], 'active', null);
    if (kind === 'wrong network')
      r = r.map((m) => ({ ...m, network: 'mainnet' }));
    if (kind === 'empty') r = [];
    const db = { query: vi.fn().mockResolvedValue(r) } as unknown as DataSource;
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.drepDistribution,
    ).toBeNull();
  });
  it('requires network and mainnet sign-off and never reuses cached data across gate changes', async () => {
    enable();
    const query = vi.fn().mockResolvedValue(rows());
    const db = { query } as unknown as DataSource;
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.drepDistribution,
    ).toHaveLength(5);
    vi.stubEnv('DREP_SNAPSHOT_NETWORK', 'mainnet');
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.drepDistribution,
    ).toBeNull();
    vi.stubEnv('DREP_EPOCH_SEMANTICS', 'closing_epoch');
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.drepDistribution,
    ).toBeNull();
    query.mockResolvedValue(rows().map((m) => ({ ...m, network: 'mainnet' })));
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.drepDistribution,
    ).toHaveLength(5);
    vi.stubEnv('DREP_SNAPSHOT_NETWORK', '');
    expect(
      (await loadStakeEpochs(db, [12])).get(12)?.drepDistribution,
    ).toBeNull();
  });
});
