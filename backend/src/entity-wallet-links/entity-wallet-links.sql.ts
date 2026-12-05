import { TITLE_SQL } from '../governance-actions/governance-actions.sql';

/** `p` is the action's proposal row; counts the other actions returning to its address. */
const SHARED_SQL = `(SELECT count(*)::int FROM proposals o
  WHERE o.return_stake_address=p.return_stake_address
    AND NOT (o.tx_hash=p.tx_hash AND o.cert_index=p.cert_index))`;
const ACTION_JOIN = `LEFT JOIN proposals p ON p.tx_hash=split_part(x.action_ref,'#',1) AND p.cert_index=split_part(x.action_ref,'#',2)::integer
  LEFT JOIN proposal_metadata m ON m.proposal_id=p.id`;

/** Governance actions the public record ties to the entity, with a known return address. */
export const TIED_ACTIONS_SQL = `SELECT x.action_ref AS ref,p.return_stake_address AS "stakeAddress",
    ${TITLE_SQL} AS title,${SHARED_SQL} AS "sharedWithActions"
  FROM entity_governance_actions x ${ACTION_JOIN}
  WHERE x.entity_id=$1 AND x.network=$2 AND p.return_stake_address IS NOT NULL
    AND ($3::text IS NULL OR x.action_ref=$3)
  ORDER BY x.recorded_on DESC,x.action_ref`;

export const PUBLIC_LINKS_SQL = `SELECT x.id::text,x.stake_address AS "stakeAddress",x.action_ref AS ref,${TITLE_SQL} AS title,
    x.method,x.proved_at AS "provedAt",x.proved_at<clock_timestamp()-interval '12 months' AS old,
    COALESCE(${SHARED_SQL},0) AS "sharedWithActions"
  FROM entity_wallet_links x ${ACTION_JOIN}
  WHERE x.entity_id=$1 AND x.network=$2 AND x.state='linked'
  ORDER BY x.proved_at DESC,x.id`;

/** Every link, plus each action's latest attempt when it has not been proved. */
export const MANAGED_LINKS_SQL = `WITH attempts AS (
    SELECT DISTINCT ON (action_ref) * FROM entity_wallet_link_attempts
    WHERE entity_id=$1 AND network=$2 ORDER BY action_ref,issued_at DESC,id
  ), rows AS (
    SELECT id,action_ref,stake_address,address_kind,state,method,proved_at,NULL::timestamptz AS issued_at,
      NULL::timestamptz AS expires_at,NULL::text AS failure,ended_at,reason,
      COALESCE(ended_at,proved_at,created_at) AS at
    FROM entity_wallet_links WHERE entity_id=$1 AND network=$2
    UNION ALL
    SELECT id,action_ref,stake_address,'key',
      CASE WHEN state='pending' AND expires_at>clock_timestamp() THEN 'pending' ELSE 'failed' END,
      NULL,NULL,issued_at,expires_at,
      CASE WHEN state='failed' THEN failure ELSE 'challenge_expired' END,NULL,NULL,issued_at
    FROM attempts WHERE state<>'proved'
  ) SELECT x.id::text,x.action_ref AS ref,x.stake_address AS "stakeAddress",x.address_kind AS kind,x.state,x.method,
    x.proved_at AS "provedAt",x.proved_at<clock_timestamp()-interval '12 months' AS old,
    x.issued_at AS "issuedAt",x.expires_at AS "expiresAt",x.failure,x.ended_at AS "endedAt",x.reason,
    ${TITLE_SQL} AS title,COALESCE(${SHARED_SQL},0) AS "sharedWithActions"
  FROM rows x ${ACTION_JOIN}
  ORDER BY x.at DESC,x.id`;
