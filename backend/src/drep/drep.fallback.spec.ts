import { describe, it, expect, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { bech32 } from 'bech32';
import { DrepService } from './drep.service';

const hex = `22${'ab'.repeat(28)}`;
const id = bech32.encode('drep', bech32.toWords(Buffer.from(hex, 'hex')));

function setup(read: ReturnType<typeof vi.fn>) {
  const chain = {
    readGatewayDrepProfile: read,
    getDRepInfo: vi.fn(),
    getDRepMetadata: vi.fn(),
    getDRepDelegators: vi.fn(),
  };
  const service = Object.assign(Object.create(DrepService.prototype), {
    drepRepository: {
      getSingleDrepViaVoterID: vi
        .fn()
        .mockRejectedValue(new NotFoundException()),
    },
    blockfrostService: chain,
  }) as DrepService;
  return { service, chain };
}

describe('unindexed DRep detail', () => {
  it('reports gateway voting power, never as live stake or summed delegators', async () => {
    const { service, chain } = setup(
      vi.fn((_id: string, resource: string) =>
        resource === 'detail'
          ? Promise.resolve({
              drep_id: id,
              hex,
              amount: '5000000',
              active: true,
              retired: false,
              has_script: false,
            })
          : Promise.reject(
              Object.assign(new Error('HTTP 404'), {
                response: { status: 404 },
              }),
            ),
      ),
    );
    await expect(service.getSingleDrepViaVoterID(id)).resolves.toMatchObject({
      view: id,
      voting_power: '5.000000',
      live_stake: null,
      delegation_vote_count: null,
    });
    expect(chain.getDRepInfo).not.toHaveBeenCalled();
    expect(chain.getDRepDelegators).not.toHaveBeenCalled();
  });

  it('answers 503 instead of a Blockfrost lookup when the gateway fails', async () => {
    const { service, chain } = setup(
      vi.fn().mockRejectedValue({ response: { status: 502 } }),
    );
    await expect(service.getSingleDrepViaVoterID(id)).rejects.toMatchObject({
      status: 503,
    });
    expect(chain.getDRepInfo).not.toHaveBeenCalled();
  });
});
