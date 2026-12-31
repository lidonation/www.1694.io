import { OPEN_TIES_SQL } from './action-ties.sql';

/**
 * $1 the name or label a manager typed: an app on the latest leaderboards. Two apps can carry
 * one name, so the label wins.
 */
export const FIND_APP_SQL = `SELECT DISTINCT ON(f.label) f.label,f.name,lower(f.label)=lower($1) AS exact
  FROM app_leaderboard_figures f
  JOIN (SELECT days,max(generated_on) AS generated_on FROM app_leaderboard_snapshots GROUP BY days) latest
    USING(days,generated_on)
  WHERE lower(f.label)=lower($1) OR lower(f.name)=lower($1) ORDER BY f.label,f.days`;

/**
 * $1 entity, $2 kind, $3 ref: the entity's own record of this work first, which can carry the
 * name a repository had before GitHub renamed it, then an organisation that brings it.
 */
export const RECORDS_OF_WORK_SQL = `SELECT kind,ref FROM entity_work_items WHERE entity_id=$1 AND kind=$2 AND ref=$3
  UNION SELECT w.kind,w.ref FROM entity_work_repositories w JOIN github_repositories g ON g.id=w.repository_id
    WHERE $2='github_repository' AND w.entity_id=$1 AND lower(g.name)=$3
  ORDER BY kind DESC,ref`;

/** $1 entity, $2 network, $3 kind, $4 ref: the awards that this work is linked to. */
export const LINKS_OF_WORK_SQL = `SELECT award_source AS "awardSource",award_id AS "awardId",status
  FROM entity_work_links WHERE entity_id=$1 AND network=$2 AND kind=$3 AND ref=$4 ORDER BY award_source,award_id`;

/** $1 entity, $2 network, $3 kind, $4 ref, $5 the names of one award. */
export const REMOVE_WORK_LINKS_SQL = `WITH removed AS (DELETE FROM entity_work_links l
    USING jsonb_to_recordset($5::jsonb) a("awardSource" text,"awardId" text)
    WHERE l.entity_id=$1 AND l.network=$2 AND l.kind=$3 AND l.ref=$4
      AND l.award_source=a."awardSource" AND l.award_id=a."awardId" RETURNING l.award_id)
  SELECT award_id FROM removed`;

export const INSERT_WORK_REQUEST_SQL = `INSERT INTO entity_tie_requests(entity_id,claim_id,network,kind,
    work_kind,work_ref,work_title,award_source,award_id,award_title,evidence_url)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
  ON CONFLICT(entity_id,network,kind,work_kind,work_ref,COALESCE(award_source,''),COALESCE(award_id,''))
    WHERE ${OPEN_TIES_SQL} AND kind<>'action' DO NOTHING RETURNING id,submitted_at AS "submittedAt"`;
