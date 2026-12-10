import { describe, expect, it, vi } from 'vitest';
import { bech32 } from 'bech32';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import {
  DrepGatewayReads,
  MAX_HELD_DREPS,
  readDelegationCertificates,
} from './drep-gateway-reads';

const hash = (c: string) => c.repeat(64).slice(0, 64);
const credential = (c: string) => c.repeat(56).slice(0, 56);
const drep = (c: string) =>
  bech32.encode(
    'drep',
    bech32.toWords(Buffer.from(`22${credential(c)}`, 'hex')),
    128,
  );
const envelope = (data: unknown, next_cursor: string | null = null) => ({
  source: 'dbsync',
  epoch: 20,
  block_height: 2000,
  slot: 2000,
  updated_at: '2026-02-06T00:00:20Z',
  data,
  next_cursor,
});

describe('delegation certificates from the gateway', () => {
  const delegation = (kind: string, to: string, tx: string, epoch: number) => ({
    kind,
    delegated_to: to,
    tx_hash: hash(tx),
    epoch,
    slot: epoch * 100,
    at: new Date(Date.UTC(2026, 0, epoch)).toISOString(),
  });

  it('keeps DRep certificates in chain order across pages and skips pool delegations', async () => {
    const pages: Record<string, unknown> = {
      '': envelope(
        [
          delegation('pool', 'pool1x', '1', 1),
          delegation('drep', drep('a'), '1', 1),
        ],
        'c1',
      ),
      c1: envelope([
        delegation('drep', 'drep_always_abstain', '2', 2),
        delegation('drep', drep('b'), '3', 3),
        delegation('drep', drep('c'), '3', 3),
      ]),
    };
    const read = vi.fn((route: string, query: Record<string, string>) => {
      expect(route).toBe('stake/stake_test1x/delegations');
      expect(query.limit).toBe(100);
      return Promise.resolve(pages[query.after ?? '']);
    });
    const certificates = await readDelegationCertificates(
      { readGatewayGovernance: read } as never,
      'stake_test1x',
    );
    expect(certificates).toEqual([
      {
        tx_hash: hash('1'),
        cert_index: 0,
        slot: '100',
        epoch: 1,
        timestamp: '2026-01-01T00:00:00.000Z',
        event_type: 'delegation',
        drep_id: drep('a'),
        chain_id: credential('a'),
      },
      expect.objectContaining({
        drep_id: 'drep_always_abstain',
        chain_id: null,
      }),
      expect.objectContaining({ tx_hash: hash('3'), cert_index: 0 }),
      expect.objectContaining({
        tx_hash: hash('3'),
        cert_index: 1,
        chain_id: credential('c'),
      }),
    ]);
  });

  it('turns a stake deregistration row into a period end without a target', async () => {
    const read = vi
      .fn()
      .mockResolvedValue(
        envelope([
          delegation('drep', drep('a'), '1', 1),
          { ...delegation('deregistration', null, '2', 2), delegated_to: null },
          delegation('registration', null, '3', 3),
        ]),
      );
    const certificates = await readDelegationCertificates(
      { readGatewayGovernance: read } as never,
      'stake_test1x',
    );
    expect(certificates.map((c) => [c.event_type, c.drep_id, c.epoch])).toEqual(
      [
        ['delegation', drep('a'), 1],
        ['deregistration', null, 2],
      ],
    );
  });

  it('reads an address the ledger has never seen as no certificates', async () => {
    const read = vi
      .fn()
      .mockRejectedValue(new GatewayGovernanceUnavailable('stake', 404));
    await expect(
      readDelegationCertificates(
        { readGatewayGovernance: read } as never,
        'stake_test1x',
      ),
    ).resolves.toEqual([]);
  });

  it('fails instead of reporting partial history when the gateway cannot answer', async () => {
    const read = vi
      .fn()
      .mockRejectedValue(new GatewayGovernanceUnavailable('stake', 503));
    await expect(
      readDelegationCertificates(
        { readGatewayGovernance: read } as never,
        'stake_test1x',
      ),
    ).rejects.toBeInstanceOf(GatewayGovernanceUnavailable);
  });
});

describe('DRep names from the gateway', () => {
  it('reads each given name once and leaves an unreadable one unknown', async () => {
    const getDRepMetadata = vi.fn((id: string) =>
      id === drep('a')
        ? Promise.resolve({ json_metadata: { body: { givenName: 'Alice' } } })
        : Promise.reject(new Error('offline')),
    );
    const reads = new DrepGatewayReads({ getDRepMetadata } as never);
    const names = await reads.names([drep('a'), drep('b'), drep('a')]);
    expect(names.get(drep('a'))).toBe('Alice');
    expect(names.get(drep('b'))).toBeNull();
    await reads.names([drep('a')]);
    expect(getDRepMetadata).toHaveBeenCalledTimes(2);
  });

  it('never asks about automatic options', async () => {
    const getDRepMetadata = vi.fn();
    const reads = new DrepGatewayReads({ getDRepMetadata } as never);
    expect(
      (await reads.names(['drep_always_abstain'])).get('drep_always_abstain'),
    ).toBeNull();
    expect(getDRepMetadata).not.toHaveBeenCalled();
  });

  it('holds a bounded number of names in memory, dropping the oldest first', async () => {
    const getDRepMetadata = vi.fn().mockResolvedValue(null);
    const reads = new DrepGatewayReads({ getDRepMetadata } as never);
    const ids = Array.from({ length: MAX_HELD_DREPS + 1 }, (_, i) =>
      bech32.encode(
        'drep',
        bech32.toWords(
          Buffer.from(`22${i.toString(16).padStart(56, '0')}`, 'hex'),
        ),
        128,
      ),
    );
    for (const id of ids) await reads.names([id]);
    expect(getDRepMetadata).toHaveBeenCalledTimes(ids.length);
    await reads.names([ids.at(-1)]);
    expect(getDRepMetadata).toHaveBeenCalledTimes(ids.length);
    await reads.names([ids[0]]);
    expect(getDRepMetadata).toHaveBeenCalledTimes(ids.length + 1);
  });
});

it('retains a JSON-LD given name without accepting a non-string value', async () => {
  const getDRepMetadata = vi.fn((id: string) =>
    Promise.resolve({
      json_metadata: {
        body: { givenName: { '@value': id === drep('a') ? ' Alice ' : 123 } },
      },
    }),
  );
  const reads = new DrepGatewayReads({ getDRepMetadata } as never);
  const names = await reads.names([drep('a'), drep('b')]);
  expect(names.get(drep('a'))).toBe('Alice');
  expect(names.get(drep('b'))).toBeNull();
});
