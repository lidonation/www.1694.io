import { CATALYST_AWARD, TREASURY_AWARD } from './entity-registry.schema';

/** A reviewer's tie may name a group's cycle, `group/<slug>/cycle/<cycle>`; an award names the group. */
const groupOf = (source: string) =>
  `regexp_replace(${source},'^group/([^/]+)/cycle/.*$','\\1')`;

/**
 * Whether $1 holds the award that row `l` names. Administering a withdrawal is not receiving
 * it. Catalyst awards are not in this database; the import checks them.
 */
const HELD_AWARD_SQL = `CASE l.award_source
  WHEN '${CATALYST_AWARD}' THEN true
  WHEN '${TREASURY_AWARD}' THEN EXISTS(SELECT 1 FROM entity_governance_actions a WHERE a.entity_id=$1
    AND a.network=l.network AND a.action_ref=l.award_id AND a.role='recipient')
  ELSE EXISTS(SELECT 1 FROM entity_proposals p WHERE p.entity_id=$1
    AND p.network=l.network AND ${groupOf('p.proposal_source')}=l.award_source AND p.proposal_id=l.award_id)
  END`;

/**
 * Whether a reviewer took the award that row `l` names away from $1. A merge moves the untied
 * actions, but the audit stays with the entry that went, so a proposal is looked up on both.
 */
const REMOVED_AWARD_SQL = `CASE l.award_source
  WHEN '${TREASURY_AWARD}' THEN EXISTS(SELECT 1 FROM entity_untied_actions u WHERE u.entity_id=$1
    AND u.network=l.network AND u.action_ref=l.award_id)
  ELSE EXISTS(SELECT 1 FROM entity_review_audit r WHERE r.entity_id IN (SELECT entity_joined($1)) AND r.decision='proposal_untied'
    AND r.network=l.network AND ${groupOf("r.details->>'proposalSource'")}=l.award_source
    AND r.details->>'proposalId'=l.award_id)
  END`;

/** $1 entity: once an award's tie is removed, no work can say that award paid for it. */
export const DROP_UNHELD_WORK_LINKS_SQL = `DELETE FROM entity_work_links l
  WHERE l.entity_id=$1 AND NOT ${HELD_AWARD_SQL}`;

/**
 * The entities other than `entity` that hold a piece of work: by itself, or a repository
 * through its organisation unless they leave it out.
 */
export const otherHoldersSql = (entity: string, kind: string, ref: string) =>
  `(SELECT o.entity_id FROM entity_work_items o WHERE o.entity_id<>${entity} AND ((o.kind=${kind} AND o.ref=${ref})
    OR (${kind}='github_repository' AND o.kind='github_organisation' AND o.ref=split_part(${ref},'/',1)
      AND NOT EXISTS(SELECT 1 FROM entity_work_left_out x WHERE x.entity_id=o.entity_id AND x.ref=o.ref
        AND x.repository=split_part(${ref},'/',2)))))`;

/** $1 entity, $2 its work items. An import may mark an item shared, never take the mark away. */
export const INSERT_WORK_ITEMS_SQL = `INSERT INTO entity_work_items AS w(entity_id,kind,ref,shared,basis,recorded_on,evidence)
  SELECT $1,i.kind,i.ref,COALESCE(i.shared,false),i.basis,i."recordedOn",i.evidence
  FROM jsonb_to_recordset($2::jsonb) i(kind text,ref text,shared boolean,basis text,"recordedOn" date,evidence text)
  ON CONFLICT(entity_id,kind,ref) DO UPDATE SET shared=true,basis=EXCLUDED.basis,
    recorded_on=EXCLUDED.recorded_on,evidence=EXCLUDED.evidence
  WHERE EXCLUDED.shared AND NOT w.shared RETURNING 1`;

/** $1 entity, $2 the repositories left out of its organisations. */
export const INSERT_WORK_LEFT_OUT_SQL = `INSERT INTO entity_work_left_out(entity_id,ref,repository,reason,recorded_on)
  SELECT $1,o.ref,o.repository,o.reason,o."recordedOn"
  FROM jsonb_to_recordset($2::jsonb) o(ref text,repository text,reason text,"recordedOn" date)
  ON CONFLICT DO NOTHING RETURNING 1`;

/** Whether the entity of row `n` has work of the type that the row says was not found. */
export const WORK_FOUND_SQL = `EXISTS(SELECT 1 FROM entity_work_items w WHERE w.entity_id=n.entity_id
    AND (w.kind='leaderboard_app')=(n.work_type='leaderboard_app'))`;

/** $1 entity: once it has work of a type, "nothing found" no longer holds for that type. */
export const DROP_FOUND_WORK_SQL = `DELETE FROM entity_work_not_found n WHERE n.entity_id=$1 AND ${WORK_FOUND_SQL}`;

/** $1 entity, $2 the types of work not found. Work already on record stays, and only a later search changes the date. */
export const INSERT_WORK_NOT_FOUND_SQL = `INSERT INTO entity_work_not_found AS f(entity_id,work_type,recorded_on,looked_in)
  SELECT n.entity_id,n.work_type,n.recorded_on,n.looked_in FROM (
    SELECT $1::text AS entity_id,x.type AS work_type,x."recordedOn" AS recorded_on,x."lookedIn" AS looked_in
    FROM jsonb_to_recordset($2::jsonb) x(type text,"recordedOn" date,"lookedIn" text)) n
  WHERE NOT ${WORK_FOUND_SQL}
  ON CONFLICT(entity_id,work_type) DO UPDATE SET recorded_on=EXCLUDED.recorded_on,looked_in=EXCLUDED.looked_in
  WHERE EXCLUDED.recorded_on>f.recorded_on RETURNING 1`;

const LINK_ROWS = `(SELECT x.kind,x.ref,x.network,x."awardSource" AS award_source,x."awardId" AS award_id,
    x.status,x.reviewer,x."reviewedOn" AS reviewed_on,x.basis,x."recordedOn" AS recorded_on,x.evidence
  FROM jsonb_to_recordset($2::jsonb) x(kind text,ref text,network text,"awardSource" text,"awardId" text,
    status text,reviewer text,"reviewedOn" date,basis text,"recordedOn" date,evidence text)) l`;

/** $1 entity, $2 its work links: those to an award it never held, which is a mistake in the catalogue. */
export const UNHELD_WORK_LINKS_SQL = `SELECT l.ref,l.award_source AS "awardSource",l.award_id AS "awardId"
  FROM ${LINK_ROWS} WHERE NOT ${HELD_AWARD_SQL} AND NOT ${REMOVED_AWARD_SQL}`;

/** Whether a reviewer found the link that row `l` names wrong (#892). The audit stays with an entry that was merged. */
const REMOVED_LINK_SQL = `EXISTS(SELECT 1 FROM entity_review_audit r WHERE r.entity_id IN (SELECT entity_joined($1))
    AND r.decision='work_unlinked' AND r.network=l.network AND r.details->>'workKind'=l.kind AND r.details->>'workRef'=l.ref
    AND r.details->'awards' @> jsonb_build_array(jsonb_build_object('awardSource',l.award_source,'awardId',l.award_id)))`;

const insertLinks = (also: string) =>
  `INSERT INTO entity_work_links AS w(entity_id,kind,ref,network,award_source,award_id,
    status,reviewer,reviewed_on,basis,recorded_on,evidence)
  SELECT $1,l.kind,l.ref,l.network,l.award_source,l.award_id,l.status,l.reviewer,l.reviewed_on,l.basis,l.recorded_on,l.evidence
  FROM ${LINK_ROWS} WHERE ${HELD_AWARD_SQL}${also}
  ON CONFLICT(entity_id,kind,ref,network,award_source,award_id) DO UPDATE SET status=EXCLUDED.status,
    reviewer=EXCLUDED.reviewer,reviewed_on=EXCLUDED.reviewed_on,basis=EXCLUDED.basis,
    recorded_on=EXCLUDED.recorded_on,evidence=EXCLUDED.evidence
  WHERE EXCLUDED.status='confirmed' AND w.status='suggested' RETURNING 1`;

/**
 * $1 entity, $2 its work links. A link that a reviewer removed, or whose award a reviewer
 * removed, is left out. An import may confirm a suggested link, never change a confirmed one.
 */
export const INSERT_WORK_LINKS_SQL = insertLinks(
  ` AND NOT ${REMOVED_LINK_SQL}`,
);

/** The same for a reviewer's own decision, which may restore a link that was removed before. */
export const REVIEWED_WORK_LINK_SQL = insertLinks('');

/**
 * $1 entity, $2 kind, $3 ref, $4 date, $5 evidence: work that a reviewer added. When another
 * entity holds it too, it is shared on both; one that holds its organisation needs no mark.
 */
export const ADD_REVIEWED_WORK_SQL = `WITH marked AS (
    UPDATE entity_work_items SET shared=true WHERE entity_id<>$1 AND kind=$2 AND ref=$3 AND NOT shared
  )
  INSERT INTO entity_work_items(entity_id,kind,ref,shared,basis,recorded_on,evidence)
  SELECT $1,$2,$3,EXISTS(SELECT 1 FROM ${otherHoldersSql('$1', '$2', '$3')} h),'lido_nation',$4::date,$5
  ON CONFLICT DO NOTHING RETURNING 1`;

/**
 * Work that would be credited to one entity while another holds it too: the same item, or a
 * repository of an organisation that the other holds and has not left it out of.
 */
export const UNSHARED_WORK_SQL = `SELECT a.ref,a.entity_id AS "entityId",b.entity_id AS "otherId"
  FROM entity_work_items a JOIN entity_work_items b ON b.entity_id<>a.entity_id
    AND ((b.kind=a.kind AND b.ref=a.ref)
      OR (a.kind='github_repository' AND b.kind='github_organisation' AND b.ref=split_part(a.ref,'/',1)
        AND NOT EXISTS(SELECT 1 FROM entity_work_left_out o WHERE o.entity_id=b.entity_id AND o.ref=b.ref
          AND o.repository=split_part(a.ref,'/',2))))
  WHERE NOT a.shared ORDER BY 1,2,3`;
