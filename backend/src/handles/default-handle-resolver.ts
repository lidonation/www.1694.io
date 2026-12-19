import {
  Address,
  AddressKind,
  BaseAddress,
  Credential,
  RewardAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { canonicalDrepId } from './drep-handle-mappings';
import { HandleClient } from './handle-client';
import {
  HANDLE_ADDRESS,
  HandleResult,
  handleNetworkId,
  handleRuntime,
} from './handle-contract';

export type VerifiedDefaultHandle = {
  handle: string;
  kind: 'handle' | 'nft_subhandle';
  checkedAt: string;
};

/** The cache key: a holder's canonical address, or a canonical DRep ID. */
export function handleKey(input: string, networkId: number) {
  return (
    holderAddress(input, networkId) ??
    (canonicalDrepId(input) === input ? input : undefined)
  );
}

export function holderAddress(
  input: string,
  networkId: number,
): string | undefined {
  if (!HANDLE_ADDRESS.test(input)) return;

  let address: Address | undefined;
  let base: BaseAddress | undefined;
  let stake: Credential | undefined;
  let reward: RewardAddress | undefined;
  let holder: Address | undefined;
  try {
    address = Address.from_bech32(input);
    if (address.network_id() !== networkId || address.to_bech32() !== input) {
      return;
    }

    switch (address.kind()) {
      case AddressKind.Reward:
      case AddressKind.Enterprise:
        return input;
      case AddressKind.Base: {
        base = BaseAddress.from_address(address);
        if (!base) return;
        stake = base.stake_cred();
        reward = RewardAddress.new(networkId, stake);
        holder = reward.to_address();
        return holder.to_bech32();
      }
      default:
        return;
    }
  } catch {
    return;
  } finally {
    holder?.free();
    reward?.free();
    stake?.free();
    base?.free();
    address?.free();
  }
}

@Injectable()
export class DefaultHandleResolver {
  private readonly runtime: ReturnType<typeof handleRuntime>;

  constructor(
    config: ConfigService,
    private readonly client: HandleClient,
  ) {
    this.runtime = handleRuntime(config);
  }

  async resolve(address: string): Promise<HandleResult<VerifiedDefaultHandle>> {
    const { enabled, network } = this.runtime;
    if (!enabled || !network)
      return { kind: 'unavailable', reason: 'disabled' };

    const holder = holderAddress(address, handleNetworkId(network));
    if (!holder) return { kind: 'unavailable', reason: 'invalid_identifier' };

    const listing = await this.client.getHolder(holder);
    if (listing.kind !== 'found') return listing;
    const name = listing.value.default_handle;
    if (!name) return { kind: 'not_found' };

    const record = await this.client.getHandle(name);
    if (record.kind !== 'found') return record;
    const { holder: currentHolder, handle_type: kind } = record.value;
    if (currentHolder !== holder || kind === 'virtual_subhandle') {
      return { kind: 'not_found' };
    }
    return {
      kind: 'found',
      value: {
        handle: record.value.name,
        kind,
        checkedAt: new Date().toISOString(),
      },
    };
  }
}
