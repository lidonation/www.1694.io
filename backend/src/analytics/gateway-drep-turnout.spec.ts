import { describe, expect, it, vi } from 'vitest';
import type { GatewayAction } from '../governance/gateway-actions';
import { readGatewayDRepTurnout } from './gateway-drep-turnout';

function action(id: string, closed: number | null): GatewayAction {
  return {
    id,
    ratified_epoch: null,
    expired_epoch: closed,
    enacted_epoch: null,
    dropped_epoch: null,
  } as GatewayAction;
}

function source(actions: GatewayAction[]) {
  return {
    listActions: vi.fn().mockResolvedValue({
      actions,
      epoch: 520,
      updatedAt: '2026-12-13T00:00:00.000Z',
    }),
  };
}

function tally(
  power_epoch: number,
  yes: string,
  not_voted: string,
  inactive?: string,
) {
  return {
    open: false,
    power_epoch,
    drep: {
      lovelace: {
        yes,
        no: '0',
        abstain: '1',
        not_voted,
        always_no_confidence: '10000',
        inactive,
      },
    },
  };
}

const period = { from: 515, to: 518 };

describe('DRep turnout from gateway tallies', () => {
  it('uses only credentialed closing stake and includes the pre-period actions in the rolling average', async () => {
    const inputs = source([
      action('open', null),
      action('old', 509),
      action('b', 515),
      action('a', 510),
      action('late', 519),
    ]);
    const reader = {
      tally: vi
        .fn()
        .mockResolvedValueOnce(tally(510, '0', '3', '4'))
        .mockResolvedValueOnce(tally(515, '2', '1', '2')),
    };
    const result = await readGatewayDRepTurnout(inputs, reader, period);
    expect(reader.tally.mock.calls.map(([a]: [GatewayAction]) => a.id)).toEqual(
      ['a', 'b'],
    );
    expect(result).toMatchObject({
      status: 'complete',
      onRecordFromEpoch: 509,
      latestEpoch: 520,
      points: [
        {
          actionId: 'b',
          closedEpoch: 515,
          percentage: 75,
          denominator: 'epoch_snapshot',
        },
      ],
    });
    expect(result.registered.points[0]?.percentage).toBe(50);
    expect(result.registered.rollingAverage[0]?.percentage).toBe(31.25);
    expect(result.rollingAverage.slice(0, 2)).toMatchObject([
      { epoch: 515, percentage: 50, actionCount: 2, windowEpochs: 6 },
      { epoch: 516, percentage: 75, actionCount: 1 },
    ]);
  });

  it('does not replace mismatched or failed tallies with zero or average away gaps', async () => {
    const reader = {
      tally: vi
        .fn()
        .mockResolvedValueOnce(tally(514, '0', '1'))
        .mockRejectedValueOnce(new Error('unavailable'))
        .mockResolvedValueOnce(tally(517, '2', '1')),
    };
    const result = await readGatewayDRepTurnout(
      source([action('a', 515), action('b', 516), action('c', 517)]),
      reader,
      period,
    );
    expect(result.status).toBe('partial');
    expect(result.registered.status).toBe('unavailable');
    expect(result.points.map((point) => point.percentage)).toEqual([
      null,
      null,
      75,
    ]);
    expect(result.rollingAverage.map((point) => point.percentage)).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  it('reports an outage when no closed action in the period has a usable tally', async () => {
    const reader = { tally: vi.fn().mockRejectedValue(new Error('timeout')) };
    await expect(
      readGatewayDRepTurnout(source([action('a', 515)]), reader, period),
    ).resolves.toMatchObject({
      status: 'unavailable',
      reason: 'proposal_tally_gap',
      points: [{ actionId: 'a', percentage: null, denominator: 'unavailable' }],
    });
  });

  it('reports an outage when only lookback actions exist and every tally fails', async () => {
    const reader = { tally: vi.fn().mockRejectedValue(new Error('timeout')) };
    const result = await readGatewayDRepTurnout(
      source([action('lookback', 514)]),
      reader,
      period,
    );
    expect(result).toMatchObject({
      status: 'unavailable',
      reason: 'proposal_tally_gap',
      points: [],
    });
    expect(result.rollingAverage).toHaveLength(4);
    expect(
      result.rollingAverage.every((point) => point.percentage === null),
    ).toBe(true);
  });

  it('distinguishes no actions from an unavailable proposal list', async () => {
    const reader = { tally: vi.fn() };
    const actions = source([]);
    await expect(
      readGatewayDRepTurnout(actions, reader, period),
    ).resolves.toMatchObject({ status: 'complete', points: [] });
    actions.listActions.mockRejectedValueOnce(new Error('down'));
    await expect(
      readGatewayDRepTurnout(actions, reader, period),
    ).resolves.toMatchObject({ status: 'unavailable', points: [] });
    expect(reader.tally).not.toHaveBeenCalled();
  });
});
