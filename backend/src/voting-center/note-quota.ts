import { BadRequestException, HttpException, HttpStatus } from '@nestjs/common';
import {
  NOTE_ACTION_LIMIT,
  NOTE_DAY_LIMIT,
  NOTE_QUOTA_WINDOW_MS,
  REPORT_DAY_LIMIT,
  type VotingCenterQuotaRefusal,
  type WithVotingCenterQuota,
} from './note-quota.contract';

interface QuotaEvent {
  action_ref: string | null;
  created_at: Date;
}

function retryTime(events: QuotaEvent[], added: number, limit: number) {
  const excess = events.length + added - limit;
  return excess > 0
    ? events[excess - 1].created_at.getTime() + NOTE_QUOTA_WINDOW_MS
    : null;
}

export const withVotingCenterQuota: WithVotingCenterQuota = async (
  db,
  request,
  write,
) => {
  const actions = request.kind === 'note' ? [...request.actions] : [];
  const byAction = new Map<string, number>();
  for (const action of actions) {
    byAction.set(action, (byAction.get(action) ?? 0) + 1);
  }
  if (
    actions.length > NOTE_DAY_LIMIT ||
    [...byAction.values()].some((count) => count > NOTE_ACTION_LIMIT)
  ) {
    throw new BadRequestException('Too many notes in one batch');
  }

  return db.transaction('READ COMMITTED', async (manager) => {
    if (request.kind === 'note' && !actions.length) return write(manager);
    const { kind, actor } = request;
    await manager.query(
      `SELECT pg_advisory_xact_lock(hashtextextended($1 || ':' || $2, 586))`,
      [kind, actor],
    );
    // Take the clock and the READ COMMITTED snapshot after acquiring the lock.
    const [{ now }] = await manager.query<{ now: Date }[]>(
      `SELECT date_trunc('milliseconds', clock_timestamp()) AS now`,
    );
    const cutoff = new Date(now.getTime() - NOTE_QUOTA_WINDOW_MS);
    const events = await manager.query<QuotaEvent[]>(
      `SELECT action_ref, created_at FROM voting_center_note_quota
       WHERE kind = $1 AND actor = $2 AND created_at > $3 ORDER BY created_at`,
      [kind, actor, cutoff],
    );
    const dailyRetry =
      kind === 'note'
        ? retryTime(events, actions.length, NOTE_DAY_LIMIT)
        : retryTime(events, 1, REPORT_DAY_LIMIT);
    let actionRetry: number | null = null;
    for (const [action, count] of byAction) {
      const retry = retryTime(
        events.filter((event) => event.action_ref === action),
        count,
        NOTE_ACTION_LIMIT,
      );
      if (retry !== null) actionRetry = Math.max(actionRetry ?? retry, retry);
    }
    if (actionRetry !== null || dailyRetry !== null) {
      let code: VotingCenterQuotaRefusal['code'] = 'NOTE_LIMIT_DAY';
      if (kind === 'report') code = 'REPORT_LIMIT_DAY';
      else if (actionRetry !== null) code = 'NOTE_LIMIT_ACTION';
      const refusal: VotingCenterQuotaRefusal = {
        code,
        retryAt: new Date(
          Math.max(actionRetry ?? -Infinity, dailyRetry ?? -Infinity),
        ).toISOString(),
      };
      throw new HttpException(refusal, HttpStatus.TOO_MANY_REQUESTS);
    }
    await manager.query(
      `DELETE FROM voting_center_note_quota
       WHERE kind = $1 AND actor = $2 AND created_at <= $3`,
      [kind, actor, cutoff],
    );
    await manager.query(
      `INSERT INTO voting_center_note_quota (kind, actor, created_at, action_ref)
       SELECT $1, $2, $3, action_ref FROM unnest($4::text[]) AS refs(action_ref)`,
      [kind, actor, now, kind === 'note' ? actions : [null]],
    );
    return write(manager);
  });
};
