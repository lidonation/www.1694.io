import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { HttpException } from '@nestjs/common';
import type { BlockfrostService } from '../../blockfrost/blockfrost.service';

type Chain = Pick<
  BlockfrostService,
  'getDRepInfo' | 'getScript' | 'getNativeScript'
>;
type PlutusLanguage = 'plutusV1' | 'plutusV2' | 'plutusV3';
export type DrepTeamChain = { credential: string; retired: boolean } & (
  | { kind: 'key'; signerKeyHashes: string[] }
  | { kind: 'native'; signerKeyHashes: string[]; script: string }
  | { kind: 'plutus'; language: PlutusLanguage }
);

const record = (input: unknown): Record<string, unknown> => {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('Expected chain record');
  return input as Record<string, unknown>;
};

function decodeNative(
  value: unknown,
  keys: Set<string>,
  depth = 0,
): C.NativeScript {
  if (depth > 64) throw new Error('Native script nesting too deep');
  const node = record(value);
  switch (node.type) {
    case 'sig': {
      if (
        typeof node.keyHash !== 'string' ||
        !/^[a-f0-9]{56}$/.test(node.keyHash)
      )
        throw new Error('Invalid script key');
      keys.add(node.keyHash);
      return C.NativeScript.new_script_pubkey(
        C.ScriptPubkey.new(C.Ed25519KeyHash.from_hex(node.keyHash)),
      );
    }
    case 'all':
    case 'any':
    case 'atLeast': {
      if (!Array.isArray(node.scripts)) throw new Error('Invalid script list');
      const scripts = C.NativeScripts.new();
      for (const child of node.scripts)
        scripts.add(decodeNative(child, keys, depth + 1));
      if (node.type === 'all')
        return C.NativeScript.new_script_all(C.ScriptAll.new(scripts));
      if (node.type === 'any')
        return C.NativeScript.new_script_any(C.ScriptAny.new(scripts));
      if (
        typeof node.required !== 'number' ||
        !Number.isInteger(node.required) ||
        node.required < 0 ||
        node.required > 0xffffffff
      )
        throw new Error('Invalid script threshold');
      return C.NativeScript.new_script_n_of_k(
        C.ScriptNOfK.new(node.required, scripts),
      );
    }
    case 'before':
    case 'after': {
      if (
        typeof node.slot !== 'number' ||
        !Number.isSafeInteger(node.slot) ||
        node.slot < 0
      )
        throw new Error('Invalid script slot');
      const slot = C.BigNum.from_str(String(node.slot));
      return node.type === 'before'
        ? C.NativeScript.new_timelock_expiry(
            C.TimelockExpiry.new_timelockexpiry(slot),
          )
        : C.NativeScript.new_timelock_start(
            C.TimelockStart.new_timelockstart(slot),
          );
    }
    default:
      throw new Error('Unknown native script');
  }
}

const unavailable = () => new HttpException('chain_unavailable', 503);

/** Resolve against the configured gateway; no caller-supplied scripts or key lists. */
export async function resolveDrepTeam(
  chain: Chain,
  id: string,
): Promise<DrepTeamChain> {
  let drep: C.DRep;
  try {
    drep = C.DRep.from_bech32(id);
  } catch {
    throw new HttpException('invalid_drep_credential', 400);
  }
  const key = drep.to_key_hash();
  const scriptHash = drep.to_script_hash();
  if (!key && !scriptHash)
    throw new HttpException('invalid_drep_credential', 400);
  const credential = drep.to_bech32(true);
  let registration: unknown;
  try {
    registration = await chain.getDRepInfo(credential);
  } catch (error) {
    if (error instanceof HttpException && error.getStatus() === 404)
      throw new HttpException('drep_not_registered', 404);
    throw unavailable();
  }
  try {
    const { retired } = record(registration);
    if (typeof retired !== 'boolean') throw unavailable();
    if (key)
      return {
        credential,
        retired,
        kind: 'key',
        signerKeyHashes: [key.to_hex()],
      };
    return {
      ...(await resolveTeamScript(chain, scriptHash.to_hex())),
      credential,
      retired,
    };
  } catch {
    throw unavailable();
  }
}

/** Hash-check the gateway native script before deriving any signing authority. */
export async function resolveTeamScript(
  chain: Pick<Chain, 'getScript' | 'getNativeScript'>,
  hash: string,
): Promise<
  | { kind: 'native'; script: string; signerKeyHashes: string[] }
  | { kind: 'plutus'; language: PlutusLanguage }
> {
  try {
    const { type } = record(await chain.getScript(hash));
    if (type === 'plutusV1' || type === 'plutusV2' || type === 'plutusV3')
      return { kind: 'plutus' as const, language: type };
    if (type !== 'timelock') throw unavailable();
    const keys = new Set<string>();
    const script = decodeNative(
      record(await chain.getNativeScript(hash)).json,
      keys,
    );
    if (script.hash().to_hex() !== hash) throw unavailable();
    return {
      kind: 'native' as const,
      script: script.to_hex(),
      signerKeyHashes: [...keys].sort(),
    };
  } catch {
    throw unavailable();
  }
}
