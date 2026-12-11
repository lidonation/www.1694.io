import {
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Address,
  RewardAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';
import deploymentReviewers from './entity-reviewers.json';
import type {
  Reviewer,
  ReviewNetwork,
} from '../entity-review/entity-review.contract';

export type EntityReviewerLists = Record<ReviewNetwork, string[]>;

function canonicalStake(value: string, network: ReviewNetwork): string | null {
  try {
    const address = Address.from_bech32(value);
    if (!RewardAddress.from_address(address)?.payment_cred().to_keyhash())
      return null;
    if (address.network_id() !== (network === 'mainnet' ? 1 : 0)) return null;
    return address.to_bech32();
  } catch {
    return null;
  }
}

@Injectable()
export class EntityReviewerPolicy {
  constructor(
    private readonly config: ConfigService,
    @Optional()
    @Inject('ENTITY_REVIEWER_LISTS')
    private readonly lists: EntityReviewerLists = deploymentReviewers,
  ) {}

  authorize(stakeKey: unknown): Reviewer {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (
      !['mainnet', 'preview', 'preprod'].includes(network ?? '') ||
      typeof stakeKey !== 'string'
    )
      throw new NotFoundException();
    const knownNetwork = network as ReviewNetwork;
    const address = canonicalStake(stakeKey, knownNetwork);
    const list = this.lists[knownNetwork];
    const canonical = Array.isArray(list)
      ? list.map((v) => canonicalStake(v, knownNetwork))
      : [];
    if (!address || canonical.includes(null) || !canonical.includes(address))
      throw new NotFoundException();
    return { stakeKey: address, network: knownNetwork };
  }
}
