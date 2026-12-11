import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type { DRepParticipation } from 'src/common/profile-api.types';
import {
  gatewayDrepVotesQuery,
  parseGatewayDrepVotes,
} from './gateway-drep-votes';

export function unavailableParticipation(
  reason: DRepParticipation['reason'],
  registrationEpoch: number | null = null,
): DRepParticipation {
  return {
    participation: null,
    total_actions: null,
    non_participation: null,
    rate: null,
    reason,
    window: {
      kind: 'since_registration',
      registration_epoch: registrationEpoch,
    },
  };
}

/**
 * Participation in the closed actions a DRep was registered for, from the
 * gateway's voting record totals. Registration and retirement certificates
 * define the window, so one request answers it.
 */
export async function readProfileParticipation(
  chain: Pick<BlockfrostService, 'getGatewayDrepVotingData'>,
  drepId: string,
): Promise<DRepParticipation> {
  const { record, history } = parseGatewayDrepVotes(
    await chain.getGatewayDrepVotingData(
      'drep-voting-record',
      gatewayDrepVotesQuery(1, 0, {}),
      drepId,
    ),
    1,
  );
  const epoch = record.registration_epoch;
  if (history === 'unverified')
    return unavailableParticipation('history_unverified');
  if (epoch === null || !record.totals)
    return unavailableParticipation(
      record.total_items === 0 ? 'unknown_drep' : 'registration_unavailable',
      epoch,
    );
  const { votes, actions } = record.totals;
  if (!actions) return unavailableParticipation('no_closed_actions', epoch);
  return {
    participation: votes,
    total_actions: actions,
    non_participation: actions - votes,
    rate: (votes / actions) * 100,
    reason: null,
    window: { kind: 'since_registration', registration_epoch: epoch },
  };
}
