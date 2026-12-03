import { DataSource } from 'typeorm';
import { TIMELINE_NOTE_PREVIEW_LENGTH } from '../activity/activity.types';
import { DrepTimelineEvent } from '../entities/governance/drep-timeline-event.entity';

/** Shared timeline sources: callers supply only trusted, parameterized predicates. */
export function timelineEventsQuery(source: DataSource) {
  return source.getRepository(DrepTimelineEvent).createQueryBuilder('event');
}
/** `from` must expose the vote rows as `v`; it is trusted SQL, never user input. */
export function timelineVotesSql(
  predicate: string,
  from = 'proposal_votes v',
): string {
  return `
        SELECT v.*, p.governance_type, p.tx_hash as proposal_tx_hash, p.expiration_epoch, p.ratified_epoch, p.enacted_epoch, p.dropped_epoch, p.expired_epoch, m.hash as proposal_anchor_hash, m.json_metadata->'body'->>'title' as title, m.json_metadata->'body'->>'abstract' as abstract
        FROM ${from}
        LEFT JOIN proposals p ON p.id = v.proposal_id
        LEFT JOIN proposal_metadata m ON p.id = m.proposal_id
 WHERE ${predicate}`;
}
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

/** Trusted SQL epoch expression; both feeds render the same stored vote reference. */
export function timelineVoteReferenceSql(currentEpoch: string): string {
  return `'rationale',CASE WHEN v.anchor_url IS NULL THEN NULL ELSE jsonb_build_object('url',v.anchor_url,'hash',v.anchor_hash) END,
    'action',jsonb_build_object('id',v.proposal_id,'type',v.governance_type,'title',v.title,'status',
      CASE WHEN v.enacted_epoch IS NOT NULL THEN 'enacted' WHEN v.ratified_epoch IS NOT NULL THEN 'ratified'
      WHEN v.dropped_epoch IS NOT NULL THEN 'dropped' WHEN v.expired_epoch IS NOT NULL THEN 'expired'
      WHEN v.expiration_epoch >= ${currentEpoch} THEN 'voting_open' ELSE 'unknown' END)`;
}

export const TIMELINE_NOTE_PREVIEW_SQL = `LEFT(REGEXP_REPLACE(n.content,'<[^>]*>','','g'),${TIMELINE_NOTE_PREVIEW_LENGTH})`;
