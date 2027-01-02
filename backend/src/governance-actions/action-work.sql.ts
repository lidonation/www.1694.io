import { ACTION_WORK_LINKS_SQL } from 'src/governance-core/treasury/action-work';

const LINKED = `linked AS (SELECT * FROM (${ACTION_WORK_LINKS_SQL}) l WHERE l.action_ref=$2)`;

/**
 * $1 network, $2 action, $3 the first day that counts: each linked repository once, with its
 * reading when that goes back far enough. It is shared as on an entity's own page.
 */
export const ACTION_WORK_REPOSITORIES_SQL = `WITH ${LINKED}, named AS (
    SELECT r.id,COALESCE(r.name,l.ref) AS name,COALESCE(r.url,'https://github.com/'||l.ref) AS url,
      r.missing_since,bool_or(l.status='confirmed') AS confirmed,array_agg(l.ref) AS refs
    FROM linked l LEFT JOIN entity_work_repositories w USING(entity_id,kind,ref)
      LEFT JOIN github_repositories r ON r.id=w.repository_id
    GROUP BY 1,2,3,4
  )
  SELECT n.id,n.name,n.url,CASE WHEN n.confirmed THEN 'confirmed' ELSE 'suggested' END AS link,
    (SELECT COALESCE(bool_or(h.shared),false) OR count(DISTINCT h.entity_id)>1 FROM (
      SELECT i.entity_id,i.shared FROM entity_work_items i WHERE i.kind='github_repository' AND i.ref=ANY(n.refs)
      UNION ALL
      SELECT i.entity_id,i.shared FROM entity_work_repositories o JOIN entity_work_items i USING(entity_id,kind,ref)
      WHERE o.repository_id=n.id) h) AS shared,
    n.missing_since AS "missingSince",k.read_at AS "readAt",k.first_day::text AS "firstDay",k.daily_commits AS "dailyCommits"
  FROM named n LEFT JOIN github_repository_work k ON k.repository_id=n.id AND k.first_day<=$3::date
  ORDER BY n.name`;

/** $1 network, $2 action: where its teams report their own progress. */
export const ACTION_PROGRESS_PAGES_SQL = `WITH ${LINKED}
  SELECT DISTINCT progress_name AS name,progress_url AS url FROM linked WHERE progress_url IS NOT NULL ORDER BY 1,2`;

/** $1 repositories, $2 the first day that counts: everything closed, merged or published. */
export const FINISHED_WORK_SQL = `SELECT r.name AS repository,i.kind,i.number,i.title,i.url,i.finished_at AS "on"
  FROM github_work_items i JOIN github_repositories r ON r.id=i.repository_id
  WHERE i.repository_id=ANY($1) AND i.finished_at>=($2::date)::timestamp AT TIME ZONE 'UTC'
  ORDER BY i.finished_at DESC,i.url`;

/** $1 repositories, $2 how many: the open issues that changed last, each with the count of all. */
export const OPEN_ISSUES_SQL = `SELECT r.name AS repository,i.number,i.title,i.url,i.updated_at AS "updatedAt",
    count(*) OVER()::int AS total
  FROM github_work_items i JOIN github_repositories r ON r.id=i.repository_id
  WHERE i.repository_id=ANY($1) AND i.state='open' ORDER BY i.updated_at DESC,i.url LIMIT $2`;
