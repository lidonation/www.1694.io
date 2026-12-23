import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import type { ConfigService } from '@nestjs/config';
import { feeError } from '../../action-surveys/shared/fee-rules';

/** Hash of the platform wallet's payment key, which owns our surveys; null without a wallet. */
export function platformKeyHash(config: ConfigService): string | null {
  const encoded = config.get<string>('VOTING_CENTER_PLATFORM_PAYMENT_KEY');
  if (!encoded) return null;
  try {
    return C.PrivateKey.from_bech32(encoded.trim()).to_public().hash().to_hex();
  } catch {
    return feeError('sponsorship_unavailable', 409);
  }
}
