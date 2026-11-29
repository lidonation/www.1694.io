import { validateCommitteeSnapshot } from '../common/committee-epoch.types';
import type { TallyContext } from '../common/governance-tally.types';

type CommitteeContext = Pick<
  TallyContext,
  'committeeMembers' | 'committeeThreshold' | 'committeeConfidence'
>;
export const unavailableCommittee = (): CommitteeContext => ({
  committeeMembers: null,
  committeeThreshold: null,
  committeeConfidence: null,
});

export function committeeReadNetwork(): 'preview' | 'mainnet' | undefined {
  const network = process.env.COMMITTEE_SNAPSHOT_NETWORK;
  if (network === 'preview') return network;
  if (
    network === 'mainnet' &&
    process.env.COMMITTEE_EPOCH_SEMANTICS === 'closing_epoch'
  )
    return network;
  return undefined;
}

export function committeeContext(
  value: unknown,
  network: string,
  epoch: number,
): CommitteeContext {
  try {
    const s = validateCommitteeSnapshot(value, network);
    if (s.epochNo !== epoch) return unavailableCommittee();
    return {
      committeeConfidence: s.confidence,
      committeeThreshold:
        s.thresholdNumerator === null
          ? null
          : s.thresholdNumerator / s.thresholdDenominator,
      committeeMembers: s.members.map((m) => ({
        voter: m.coldCredential,
        voterAliases: m.voterAliases,
        eligible:
          m.expirationEpoch >= epoch && m.hotCredential !== null && !m.resigned,
      })),
    };
  } catch {
    return unavailableCommittee();
  }
}

/** The primary key and prefix index bound both header and member reads to the selected epochs. */
export const COMMITTEE_EPOCHS_SQL = `SELECT jsonb_build_object(
  'network', s.network, 'epochNo', s.epoch_no, 'source', s.source, 'complete', s.complete,
  'expectedMemberCount', s.expected_member_count, 'confidence', s.confidence,
  'thresholdNumerator', s.threshold_numerator, 'thresholdDenominator', s.threshold_denominator,
  'members', COALESCE((SELECT jsonb_agg(jsonb_build_object(
    'coldCredential', m.cold_credential, 'hotCredential', m.hot_credential,
    'voterAliases', m.voter_aliases, 'expirationEpoch', m.expiration_epoch, 'resigned', m.resigned
  ) ORDER BY m.cold_credential) FROM committee_epoch_members m
    WHERE m.network=s.network AND m.epoch_no=s.epoch_no), '[]'::jsonb)
  ) AS snapshot FROM committee_epoch_states s WHERE s.network=$3 AND s.epoch_no=ANY($2::integer[])`;
