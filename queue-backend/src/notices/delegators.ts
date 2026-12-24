import { bech32 } from 'bech32';
import type { DataSource } from 'typeorm';
import type { SurveyAssignment } from '../action-surveys/shared/action-surveys.contract';
import type { GatewaySurveys } from '../action-surveys/shared/gateway-surveys';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GovernanceIdentity } from '../governance-core/auth/governance-session.contract';
import { mapBounded } from '../governance-core/governance/gateway-actions';
import { drepIdAliases } from '../governance-core/governance/timeline-aliases';
import { stakeDelegation } from '../governance-core/note/stake-delegation';
import {
  NOTIFICATION_CHANNELS,
  type NotificationEvent,
} from '../governance-core/notifications/notification-preferences';
import type { CountedAnswer } from '../governance-core/notifications/voting-center-notice.contract';
import { stakeholderAnswers } from '../governance-core/voting-center/drep-queue.store';

export type Delegator = GovernanceIdentity & { role: 'delegator' };
export type Delegation = { recipient: Delegator; drep: string | null };

export const CHOICES = ['Yes', 'No', 'Abstain'] as const;

/** Credential kind (0 key, 1 script) and hash of a CIP-19 reward address; null if it is not one. */
export function rewardCredential(
  address: string,
): { kind: 0 | 1; hash: string } | null {
  try {
    const { prefix, words } = bech32.decode(address, 1000);
    const bytes = Buffer.from(bech32.fromWords(words));
    const header = bytes[0] >> 4;
    if (
      !['stake', 'stake_test'].includes(prefix) ||
      bytes.length !== 29 ||
      (header !== 0xe && header !== 0xf)
    )
      return null;
    return {
      kind: header === 0xe ? 0 : 1,
      hash: bytes.subarray(1).toString('hex'),
    };
  } catch {
    return null;
  }
}

/** Signed-in delegators that left `event` on for at least one channel. */
export async function signedInDelegators(
  db: DataSource,
  event: NotificationEvent,
): Promise<Delegator[]> {
  const rows: { role: string; credential: string }[] = await db.query(
    `SELECT r.role, r.credential FROM notification_recipient r
    WHERE r.role = 'delegator' AND (
      SELECT count(*) FROM notification_preference p
      WHERE p.recipient = r.recipient AND p.event = $2 AND NOT p.enabled
    ) < $1
    ORDER BY r.recipient`,
    [NOTIFICATION_CHANNELS.length, event],
  );
  return rows.filter(
    (r): r is Delegator =>
      r.role === 'delegator' && rewardCredential(r.credential) !== null,
  );
}

/**
 * Who each delegator delegates to now, one live read each. A delegator who cannot be read
 * is left without a DRep and its error returned; when nobody can be read, that is an
 * outage and it throws.
 */
export async function liveDelegations(
  chain: BlockfrostService,
  delegators: Delegator[],
): Promise<{ delegations: Delegation[]; unread: unknown[] }> {
  const unread: unknown[] = [];
  const delegations = await mapBounded(delegators, async (recipient) => ({
    recipient,
    drep: await stakeDelegation(chain, recipient.credential)().catch(
      (error: unknown) => {
        unread.push(error);
        return null;
      },
    ),
  }));
  if (unread.length && unread.length === delegators.length) throw unread[0];
  return { delegations, unread };
}

export function delegatorsOf(
  drepId: string,
  delegations: Delegation[],
): Delegator[] {
  const aliases = drepIdAliases(drepId);
  return delegations
    .filter(({ drep }) => drep !== null && aliases.includes(drep))
    .map(({ recipient }) => recipient);
}

/** Each credential's newest counted answer to the survey, keyed `kind:hash`. */
export async function countedAnswers(
  surveys: GatewaySurveys,
  survey: SurveyAssignment,
): Promise<Map<string, CountedAnswer>> {
  const rows = await stakeholderAnswers(surveys, [survey]);
  const latest = new Map<string, CountedAnswer>();
  // Rows are oldest first; a later answer replaces an earlier one.
  for (const row of rows) {
    const key = `${row.credential_kind}:${row.credential_hash}`;
    const choice = CHOICES.find(
      (c) =>
        survey.options[c.toLowerCase() as keyof SurveyAssignment['options']] ===
        row.option,
    );
    if (choice)
      latest.set(key, {
        choice,
        responseId: `${row.survey}:${row.slot}:${row.tx_index}:${row.response_index}`,
      });
    else latest.delete(key);
  }
  return latest;
}

export function answerOf(
  answers: Map<string, CountedAnswer>,
  { credential }: Delegator,
): CountedAnswer | undefined {
  const key = rewardCredential(credential);
  return key ? answers.get(`${key.kind}:${key.hash}`) : undefined;
}
