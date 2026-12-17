import { z } from 'zod';
import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';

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
      const credential = DRep.from_bech32(item.voterId);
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
