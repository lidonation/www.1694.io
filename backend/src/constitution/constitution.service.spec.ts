import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type {
  GatewayAction,
  GatewayActions,
} from '../governance/gateway-actions';
import type { ConstitutionComparisons } from './constitution-comparisons.service';
import type { ConstitutionLedgerService } from './constitution-ledger.service';
import type { ConstitutionTexts } from './constitution-texts.service';
import { ConstitutionService } from './constitution.service';
import type { LedgerConstitution } from './constitution.types';

const TX = (n: number) => n.toString(16).padStart(64, '0');
const action = (
  n: number,
  overrides: Partial<GatewayAction> = {},
): GatewayAction => ({
  id: `gov_action${n}`,
  tx_hash: TX(n),
  cert_index: 0,
  governance_type: 'new_constitution',
  status: 'voting_open',
  deposit: '100000000000',
  return_address: null,
  submitted_epoch: 500 + n,
  submitted_at: `2026-0${n}-01T12:00:00Z`,
  expiration: 506 + n,
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: null,
  anchor_hash: null,
  ...overrides,
});
const description = (n: number) => ({
  tag: 'NewConstitution',
  contents: [
    null,
    {
      anchor: { url: `ipfs://constitution-${n}`, dataHash: TX(100 + n) },
      script: TX(200 + n).slice(0, 56),
    },
  ],
});

function service(
  gateway: Partial<Record<keyof GatewayActions, unknown>>,
  {
    ledger = null,
    network = 'preview',
  }: { ledger?: LedgerConstitution | null; network?: string } = {},
) {
  return new ConstitutionService(
    gateway as unknown as GatewayActions,
    new ConfigService({
      CARDANO_API_URL: `https://cardano-${network}.blockfrost.io/api/v0`,
    }),
    {
      read: () => Promise.resolve(ledger),
    } as unknown as ConstitutionLedgerService,
    {} as ConstitutionTexts,
    {} as ConstitutionComparisons,
  );
}

describe('ConstitutionService.read', () => {
  it('builds the history from the gateway’s new-constitution actions and their on-chain bodies', async () => {
    const actions = [
      action(1, { expired_epoch: 508 }),
      action(2, { governance_type: 'info_action' }),
      action(3),
    ];
    const bodies = vi.fn((a: GatewayAction) =>
      Promise.resolve(description(Number.parseInt(a.tx_hash, 16))),
    );
    const listActions = vi.fn(() => Promise.resolve({ actions }));
    const history = await service({ listActions, description: bodies }).read();
    expect(listActions).toHaveBeenCalledExactlyOnceWith({
      type: 'new_constitution',
    });
    expect(bodies).toHaveBeenCalledTimes(2);
    const proposed = history.versions.filter((v) => v.actionId);
    expect(proposed.map((v) => v.transactionReference)).toEqual([
      `${TX(3)}#0`,
      `${TX(1)}#0`,
    ]);
    expect(proposed[0]).toMatchObject({
      status: 'proposed',
      submittedEpoch: 503,
      submittedAt: '2026-03-01T12:00:00.000Z',
      expiryEpoch: 509,
      anchor: { url: 'ipfs://constitution-3', hash: TX(103) },
    });
    expect(proposed[1]).toMatchObject({
      status: 'not_ratified',
      expiryEpoch: 508,
    });
  });

  it('answers 503 when the gateway cannot list the actions', async () => {
    const down = new ServiceUnavailableException(
      'Governance actions are unavailable (timed out).',
    );
    await expect(
      service({ listActions: () => Promise.reject(down) }).read(),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('keeps the history when one on-chain body cannot be read, without that version’s anchor', async () => {
    const history = await service({
      listActions: () => Promise.resolve({ actions: [action(1), action(3)] }),
      description: (a: GatewayAction) =>
        a.tx_hash === TX(1)
          ? Promise.reject(new Error('socket hang up'))
          : Promise.resolve(description(3)),
    }).read();
    const proposed = history.versions.filter((v) => v.actionId);
    expect(proposed.map((v) => v.transactionReference)).toEqual([
      `${TX(3)}#0`,
      `${TX(1)}#0`,
    ]);
    expect(proposed[0].anchor).toEqual({
      url: 'ipfs://constitution-3',
      hash: TX(103),
    });
    expect(proposed[1].anchor).toBeNull();
  });

  it('answers 503 when a body it could not read may be the ledger’s constitution', async () => {
    await expect(
      service(
        {
          listActions: () =>
            Promise.resolve({ actions: [action(1, { enacted_epoch: 503 })] }),
          description: () => Promise.reject(new Error('socket hang up')),
        },
        {
          ledger: {
            anchor: { url: 'ipfs://constitution-1', hash: TX(101) },
            guardrailsScriptHash: TX(201).slice(0, 56),
          },
        },
      ).read(),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

describe('ConstitutionService.readVersion', () => {
  it('answers 503, not 404, for a named version whose body could not be read', async () => {
    const named = action(1, { enacted_epoch: 503 });
    await expect(
      service(
        {
          listActions: () => Promise.resolve({ actions: [named] }),
          description: () => Promise.reject(new Error('socket hang up')),
        },
        { network: 'mainnet' },
      ).readVersion('2.4'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
