import type { CardanoApiWallet } from '@/models/wallet';
import {
  addressBech32ToHex,
  rewardAddressFromStakePublicKey,
} from '@/lib/cardano/address';
import { parseSignerJSON } from '@/auth/cardanoSigner';
import { walletMessageSigner } from '@/auth/walletMessageSigner';
import type {
  SignedProof,
  SigningChallenge,
  WalletSignatureOutcome,
} from './signing.types';

const errorCode = (error: unknown) =>
  error && typeof error === 'object' && 'code' in error
    ? (error as { code: unknown }).code
    : undefined;

/** Sign data through the session's wallet; never signTx or submitTx. */
export async function signChallenge(
  wallet: Pick<CardanoApiWallet, 'signData' | 'cip95'> | undefined,
  challenge: SigningChallenge,
): Promise<WalletSignatureOutcome> {
  const sign = walletMessageSigner(wallet);
  if (!sign) return { kind: 'cannot_sign' };
  try {
    const signed = await sign(
      addressBech32ToHex(challenge.stakeAddress),
      challenge.dataHex,
    );
    return {
      kind: 'signed',
      proof: {
        challengeId: challenge.challengeId,
        signature: signed.signature,
        signatureKey: signed.key,
        method: 'signed_message',
      },
    };
  } catch (error) {
    // CIP-30 DataSignError UserDeclined (3) or APIError Refused (-3).
    const code = errorCode(error);
    return code === 3 || code === -3
      ? { kind: 'declined' }
      : { kind: 'cannot_sign' };
  }
}

/** The JSON file `cardano-signer sign --json` writes, as the same proof object. */
export function offlineProof(
  json: string,
  challenge: Pick<SigningChallenge, 'challengeId'>,
): SignedProof {
  const { signature, key } = parseSignerJSON(json);
  return {
    challengeId: challenge.challengeId,
    signature,
    signatureKey: key,
    method: 'signed_message_offline',
  };
}

/** The stake address whose key made a signature, read from its COSE_Key. */
export function signerStakeAddress(
  coseKeyHex: string,
  networkId: number,
): string | null {
  // COSE_Key label -2 (x) as CBOR 0x21, then a 32-byte string 0x58 0x20.
  const match = /^(?:[0-9a-f]{2})*?215820([0-9a-f]{64})/i.exec(coseKeyHex);
  if (!match) return null;
  try {
    return rewardAddressFromStakePublicKey(networkId, match[1]).bech32;
  } catch {
    return null;
  }
}

export function challengeFile(
  challenge: Pick<SigningChallenge, 'dataHex'>,
): Blob {
  const bytes = new Uint8Array(
    (challenge.dataHex.match(/../g) ?? []).map((pair) => parseInt(pair, 16)),
  );
  return new Blob([bytes], { type: 'text/plain' });
}

export function offlineCommand(
  challenge: Pick<SigningChallenge, 'networkId' | 'stakeAddress' | 'dataHex'>,
  keyFile: 'stake.skey' | 'drep.skey' | 'payment.skey' = 'stake.skey',
): string {
  // CIP-30 mode is the CIP-8 structure wallets return; sign-in verifies the same shape.
  const network = challenge.networkId === 1 ? '' : ' --testnet';
  // The reader pastes this into a shell: keep only bech32 characters from the server's address.
  const address = challenge.stakeAddress.replace(/[^0-9a-z_]/g, '');
  if (!/^(?:[0-9a-f]{2})+$/i.test(challenge.dataHex))
    throw new Error('invalid_challenge');
  return `cardano-signer sign --cip30 --json --data-hex ${challenge.dataHex} --secret-key ${keyFile} --address ${address}${network}`;
}
