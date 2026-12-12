/**
 * Wallet governance actions as plain data. The context builds these and the
 * transaction handler applies them to a Mesh `MeshTxBuilder`, replacing the
 * CSL `Certificate` / `CertificatesBuilder` / `VotingBuilder` objects.
 */
import type {
  Anchor,
  DRep,
  RefTxIn,
  VoteKind,
  VotingProcedure,
} from '@meshsdk/common';
import type { MeshTxBuilder } from '@meshsdk/transaction';
import { AutomatedVotingOptionDelegationId } from '@/models/enums';
import {
  addressHexToBech32,
  drepKeyHashToBech32,
  isRewardAddressHex,
  toKeyHashHex,
} from './address';

export type GovernanceCertificate =
  | { kind: 'stakeRegistration'; rewardAddress: string }
  | { kind: 'voteDelegation'; rewardAddress: string; drep: DRep }
  | { kind: 'drepDeregistration'; drepId: string; deposit: string }
  | {
      kind: 'drepRegistration';
      drepId: string;
      deposit: string;
      anchor?: Anchor;
    }
  | { kind: 'drepUpdate'; drepId: string; anchor?: Anchor };

export type GovernanceVote = {
  kind: 'drepVote';
  drepId: string;
  govActionId: RefTxIn;
  votingProcedure: VotingProcedure;
};

export type GovernanceTxPart = GovernanceCertificate | GovernanceVote;

/** One part or an ordered list of parts, as passed to `signAndSubmitTransaction`. */
export type GovernanceTxParts = GovernanceTxPart | GovernanceTxPart[];

export const toGovernanceTxPartList = (
  parts?: GovernanceTxParts | null,
): GovernanceTxPart[] => {
  if (!parts) return [];
  return Array.isArray(parts) ? parts : [parts];
};

/**
 * Bech32 reward address for the wallet's stake key (`e0…`/`e1…` hex). Only
 * reward addresses are accepted, as CSL's stake-credential path required.
 */
export const stakeKeyHexToRewardAddress = (stakeKeyHex: string): string => {
  if (!stakeKeyHex) throw new Error('No stake key selected');
  if (!isRewardAddressHex(stakeKeyHex)) {
    throw new Error('Stake key is not a reward address');
  }
  return addressHexToBech32(stakeKeyHex);
};

export const stakeRegistrationCertificate = (
  stakeKeyHex: string,
): GovernanceCertificate => ({
  kind: 'stakeRegistration',
  rewardAddress: stakeKeyHexToRewardAddress(stakeKeyHex),
});

/**
 * Target of a vote delegation: the automated options, a `drep1…` id
 * (CIP-105 or CIP-129), a `drep_script1…` id, or a raw DRep key hash.
 */
export const toDRepTarget = (target: string): DRep => {
  if (target === AutomatedVotingOptionDelegationId.abstain) {
    return { alwaysAbstain: null };
  }
  if (target === AutomatedVotingOptionDelegationId.no_confidence) {
    return { alwaysNoConfidence: null };
  }
  if (target.includes('drep1') || target.includes('drep_script1')) {
    return { dRepId: target };
  }
  return { dRepId: drepKeyHashToBech32(toKeyHashHex(target)) };
};

export const voteDelegationCertificate = (
  stakeKeyHex: string,
  target: string,
): GovernanceCertificate => ({
  kind: 'voteDelegation',
  rewardAddress: stakeKeyHexToRewardAddress(stakeKeyHex),
  drep: toDRepTarget(target),
});

export const drepDeregistrationCertificate = (
  drepKeyHashHex: string,
  deposit: string,
): GovernanceCertificate => {
  if (!/^\d+$/.test(deposit ?? '')) {
    throw new Error('DRep deposit must be a whole number of lovelace');
  }
  return {
    kind: 'drepDeregistration',
    drepId: drepKeyHashToBech32(toKeyHashHex(drepKeyHashHex)),
    deposit,
  };
};

export const drepRegistrationCertificate = (
  drepKeyHashHex: string,
  deposit: string,
  anchor?: Anchor,
): Extract<GovernanceCertificate, { kind: 'drepRegistration' }> => {
  if (!/^\d+$/.test(deposit)) {
    throw new Error('DRep deposit must be a whole number of lovelace');
  }
  return {
    kind: 'drepRegistration',
    drepId: drepKeyHashToBech32(toKeyHashHex(drepKeyHashHex)),
    deposit,
    ...(anchor && { anchor }),
  };
};

export const drepUpdateCertificate = (
  drepKeyHashHex: string,
  anchor?: Anchor,
): GovernanceCertificate => ({
  kind: 'drepUpdate',
  drepId: drepKeyHashToBech32(toKeyHashHex(drepKeyHashHex)),
  ...(anchor && { anchor }),
});

/** `yes` → Yes, `no` → No, anything else → Abstain (as before). */
export const toVoteKind = (choice: string): VoteKind => {
  const normalised = choice.toLowerCase();
  if (normalised === 'yes') return 'Yes';
  if (normalised === 'no') return 'No';
  return 'Abstain';
};

// Conway gov_action_index is an unsigned 16-bit integer.
const MAX_GOV_ACTION_INDEX = 0xffff;

export const drepVote = ({
  drepKeyHashHex,
  govActionTxHash,
  govActionIndex,
  choice,
  anchor,
}: {
  drepKeyHashHex: string;
  govActionTxHash: string;
  govActionIndex: number;
  choice: string;
  anchor?: Anchor;
}): GovernanceVote => {
  if (!/^[0-9a-fA-F]{64}$/.test(govActionTxHash ?? '')) {
    throw new Error('Governance action transaction hash must be 32 bytes');
  }
  if (
    !Number.isInteger(govActionIndex) ||
    govActionIndex < 0 ||
    govActionIndex > MAX_GOV_ACTION_INDEX
  ) {
    throw new Error(
      'Governance action index must be an unsigned 16-bit integer',
    );
  }
  return {
    kind: 'drepVote',
    drepId: drepKeyHashToBech32(toKeyHashHex(drepKeyHashHex)),
    govActionId: {
      txHash: govActionTxHash.toLowerCase(),
      txIndex: govActionIndex,
    },
    votingProcedure: {
      voteKind: toVoteKind(choice),
      ...(anchor && { anchor }),
    },
  };
};

/** Adds the parts to a Mesh builder, in order. */
export const applyGovernanceTxParts = (
  builder: MeshTxBuilder,
  parts: GovernanceTxPart[],
): MeshTxBuilder => {
  for (const part of parts) {
    switch (part.kind) {
      case 'stakeRegistration':
        builder.registerStakeCertificate(part.rewardAddress);
        break;
      case 'voteDelegation':
        builder.voteDelegationCertificate(part.drep, part.rewardAddress);
        break;
      case 'drepDeregistration':
        builder.drepDeregistrationCertificate(part.drepId, part.deposit);
        break;
      case 'drepRegistration':
        builder.drepRegistrationCertificate(
          part.drepId,
          part.anchor,
          part.deposit,
        );
        break;
      case 'drepUpdate':
        builder.drepUpdateCertificate(part.drepId, part.anchor);
        break;
      case 'drepVote':
        builder.vote(
          { type: 'DRep', drepId: part.drepId },
          part.govActionId,
          part.votingProcedure,
        );
        break;
      default: {
        const unknown: never = part;
        throw new Error(`Unsupported transaction part: ${String(unknown)}`);
      }
    }
  }
  return builder;
};
