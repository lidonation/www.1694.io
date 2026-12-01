import { z } from 'zod';
import {
  IMPACT_ACTION_TYPES,
  type ImpactAggregates,
  type ImpactAggregateReason,
  type ImpactTreasuryPart,
} from 'src/common/voter-impact.types';
import { drepIdAliasKey, isVotingOption } from 'src/governance/drep-stake.util';
import { certificateSchema } from './chain-history-source';
import { eventKey } from './voter-impact';

const uint = z.string().regex(/^\d+$/);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const epoch = z.number().int().nonnegative();
export const impactSnapshotSchema = z.object({
  network: z.enum(['preview', 'mainnet']),
  block_hash: hash,
  slot: uint,
  epoch,
  certificates: z.array(certificateSchema).max(10_000),
  actions: z
    .array(
      z.object({
        tx_hash: hash,
        index: epoch,
        type: z.enum(IMPACT_ACTION_TYPES),
        ratified: epoch.nullable(),
        enacted: epoch.nullable(),
        expired: epoch.nullable(),
        dropped: epoch.nullable(),
        expiration: epoch.nullable(),
        lovelace: uint.nullable(),
      }),
    )
    .max(10_000),
  votes: z
    .array(
      z.object({
        action: z.string().regex(/^[a-f0-9]{64}#\d+$/),
        drep_id: z.string().min(1),
        chain_id: z.string().regex(/^[a-f0-9]{56}$/),
        tx_hash: hash,
        index: epoch,
        tx_index: epoch,
        slot: uint,
        epoch,
        timestamp: z.coerce.date().transform((d) => d.toISOString()),
        vote: z.enum(['yes', 'no', 'abstain']),
      }),
    )
    .max(100_000),
});
export type ImpactSnapshot = z.output<typeof impactSnapshotSchema>;
export const unavailableAggregates = (
  reason: ImpactAggregateReason,
): ImpactAggregates => ({
  byType: null,
  treasury: null,
  reason,
  byTypeReason: reason,
  treasuryReason: reason,
});
const part = (): ImpactTreasuryPart => ({ lovelace: '0', count: 0 });

/** A boundary is the start of its epoch, not the end of that epoch. */
export function aggregateImpact(
  s: ImpactSnapshot,
  filter?: string,
): ImpactAggregates {
  const byType = IMPACT_ACTION_TYPES.map((type) => ({
    type,
    yes: 0,
    no: 0,
    abstain: 0,
    noVote: 0,
    total: 0,
  }));
  const treasury = {
    yes: part(),
    no: part(),
    abstainedOrNoVote: part(),
    total: part(),
  };
  let byTypeReason: ImpactAggregateReason | null = null;
  let treasuryReason: ImpactAggregateReason | null = null;
  const choices = new Map<string, ImpactSnapshot['votes'][number][]>();
  for (const vote of s.votes) {
    const key = `${vote.action}:${eventKey(vote)}`;
    const list = choices.get(key) ?? [];
    list.push(vote);
    choices.set(key, list);
  }
  for (const list of choices.values())
    list.sort((a, b) => {
      if (BigInt(a.slot) !== BigInt(b.slot))
        return BigInt(a.slot) < BigInt(b.slot) ? -1 : 1;
      return a.tx_index - b.tx_index || a.index - b.index;
    });
  for (const action of s.actions) {
    const boundary = action.ratified ?? action.expired ?? action.dropped;
    // An enacted action must have ratification; past expiry cannot silently look open.
    if (
      (action.enacted !== null &&
        (action.ratified === null ||
          action.enacted > s.epoch ||
          action.enacted < action.ratified)) ||
      (boundary === null &&
        (action.expiration === null || action.expiration < s.epoch)) ||
      (boundary !== null && boundary > s.epoch)
    ) {
      byTypeReason = 'action_boundaries_unavailable';
      if (action.type === 'treasury_withdrawals' && action.enacted !== null)
        treasuryReason = 'action_boundaries_unavailable';
      continue;
    }
    const certificate = s.certificates.findLast(
      (c) => boundary === null || c.epoch < boundary,
    );
    if (
      !certificate ||
      certificate.event_type === 'deregistration' ||
      !certificate.drep_id ||
      isVotingOption(certificate.drep_id)
    )
      continue;
    const key = eventKey({
      drep_id: certificate.drep_id,
      chain_id: certificate.chain_id,
    });
    if (
      filter &&
      filter !== certificate.drep_id &&
      drepIdAliasKey(filter) !== key
    )
      continue;
    const votes = choices.get(`${action.tx_hash}#${action.index}:${key}`) ?? [];
    const vote =
      votes.findLast((v) => boundary === null || v.epoch < boundary)?.vote ??
      'noVote';
    const row = byType.find((r) => r.type === action.type);
    row[vote]++;
    row.total++;
    if (action.type !== 'treasury_withdrawals' || action.enacted === null)
      continue;
    if (action.lovelace === null) {
      treasuryReason ??= 'treasury_amounts_unavailable';
      continue;
    }
    const bucket =
      vote === 'yes' || vote === 'no'
        ? treasury[vote]
        : treasury.abstainedOrNoVote;
    for (const p of [bucket, treasury.total]) {
      p.lovelace = (BigInt(p.lovelace) + BigInt(action.lovelace)).toString();
      p.count++;
    }
  }
  return {
    byType: byTypeReason ? null : byType,
    treasury: treasuryReason ? null : treasury,
    byTypeReason,
    treasuryReason,
    reason: byTypeReason ?? treasuryReason,
  };
}
