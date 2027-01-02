import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chainAction, fakeGateway } from '../../test/gateway-actions.fake';
import { canonicalActionId } from '../governance/action-id';
import {
  APPROVAL_WAIT_MS,
  NOT_READ,
  ProjectApprovals,
} from './project-approvals.service';

const A = `${'a'.repeat(64)}#0`;
const B = `${'b'.repeat(64)}#1`;
const tally = (availability: string[] = []) => ({
  tallies: [
    {
      body: 'drep',
      yes: 9,
      no: 1,
      abstain: 0,
      yesPercentage: 70.1,
      threshold: 67,
      availability,
    },
  ],
});

describe('the actions that approved a treasury project (#942)', () => {
  const warn = vi.spyOn(Logger.prototype, 'warn');
  const withdrawals = vi.fn();
  const tallies = vi.fn();
  const byIds = vi.fn();
  const approvals = (network = 'mainnet') => {
    const gateway = fakeGateway(
      [A, B].map((ref, i) =>
        chainAction(ref, {
          governance_type: 'treasury_withdrawals',
          enacted_epoch: 580 + i,
        }),
      ),
      { [A]: { body: { title: 'Pay for tooling' } } },
    );
    byIds.mockImplementation(gateway.byIds);
    return new ProjectApprovals(
      new ConfigService({ CARDANO_NETWORK: network }),
      {
        ...gateway,
        byIds,
        withdrawals,
        epochBounds: (epochs: number[]) =>
          Promise.resolve(
            new Map(epochs.map((epoch) => [epoch, { start: '2026-01-01' }])),
          ),
      } as never,
      { tallies } as never,
    );
  };

  beforeEach(() => {
    warn.mockImplementation(() => {});
    withdrawals.mockResolvedValue([
      { amountLovelace: '2000000' },
      { amountLovelace: '3000000' },
    ]);
    tallies.mockImplementation((refs: string[]) =>
      Promise.resolve(new Map(refs.map((ref) => [ref, tally()]))),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it('gives the enactment, the approved amount and the votes of each', async () => {
    const found = await approvals().approvals([A, B, A]);
    expect([...found.keys()]).toEqual([A, B]);
    expect(found.get(A)).toEqual({
      id: canonicalActionId(A),
      title: 'Pay for tooling',
      enacted: { epoch: 580, date: '2026-01-01T00:00:00.000Z' },
      approvedLovelace: '5000000',
      reason: null,
      votes: [
        expect.objectContaining({
          body: 'drep',
          yesPercent: 70.1,
          thresholdPercent: 67,
        }),
      ],
      votesReason: null,
    });
  });

  it('answers without votes that take too long, with the reason', async () => {
    vi.useFakeTimers();
    tallies.mockReturnValue(new Promise(() => {}));
    const reading = approvals().approvals([A]);
    await vi.advanceTimersByTimeAsync(APPROVAL_WAIT_MS);
    expect((await reading).get(A)).toMatchObject({
      approvedLovelace: '5000000',
      reason: null,
      votes: null,
      votesReason: NOT_READ,
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the other action when one cannot be read', async () => {
    withdrawals.mockRejectedValueOnce(new Error('socket hang up'));
    tallies.mockResolvedValue(
      new Map<string, unknown>([
        [A, null],
        [B, tally()],
      ]),
    );
    const found = await approvals().approvals([A, B]);
    expect(found.get(A)).toMatchObject({
      approvedLovelace: null,
      reason: NOT_READ,
      votes: null,
      votesReason: NOT_READ,
    });
    expect(found.get(B)).toMatchObject({ reason: null, votesReason: null });
  });

  it('keeps what it has read when another action is too slow (R6)', async () => {
    vi.useFakeTimers();
    const never = new Promise<never>(() => {});
    withdrawals.mockImplementation((action: { tx_hash: string }) =>
      B.startsWith(action.tx_hash)
        ? never
        : Promise.resolve([{ amountLovelace: '2000000' }]),
    );
    tallies.mockImplementation((refs: string[]) =>
      refs.includes(B)
        ? never
        : Promise.resolve(new Map(refs.map((ref) => [ref, tally()]))),
    );
    const reading = approvals().approvals([A, B]);
    await vi.advanceTimersByTimeAsync(APPROVAL_WAIT_MS);
    const found = await reading;
    expect(found.get(A)).toMatchObject({
      approvedLovelace: '2000000',
      reason: null,
      votes: [{ body: 'drep' }],
      votesReason: null,
    });
    expect(found.get(B)).toMatchObject({
      approvedLovelace: null,
      reason: NOT_READ,
      votes: null,
      votesReason: NOT_READ,
    });
  });

  it('does not show votes counted without the committee', async () => {
    tallies.mockResolvedValue(
      new Map([[A, tally(['committee_membership_unavailable'])]]),
    );
    expect((await approvals().approvals([A])).get(A)).toMatchObject({
      votes: null,
      votesReason: NOT_READ,
    });
  });

  it('gives the enactment dates alone, or why there are none', async () => {
    const reader = approvals();
    expect((await reader.enactments([A, B])).value.get(B)).toEqual({
      epoch: 581,
      date: '2026-01-01',
    });
    byIds.mockRejectedValueOnce(new Error('socket hang up'));
    expect(await reader.enactments([A])).toEqual({
      value: null,
      reason: NOT_READ,
    });
  });

  it('asks no gateway of another network', async () => {
    const reader = approvals('preview');
    const found = (await reader.approvals([A])).get(A);
    expect(found).toMatchObject({ id: canonicalActionId(A), votes: null });
    expect(found.reason).toContain('Mainnet');
    expect(found.votesReason).toBe(found.reason);
    expect((await reader.enactments([A])).reason).toBe(found.reason);
    expect(byIds).not.toHaveBeenCalled();
    expect(tallies).not.toHaveBeenCalled();
  });
});
