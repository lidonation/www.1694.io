/** Work in the code linked to a treasury withdrawal: docs/specs/980-work-done-tab.md. */

/** How much history is read and shown, counted back from today. */
const WORK_YEARS = 2;

/** The first day (UTC) whose work counts: enactment, or two years ago when that is later. */
export function workSince(enactedAt: Date, now: Date): string {
  const earliest = new Date(now);
  earliest.setUTCFullYear(earliest.getUTCFullYear() - WORK_YEARS);
  return (enactedAt > earliest ? enactedAt : earliest)
    .toISOString()
    .slice(0, 10);
}

/**
 * $1 network: each repository linked by name to a governance action, by the action itself or by
 * a proposal whose record names it. A link to a whole organisation is not one. Use it as a CTE.
 */
export const ACTION_WORK_LINKS_SQL = `SELECT l.entity_id,l.kind,l.ref,l.status,l.progress_name,l.progress_url,a.action_ref
  FROM entity_work_links l JOIN (
    SELECT DISTINCT award_source,award_id,award_id AS action_ref FROM entity_work_links
    WHERE award_source='cardano_treasury' AND network=$1
    UNION
    SELECT c.group_slug,p.id,lower(r->'action'->>'id')
    FROM funding_cycles c CROSS JOIN LATERAL jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) r
    CROSS JOIN LATERAL (SELECT r->>'id' AS id
      UNION SELECT jsonb_array_elements_text(COALESCE(r->'detail'->'legacyIds','[]'::jsonb))) p
    WHERE r->'action'->>'id' IS NOT NULL
  ) a USING(award_source,award_id)
  WHERE l.network=$1 AND l.kind='github_repository'`;
