import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { gatewayDrepProfile } from '../drep/gateway-drep-profile';
import { snapshotDrepAlias } from './delegator-stake.sql';

@Injectable()
export class GatewayDReps {
  constructor(private readonly chain: BlockfrostService) {}

  /** The CIP-129 ID of a DRep this network has seen, or null when it has not. */
  async canonicalId(drepId: string): Promise<string | null> {
    const profile = await gatewayDrepProfile(this.chain, drepId);
    if (profile.status === 'not-found') return null;
    if (profile.status !== 'found')
      throw new ServiceUnavailableException(
        'DRep lookup is temporarily unavailable',
      );
    return snapshotDrepAlias(profile.detail.drep_id);
  }
}
