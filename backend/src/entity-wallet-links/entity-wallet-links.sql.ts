import { ENTITY_NAME_SQL } from '../entity-registry/entities.sql';
import {
  TITLE_SQL,
  actionByRefJoin,
} from '../governance-actions/governance-actions.sql';

/** `p` is the action's proposal row; counts the other actions returning to its address. */
const SHARED_SQL = `(SELECT count(*)::int FROM proposals o
  WHERE o.return_stake_address=p.return_stake_address
    AND NOT (o.tx_hash=p.tx_hash AND o.cert_index=p.cert_index))`;
const ACTION_JOIN = actionByRefJoin('x.action_ref');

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

/**
 * Every link, plus each action's latest attempt when it has not been proved.
 * A transaction attempt stays Proof pending while it is found but not yet deep
 * enough, and reads Waiting for a person while a Plutus script's link is reviewed.
 */
export const MANAGED_LINKS_SQL = `WITH attempts AS (
    SELECT DISTINCT ON (action_ref) * FROM entity_wallet_link_attempts
    WHERE entity_id=$1 AND network=$2
    -- A transaction found or waiting for a person stays in view over a newer open challenge.
    ORDER BY action_ref,state IN ('found','review') DESC,issued_at DESC,id
  ), rows AS (
    SELECT id,action_ref,stake_address,address_kind,state,method,proved_at,NULL::timestamptz AS issued_at,
      NULL::timestamptz AS expires_at,NULL::text AS failure,ended_at,reason,
      COALESCE(ended_at,proved_at,created_at) AS at,NULL::text AS route,NULL::text AS nonce,
      NULL::text AS tx_hash,NULL::bigint AS block_height,NULL::timestamptz AS block_time,NULL::integer AS depth,
      NULL::text AS attempt_state
    FROM entity_wallet_links WHERE entity_id=$1 AND network=$2
    UNION ALL
    SELECT id,action_ref,stake_address,address_kind,
      CASE WHEN state='review' THEN 'waiting_for_person'
        WHEN state='found' OR (state='pending' AND expires_at>clock_timestamp()) THEN 'pending'
        ELSE 'failed' END,
      NULL,NULL,issued_at,expires_at,
      CASE WHEN state='failed' THEN failure
        WHEN state='pending' AND expires_at<=clock_timestamp() THEN 'challenge_expired' END,
      NULL,reason,issued_at,route,nonce,tx_hash,block_height,block_time,depth,state
    FROM attempts WHERE state<>'proved'
  ) SELECT x.id::text,x.action_ref AS ref,x.stake_address AS "stakeAddress",x.address_kind AS kind,x.state,x.method,
    x.proved_at AS "provedAt",x.proved_at<clock_timestamp()-interval '12 months' AS old,
    x.issued_at AS "issuedAt",x.expires_at AS "expiresAt",x.failure,x.ended_at AS "endedAt",x.reason,
    x.route,x.nonce,x.tx_hash AS "txHash",x.block_height::text AS "blockHeight",x.block_time AS "blockTime",
    x.depth,x.attempt_state AS "attemptState",
    ${TITLE_SQL} AS title,COALESCE(${SHARED_SQL},0) AS "sharedWithActions"
  FROM rows x ${ACTION_JOIN}
  ORDER BY x.at DESC,x.id`;

/** Plutus links waiting for a person, oldest first (spec 18 section 5.4); no limit, so it can be locked. */
export const PLUTUS_REVIEW_SQL = `SELECT a.id::text,a.entity_id AS "entityId",${ENTITY_NAME_SQL} AS "entityName",e.slug,
    a.action_ref AS ref,a.stake_address AS "stakeAddress",${TITLE_SQL} AS title,a.tx_hash AS "txHash",
    a.tx_index AS "txIndex",a.block_height::text AS "blockHeight",a.block_time AS "blockTime",a.metadata,
    a.script_hash AS "scriptHash",a.script_type AS "scriptType",a.script_size AS "scriptSize",
    a.script_cbor AS "scriptCbor",a.issued_at AS "issuedAt",a.found_at AS "foundAt"
  FROM entity_wallet_link_attempts a JOIN entities e ON e.id=a.entity_id ${actionByRefJoin('a.action_ref')}
  WHERE a.state='review' AND a.network=$1 AND ($2::uuid IS NULL OR a.id=$2)
  ORDER BY a.found_at,a.id`;
/** The queue page: at most 100. */
export const PLUTUS_QUEUE_SQL = `${PLUTUS_REVIEW_SQL} LIMIT 100`;
