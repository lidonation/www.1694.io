import { ENTITY_NAME_SQL } from '../entity-registry/entities.sql';

/** Every governance action the public record ties to the entity, or the one `$3`. */
export const TIED_ACTIONS_SQL = `SELECT action_ref AS ref FROM entity_governance_actions
  WHERE entity_id=$1 AND network=$2 AND ($3::text IS NULL OR action_ref=$3)
  ORDER BY recorded_on DESC,action_ref`;

export const PUBLIC_LINKS_SQL = `SELECT id::text,stake_address AS "stakeAddress",action_ref AS ref,
    method,proved_at AS "provedAt",proved_at<clock_timestamp()-interval '12 months' AS old
  FROM entity_wallet_links
  WHERE entity_id=$1 AND network=$2 AND state='linked'
  ORDER BY proved_at DESC,id`;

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
    x.depth,x.attempt_state AS "attemptState"
  FROM rows x
  ORDER BY x.at DESC,x.id`;

/** Plutus links waiting for a person, oldest first (spec 18 section 5.4); no limit, so it can be locked. */
export const PLUTUS_REVIEW_SQL = `SELECT a.id::text,a.entity_id AS "entityId",${ENTITY_NAME_SQL} AS "entityName",e.slug,
    a.action_ref AS ref,a.stake_address AS "stakeAddress",a.tx_hash AS "txHash",
    a.tx_index AS "txIndex",a.block_height::text AS "blockHeight",a.block_time AS "blockTime",a.metadata,
    a.script_hash AS "scriptHash",a.script_type AS "scriptType",a.script_size AS "scriptSize",
    a.script_cbor AS "scriptCbor",a.issued_at AS "issuedAt",a.found_at AS "foundAt"
  FROM entity_wallet_link_attempts a JOIN entities e ON e.id=a.entity_id
  WHERE a.state='review' AND a.network=$1 AND ($2::uuid IS NULL OR a.id=$2)
  ORDER BY a.found_at,a.id`;
/** The queue page: at most 100. */
export const PLUTUS_QUEUE_SQL = `${PLUTUS_REVIEW_SQL} LIMIT 100`;
