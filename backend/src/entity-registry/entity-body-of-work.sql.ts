/**
 * $1 entity: each repository it holds once, with the work items that bring it. It is shared
 * when any record of it says so, or when another entity holds it too. A repository in the
 * records that the daily job found nothing for comes with its name alone. One that the job
 * has reached only through its organisation is matched by its name, so it is not listed twice.
 */
export const WORK_REPOSITORIES_SQL = `WITH held AS (
    SELECT repository_id AS id,array_agg(ref) AS refs
    FROM entity_work_repositories WHERE entity_id=$1 GROUP BY repository_id
  ), unfollowed AS (
    SELECT i.kind,i.ref FROM entity_work_items i WHERE i.entity_id=$1 AND i.kind='github_repository'
      AND NOT EXISTS(SELECT 1 FROM entity_work_repositories w
        WHERE w.entity_id=i.entity_id AND w.kind=i.kind AND w.ref=i.ref)
  )
  SELECT r.name,r.url,r.description,r.language,
    h.refs||ARRAY(SELECT u.ref FROM unfollowed u WHERE u.ref=lower(r.name)) AS refs,
    EXISTS(SELECT 1 FROM entity_work_repositories o JOIN entity_work_items i USING(entity_id,kind,ref)
      WHERE o.repository_id=r.id AND (i.shared OR o.entity_id<>$1))
    OR EXISTS(SELECT 1 FROM entity_work_items i
      WHERE i.kind='github_repository' AND i.ref=lower(r.name) AND (i.shared OR i.entity_id<>$1)) AS shared,
    r.missing_since AS "missingSince",r.read_at AS "readAt",r.checked_at AS "checkedAt",
    r.default_branch AS "defaultBranch",r.last_commit_at AS "lastCommitAt",r.first_week::text AS "firstWeek",
    r.weekly_commits AS "weeklyCommits",r.weekly_versions AS "weeklyVersions"
  FROM held h JOIN github_repositories r USING(id)
  UNION ALL
  SELECT i.ref,'https://github.com/'||i.ref,NULL,NULL,ARRAY[i.ref],
    EXISTS(SELECT 1 FROM entity_work_items o
      WHERE o.kind=i.kind AND o.ref=i.ref AND (o.shared OR o.entity_id<>$1)),
    NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL
  FROM unfollowed i
  WHERE NOT EXISTS(SELECT 1 FROM held h JOIN github_repositories r USING(id) WHERE lower(r.name)=i.ref)`;

/** $1 entity, $2 network: which award is linked to which work. Who checked it stays private. */
export const WORK_LINKS_SQL = `SELECT kind,ref,award_source AS "awardSource",award_id AS "awardId",status
  FROM entity_work_links WHERE entity_id=$1 AND network=$2 ORDER BY kind,ref,award_source,award_id`;

/** $1 entity: whether it has code on record, also an organisation without a repository so far. */
export const HAS_CODE_SQL = `SELECT EXISTS(SELECT 1 FROM entity_work_items
  WHERE entity_id=$1 AND kind<>'leaderboard_app') AS "hasCode"`;
