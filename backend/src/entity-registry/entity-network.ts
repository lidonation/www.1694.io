import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';

export type EntityNetwork = 'mainnet' | 'preview' | 'preprod';

/** The deployment's chain network for entity data; refuses to guess when unset. */
export function entityNetwork(config: ConfigService): EntityNetwork {
  const network = config.get<string>('CARDANO_NETWORK');
  if (network === 'mainnet' || network === 'preview' || network === 'preprod')
    return network;
  throw new ServiceUnavailableException(
    'The entity chain network cannot be established.',
  );
}
