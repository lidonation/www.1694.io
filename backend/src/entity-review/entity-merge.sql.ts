import { WORK_FOUND_SQL } from '../entity-registry/entity-work.sql';
import { REVIEW_ENTITY_SQL } from './review-entity';

/**
 * $1 a slug as stored, without following merges: the merge routes refuse an entry that was
 * already merged rather than act on the one that replaced it.
 */
export const MERGE_ENTRY_SQL = `SELECT ${REVIEW_ENTITY_SQL} AS entity,e.status,
    EXISTS(SELECT 1 FROM entity_merges m WHERE m.entity_id=e.id) AS merged,
    first.recorded_at AS "createdAt",first.author AS "createdBy",first.change AS "createdChange"
  FROM entity_slugs s JOIN entities e ON e.id=s.entity_id
  LEFT JOIN LATERAL (SELECT recorded_at,author,change FROM entity_records
    WHERE entity_id=e.id ORDER BY recorded_at,id LIMIT 1) first ON true
  WHERE s.slug=$1`;

/** $1 entity, $2 network: the curated proposals tied to the entity, with the title the snapshot gives. */
export const MERGE_PROPOSALS_SQL = `SELECT ep.proposal_source AS source,ep.proposal_id AS id,ep.recorded_on::text AS "recordedOn",
    (SELECT row->>'title' FROM funding_cycles c,
      jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) row
      WHERE c.group_slug=ep.proposal_source
        AND (row->>'id'=ep.proposal_id OR COALESCE(row->'detail'->'legacyIds','[]'::jsonb) ? ep.proposal_id)
      ORDER BY c.slug LIMIT 1) AS title
  FROM entity_proposals ep WHERE ep.entity_id=$1 AND ep.network=$2
  ORDER BY ep.recorded_on DESC,ep.proposal_source,ep.proposal_id`;

/** $1 entity: the funding groups it is paired with. */
export const MERGE_GROUPS_SQL = `SELECT g.slug,g.record->>'name' AS name
  FROM entity_groups eg JOIN funding_groups g ON g.slug=eg.group_slug
  WHERE eg.entity_id=$1 ORDER BY g.position,g.slug`;

const OPEN_CLAIM = `state IN ('submitted','in_review')`;
const HELD_CLAIM = `state IN ('submitted','in_review','approved')`;

/**
 * $1 and $2 the two entries, in either order: what needs a reviewer's decision before they
 * can be one entry. One account may manage both (the merge keeps one approval); any other
 * pair of its claims, two links in force, two open requests for one action or one piece of work, and a tie on
 * one entry of an action the other untied, are left to the reviewer.
 */
export const MERGE_BLOCKERS_SQL = `
  SELECT 'claims' AS kind,NULL AS network,NULL AS "actionRef",
    ARRAY[a.id::text,b.id::text] AS "claimIds",NULL AS work
  FROM entity_claims a JOIN entity_claims b ON b.stake_key=a.stake_key AND b.entity_id=$2
  WHERE a.entity_id=$1 AND a.${HELD_CLAIM} AND b.${HELD_CLAIM}
    AND (a.${OPEN_CLAIM} OR b.${OPEN_CLAIM})
UNION ALL
  SELECT 'wallet_links',a.network,a.action_ref,NULL,NULL
  FROM entity_wallet_links a JOIN entity_wallet_links b
    ON b.entity_id=$2 AND b.network=a.network AND b.action_ref=a.action_ref
  WHERE a.entity_id=$1 AND a.state IN ('linked','waiting_for_person') AND b.state IN ('linked','waiting_for_person')
UNION ALL
  SELECT 'untied_action',t.network,t.action_ref,NULL,NULL
  FROM entity_governance_actions t JOIN entity_untied_actions u
    ON u.network=t.network AND u.action_ref=t.action_ref
  WHERE (t.entity_id=$1 AND u.entity_id=$2) OR (t.entity_id=$2 AND u.entity_id=$1)
UNION ALL
  SELECT 'tie_requests',a.network,a.action_ref,NULL,NULL
  FROM entity_tie_requests a JOIN entity_tie_requests b
    ON b.entity_id=$2 AND b.network=a.network AND b.action_ref=a.action_ref AND b.state='open'
  WHERE a.entity_id=$1 AND a.state='open'
UNION ALL
  SELECT 'work_requests',a.network,NULL,NULL,a.work_title
  FROM entity_tie_requests a JOIN entity_tie_requests b
    ON b.entity_id=$2 AND b.network=a.network AND b.kind=a.kind AND b.state='open'
      AND b.work_kind=a.work_kind AND b.work_ref=a.work_ref
      AND (b.award_source,b.award_id) IS NOT DISTINCT FROM (a.award_source,a.award_id)
  WHERE a.entity_id=$1 AND a.kind<>'action' AND a.state='open'
ORDER BY 1,2,3,4,5`;

/**
 * Each statement moves one table's rows from $1, the entry that goes, to $2, the entry that
 * stays. A tie both entries have is kept once, on the entry that stays.
 */
const moveKeyed = (table: string, keys: string[]) => {
  const staysHasIt = `EXISTS (SELECT 1 FROM ${table} x WHERE x.entity_id=$2 AND ${keys.map((k) => `x.${k}=t.${k}`).join(' AND ')})`;
  return [
    `UPDATE ${table} t SET entity_id=$2 WHERE t.entity_id=$1 AND NOT ${staysHasIt}`,
    // What is left on the entry that goes is a tie the entry that stays already has.
    `DELETE FROM ${table} t WHERE t.entity_id=$1 AND ${staysHasIt}`,
  ];
};

const [moveWork, dropWork] = moveKeyed('entity_work_items', ['kind', 'ref']);
/** An item that moves takes its links along; one that both entries have gains the links it lacks. */
const MERGE_WORK_SQL = [
  moveWork,
  // Of one link on both entries, a confirmed one is worth more than a suggestion.
  `UPDATE entity_work_links s SET status=g.status,reviewer=g.reviewer,reviewed_on=g.reviewed_on,
      basis=g.basis,recorded_on=g.recorded_on,evidence=g.evidence
    FROM entity_work_links g WHERE g.entity_id=$1 AND s.entity_id=$2 AND g.kind=s.kind AND g.ref=s.ref
      AND g.network=s.network AND g.award_source=s.award_source AND g.award_id=s.award_id
      AND g.status='confirmed' AND s.status='suggested'`,
  // The team's own progress page is kept, whichever entry had it.
  `UPDATE entity_work_links s SET progress_name=g.progress_name,progress_url=g.progress_url
    FROM entity_work_links g WHERE g.entity_id=$1 AND s.entity_id=$2 AND g.kind=s.kind AND g.ref=s.ref
      AND g.network=s.network AND g.award_source=s.award_source AND g.award_id=s.award_id
      AND g.progress_url IS NOT NULL AND s.progress_url IS NULL`,
  ...moveKeyed('entity_work_links', [
    'kind',
    'ref',
    'network',
    'award_source',
    'award_id',
  ]),
  ...moveKeyed('entity_work_left_out', ['ref', 'repository']),
  dropWork,
  // Of two searches that found nothing, the later one is kept.
  `UPDATE entity_work_not_found s SET recorded_on=g.recorded_on,looked_in=g.looked_in
    FROM entity_work_not_found g WHERE g.entity_id=$1 AND s.entity_id=$2 AND g.work_type=s.work_type
      AND g.recorded_on>s.recorded_on`,
  ...moveKeyed('entity_work_not_found', ['work_type']),
  `DELETE FROM entity_work_not_found n WHERE n.entity_id IN ($1,$2) AND ${WORK_FOUND_SQL}`,
];

export const MERGE_TIES_SQL = [
  ...moveKeyed('entity_untied_actions', ['network', 'action_ref']),
  // Of one action on both entries, the tie that received the money is kept over one that administers it.
  `UPDATE entity_governance_actions s SET role=g.role,basis=g.basis,recorded_on=g.recorded_on,evidence=g.evidence
    FROM entity_governance_actions g WHERE g.entity_id=$1 AND s.entity_id=$2 AND g.network=s.network
      AND g.action_ref=s.action_ref AND g.role='recipient' AND s.role='administrator'`,
  ...moveKeyed('entity_governance_actions', ['network', 'action_ref']),
  ...moveKeyed('entity_proposals', [
    'network',
    'proposal_source',
    'proposal_id',
  ]),
  ...moveKeyed('entity_groups', ['group_slug']),
  ...moveKeyed('entity_dreps', ['network', 'drep_id']),
  ...MERGE_WORK_SQL,
];

const PARTIES = '(entity_id,of_entity_id)';
const other = (row: string, id: string) =>
  `CASE WHEN ${row}.entity_id=${id} THEN ${row}.of_entity_id ELSE ${row}.entity_id END`;

/** $1 goes, $2 stays: relationships, people's roles, and the entity that a person is. */
export const MERGE_NETWORK_SQL = [
  `DELETE FROM entity_relationships WHERE ${PARTIES} IN (($1,$2),($2,$1))`,
  // One pair has one record of a kind, whichever way round: the entry that stays keeps its own.
  `DELETE FROM entity_relationships g USING entity_relationships s
    WHERE $1 IN (g.entity_id,g.of_entity_id) AND $2 IN (s.entity_id,s.of_entity_id)
      AND s.kind=g.kind AND ${other('s', '$2')}=${other('g', '$1')}`,
  `UPDATE entity_relationships SET entity_id=CASE WHEN entity_id=$1 THEN $2 ELSE entity_id END,
      of_entity_id=CASE WHEN of_entity_id=$1 THEN $2 ELSE of_entity_id END
    WHERE $1 IN (entity_id,of_entity_id)`,
  ...moveKeyed('person_roles', ['person_id', 'kind']),
  // A person merged into a company is not that company.
  `UPDATE people SET entity_id=(SELECT id FROM entities WHERE id=$2 AND kind='person') WHERE entity_id=$1`,
];

/**
 * $1 goes, $2 stays, $3 the reason: when one account manages both entries, the later of its
 * two approvals ends, so the account keeps the date it first managed the organisation.
 */
export const MERGE_END_DUPLICATE_MANAGERS_SQL = `WITH pairs AS (
  SELECT a.id AS a,a.decided_at AS ad,b.id AS b,b.decided_at AS bd
  FROM entity_claims a JOIN entity_claims b ON b.stake_key=a.stake_key AND b.entity_id=$2 AND b.state='approved'
  WHERE a.entity_id=$1 AND a.state='approved'
), later AS (
  SELECT CASE WHEN (ad,a::text) < (bd,b::text) THEN b ELSE a END AS id FROM pairs
), ended AS (
  UPDATE entity_claims SET state='ended',ended_at=clock_timestamp(),ended_by='Lido Nation',end_reason=$3
  WHERE id IN (SELECT id FROM later) RETURNING id::text
) SELECT id FROM ended ORDER BY id`;

/** $1 goes, $2 stays: of two changes waiting on one field, the older is superseded, as a newer change does. */
export const MERGE_SUPERSEDE_CHANGES_SQL = `WITH pairs AS (
  SELECT a.id AS a,a.submitted_at AS at_a,b.id AS b,b.submitted_at AS at_b
  FROM entity_detail_changes a JOIN entity_detail_changes b
    ON b.entity_id=$2 AND b.field=a.field AND b.state='pending'
  WHERE a.entity_id=$1 AND a.state='pending'
), older AS (
  SELECT CASE WHEN (at_a,a::text) < (at_b,b::text) THEN a ELSE b END AS id FROM pairs
), superseded AS (
  UPDATE entity_detail_changes SET state='superseded',decided_at=clock_timestamp()
  WHERE id IN (SELECT id FROM older) RETURNING id::text
) SELECT id FROM superseded ORDER BY id`;

/** $1 goes, $2 stays: everything else the entry owns, with its own dates and states. */
export const MERGE_MOVES_SQL = [
  // A claim code is short-lived; the one the account has on the entry that stays is kept.
  `DELETE FROM entity_claim_codes c WHERE c.entity_id=$1
    AND EXISTS (SELECT 1 FROM entity_claim_codes x WHERE x.entity_id=$2 AND x.stake_key=c.stake_key)`,
  'UPDATE entity_claim_codes SET entity_id=$2 WHERE entity_id=$1',
  'UPDATE entity_claims SET entity_id=$2 WHERE entity_id=$1',
  'UPDATE entity_tie_requests SET entity_id=$2 WHERE entity_id=$1',
  'UPDATE entity_wallet_link_attempts SET entity_id=$2 WHERE entity_id=$1',
  'UPDATE entity_wallet_links SET entity_id=$2 WHERE entity_id=$1',
  'UPDATE entity_detail_changes SET entity_id=$2 WHERE entity_id=$1',
  'UPDATE entity_logos SET entity_id=$2 WHERE entity_id=$1',
  'UPDATE entity_disputes SET entity_id=$2 WHERE entity_id=$1',
  'UPDATE entity_figures SET entity_id=$2 WHERE entity_id=$1',
  'UPDATE donation_donor_names SET entity_id=$2 WHERE entity_id=$1',
];

/** $1 both entries: the two counters the status is drawn from, from the rows themselves. */
export const MERGE_RECOUNT_SQL = `UPDATE entities e SET
  approved_claim_count=(SELECT count(*) FROM entity_claims c WHERE c.entity_id=e.id AND c.state='approved'),
  active_wallet_link_count=(SELECT count(*) FROM entity_wallet_links l WHERE l.entity_id=e.id AND l.state='linked')
  WHERE e.id=ANY($1::text[])`;
