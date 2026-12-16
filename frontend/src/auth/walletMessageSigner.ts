import type { CardanoApiWallet } from '@/models/wallet';

type MessageWallet = Partial<Pick<CardanoApiWallet, 'signData' | 'cip95'>>;

/** Select before prompting. A rejection must never trigger a second signature. */
export function walletMessageSigner(
  wallet: MessageWallet | undefined,
  policy: 'prefer-cip95' | 'require-cip95' | 'legacy-cip30' = 'prefer-cip95',
) {
  const governance = wallet?.cip95;
  if (policy !== 'legacy-cip30' && typeof governance?.signData === 'function')
    return governance.signData.bind(governance);
  if (policy !== 'require-cip95' && typeof wallet?.signData === 'function')
    return wallet.signData.bind(wallet);
  return undefined;
}
