import type { CardanoSignerChallenge } from '../../types/auth';

const hex = /^(?:[0-9a-fA-F]{2})+$/;
export function parseSignerJSON(json: string): {
  signature: string;
  key: string;
} {
  if (json.length > 65536) throw new Error('invalid_json');
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error('invalid_json');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('invalid_json');
  const { COSE_Sign1_hex: signature, COSE_Key_hex: key } = value as Record<
    string,
    unknown
  >;
  if (
    typeof signature !== 'string' ||
    typeof key !== 'string' ||
    signature.length > 32768 ||
    key.length > 32768 ||
    !hex.test(signature) ||
    !hex.test(key)
  )
    throw new Error('invalid_json');
  return { signature, key };
}

export function parseRawSignerJSON(json: string): {
  signature: string;
  publicKey: string;
} {
  const proof: unknown = JSON.parse(json);
  if (!proof || typeof proof !== 'object' || Array.isArray(proof))
    throw new Error('invalid_json');
  const { signature, publicKey } = proof as Record<string, unknown>;
  if (
    typeof signature !== 'string' ||
    !/^[0-9a-f]{128}$/i.test(signature) ||
    typeof publicKey !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(publicKey)
  )
    throw new Error('invalid_json');
  return { signature, publicKey };
}

export function signerCommand(challenge: CardanoSignerChallenge): string {
  if (
    !hex.test(challenge.dataHex) ||
    !/^stake(?:_test)?1[0-9a-z]+$/.test(challenge.stakeAddress)
  )
    throw new Error('invalid_address');
  const network = challenge.networkId === 1 ? '' : ' --testnet';
  return `cardano-signer sign --json --cip30 --data-hex "${challenge.dataHex}" --address ${challenge.stakeAddress}${network} --secret-key stake.skey`;
}

export function signerErrorCode(error: unknown): string {
  const code = (error as { response?: { data?: { code?: unknown } } })?.response
    ?.data?.code;
  return typeof code === 'string' ? code : 'service_unavailable';
}
