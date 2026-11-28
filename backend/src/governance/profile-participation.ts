import type { DRepParticipation } from 'src/common/profile-api.types';

// Lifecycle events, not sync timestamps or inactivity, define registration periods.
export const PROFILE_PARTICIPATION_SQL = `
WITH lifecycle AS (
  SELECT event_type, epoch, slot, id FROM drep_timeline_event
   WHERE drep_id = ANY($1::text[])
     AND event_type IN ('registration', 'retirement')
), eligible AS (
  SELECT p.id FROM proposals p
   WHERE LEAST(p.ratified_epoch, p.dropped_epoch, p.expired_epoch) IS NOT NULL
     AND (SELECT l.event_type FROM lifecycle l
           WHERE l.epoch <= LEAST(p.ratified_epoch, p.dropped_epoch, p.expired_epoch)
           ORDER BY l.epoch DESC, l.slot DESC, l.id DESC LIMIT 1) = 'registration'
)
SELECT (SELECT MIN(epoch) FROM lifecycle WHERE event_type = 'registration') AS registration_epoch,
       COUNT(*)::text AS total_actions,
       COUNT(*) FILTER (WHERE EXISTS (
         SELECT 1 FROM proposal_votes v WHERE v.proposal_id = e.id
          AND v.voter = ANY($1::text[]) AND LOWER(v.voter_role) = 'drep'
          AND LOWER(v.vote) IN ('yes', 'no', 'abstain')
       ))::text AS participation
  FROM eligible e`;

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
