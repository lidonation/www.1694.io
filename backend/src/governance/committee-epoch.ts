import { Logger } from '@nestjs/common';
import { snapshotReadNetwork, type SnapshotNetwork } from './snapshot-network';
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

const logger = new Logger('CommitteeEpoch');
let missingSettingLogged = false;

/** The network committee reads are on for; settings that leave them off are logged once per process. */
export function committeeReadNetwork(): SnapshotNetwork | undefined {
  const network = snapshotReadNetwork(
    'COMMITTEE_SNAPSHOT_NETWORK',
    'COMMITTEE_EPOCH_SEMANTICS',
  );
  if (!network && !missingSettingLogged) {
    missingSettingLogged = true;
    logger.warn(
      'Committee reads from the gateway are off: set COMMITTEE_SNAPSHOT_NETWORK, and COMMITTEE_EPOCH_SEMANTICS=closing_epoch on Mainnet',
    );
  }
  return network;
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
