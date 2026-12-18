import { z } from 'zod';
import { bech32 } from 'bech32';
import { DRep, ScriptHash } from '@emurgo/cardano-serialization-lib-nodejs';

// Adder 0.47 (gouroboros Voter.String) writes script DReps with CIP-129
// header 0x33 instead of 0x23; the low nibble still marks a script hash.
const ADDER_SCRIPT_DREP_HEADER = 0x33;

/** The DRep an Adder vote names, read from its CIP-129 voter ID. */
export function adderDrep(voterId: string): DRep {
  try {
    return DRep.from_bech32(voterId);
  } catch (error) {
    const decoded = bech32.decode(voterId, 128);
    const bytes = Buffer.from(bech32.fromWords(decoded.words));
    if (
      decoded.prefix !== 'drep' ||
      bytes.length !== 29 ||
      bytes[0] !== ADDER_SCRIPT_DREP_HEADER
    )
      throw error;
    return DRep.new_script_hash(ScriptHash.from_bytes(bytes.subarray(1)));
  }
}

const hash = (length: number) =>
  z.string().regex(new RegExp(`^[a-f0-9]{${length}}$`));
const vote = z.object({
  voterType: z.string(),
  voterHash: hash(56),
  voterId: z.string().min(1).max(128),
  govActionTxId: hash(64),
  govActionIndex: z.number().int().nonnegative().safe(),
  vote: z.enum(['Yes', 'No', 'Abstain']),
});
const envelope = z.object({
  timestamp: z.iso.datetime({ offset: true }),
  type: z.literal('input.governance'),
  context: z.object({
    transactionHash: hash(64),
    slotNumber: z.number().int().nonnegative().safe(),
    networkMagic: z.number().int().nonnegative().safe(),
  }),
  payload: z.object({
    blockHash: hash(64),
    votingProcedures: z.array(z.unknown()).default([]),
  }),
});

export function parseAdderGovernance(input: unknown, expectedNetwork: number) {
  const kind = z.object({ type: z.string() }).parse(input);
  if (kind.type !== 'input.governance') return [];
  const event = envelope.parse(input);
  if (event.context.networkMagic !== expectedNetwork)
    throw new Error('Adder event is from an unexpected network');
  return event.payload.votingProcedures
    .filter(
      (entry) =>
        z.object({ voterType: z.string() }).parse(entry).voterType === 'DRep',
    )
    .map((entry) => {
      const item = vote.parse(entry);
      const credential = adderDrep(item.voterId);
      const credentialHash =
        credential.to_key_hash() ?? credential.to_script_hash();
      if (!credentialHash || credentialHash.to_hex() !== item.voterHash)
        throw new Error('DRep ID and credential hash disagree');
      return {
        txId: event.context.transactionHash,
        blockHash: event.payload.blockHash,
        slot: event.context.slotNumber,
        networkMagic: event.context.networkMagic,
        drepHash: item.voterHash,
        drepId: credential.to_bech32(true),
        actionId: `${item.govActionTxId}#${item.govActionIndex}`,
        vote: item.vote,
        at: new Date(event.timestamp),
      };
    });
}
