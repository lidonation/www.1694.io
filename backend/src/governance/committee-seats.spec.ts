import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { COMMITTEE_GATEWAY_SOURCE } from './committee-gateway';
import { hardcodedCommitteeSnapshot } from './committee-roster';
import { committeeAtEpoch } from './committee-seats';

const EPOCH = 676;
const chain = (network: string, committee: () => Promise<unknown>) =>
  ({
    readGatewayGovernance: vi.fn((route: string) =>
      route === 'tip'
        ? Promise.resolve({ data: { network } })
        : committee().then((data) => ({
            epoch: EPOCH + 1,
            freshness: 'current',
            data,
          })),
    ),
  }) as unknown as BlockfrostService;
const outage = () => Promise.reject(new Error('503'));

beforeEach(() => {
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  vi.stubEnv('COMMITTEE_EPOCH_SEMANTICS', 'closing_epoch');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('committee at one epoch with the settings on', () => {
  it('takes the gateway committee over the members kept in code', async () => {
    vi.stubEnv('CARDANO_NETWORK', 'mainnet');
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'mainnet');
    const served = chain('mainnet', () =>
      Promise.resolve({
        epoch: EPOCH,
        no_confidence: true,
        quorum: null,
        proposal_id: null,
        members: [],
      }),
    );
    expect(await committeeAtEpoch(served, EPOCH, [])).toMatchObject({
      source: COMMITTEE_GATEWAY_SOURCE,
      confidence: 'no_confidence',
      members: [],
    });
  });

  it('uses the members kept in code while the mainnet gateway is down', async () => {
    vi.stubEnv('CARDANO_NETWORK', 'mainnet');
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'mainnet');
    expect(
      await committeeAtEpoch(chain('mainnet', outage), EPOCH, [
        { vote_epoch: EPOCH - 1 },
      ]),
    ).toEqual(hardcodedCommitteeSnapshot('mainnet', EPOCH));
  });

  it('has no committee while the preview gateway is down', async () => {
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    expect(
      await committeeAtEpoch(chain('preview', outage), EPOCH, []),
    ).toBeNull();
  });
});
