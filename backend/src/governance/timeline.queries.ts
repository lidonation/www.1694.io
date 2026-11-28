import { DataSource } from 'typeorm';
import { DrepTimelineEvent } from '../entities/governance/drep-timeline-event.entity';

/** Shared timeline sources: callers supply only trusted, parameterized predicates. */
export function timelineEventsQuery(source: DataSource) {
  return source.getRepository(DrepTimelineEvent).createQueryBuilder('event');
}
export function timelineVotesSql(predicate: string): string {
  return `
        SELECT v.*, p.governance_type, p.tx_hash as proposal_tx_hash, p.expiration_epoch, p.ratified_epoch, p.enacted_epoch, p.dropped_epoch, p.expired_epoch, m.hash as proposal_anchor_hash, m.json_metadata->'body'->>'title' as title, m.json_metadata->'body'->>'abstract' as abstract
        FROM proposal_votes v
        LEFT JOIN proposals p ON p.id = v.proposal_id
        LEFT JOIN proposal_metadata m ON p.id = m.proposal_id
 WHERE ${predicate}`;
}
export function timelineNotesSql(
  predicate: string,
  joinSignature = true,
  projection = 'n.*',
): string {
  return `
        SELECT ${projection} FROM note n
        ${joinSignature ? 'LEFT JOIN signature s ON s."drepId" = n."drepId"' : ''}
 WHERE ${predicate}`;
}
