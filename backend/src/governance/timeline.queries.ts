import { TIMELINE_NOTE_PREVIEW_LENGTH } from '../activity/activity.types';

/** Shared timeline sources: callers supply only trusted, parameterized predicates. */
export function timelineNotesSql(
  predicate: string,
  joinSignature = true,
  projection = 'n.*',
  /** Trusted SQL exposing the note rows as `n`. */
  from = 'note n',
): string {
  return `
        SELECT ${projection} FROM ${from}
        ${joinSignature ? 'LEFT JOIN signature s ON s."drepId" = n."drepId"' : ''}
 WHERE ${predicate}`;
}

/**
 * The action and rationale of a vote in the site-wide feed; `currentEpoch` is a
 * trusted SQL expression. Recorded epochs are checked in the order of
 * `actionStatus()`: the chain removes an expired action an epoch later, so
 * `dropped` is only for one that never expired.
 */
export function timelineVoteReferenceSql(currentEpoch: string): string {
  return `'rationale',CASE WHEN v.anchor_url IS NULL THEN NULL ELSE jsonb_build_object('url',v.anchor_url,'hash',v.anchor_hash) END,
    'action',jsonb_build_object('id',v.proposal_id,'type',v.governance_type,'title',v.title,'status',
      CASE WHEN v.enacted_epoch IS NOT NULL THEN 'enacted' WHEN v.ratified_epoch IS NOT NULL THEN 'ratified'
      WHEN v.expired_epoch IS NOT NULL THEN 'expired' WHEN v.dropped_epoch IS NOT NULL THEN 'dropped'
      WHEN v.expiration_epoch >= ${currentEpoch} THEN 'voting_open' ELSE 'unknown' END)`;
}

export const TIMELINE_NOTE_PREVIEW_SQL = `LEFT(REGEXP_REPLACE(n.content,'<[^>]*>','','g'),${TIMELINE_NOTE_PREVIEW_LENGTH})`;
